import type { BankAccount, PersonalExpense, Transaction } from './types';
import { addPersonal } from './personal';
import { nextVoucher, r2, trackedAccounts } from './dailybook';
import { PERSONAL_CATEGORY } from './finance';
import { genId } from './constants';

// ---------------------------------------------------------------------------
// Paste from WhatsApp. The daily expenses are posted in a WhatsApp group; instead of typing each one again,
// the day's messages are pasted here. Every line with an amount becomes an entry to check — what it was
// for, whether it is a business cost or a household one — and all of them are saved in one go.
// Nothing is saved until the person presses Save.
// ---------------------------------------------------------------------------

export interface ParsedLine {
  id: string;
  raw: string;            // the line as pasted (without the time stamp / sender)
  date: string;           // YYYY-MM-DD
  text: string;           // what it was for, cleaned
  amount: number;
  category: string;       // expense category
  personal: boolean;      // household / personal — goes to Personal expenses, never to business costs
  sender: string;
  sure: boolean;          // false = the category is a guess (“Other”)
  dup: boolean;           // an expense of the same amount on the same day is already in the books
  skip?: string;          // why the line is not an expense (money in, total line…)
}

const INVISIBLE = /[‎‏‪-‮⁦-⁩﻿]/g;
const SPACES = /[   ]/g;

// ---- what a line is for ---------------------------------------------------
// Order matters: the first group that matches wins. Words are matched as whole words, in English and Roman Urdu.
const HOUSEHOLD = ['ghar', 'ghr', 'house', 'household', 'home', 'ration', 'grocery', 'sabzi', 'sabji', 'doodh', 'milk', 'bachon', 'bachay', 'bache', 'bacho', 'baccho', 'school', 'tuition', 'kapray', 'kapre', 'dawai', 'dawa', 'medicine', 'doctor', 'hospital', 'mummy', 'ammi', 'abbu', 'abu', 'wife', 'biwi', 'shadi', 'shaadi', 'mehman', 'family', 'personal', 'gift'];
const RULES: { cat: string; words: string[] }[] = [
  { cat: 'Salary', words: ['salary', 'salaries', 'tankhwa', 'tankhah', 'tankha', 'wages'] },
  { cat: 'Bonus', words: ['bonus', 'incentive', 'eidi'] },
  { cat: 'Staff advance', words: ['advance', 'advnce'] },
  { cat: 'Referral commission', words: ['referral', 'referal', 'reference', 'agent'] },
  { cat: 'Commission', words: ['commission', 'comission'] },
  { cat: 'Embassy fees', words: ['embassy', 'vfs', 'tls', 'bls', 'biometric', 'appointment', 'appt', 'apointment'] },
  { cat: 'Marketing', words: ['ads', 'ad', 'meta', 'facebook', 'fb', 'google ads', 'boost', 'marketing', 'campaign', 'promo', 'banner', 'poster', 'flex', 'shoot', 'shooting', 'reel'] },
  { cat: 'Internet & phone', words: ['internet', 'wifi', 'wi-fi', 'ptcl', 'stormfiber', 'nayatel', 'load', 'recharge', 'package', 'sim', 'phone', 'mobile'] },
  { cat: 'Generator fuel & gas', words: ['generator', 'genrator', 'diesel', 'cylinder', 'gas', 'lpg'] },
  { cat: 'Transport & fuel', words: ['petrol', 'fuel', 'rickshaw', 'rikshaw', 'careem', 'uber', 'bykea', 'indrive', 'taxi', 'fare', 'bus', 'transport', 'parking', 'toll'] },
  { cat: 'Utilities', words: ['bijli', 'bijly', 'electricity', 'electric', 'wapda', 'iesco', 'lesco', 'kelectric', 'water', 'pani', 'sui'] },
  { cat: 'Office rent', words: ['rent', 'kiraya', 'kirayah', 'kiraye'] },
  { cat: 'Tea & refreshments', words: ['chai', 'tea', 'coffee', 'biscuit', 'biscuits', 'refreshment', 'refreshments', 'juice', 'cold drink', 'samosa', 'snacks'] },
  { cat: 'Mess & meals', words: ['lunch', 'dinner', 'khana', 'meal', 'meals', 'mess', 'biryani', 'nashta', 'breakfast', 'food', 'pizza', 'burger'] },
  { cat: 'Courier & postage', words: ['courier', 'tcs', 'leopard', 'postex', 'dhl', 'fedex', 'postage', 'parcel', 'ups'] },
  { cat: 'Stationery & printing', words: ['print', 'printing', 'printout', 'stationery', 'paper', 'photocopy', 'copies', 'copy', 'file', 'files', 'pen', 'register', 'ink', 'toner', 'stamp'] },
  { cat: 'Repairs & maintenance', words: ['repair', 'repairs', 'maintenance', 'plumber', 'electrician', 'mistri', 'mistry', 'service', 'ac'] },
  { cat: 'Cleaning', words: ['cleaning', 'safai', 'jharu', 'sweeper', 'mop', 'phenyl'] },
  { cat: 'Subscriptions & software', words: ['subscription', 'software', 'canva', 'chatgpt', 'zoom', 'domain', 'hosting', 'workspace', 'microsoft', 'license', 'licence', 'app', 'render', 'capcut'] },
  { cat: 'Bank charges', words: ['bank charges', 'charges', 'charge', 'sms charges', 'deduction'] },
  { cat: 'Taxes & government fees', words: ['tax', 'fbr', 'ntn', 'challan', 'sbp', 'secp', 'revenue'] },
];
const IN_WORDS = ['received', 'recieved', 'receive', 'mila', 'mili', 'aaya', 'aya', 'jama', 'deposit', 'credited', 'credit', 'income', 'payment received', 'paid by client'];
const SKIP_START = /^(total|kul|balance|remaining|baqi|baki|grand total|sum|subtotal|opening|closing|cash in hand|cash in)\b/i;
const SYSTEM_LINE = /(end-to-end encrypted|messages and calls|<media omitted>|media omitted|image omitted|video omitted|sticker omitted|joined using|created group|added you|changed the (group|subject)|deleted this message|this message was deleted|you were added|left$|security code changed|missed (voice|video) call)/i;

const hasWord = (text: string, w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text);
const anyWord = (text: string, ws: string[]) => ws.some(w => hasWord(text, w));

export function guessCategory(text: string): { category: string; personal: boolean; sure: boolean } {
  const t = text.toLowerCase();
  if (anyWord(t, HOUSEHOLD)) return { category: PERSONAL_CATEGORY, personal: true, sure: true };
  for (const r of RULES) if (anyWord(t, r.words)) return { category: r.cat, personal: false, sure: true };
  return { category: 'Other', personal: false, sure: false };
}

// ---- reading a line -------------------------------------------------------
const HEAD = /^\[?\s*(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})\s*,?\s*(\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:[ap]\.?\s?m\.?)?)?\s*\]?\s*(?:[-–—]\s*)?(.*)$/i;

function isoOf(a: number, b: number, c: number, dayFirst: boolean, todayStr: string): string {
  const ymd = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');
  const fix = (y: number) => (y < 100 ? 2000 + y : y);
  if (a > 31) return ymd(a, b, c);                    // 2026-11-30
  const y = fix(c);
  const first = dayFirst ? ymd(y, b, a) : ymd(y, a, b);
  const second = dayFirst ? ymd(y, a, b) : ymd(y, b, a);
  if (a > 12) return ymd(y, b, a);                    // the first number cannot be a month
  if (b > 12) return ymd(y, a, b);                    // the second cannot be a month
  if (first && first <= todayStr) return first;
  return second && second <= todayStr ? second : first;
}

/** The amount in a line: the last number that is not a time, a date or a phone number. `k` = thousand, `lac` = 100,000. */
export function findAmount(line: string): { amount: number; start: number; end: number } | null {
  const cleaned = line
    .replace(/\d{1,2}:\d{2}(:\d{2})?\s*([ap]\.?m\.?)?/gi, m => ' '.repeat(m.length))
    .replace(/\b\d{1,4}[/\-.]\d{1,2}[/\-.]\d{1,4}\b/g, m => ' '.repeat(m.length))
    .replace(/(\+?\d{1,3}[\s-]?)?\b0?3\d{2}[\s-]?\d{7}\b|\b\d{10,}\b/g, m => ' '.repeat(m.length));
  const re = /(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d+)?\s*(k\b|lac\b|lacs\b|lakh\b|lakhs\b|hazar\b|hazaar\b)?/gi;
  let m: RegExpExecArray | null, last: RegExpExecArray | null = null;
  while ((m = re.exec(cleaned))) {
    const v = Number(m[1].replace(/,/g, '') + (m[2] || ''));
    if (v > 0) last = m;
  }
  if (!last) return null;
  let v = Number(last[1].replace(/,/g, '') + (last[2] || ''));
  const mult = (last[3] || '').toLowerCase();
  if (mult === 'k' || mult.startsWith('hazar')) v *= 1000;
  else if (mult.startsWith('lac') || mult.startsWith('lakh')) v *= 100000;
  return { amount: r2(v), start: last.index, end: last.index + last[0].length };
}

const tidy = (s: string) => s.replace(/\b(rs\.?|pkr|rupees?|rupay|only)(?=\W|$)/gi, ' ').replace(/\/-/g, ' ').replace(/=/g, ' ').replace(/[:=\-–—|,]+\s*$/g, '').replace(/^[\s:=\-–—|,.•*]+/g, '').replace(/\s{2,}/g, ' ').trim();
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Which way round the dates in a pasted chat are, read from the chat itself (a 30 can only be a day). `null` = cannot tell. */
export function detectDayFirst(input: string): boolean | null {
  let yes = 0, no = 0;
  for (const line of input.replace(INVISIBLE, '').replace(SPACES, ' ').split(/\r?\n/)) {
    const h = HEAD.exec(line.trim());
    if (!h || Number(h[1]) > 31) continue;
    const a = Number(h[1]), b = Number(h[2]);
    if (a > 12 && b <= 12) yes++;
    else if (b > 12 && a <= 12) no++;
  }
  return yes === no ? null : yes > no;
}

export interface ParseOptions { defaultDate: string; todayStr: string; dayFirst?: boolean; existing?: Pick<Transaction, 'date' | 'amount' | 'type'>[] }

export function parseChat(input: string, o: ParseOptions): ParsedLine[] {
  const out: ParsedLine[] = [];
  let date = o.defaultDate, sender = '';
  const dayFirst = o.dayFirst ?? detectDayFirst(input) ?? true;
  const seen = new Map<string, number>();
  const lines = input.replace(INVISIBLE, '').replace(SPACES, ' ').split(/\r?\n/);
  lines.forEach((rawLine, idx) => {
    let line = rawLine.trim();
    if (!line) return;
    const h = HEAD.exec(line);
    if (h) {
      const iso = isoOf(Number(h[1]), Number(h[2]), Number(h[3]), dayFirst, o.todayStr);
      if (iso) {
        date = iso;
        let body = (h[5] || '').trim();
        const s = /^([^:]{1,40}):\s*(.*)$/.exec(body);           // "Ali: chai 500"
        if (s && !/\d{3,}/.test(s[1])) { sender = s[1].trim(); body = s[2]; }
        else if (!s) sender = '';
        line = body.trim();
      }
    }
    if (!line || SYSTEM_LINE.test(line)) return;
    const found = findAmount(line);
    if (!found) return;                                          // not an expense line — no amount
    const text = tidy((line.slice(0, found.start) + ' ' + line.slice(found.end)).replace(/\s{2,}/g, ' '));
    if (!text) return;
    const base: ParsedLine = { id: `pl_${idx}`, raw: line, date, text: cap(text), amount: found.amount, category: 'Other', personal: false, sender, sure: false, dup: false };
    if (SKIP_START.test(text)) { out.push({ ...base, skip: 'This looks like a total — not added' }); return; }
    if (anyWord(text.toLowerCase(), IN_WORDS)) { out.push({ ...base, skip: 'This looks like money coming in — record it on the client’s file or in Money in' }); return; }
    if (date > o.todayStr) { out.push({ ...base, skip: 'The date is in the future — check the date format' }); return; }
    const g = guessCategory(text);
    const key = `${date}|${found.amount}`;
    const already = (o.existing || []).filter(t => t.type === 'Expense' && t.date === date && Math.round(t.amount) === Math.round(found.amount)).length;
    const n = seen.get(key) || 0; seen.set(key, n + 1);
    out.push({ ...base, ...g, dup: already > n });
  });
  return out;
}

// ---- saving ---------------------------------------------------------------
export interface SaveState { transactions: Transaction[]; personalExpenses: PersonalExpense[] }
export interface SaveOptions { account: string; accounts: BankAccount[]; person: string; todayStr: string; makeId?: (p: string) => string }
export interface SaveResult extends SaveState { business: number; personal: number; businessTotal: number; personalTotal: number }

/** Writes the chosen lines: business costs as expenses (numbered PV-…), household ones as personal withdrawals. */
export function saveParsed(s: SaveState, lines: ParsedLine[], o: SaveOptions): SaveResult {
  const makeId = o.makeId || genId;
  let transactions = [...s.transactions], personalExpenses = [...s.personalExpenses];
  const r: SaveResult = { transactions, personalExpenses, business: 0, personal: 0, businessTotal: 0, personalTotal: 0 };
  const hasAccounts = trackedAccounts(o.accounts).length > 0;
  for (const l of lines) {
    if (l.skip || !(l.amount > 0) || l.date > o.todayStr) continue;
    const note = `${l.text}${l.sender ? ` · ${l.sender}` : ''} (WhatsApp)`;
    if (l.personal) {
      const next = addPersonal({ personalExpenses, transactions }, { date: l.date, person: o.person || 'Head Manager', amount: l.amount, category: 'Family expense', note: l.text, account: hasAccounts ? o.account : undefined }, makeId);
      personalExpenses = next.personalExpenses; transactions = next.transactions;
      r.personal++; r.personalTotal += l.amount;
    } else {
      transactions = [...transactions, {
        id: makeId('tx'), date: l.date, type: 'Expense', category: l.category || 'Other', party: '', amount: l.amount, note,
        ...(o.account ? { account: o.account } : {}), voucher: nextVoucher('PV', transactions.map(t => t.voucher)),
      }];
      r.business++; r.businessTotal += l.amount;
    }
  }
  return { ...r, transactions, personalExpenses, businessTotal: r2(r.businessTotal), personalTotal: r2(r.personalTotal) };
}
