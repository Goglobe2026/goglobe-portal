import type { BankAccount, Case, CaseOutlay, Transaction } from './types';
import { OUTLAY_CATEGORY, outlayTxId } from './caseBook';
import { checkEntry, nextVoucher } from './dailybook';
import type { PayInput } from './bills';
import { money } from './constants';

// ---------------------------------------------------------------------------
// “We paid the embassy / appointment fee for a client” — written in one step.
//
// Until now a fee like this was first planned on the client file (a payout with a date) and posted by itself on that
// date. Staff also pay fees that were never planned: the portal is told the same day. This makes both ends at once:
//   • the payout on the client file, already marked paid (so it shows in the file's costs and is never posted twice)
//   • the Expense in the Daily Book, with the account and a PV voucher
// ---------------------------------------------------------------------------

export const FEE_KINDS = ['Appointment fee', 'Embassy fee', 'Visa fee (embassy)', 'Courier / postage', 'Translation / attestation', 'Other'] as const;

export interface NewFee { label: string; category?: string }
export interface FeeState { cases: Case[]; transactions: Transaction[]; bankAccounts: BankAccount[] }
export type FeeResult = { error: string } | { cases: Case[]; transactions: Transaction[]; tx: Transaction; outlay: CaseOutlay };

export function payNewFee(s: FeeState, caseId: string, fee: NewFee, p: PayInput, todayStr: string, newOutlayId: () => string = () => `ol_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`): FeeResult {
  const c = s.cases.find(x => x.id === caseId);
  if (!c) return { error: 'This client file was not found.' };
  const label = fee.label.trim();
  if (!label) return { error: 'Say what the money was paid for.' };
  const category = fee.category || OUTLAY_CATEGORY;
  const amount = Math.round(Number(p.amount) || 0);
  const err = checkEntry({ kind: 'out', date: p.date, amount, account: p.account, category }, s.bankAccounts, todayStr);
  if (err) return { error: err };
  const outlay: CaseOutlay = { id: newOutlayId(), label, amount, date: p.date, category, posted: true, ...(p.note?.trim() ? { note: p.note.trim() } : {}) };
  outlay.txId = outlayTxId(outlay);
  if (s.transactions.some(t => t.id === outlay.txId)) return { error: 'This payment is already in the books.' };
  const tx: Transaction = {
    id: outlay.txId, date: p.date, type: 'Expense', category, party: c.name, amount,
    note: `${label} — ${c.queryNo || c.referenceCode}${p.note?.trim() ? ` — ${p.note.trim()}` : ''}`, caseId: c.id,
    ...(p.account ? { account: p.account, voucher: nextVoucher('PV', s.transactions.map(t => t.voucher)) } : {}),
  };
  return { cases: s.cases.map(x => (x.id === c.id ? { ...x, outlays: [...(x.outlays || []), outlay] } : x)), transactions: [...s.transactions, tx], tx, outlay };
}

/** The fee a client was charged for the appointment, less what has already been paid out for it (the amount to suggest). */
export function suggestedFee(c: Case): number {
  const paid = (c.outlays || []).filter(o => o.posted && /appointment|embassy/i.test(o.label)).reduce((a, o) => a + (Number(o.amount) || 0), 0);
  return Math.max(0, Math.round((c.apptFee || 0) - paid));
}

/** Files that match what was typed (name, phone, query number, reference), newest first, at most `limit`. */
export function findClients(cases: Case[], q: string, limit = 40): Case[] {
  const t = q.trim().toLowerCase();
  const digits = t.replace(/\D/g, '');
  const hit = (c: Case) => !t || c.name.toLowerCase().includes(t) || (c.queryNo || '').toLowerCase().includes(t) || (c.referenceCode || '').toLowerCase().includes(t) || (digits.length >= 4 && (c.phone || '').replace(/\D/g, '').includes(digits));
  return cases.filter(hit).slice().reverse().slice(0, limit);
}

export const feeFacts = (c: Case, label: string): [string, string][] => [['Client', c.name], ['For', label], ['Charged to the client', money(c.apptFee || 0)]];
