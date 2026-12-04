import type { Bill, BillPayment, BillRepeat, Transaction } from './types';
import { nextVoucher, r2 } from './dailybook';

// ---------------------------------------------------------------------------
// Bills & dues: rent, electricity, internet, ad vendors, suppliers — anything we have to
// pay on a date. A bill is entered once; paying it writes the expense (with the account it
// was paid from) and, for a repeating bill, moves the due date on to the next one.
// ---------------------------------------------------------------------------

export const REPEAT_LABEL: Record<BillRepeat, string> = { None: 'One time', Weekly: 'Every week', Monthly: 'Every month', Yearly: 'Every year' };
export const REPEATS: BillRepeat[] = ['Monthly', 'None', 'Weekly', 'Yearly'];

/** One-tap starters for the add form: what it is, the expense category it is written under, how often it comes. */
export const BILL_STARTERS: { title: string; category: string; repeat: BillRepeat; icon: string }[] = [
  { title: 'Office rent', category: 'Office rent', repeat: 'Monthly', icon: '🏢' },
  { title: 'Electricity bill', category: 'Utilities', repeat: 'Monthly', icon: '💡' },
  { title: 'Internet & phone', category: 'Internet & phone', repeat: 'Monthly', icon: '📶' },
  { title: 'Gas / generator fuel', category: 'Generator fuel & gas', repeat: 'Monthly', icon: '🔥' },
  { title: 'Ads (Meta / Google)', category: 'Marketing', repeat: 'None', icon: '📣' },
  { title: 'Software subscription', category: 'Subscriptions & software', repeat: 'Monthly', icon: '💻' },
  { title: 'Vendor / supplier', category: 'Other', repeat: 'None', icon: '🧾' },
];

const isoOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export const addDaysIso = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dayDiff = (fromIso: string, toIso: string) => Math.round((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / 86400000);
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m = 1..12
const at = (y: number, m: number, day: number) => `${y}-${String(m).padStart(2, '0')}-${String(Math.min(day, daysIn(y, m))).padStart(2, '0')}`;

/** The due date after `due`. A monthly bill keeps its day of the month (31 → 28 → 31 does not drift). */
export function nextDue(due: string, repeat: BillRepeat, anchorDay?: number): string {
  if (repeat === 'None') return due;
  if (repeat === 'Weekly') return addDaysIso(due, 7);
  const y = Number(due.slice(0, 4)), m = Number(due.slice(5, 7)), day = anchorDay || Number(due.slice(8, 10));
  if (repeat === 'Yearly') return at(y + 1, m, day);
  return m === 12 ? at(y + 1, 1, day) : at(y, m + 1, day);
}

export const billLeft = (b: Bill) => Math.max(0, r2(b.amount - (b.partPaid || 0)));

export type BillState = 'overdue' | 'today' | 'soon' | 'later' | 'done';
export interface BillStatus { state: BillState; days: number; label: string }
/** Where a bill stands today. `days` is how many days late (overdue) or how many days to go. */
export function billStatus(b: Bill, todayStr: string, soonDays = 7): BillStatus {
  if (!b.active) return { state: 'done', days: 0, label: 'Paid' };
  const d = dayDiff(todayStr, b.dueDate);
  if (d < 0) return { state: 'overdue', days: -d, label: `${-d} day${d === -1 ? '' : 's'} late` };
  if (d === 0) return { state: 'today', days: 0, label: 'Due today' };
  if (d <= soonDays) return { state: 'soon', days: d, label: d === 1 ? 'Due tomorrow' : `Due in ${d} days` };
  return { state: 'later', days: d, label: `Due in ${d} days` };
}

export interface BillDraft { title: string; payee: string; category: string; amount: number; dueDate: string; repeat: BillRepeat; account?: string; note?: string }
export function checkBill(d: BillDraft): string | null {
  if (!d.title.trim()) return 'Write what the bill is for (e.g. “Office rent”).';
  if (!(Number(d.amount) > 0)) return 'Enter the amount (more than zero).';
  if (!isoOk(d.dueDate)) return 'Choose the due date.';
  if (!d.category.trim()) return 'Choose the expense category.';
  return null;
}

export function makeBill(d: BillDraft, id: string, nowIso: string): Bill {
  return {
    id, title: d.title.trim(), payee: d.payee.trim(), category: d.category, amount: r2(d.amount), dueDate: d.dueDate, repeat: d.repeat,
    anchorDay: d.repeat === 'Monthly' || d.repeat === 'Yearly' ? Number(d.dueDate.slice(8, 10)) : undefined,
    ...(d.account ? { account: d.account } : {}), ...(d.note?.trim() ? { note: d.note.trim() } : {}),
    active: true, payments: [], createdAt: nowIso,
  };
}

export interface BillOccurrence { bill: Bill; date: string; amount: number; first: boolean }
/** Every due date of a bill from its next one up to `endIso` (the first is the one that can be paid now). */
export function occurrences(b: Bill, endIso: string, max = 40): BillOccurrence[] {
  if (!b.active) return [];
  const out: BillOccurrence[] = [{ bill: b, date: b.dueDate, amount: billLeft(b), first: true }];
  if (b.repeat === 'None') return out;
  let d = b.dueDate;
  for (let i = 0; i < max; i++) {
    d = nextDue(d, b.repeat, b.anchorDay);
    if (d > endIso) break;
    out.push({ bill: b, date: d, amount: b.amount, first: false });
  }
  return out;
}

export interface PayInput { date: string; amount: number; account: string; note?: string; partial?: boolean; choice?: string }
export interface BillState2 { bills: Bill[]; transactions: Transaction[] }
export type PayResult = (BillState2 & { tx: Transaction; closed: boolean }) | { error: string };

/** Pay a bill: writes the expense and moves the bill on. Paying less than is due closes the date unless `partial` is set (then the rest stays due). */
export function payBill(s: BillState2, billId: string, p: PayInput, todayIso: string): PayResult {
  const b = s.bills.find(x => x.id === billId);
  if (!b || !b.active) return { error: 'This bill is already paid.' };
  const amount = r2(p.amount);
  if (!isoOk(p.date)) return { error: 'Choose the date it was paid.' };
  if (p.date > todayIso) return { error: 'The date cannot be in the future.' };
  if (!(amount > 0)) return { error: 'Enter the amount paid (more than zero).' };
  const id = `tx_bill_${b.id}_${b.payments.length + 1}`;
  if (s.transactions.some(t => t.id === id)) return { error: 'This payment is already in the books.' };
  const left = billLeft(b);
  const closes = !p.partial || amount >= left;
  const tx: Transaction = {
    id, date: p.date, type: 'Expense', category: b.category, party: b.payee || b.title, amount,
    note: [b.title, closes ? '' : '(part payment)', p.note?.trim() || ''].filter(Boolean).join(' — '),
    ...(p.account ? { account: p.account } : {}), voucher: nextVoucher('PV', s.transactions.map(t => t.voucher)),
  };
  const rec: BillPayment = { date: p.date, amount, txId: id, ...(p.account ? { account: p.account } : {}), forDue: b.dueDate };
  const bills = s.bills.map(x => {
    if (x.id !== b.id) return x;
    const payments = [...x.payments, rec];
    if (!closes) return { ...x, payments, partPaid: r2((x.partPaid || 0) + amount) };
    if (x.repeat === 'None') return { ...x, payments, partPaid: 0, active: false };
    return { ...x, payments, partPaid: 0, dueDate: nextDue(x.dueDate, x.repeat, x.anchorDay) };
  });
  return { bills, transactions: [...s.transactions, tx], tx, closed: closes };
}

export interface BillsSummary { overdue: number; overdueN: number; soon: number; soonN: number; monthTotal: number; monthN: number; openN: number }
/** Totals for the home screen: late bills, bills due in the next 7 days, and everything due this month. */
export function billsSummary(bills: Bill[], todayStr: string): BillsSummary {
  const o: BillsSummary = { overdue: 0, overdueN: 0, soon: 0, soonN: 0, monthTotal: 0, monthN: 0, openN: 0 };
  const monthEnd = at(Number(todayStr.slice(0, 4)), Number(todayStr.slice(5, 7)), 31);
  for (const b of bills) {
    if (!b.active) continue;
    o.openN++;
    const st = billStatus(b, todayStr);
    if (st.state === 'overdue') { o.overdue += billLeft(b); o.overdueN++; }
    if (st.state === 'today' || st.state === 'soon') { o.soon += billLeft(b); o.soonN++; }
    for (const oc of occurrences(b, monthEnd)) if (oc.date >= todayStr.slice(0, 7) + '-01') { o.monthTotal += oc.amount; o.monthN++; }
  }
  return o;
}

/** Bills sorted for a list: late first, then by date. Finished ones go last. */
export const sortBills = (bills: Bill[]) => [...bills].sort((a, c) => Number(c.active) - Number(a.active) || a.dueDate.localeCompare(c.dueDate) || a.title.localeCompare(c.title));
