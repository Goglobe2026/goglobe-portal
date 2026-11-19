import type { BankAccount, PersonalExpense, Transaction, Transfer } from './types';
import { genId } from './constants';
import { PERSONAL_CATEGORY } from './finance';
import { nextVoucher, trackedAccounts } from './dailybook';

// ---------------------------------------------------------------------------
// Personal withdrawals. Money the Head Manager takes out of a company account for personal use is not a loan
// (nobody pays it back) and not a business cost. It is written twice, always together:
//   • in the Daily Book — so the account balance, the day's Money-out list, the account statements and the
//     monthly opening / closing balances all move on the day the money was taken;
//   • in the Personal expenses record — so it is counted as personal spending, never as a business cost.
// Both are created and removed in one step, so they cannot drift apart.
// ---------------------------------------------------------------------------

export const PERSONAL_TYPES = ['Personal draw', 'Family expense', 'Personal travel', 'Other'];

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export interface PersonalState { personalExpenses: PersonalExpense[]; transactions: Transaction[]; transfers?: Transfer[] }
export interface NewPersonal { date: string; person: string; amount: number; category?: string; note?: string; account?: string }

export function checkPersonal(d: NewPersonal, accounts: BankAccount[], todayIso: string): string | null {
  if (!d.date) return 'Choose the date.';
  if (d.date > todayIso) return 'The date cannot be in the future.';
  if (!d.person.trim()) return 'Enter who took the money.';
  if (!(Number(d.amount) > 0)) return 'Enter the amount.';
  const tracked = trackedAccounts(accounts);
  if (tracked.length && (!d.account || !tracked.some(a => a.id === d.account))) return 'Choose the account the money was taken from.';
  return null;
}

/** Writes the personal expense and — when an account is given — the Daily Book entry that takes the money out of it. */
export function addPersonal(s: PersonalState, d: NewPersonal, makeId: (p: string) => string = genId): PersonalState & { record: PersonalExpense } {
  const id = makeId('pe');
  const category = d.category && PERSONAL_TYPES.includes(d.category) ? d.category : PERSONAL_TYPES[0];
  const amount = r2(d.amount);
  const person = d.person.trim();
  const note = (d.note || '').trim();
  let txId: string | undefined;
  const txs = [...s.transactions];
  if (d.account) {
    txId = makeId('tx');
    txs.push({
      id: txId, date: d.date, type: 'Expense', category: PERSONAL_CATEGORY, party: person, amount,
      note: note || `${category} — ${person}`, account: d.account, personalId: id,
      voucher: nextVoucher('PV', [...txs.map(t => t.voucher), ...(s.transfers || []).map(t => t.voucher)]),
    });
  }
  const record: PersonalExpense = { id, date: d.date, person, amount, category, note, ...(d.account ? { account: d.account, txId } : {}) };
  return { ...s, personalExpenses: [...s.personalExpenses, record], transactions: txs, record };
}

/** Removes a personal expense together with the Daily Book entry it made, so the account balance is back where it was. */
export function removePersonal(s: PersonalState, id: string): PersonalState {
  const rec = s.personalExpenses.find(p => p.id === id);
  return {
    ...s,
    personalExpenses: s.personalExpenses.filter(p => p.id !== id),
    transactions: s.transactions.filter(t => t.personalId !== id && (!rec?.txId || t.id !== rec.txId)),
  };
}
