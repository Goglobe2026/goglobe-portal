import type { PayRun, PayrollLine, PayLineItem, PayAttendance, Transaction, TeamMember, AttendanceRecord, Case } from './types';
import { isFinancing, monthEnd, proRataFor, shiftMonth, casesClosedBy, collectedFor } from './finance';

// ---------------------------------------------------------------------------
// Payroll arithmetic that more than one screen needs, kept in one place so the
// pay run, the Month-at-a-glance card and the Monthly Report always agree.
//
// The rule that matters: salary, commission, bonus and appreciation belong to
// the month the WORK was done in. October's salary paid on 5 November is an
// October cost. A payment that has not been made yet still counts for its month
// ("still to pay"), so adding a salary, bonus or allowance shows up in Finance
// straight away instead of only after the money has left the account.
// ---------------------------------------------------------------------------

export const PAYROLL_POSTINGS = ['Salary', 'Commission', 'Bonus', 'Appreciation'] as const;
export type Posting = (typeof PAYROLL_POSTINGS)[number];
export type ByPosting = Record<Posting, number>;
const zero = (): ByPosting => ({ Salary: 0, Commission: 0, Bonus: 0, Appreciation: 0 });
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

export const lineGross = (l: PayrollLine) => l.items.filter(i => i.kind === 'Earning').reduce((s, i) => s + i.amount, 0);
export const lineDed = (l: PayrollLine) => l.items.filter(i => i.kind === 'Deduction').reduce((s, i) => s + i.amount, 0);
export const lineNet = (l: PayrollLine) => lineGross(l) - lineDed(l);

/** A deduction that pays down a loan the company gave. The money is not a cost saving: the salary is still a cost, and the loan comes back separately. */
export const isLoanRecovery = (i: PayLineItem) => i.kind === 'Deduction' && !!i.loanId;
export const loanRecoveryOf = (l: PayrollLine) => sum(l.items.filter(isLoanRecovery).map(i => i.amount));

/** What a pay line costs the company, split by where it is booked. Fines and advance recovery reduce it; loan recovery does not. */
export function allocateLine(l: PayrollLine): ByPosting {
  const by = zero();
  l.items.filter(i => i.kind === 'Earning').forEach(i => { by[(PAYROLL_POSTINGS as readonly string[]).includes(i.posting) ? (i.posting as Posting) : 'Salary'] += i.amount; });
  let ded = lineDed(l) - loanRecoveryOf(l);
  for (const k of PAYROLL_POSTINGS) { const take = Math.min(by[k], ded); by[k] -= take; ded -= take; }
  return by;
}

export const isPayrollTx = (t: Pick<Transaction, 'type' | 'category'>) => t.type === 'Expense' && (PAYROLL_POSTINGS as readonly string[]).includes(t.category);
/** The month a cost belongs to: the salary month when it was recorded as one, otherwise the day it was paid. */
export const costMonthOf = (t: Pick<Transaction, 'date' | 'forMonth'>) => t.forMonth || t.date.slice(0, 7);

export interface PayrollCost {
  month: string;
  paid: ByPosting; toPay: ByPosting;          // money already paid for this month / still to be paid out of the month's pay run
  paidTotal: number; toPayTotal: number; total: number;
  unpaidStaff: number;
  hasRun: boolean; runStatus: PayRun['status'] | null;
}
export function payrollCostFor(month: string, transactions: Transaction[], runs: PayRun[]): PayrollCost {
  const paid = zero(); const toPay = zero();
  transactions.forEach(t => {
    if (!isPayrollTx(t) || isFinancing(t) || costMonthOf(t) !== month) return;
    paid[t.category as Posting] += t.amount;
  });
  const run = runs.find(r => r.month === month);
  let unpaidStaff = 0;
  run?.lines.filter(l => !l.paid).forEach(l => {
    const a = allocateLine(l); let any = 0;
    PAYROLL_POSTINGS.forEach(k => { toPay[k] += a[k]; any += a[k]; });
    if (any > 0) unpaidStaff++;
  });
  const paidTotal = sum(Object.values(paid)); const toPayTotal = sum(Object.values(toPay));
  return { month, paid, toPay, paidTotal, toPayTotal, total: paidTotal + toPayTotal, unpaidStaff, hasRun: !!run, runStatus: run?.status || null };
}

/** Salary still owed to staff across every month's pay run (anything not yet paid out). */
export function unpaidSalaryTotal(runs: PayRun[]): { amount: number; staff: number } {
  let amount = 0; let staff = 0;
  runs.forEach(r => r.lines.filter(l => !l.paid).forEach(l => { const n = lineNet(l); if (n > 0) { amount += n; staff++; } }));
  return { amount, staff };
}

/** A rough bill for a month nobody has run payroll for yet: basic salary and monthly allowance, pro-rated for joiners and leavers. */
export function estimateSalaryBill(team: TeamMember[], month: string): { amount: number; staff: number } {
  let amount = 0; let staff = 0;
  team.forEach(t => {
    if (t.employmentStatus === 'Resigned' || t.employmentStatus === 'Terminated') { if (!t.lastWorkingDay || t.lastWorkingDay < `${month}-01`) return; }
    const pr = proRataFor(t, month);
    if (pr.payableDays <= 0 || !pr.workingDays) return;
    const full = (t.salary || 0) + (t.monthlyAllowance || 0);
    if (full <= 0) return;
    amount += Math.round(full * pr.payableDays / pr.workingDays); staff++;
  });
  return { amount, staff };
}

// ---------- which month new pay items should go to ----------
export type SalaryState = 'none' | 'Draft' | 'Approved' | 'Paid';
export const salaryState = (runs: PayRun[], month: string): SalaryState => runs.find(r => r.month === month)?.status || 'none';

/** The month a new commission or reward should be added to by default: the draft pay run being prepared, else last month if its payroll has not been made yet, else this month. */
export function openSalaryMonth(runs: PayRun[], todayIso: string): string {
  const draft = runs.filter(r => r.status === 'Draft').map(r => r.month).sort()[0];
  if (draft) return draft;
  const cur = todayIso.slice(0, 7); const prev = shiftMonth(cur, -1);
  if (!runs.some(r => r.month === prev)) return prev;
  return cur;
}
/** A month whose payroll is approved or paid is locked. Anything added for it goes into the next month's pay run instead. */
export function landingMonth(runs: PayRun[], month: string): { month: string; moved: boolean } {
  let m = month; let moved = false;
  for (let i = 0; i < 24; i++) { const st = salaryState(runs, m); if (st === 'Approved' || st === 'Paid') { m = shiftMonth(m, 1); moved = true; } else break; }
  return { month: m, moved };
}
/** A date inside the salary month to stamp on a reward: today for the current month, the last day for a past one, the 1st for a future one. */
export function dateInMonth(month: string, todayIso: string): string {
  const cur = todayIso.slice(0, 7);
  if (month > cur) return `${month}-01`;
  if (month === cur) return todayIso;
  return monthEnd(month);
}

/** Adds pay items to an employee's line in the month's DRAFT pay run. Returns the new runs and whether anything was added. */
export function addItemsToDraft(runs: PayRun[], month: string, staffId: string, items: PayLineItem[]): { runs: PayRun[]; added: boolean } {
  const run = runs.find(r => r.month === month);
  if (!run || run.status !== 'Draft' || !run.lines.some(l => l.staffId === staffId)) return { runs, added: false };
  const next = runs.map(r => r.id !== run.id ? r : {
    ...r,
    lines: r.lines.map(l => {
      if (l.staffId !== staffId) return l;
      const have = new Set(l.items.flatMap(i => i.refs || []));
      const fresh = items.filter(i => !(i.refs || []).some(ref => have.has(ref)));
      return fresh.length ? { ...l, items: [...l.items, ...fresh] } : l;
    }),
  });
  return { runs: next, added: true };
}
/** Takes items carrying one of these reference ids back out of a DRAFT pay run. */
export function removeRefsFromDraft(runs: PayRun[], refIds: string[]): PayRun[] {
  const gone = new Set(refIds);
  return runs.map(r => r.status !== 'Draft' ? r : { ...r, lines: r.lines.map(l => ({ ...l, items: l.items.filter(i => !(i.refs || []).some(x => gone.has(x))) })) });
}

/**
 * The automatic commission an employee earns in a month: their commission % on the money collected on files they closed,
 * once they have reached the monthly closing target (sales staff). A client the Head Manager picked by hand in the
 * Commission tab is paid exactly the amount written there, so that client is left out of the automatic percentage —
 * nobody is paid twice for the same file.
 */
export function autoCommission(t: TeamMember, cases: Case[], transactions: Transaction[], month: string) {
  const closes = casesClosedBy(cases, t.id, month).length;
  const quota = t.monthlyQuota || 5;
  const quotaMet = t.department !== 'Sales' || closes >= quota;
  const byHand = new Set(cases.filter(c => (c.caseBonuses || []).some(b => b.kind === 'Commission' && b.staffId === t.id)).map(c => c.id));
  const base = byHand.size ? cases.filter(c => !byHand.has(c.id)) : cases;
  const collected = (t.commissionPercent || 0) > 0 ? collectedFor(base, transactions, t.id, month) : 0;
  const amount = collected * (t.commissionPercent || 0) / 100;
  return { closes, quota, quotaMet, collected, amount, applies: quotaMet && amount > 0 };
}

// Mon–Sat working week. Attendance is shown to help decide on deductions; it never deducts anything by itself.
export function attendanceFor(t: TeamMember, month: string, attendance: AttendanceRecord[], todayStr: string): PayAttendance {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  let workingDays = 0; let elapsedDays = 0;
  for (let d = 1; d <= days; d++) {
    if (new Date(y, m - 1, d).getDay() === 0) continue;
    const iso = `${month}-${String(d).padStart(2, '0')}`;
    workingDays++;
    if (iso <= todayStr && iso <= monthEnd(month) && (!t.contractStart || iso >= t.contractStart) && (!t.lastWorkingDay || iso <= t.lastWorkingDay)) elapsedDays++;
  }
  const recs = attendance.filter(a => a.staffId === t.id && a.date.slice(0, 7) === month);
  const leave = recs.filter(a => a.onApprovedLeave).length;
  const present = recs.filter(a => a.checkIn && !a.onApprovedLeave).length;
  const absent = Math.max(0, elapsedDays - present - leave);
  return { workingDays, elapsedDays, present, leave, absent, suggestedDeduction: workingDays ? Math.round((t.salary / workingDays) * absent) : 0 };
}
