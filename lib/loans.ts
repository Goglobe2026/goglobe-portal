import type { BankAccount, Loan, LoanPayment, Transaction, Transfer } from './types';
import { genId } from './constants';
import { nextVoucher, trackedAccounts } from './dailybook';

// ---------------------------------------------------------------------------
// Loan tracker. A loan we GIVE is money someone owes us; a loan we TAKE is money we owe back.
// Every payment is written once on the loan (its history) and once in the Daily Book, so the account
// balance changes on the day the money moves. Loans and their payments are never income or cost —
// see isFinancing() in finance.ts.
// ---------------------------------------------------------------------------

export const LOAN_GIVEN_CATEGORY = 'Loan given';                 // money out, when we lend
export const LOAN_TAKEN_CATEGORY = 'Loan received';              // money in, when we borrow
export const REPAY_RECEIVED_CATEGORY = 'Loan repayment received';// money in, when a borrower pays us back
export const REPAY_PAID_CATEGORY = 'Loan repayment';             // money out, when we pay a lender back

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const remaining = (l: Pick<Loan, 'principal' | 'amountRepaid'>) => Math.max(0, r2(l.principal - l.amountRepaid));
export const isOpen = (l: Loan) => l.status === 'Active' && remaining(l) > 0;

/** Payments recorded one by one, and what was repaid before the tracker existed (so the history always adds up). */
export function trackedPaid(l: Loan): number { return r2((l.payments || []).reduce((s, p) => s + p.amount, 0)); }
export function paidBefore(l: Loan): number { return Math.max(0, r2(l.amountRepaid - trackedPaid(l))); }

// ---------- dates ----------
const pad = (n: number) => String(n).padStart(2, '0');
/** The same day-of-month n months later; a 31st falls on the last day of a shorter month. */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const idx = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(idx / 12), nm = idx % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}
const dayNum = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400000);
export const daysBetween = (from: string, to: string) => dayNum(to) - dayNum(from);

// ---------- the repayment schedule ----------
export interface Schedule {
  instalment: number;
  nextDue: string;      // the first instalment that is not fully paid yet
  nextAmount: number;   // what is still to pay on it (never more than the balance)
  overdue: boolean;
  daysLate: number;
  behind: number;       // money that should have been paid by today and has not been
}
/** Null when the loan has no agreed instalment, or is paid off. Everything is worked out from the amount repaid, so removing a payment corrects it. */
export function schedule(l: Loan, todayIso: string): Schedule | null {
  const inst = Number(l.instalment) || 0;
  if (!inst || !l.firstDue || !isOpen(l)) return null;
  const metCount = Math.floor((l.amountRepaid + 1e-6) / inst);        // instalments fully paid
  const nextDue = addMonths(l.firstDue, metCount);
  let dueCount = 0;                                                    // instalments whose date has come
  while (dueCount < 600 && addMonths(l.firstDue, dueCount) <= todayIso) dueCount++;
  const shouldHavePaid = Math.min(l.principal, dueCount * inst);
  const behind = Math.max(0, r2(shouldHavePaid - l.amountRepaid));
  const nextAmount = Math.min(remaining(l), r2(inst - (l.amountRepaid - metCount * inst)));
  const overdue = behind > 0;
  return { instalment: inst, nextDue, nextAmount, overdue, daysLate: overdue ? Math.max(0, daysBetween(nextDue, todayIso)) : 0, behind };
}

// ---------- totals ----------
export interface LoanSummary {
  givenLeft: number; takenLeft: number;
  givenCount: number; takenCount: number;
  overdueCount: number; overdueAmount: number;       // loans given that are behind — money to chase
  owedLateCount: number; owedLateAmount: number;     // loans taken that are behind — money we must pay
  recoveredMonth: number; paidMonth: number;         // repayments received / made in the month of `todayIso`
}
export function summary(loans: Loan[], todayIso: string): LoanSummary {
  const month = todayIso.slice(0, 7);
  const out: LoanSummary = { givenLeft: 0, takenLeft: 0, givenCount: 0, takenCount: 0, overdueCount: 0, overdueAmount: 0, owedLateCount: 0, owedLateAmount: 0, recoveredMonth: 0, paidMonth: 0 };
  loans.forEach(l => {
    const given = l.direction === 'Given';
    const left = isOpen(l) ? remaining(l) : 0;
    if (given) { out.givenLeft += left; if (left > 0) out.givenCount++; } else { out.takenLeft += left; if (left > 0) out.takenCount++; }
    const s = schedule(l, todayIso);
    if (s?.overdue) { if (given) { out.overdueCount++; out.overdueAmount += s.behind; } else { out.owedLateCount++; out.owedLateAmount += s.behind; } }
    (l.payments || []).filter(p => p.date.slice(0, 7) === month && p.date <= todayIso).forEach(p => { if (given) out.recoveredMonth += p.amount; else out.paidMonth += p.amount; });
  });
  (Object.keys(out) as (keyof LoanSummary)[]).forEach(k => { out[k] = r2(out[k]); });
  return out;
}

// ---------- checking what the person typed ----------
export function checkPayment(l: Loan, amount: number, date: string, todayIso: string): string | null {
  if (!date) return 'Choose the date.';
  if (date > todayIso) return 'The date cannot be in the future.';
  if (l.startDate && date < l.startDate) return `The loan started on ${l.startDate} — the payment cannot be earlier.`;
  if (!(amount > 0)) return 'Enter the amount.';
  if (amount > remaining(l) + 1e-6) return `That is more than the balance (${remaining(l).toLocaleString('en-PK')} left).`;
  return null;
}
export function checkNewLoan(d: { party: string; principal: number; startDate: string; instalment?: number; firstDue?: string }, todayIso: string): string | null {
  if (!d.party.trim()) return 'Enter the name of the borrower or lender.';
  if (!(d.principal > 0)) return 'Enter the loan amount.';
  if (!d.startDate) return 'Choose the start date.';
  if (d.startDate > todayIso) return 'The start date cannot be in the future.';
  if ((Number(d.instalment) || 0) < 0) return 'The instalment cannot be negative.';
  if ((Number(d.instalment) || 0) > d.principal) return 'The instalment is more than the whole loan.';
  if ((Number(d.instalment) || 0) > 0 && !d.firstDue) return 'Choose when the first instalment is due.';
  if (d.firstDue && d.firstDue < d.startDate) return 'The first instalment cannot be due before the loan starts.';
  return null;
}

// ---------- the changes (pure: they return new lists, the screen saves them) ----------
export interface BookState { loans: Loan[]; transactions: Transaction[]; transfers?: Transfer[] }
const usedVouchers = (s: BookState) => [...s.transactions.map(t => t.voucher), ...(s.transfers || []).map(t => t.voucher)];

export interface NewLoan {
  direction: 'Given' | 'Taken'; party: string; principal: number; interestPercent?: number; startDate: string; notes?: string;
  instalment?: number; firstDue?: string;
  account?: string;          // '' / undefined = do not record the money in the Daily Book (it happened before the book started)
}
export function addLoan(s: BookState, d: NewLoan, makeId: (p: string) => string = genId): BookState & { loan: Loan } {
  const id = makeId('ln');
  let startTxId: string | undefined;
  const txs = [...s.transactions];
  if (d.account) {
    const given = d.direction === 'Given';
    startTxId = makeId('tx');
    txs.push({
      id: startTxId, date: d.startDate, type: given ? 'Expense' : 'Income', category: given ? LOAN_GIVEN_CATEGORY : LOAN_TAKEN_CATEGORY,
      party: d.party.trim(), amount: r2(d.principal), note: `Loan ${given ? 'given to' : 'taken from'} ${d.party.trim()}`,
      account: d.account, loanId: id, voucher: nextVoucher(given ? 'PV' : 'RV', usedVouchers({ ...s, transactions: txs })),
    });
  }
  const loan: Loan = {
    id, direction: d.direction, party: d.party.trim(), principal: r2(d.principal), interestPercent: Number(d.interestPercent) || 0,
    startDate: d.startDate, amountRepaid: 0, status: 'Active', notes: (d.notes || '').trim(),
    ...(Number(d.instalment) > 0 ? { instalment: r2(Number(d.instalment)), firstDue: d.firstDue } : {}),
    ...(d.account ? { account: d.account, startTxId } : {}),
    payments: [],
  };
  return { ...s, loans: [...s.loans, loan], transactions: txs, loan };
}

export interface NewPayment { date: string; amount: number; account?: string; note?: string }
export function recordPayment(s: BookState, loanId: string, d: NewPayment, makeId: (p: string) => string = genId): BookState {
  const loan = s.loans.find(l => l.id === loanId);
  if (!loan) return s;
  const given = loan.direction === 'Given';
  const amount = r2(d.amount);
  const payId = makeId('lp');
  const txId = makeId('tx');
  const tx: Transaction = {
    id: txId, date: d.date, type: given ? 'Income' : 'Expense', category: given ? REPAY_RECEIVED_CATEGORY : REPAY_PAID_CATEGORY,
    party: loan.party, amount, note: d.note?.trim() ? d.note.trim() : `Loan ${given ? 'repayment from' : 'repayment to'} ${loan.party}`,
    ...(d.account ? { account: d.account } : {}), loanId, voucher: nextVoucher(given ? 'RV' : 'PV', usedVouchers(s)),
  };
  const pay: LoanPayment = { id: payId, date: d.date, amount, txId, ...(d.account ? { account: d.account } : {}), ...(d.note?.trim() ? { note: d.note.trim() } : {}) };
  const loans = s.loans.map(l => {
    if (l.id !== loanId) return l;
    const repaid = r2(l.amountRepaid + amount);
    return { ...l, amountRepaid: repaid, status: repaid >= l.principal - 1e-6 ? 'Paid Off' as const : 'Active' as const, payments: [...(l.payments || []), pay] };
  });
  return { ...s, loans, transactions: [...s.transactions, tx] };
}

/** Takes one payment back (a wrong amount or date): the entry leaves the Daily Book and the loan balance goes up again. */
export function removePayment(s: BookState, loanId: string, paymentId: string): BookState {
  const loan = s.loans.find(l => l.id === loanId);
  const pay = loan?.payments?.find(p => p.id === paymentId);
  if (!loan || !pay) return s;
  const loans = s.loans.map(l => {
    if (l.id !== loanId) return l;
    const repaid = Math.max(0, r2(l.amountRepaid - pay.amount));
    return { ...l, amountRepaid: repaid, status: repaid >= l.principal - 1e-6 ? 'Paid Off' as const : 'Active' as const, payments: (l.payments || []).filter(p => p.id !== paymentId) };
  });
  return { ...s, loans, transactions: s.transactions.filter(t => t.id !== pay.txId) };
}

/** Removes a loan that was entered by mistake together with every Daily Book entry it made. */
export function removeLoan(s: BookState, loanId: string): BookState {
  return { ...s, loans: s.loans.filter(l => l.id !== loanId), transactions: s.transactions.filter(t => t.loanId !== loanId) };
}

/** Entries the tracker made for this loan (start + payments) — what a removal would take out of the Daily Book. */
export const entriesOf = (s: BookState, loanId: string) => s.transactions.filter(t => t.loanId === loanId);

/** Accounts a loan payment can use: only the ones in the Daily Book. */
export const loanAccounts = (accounts: BankAccount[]) => trackedAccounts(accounts);
