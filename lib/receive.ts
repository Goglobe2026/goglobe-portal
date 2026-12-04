import type { BankAccount, Case, Transaction } from './types';
import { caseCharge, casePaid } from './finance';
import { money } from './constants';
import { accountLabel, checkEntry, nextVoucher, routedAccountFor, routing, STAGE_LABEL, stageForNew, trackedAccounts } from './dailybook';

// ---------------------------------------------------------------------------
// A client pays us. The same entry the case screen writes (“Record payment”), but callable from the
// Money page, where the list of what clients still owe is — so the money is booked where it is seen.
//
//   • an Income entry in the Daily Book (Case payment / Appointment fee / Consultation fee), with an RV voucher and the account
//   • the matching “paid” figure on the client file goes up, so the balance, the plan and the reports follow
// ---------------------------------------------------------------------------

export type FeeTarget = 'consult' | 'case' | 'appt';
export const TARGET_LABEL: Record<FeeTarget, string> = { consult: 'Consultation fee', case: 'Visa service fee', appt: 'Appointment fee' };
export const TARGET_CATEGORY: Record<FeeTarget, string> = { consult: 'Consultation fee', case: 'Case payment', appt: 'Appointment fee' };

export interface FeeOption { value: FeeTarget; label: string; balance: number }

/** The fees of this client that still have something to pay, in the order a client normally pays them. */
export function feeOptions(c: Case): FeeOption[] {
  const rows: FeeOption[] = ([
    ['consult', c.consultFee - c.consultPaid], ['case', c.fee - c.paid], ['appt', c.apptFee - c.apptPaid],
  ] as [FeeTarget, number][]).filter(([, b]) => b > 0).map(([value, balance]) => ({ value, balance, label: `${TARGET_LABEL[value]} — balance ${money(balance)}` }));
  return rows.length ? rows : [{ value: 'case', balance: 0, label: TARGET_LABEL.case }];
}

/** What the client still owes in all (after any discount). */
export const owedBy = (c: Case) => Math.max(0, caseCharge(c) - casePaid(c));

export interface ReceiveInput { target: FeeTarget; date: string; amount: number; account: string; note?: string }
export interface ReceiveState { cases: Case[]; transactions: Transaction[]; bankAccounts: BankAccount[] }
export type ReceiveResult = { error: string } | { cases: Case[]; transactions: Transaction[]; tx: Transaction; owedAfter: number };

export function receivePayment(s: ReceiveState, caseId: string, p: ReceiveInput, todayStr: string, newId: () => string = () => `tx_rcv_${caseId}_${Date.now().toString(36)}`): ReceiveResult {
  const c = s.cases.find(x => x.id === caseId);
  if (!c) return { error: 'This client file was not found.' };
  const amount = Math.round(Number(p.amount) || 0);
  const err = checkEntry({ kind: 'in', date: p.date, amount, account: p.account, category: TARGET_CATEGORY[p.target] }, s.bankAccounts, todayStr);
  if (err) return { error: err };
  const owed = owedBy(c);
  if (amount > owed) return { error: `${c.name} owes ${money(owed)} in all — the amount is more than that. Use the client file if this is an advance for something new.` };
  const tracked = trackedAccounts(s.bankAccounts).length > 0;
  const tx: Transaction = {
    id: newId(), date: p.date, type: 'Income', category: TARGET_CATEGORY[p.target], party: c.name, amount,
    note: p.note?.trim() || '', caseId: c.id,
    ...(tracked && p.account ? { account: p.account, voucher: nextVoucher('RV', s.transactions.map(t => t.voucher)) } : {}),
  };
  const cases = s.cases.map(x => {
    if (x.id !== c.id) return x;
    if (p.target === 'appt') return { ...x, apptPaid: x.apptPaid + amount };
    if (p.target === 'consult') return { ...x, consultPaid: x.consultPaid + amount };
    return { ...x, paid: x.paid + amount };
  });
  return { cases, transactions: [...s.transactions, tx], tx, owedAfter: owed - amount };
}

/** The account “Where client money goes” offers for this payment, with the short reason shown under the account box. */
export function suggestedAccount(accounts: BankAccount[], transactions: Transaction[], caseId: string, target: FeeTarget, date: string): { id?: string; hint?: string } {
  const stage = stageForNew(transactions, caseId, TARGET_CATEGORY[target], date);
  const rule = routing(accounts);
  const acc = routedAccountFor(accounts, stage, date);
  const ruled = !!(rule && date >= rule.from && rule[stage]);
  return { id: acc?.id, hint: ruled && acc ? `${STAGE_LABEL[stage]} payment — your rule sends it to ${accountLabel(acc)}. Change the account if this one went somewhere else.` : undefined };
}
