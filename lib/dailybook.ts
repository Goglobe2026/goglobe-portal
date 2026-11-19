import type { AccountKind, BankAccount, Case, DayClosing, Transaction, Transfer } from './types';
import { dayBook } from './caseBook';

// ---------------------------------------------------------------------------
// The Daily Book.
//
// Every rupee that comes in or goes out belongs to an ACCOUNT — Cash in hand, a bank, a mobile wallet,
// a savings account. Each account has a short number (1001, 1002 …), an opening balance and, for every
// day, an opening and a closing balance that is worked out from the entries. Nothing is typed in twice:
// a client payment, a salary, a bill and a move between accounts are all just entries.
//
// The money clients have been charged but have NOT paid yet is not in any account. It is shown as its own
// line, "Client balances (to come)", number 3001, so it can never be mistaken for money in hand.
//
// Nothing here is saved. It is all worked out from the entries each time it is shown.
// ---------------------------------------------------------------------------

export const CLIENT_BALANCES_CODE = '3001';
export const CLIENT_BALANCES_NAME = 'Client balances (to come)';

export const KIND_LABEL: Record<AccountKind, string> = { cash: 'Cash in hand', bank: 'Bank account', wallet: 'Mobile wallet', savings: 'Savings / reserve' };
export const KIND_ORDER: AccountKind[] = ['cash', 'bank', 'wallet', 'savings'];

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

// ---------- categories for the entry form ----------
// Loans (given, taken, repaid) are written from Daily Book → Loans, so the loan balance stays right — they are not listed here.
export const INCOME_CATEGORIES = ['Other income', 'Capital introduced', 'Refund received', 'Fine deduction'];
export interface CategoryGroup { label: string; items: string[] }
// The names "Salary", "Commission", "Bonus", "Embassy fees" and "Marketing" are the ones Profit & Growth already recognises.
export const EXPENSE_GROUPS: CategoryGroup[] = [
  { label: 'Office running', items: ['Office rent', 'Utilities', 'Internet & phone', 'Tea & refreshments', 'Mess & meals', 'Generator fuel & gas', 'Subscriptions & software', 'Stationery & printing', 'Repairs & maintenance', 'Cleaning'] },
  { label: 'Staff', items: ['Salary', 'Commission', 'Bonus', 'Staff advance'] },
  { label: 'Clients & marketing', items: ['Embassy fees', 'Marketing', 'Referral commission', 'Courier & postage', 'Transport & fuel'] },
  { label: 'Bank, tax & other', items: ['Bank charges', 'Taxes & government fees', 'Other'] },
  { label: 'Personal use', items: ['Personal withdrawal'] },   // money the Head Manager takes out — not a business cost; also written in Personal expenses
];
export const EXPENSE_CATEGORIES = EXPENSE_GROUPS.flatMap(g => g.items);

/** The expenses written most often — shown as one-tap buttons on the “Money out” form (the full list stays in the drop-down). */
export const QUICK_EXPENSES: { cat: string; icon: string }[] = [
  { cat: 'Office rent', icon: '🏢' }, { cat: 'Salary', icon: '👥' }, { cat: 'Utilities', icon: '💡' }, { cat: 'Internet & phone', icon: '📶' },
  { cat: 'Tea & refreshments', icon: '☕' }, { cat: 'Mess & meals', icon: '🍽️' }, { cat: 'Transport & fuel', icon: '⛽' }, { cat: 'Generator fuel & gas', icon: '🔥' },
  { cat: 'Marketing', icon: '📣' }, { cat: 'Subscriptions & software', icon: '💻' }, { cat: 'Embassy fees', icon: '🛂' }, { cat: 'Other', icon: '🧾' },
];
export const QUICK_INCOME: { cat: string; icon: string }[] = [
  { cat: 'Other income', icon: '💰' }, { cat: 'Capital introduced', icon: '🏦' }, { cat: 'Refund received', icon: '↩️' }, { cat: 'Fine deduction', icon: '⚖️' },
];

// ---------- accounts ----------
/** An account is "in the Daily Book" once it has an opening balance. Older accounts with only a typed-in balance are left alone. */
export const isTracked = (a: BankAccount) => typeof a.opening === 'number' && Number.isFinite(a.opening);
export const trackedAccounts = (accounts: BankAccount[]) => accounts.filter(isTracked).sort((a, b) => codeNum(a) - codeNum(b) || a.bankName.localeCompare(b.bankName));
const codeNum = (a: BankAccount) => { const n = parseInt(String(a.code || ''), 10); return Number.isFinite(n) ? n : 999999; };

export function guessKind(a: Pick<BankAccount, 'bankName' | 'accountTitle'>): AccountKind {
  const t = `${a.bankName} ${a.accountTitle}`.toLowerCase();
  if (/saving|reserve|set ?aside/.test(t)) return 'savings';
  if (/jazz|easypaisa|easy paisa|nayapay|sadapay|wallet|raast/.test(t)) return 'wallet';   // before "cash": JazzCash is a wallet
  if (/cash|petty|drawer/.test(t)) return 'cash';
  return 'bank';
}
export const kindOf = (a: BankAccount): AccountKind => a.kind || guessKind(a);

/** The account an entry lands in when nobody chose one: the first Cash in hand account (or the first account). */
export function defaultAccount(accounts: BankAccount[]): BankAccount | undefined {
  const t = trackedAccounts(accounts);
  return t.find(a => kindOf(a) === 'cash') || t[0];
}

// ---------- where client money goes ----------
// A client's FIRST payment on the visa fee is the advance — money the business can use (salaries, bills). Everything the client
// pays after that is the balance, and can be sent to a savings account. Consultation and appointment fees are paid at the
// time of the service, so they count as advance money too. The rule only decides the account of an entry nobody gave an
// account; an account chosen by hand always wins.
export type Stage = 'advance' | 'later';
export const STAGE_LABEL: Record<Stage, string> = { advance: 'Advance', later: 'Balance (later)' };

/** Id of the first visa-fee payment of every case — that one is the advance. */
export function firstCasePayments(transactions: Transaction[]): Map<string, string> {
  const rows = transactions.map((t, i) => ({ t, i })).filter(x => x.t.type === 'Income' && x.t.caseId && x.t.category === 'Case payment' && !/^Final balance/i.test(x.t.note || ''))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i);
  const out = new Map<string, string>();
  rows.forEach(({ t }) => { if (!out.has(t.caseId!)) out.set(t.caseId!, t.id); });
  return out;
}

/** Advance or later? null for money that is not a client payment (other income, refunds…). */
export function stageOf(t: Pick<Transaction, 'type' | 'caseId' | 'category' | 'note' | 'id'>, first: Map<string, string>): Stage | null {
  if (t.type !== 'Income' || !t.caseId) return null;
  const note = t.note || '';
  if (/^Final balance/i.test(note)) return 'later';          // made by "Mark balance paid" on an invoice
  if (/^Advance/i.test(note)) return 'advance';              // made by "Mark advance paid" on an invoice
  if (t.category !== 'Case payment') return 'advance';       // consultation / appointment fee
  return first.get(t.caseId) === t.id ? 'advance' : 'later';
}

export interface Routing { advance?: BankAccount; later?: BankAccount; from: string }
/** The rule as set on the accounts, or null when it is off. */
export function routing(accounts: BankAccount[]): Routing | null {
  const tr = trackedAccounts(accounts);
  const advance = tr.find(a => a.takes === 'advance'), later = tr.find(a => a.takes === 'later');
  if (!advance && !later) return null;
  const from = [advance?.takesFrom || '', later?.takesFrom || ''].sort().pop() || '';
  return { advance, later, from };
}

/** Which stage a payment that is about to be saved will be, and so which account the rule offers for it. */
export function stageForNew(transactions: Transaction[], caseId: string, category: string, date: string): Stage {
  const probe: Transaction = { id: '__new', date, type: 'Income', category, party: '', amount: 0, note: '', caseId };
  return stageOf(probe, firstCasePayments([...transactions, probe])) || 'advance';
}
/** The account the rule offers for a new client payment (the default account when the rule is off). */
export function routedAccountFor(accounts: BankAccount[], stage: Stage, date: string): BankAccount | undefined {
  const r = routing(accounts);
  return (r && date >= r.from && r[stage]) || defaultAccount(accounts);
}

/** Switch the rule on, change it, or (both '') off. Both accounts start from `from`. */
export function applyRouting(accounts: BankAccount[], advanceId: string, laterId: string, from: string): BankAccount[] {
  return accounts.map(a => {
    const { takes: _t, takesFrom: _f, ...rest } = a; void _t; void _f;
    if (a.id === advanceId) return { ...rest, takes: 'advance' as const, takesFrom: from };
    if (a.id === laterId) return { ...rest, takes: 'later' as const, takesFrom: from };
    return rest;
  });
}

/**
 * Before the rule is changed: every entry the OLD rule placed is given that account for good, so changing the rule only
 * affects what is received from now on and never moves history.
 */
export function freezeRouted(accounts: BankAccount[], transactions: Transaction[]): Transaction[] {
  const by = new Map(movements(accounts, transactions, []).filter(m => m.auto).map(m => [m.id, m.account]));
  return by.size ? transactions.map(t => (by.has(t.id) ? { ...t, account: by.get(t.id)! } : t)) : transactions;
}

export function nextCode(accounts: BankAccount[], kind: AccountKind): string {
  const used = new Set(accounts.map(a => String(a.code || '')));
  // cash 1001…, bank 1101…, wallet 1201…, savings 1301… so the first digits tell the kind at a glance
  const base = { cash: 1001, bank: 1101, wallet: 1201, savings: 1301 }[kind];
  for (let n = base; n < base + 99; n++) if (!used.has(String(n))) return String(n);
  return String(base + 99);
}

/** What an account is called in a drop-down. The account number (1001…) stays in set-up and in the CSV export, but is not shown to the team. */
export const accountLabel = (a: Pick<BankAccount, 'code' | 'bankName'>) => a.bankName;

// ---------- movements ----------
export type MoveKind = 'in' | 'out' | 'move';
export interface Movement {
  key: string;
  id: string;                 // transaction or transfer id
  src: 'tx' | 'transfer';
  kind: MoveKind;
  date: string;
  account: string;            // account the money went into / left (for a move: the account it left)
  toAccount?: string;         // for a move
  amount: number;
  voucher: string;
  who: string;
  category: string;
  note: string;
  caseId?: string;
  assigned: boolean;          // false when nobody chose the account and it fell to the default
  auto?: Stage;               // the account was placed by the "where client money goes" rule (advance or later)
  system: boolean;           // made by another screen (client payment, payroll, ads…) — the amount is changed there
  order: number;
}

/** A line made by another part of the portal rather than typed into the Daily Book. */
export function isSystemEntry(t: Transaction): boolean {
  return !!(t.caseId || t.campaignId || t.adSpendId || t.loanId || t.personalId || /^tx_ol_/.test(t.id) || ['Case payment', 'Appointment fee', 'Consultation fee'].includes(t.category) || (t.type === 'Expense' && ['Salary', 'Commission', 'Bonus', 'Appreciation'].includes(t.category) && /^Payroll /.test(t.note || '')));
}

export function movements(accounts: BankAccount[], transactions: Transaction[], transfers: Transfer[]): Movement[] {
  const tracked = trackedAccounts(accounts);
  if (!tracked.length) return [];
  const ids = new Set(tracked.map(a => a.id));
  const def = defaultAccount(accounts)!;
  const rule = routing(accounts);
  const first = rule ? firstCasePayments(transactions) : null;
  const out: Movement[] = [];
  transactions.forEach((t, i) => {
    const has = !!t.account && ids.has(t.account);
    let account = has ? t.account! : def.id, assigned = has, auto: Stage | undefined;
    if (!has && rule && first && t.date >= rule.from) {
      const st = stageOf(t, first);
      const target = st ? rule[st] : undefined;
      if (st && target) { account = target.id; assigned = true; auto = st; }
    }
    out.push({
      key: `tx:${t.id}`, id: t.id, src: 'tx', kind: t.type === 'Income' ? 'in' : 'out', date: t.date,
      account, amount: Number(t.amount) || 0, voucher: t.voucher || '', who: t.party || '', category: t.category || '', note: t.note || '',
      caseId: t.caseId, assigned, auto, system: isSystemEntry(t), order: i,
    });
  });
  transfers.forEach((t, i) => {
    if (!ids.has(t.from) || !ids.has(t.to)) return;
    out.push({
      key: `tr:${t.id}`, id: t.id, src: 'transfer', kind: 'move', date: t.date, account: t.from, toAccount: t.to, amount: Number(t.amount) || 0,
      voucher: t.voucher || '', who: '', category: 'Move between accounts', note: t.note || '', assigned: true, system: false, order: 100000 + i,
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
}

const counts = (a: BankAccount, date: string) => !a.openingDate || date >= a.openingDate;

/** What one movement does to one account (+ in, − out). */
export function deltaFor(m: Movement, accountId: string): number {
  if (m.kind === 'in') return m.account === accountId ? m.amount : 0;
  if (m.kind === 'out') return m.account === accountId ? -m.amount : 0;
  return (m.toAccount === accountId ? m.amount : 0) - (m.account === accountId ? m.amount : 0);
}

/** Balance of one account at the START of a day (nothing from that day counted). */
export function balanceStart(a: BankAccount, date: string, moves: Movement[]): number {
  if (!isTracked(a)) return a.balance || 0;
  return r2((a.opening || 0) + sum(moves.filter(m => m.date < date && counts(a, m.date)).map(m => deltaFor(m, a.id))));
}
/** Balance of one account at the END of a day. */
export function balanceEnd(a: BankAccount, date: string, moves: Movement[]): number {
  if (!isTracked(a)) return a.balance || 0;
  return r2((a.opening || 0) + sum(moves.filter(m => m.date <= date && counts(a, m.date)).map(m => deltaFor(m, a.id))));
}

/** All the money we hold, in every account, at the end of a day. Older typed-in balances are added as they are. */
export function totalFunds(accounts: BankAccount[], transactions: Transaction[], transfers: Transfer[], date: string): number {
  const moves = movements(accounts, transactions, transfers);
  return r2(sum(accounts.map(a => balanceEnd(a, date, moves))));
}

// ---------- clients who will pay later ----------
export interface ClientBalances { opening: number; billed: number; collected: number; adjust: number; closing: number }
const shiftDay = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** What clients owed at the start and end of the day, what was charged that day, and what was paid. */
export function clientBalances(date: string, cases: Case[], transactions: Transaction[]): ClientBalances {
  const d = dayBook(date, cases, transactions, []);
  const prev = dayBook(shiftDay(date, -1), cases, transactions, []);
  const collected = d.fromToday + d.fromEarlier;
  const adjust = r2(d.owedAtEnd - (prev.owedAtEnd + d.billed - collected));
  return { opening: prev.owedAtEnd, billed: d.billed, collected, adjust, closing: d.owedAtEnd };
}

// ---------- one day ----------
export interface AccountDay {
  account: BankAccount; kind: AccountKind;
  opening: number; moneyIn: number; moneyOut: number; moveIn: number; moveOut: number; closing: number;
}
export interface DayRegister {
  date: string;
  accounts: AccountDay[];
  opening: number; moneyIn: number; moneyOut: number; closing: number;
  items: Movement[];
  clients: ClientBalances;
  cashAccount?: BankAccount;
  expectedCash: number;
  closed?: DayClosing;
  changedAfterClosing: boolean;
  unassigned: number;       // entries on this day that nobody gave an account
}

export function dayRegister(date: string, accounts: BankAccount[], transactions: Transaction[], transfers: Transfer[], cases: Case[], closings: DayClosing[]): DayRegister {
  const moves = movements(accounts, transactions, transfers);
  const tracked = trackedAccounts(accounts);
  const items = moves.filter(m => m.date === date && tracked.some(a => counts(a, m.date) && (m.account === a.id || m.toAccount === a.id)));
  const rows: AccountDay[] = tracked.map(a => {
    const mine = items.filter(m => counts(a, m.date));
    const pick = (f: (m: Movement) => boolean) => r2(sum(mine.filter(f).map(m => m.amount)));
    return {
      account: a, kind: kindOf(a),
      opening: balanceStart(a, date, moves),
      moneyIn: pick(m => m.kind === 'in' && m.account === a.id), moneyOut: pick(m => m.kind === 'out' && m.account === a.id),
      moveIn: pick(m => m.kind === 'move' && m.toAccount === a.id), moveOut: pick(m => m.kind === 'move' && m.account === a.id),
      closing: balanceEnd(a, date, moves),
    };
  });
  const cash = defaultAccount(accounts);
  const cashRow = rows.find(r => r.account.id === cash?.id);
  const closed = closings.find(c => c.date === date);
  const expectedCash = cashRow ? cashRow.closing : 0;
  return {
    date, accounts: rows,
    opening: r2(sum(rows.map(r => r.opening))), moneyIn: r2(sum(rows.map(r => r.moneyIn))), moneyOut: r2(sum(rows.map(r => r.moneyOut))), closing: r2(sum(rows.map(r => r.closing))),
    items, clients: clientBalances(date, cases, transactions),
    cashAccount: cash, expectedCash, closed,
    changedAfterClosing: !!closed && Math.abs(r2(closed.expected) - expectedCash) > 0.004,
    unassigned: items.filter(m => m.src === 'tx' && !m.assigned).length,
  };
}

/** The cash count record for a day. `by` is the person's name. */
export function makeClosing(reg: DayRegister, counted: number, note: string, by: string, nowIso: string): DayClosing | null {
  if (!reg.cashAccount || !Number.isFinite(counted) || counted < 0) return null;
  const expected = reg.expectedCash;
  return { id: `dc_${reg.date}`, date: reg.date, account: reg.cashAccount.id, expected, counted: r2(counted), diff: r2(counted - expected), note: note.trim(), by, at: nowIso };
}

// ---------- one account over a period ----------
export interface StatementRow { m: Movement; delta: number; balance: number }
export interface Statement { account: BankAccount; opening: number; rows: StatementRow[]; moneyIn: number; moneyOut: number; closing: number }

export function statement(a: BankAccount, from: string, to: string, accounts: BankAccount[], transactions: Transaction[], transfers: Transfer[]): Statement {
  const moves = movements(accounts, transactions, transfers);
  const opening = balanceStart(a, from, moves);
  let bal = opening;
  const rows: StatementRow[] = [];
  for (const m of moves) {
    if (m.date < from || m.date > to || !counts(a, m.date)) continue;
    const delta = deltaFor(m, a.id);
    if (!delta) continue;
    bal = r2(bal + delta);
    rows.push({ m, delta, balance: bal });
  }
  return { account: a, opening, rows, moneyIn: r2(sum(rows.filter(r => r.delta > 0).map(r => r.delta))), moneyOut: r2(sum(rows.filter(r => r.delta < 0).map(r => -r.delta))), closing: bal };
}

// ---------- voucher numbers ----------
export type VoucherPrefix = 'RV' | 'PV' | 'TV';
export const prefixFor = (kind: MoveKind): VoucherPrefix => (kind === 'in' ? 'RV' : kind === 'out' ? 'PV' : 'TV');
/** The next free number: RV-0001, RV-0002 … never reuses a number, even after a delete (it counts from the highest one seen). */
export function nextVoucher(prefix: VoucherPrefix, used: (string | undefined)[], taken: string[] = []): string {
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  [...used, ...taken].forEach(v => { const m = v && re.exec(v); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

// ---------- checking an entry before it is saved ----------
export interface EntryDraft { kind: MoveKind; date: string; amount: number; account: string; toAccount?: string; category?: string; who?: string }
export function checkEntry(d: EntryDraft, accounts: BankAccount[], todayIso: string): string | null {
  const ids = new Set(trackedAccounts(accounts).map(a => a.id));
  if (!d.date) return 'Choose the date.';
  if (d.date > todayIso) return 'The date cannot be in the future.';
  if (!(Number(d.amount) > 0)) return 'Enter an amount greater than zero.';
  // Before any account is switched on, plain money in / money out can still be saved without one.
  const legacy = ids.size === 0 && d.kind !== 'move';
  if (!legacy && (!d.account || !ids.has(d.account))) return d.kind === 'in' ? 'Choose the account the money went into.' : d.kind === 'out' ? 'Choose the account the money was paid from.' : 'Choose the account the money leaves.';
  if (d.kind === 'move') {
    if (!d.toAccount || !ids.has(d.toAccount)) return 'Choose the account the money goes into.';
    if (d.toAccount === d.account) return 'Pick two different accounts.';
  } else if (!(d.category || '').trim()) return d.kind === 'in' ? 'Choose what the money is for.' : 'Choose a category.';
  return null;
}

// ---------- switching the Daily Book on ----------
export interface AccountDraft { id?: string; bankName: string; accountTitle: string; accountNumber: string; kind: AccountKind; code: string; opening: number }

/** The accounts to offer on first use: the ones already entered, plus any standard account that is missing. */
export function setupSuggestion(existing: BankAccount[]): AccountDraft[] {
  const drafts: AccountDraft[] = [];
  const taken = [...existing];
  existing.forEach(a => {
    const kind = kindOf(a);
    const code = a.code || nextCode(taken, kind);
    drafts.push({ id: a.id, bankName: a.bankName, accountTitle: a.accountTitle, accountNumber: a.accountNumber, kind, code, opening: isTracked(a) ? a.opening! : a.balance || 0 });
    taken.push({ ...a, code });
  });
  const has = (k: AccountKind) => drafts.some(d => d.kind === k);
  const add = (kind: AccountKind, bankName: string, accountTitle: string) => {
    const code = nextCode(taken, kind);
    drafts.push({ bankName, accountTitle, accountNumber: '—', kind, code, opening: 0 });
    taken.push({ id: 'x', bankName, accountTitle, accountNumber: '—', balance: 0, code });
  };
  if (!has('cash')) add('cash', 'Cash in hand', 'Office cash');
  if (!has('savings')) add('savings', 'Savings / reserve', 'Money set aside');
  return drafts.sort((a, b) => parseInt(a.code, 10) - parseInt(b.code, 10));
}

/** How many entries on or after `from` have no account chosen. */
export function unassignedCount(accounts: BankAccount[], transactions: Transaction[]): number {
  if (!trackedAccounts(accounts).length) return 0;
  const from = booksStart(accounts);
  // an entry the "where client money goes" rule has placed does not count — the rule already chose its account
  return movements(accounts, transactions, []).filter(m => m.src === 'tx' && !m.assigned && m.date >= from).length;
}

export { shiftDay };

/**
 * Numbers for entries that have none yet (a client payment taken on a case, a salary, an ad payment…).
 * They are numbered in date order, continuing after the highest number already used, so a number is never repeated.
 * Only entries on or after `from` (the day the books start) are numbered. Returns id → voucher.
 */
export function numberUnnumbered(transactions: Transaction[], from: string): Map<string, string> {
  const todo = transactions.map((t, i) => ({ t, i })).filter(x => !x.t.voucher && x.t.date >= from).sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i);
  const out = new Map<string, string>();
  if (!todo.length) return out;
  const used = transactions.map(t => t.voucher);
  const next = { RV: nextVoucher('RV', used), PV: nextVoucher('PV', used) };
  const bump = (v: string) => `${v.slice(0, 3)}${String(parseInt(v.slice(3), 10) + 1).padStart(4, '0')}`;
  todo.forEach(({ t }) => {
    const p: 'RV' | 'PV' = t.type === 'Income' ? 'RV' : 'PV';
    out.set(t.id, next[p]);
    next[p] = bump(next[p]);
  });
  return out;
}

/** The day the books start: the earliest opening date of any switched-on account. */
export function booksStart(accounts: BankAccount[]): string {
  return trackedAccounts(accounts).map(a => a.openingDate || '').filter(Boolean).sort()[0] || '';
}

/** Where a system entry comes from, in plain words. */
export function sourceOf(t: Pick<Transaction, 'category' | 'note' | 'campaignId' | 'adSpendId' | 'caseId' | 'id'> & { loanId?: string; personalId?: string }): string {
  if (t.loanId) return 'Loan';
  if (t.personalId) return 'Personal';
  if (t.campaignId || t.adSpendId) return 'Ads';
  if (['Case payment', 'Appointment fee', 'Consultation fee'].includes(t.category)) return 'Client payment';
  if (t.category === 'Embassy fees' && (t.caseId || /^tx_ol_/.test(t.id))) return 'Case fee';
  if (/^Payroll /.test(t.note || '')) return 'Payroll';
  if (t.caseId) return 'Case';
  return 'Portal';
}
