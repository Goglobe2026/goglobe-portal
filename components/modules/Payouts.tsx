'use client';
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, today } from '@/lib/constants';
import { monthLabel, monthEnd, shiftMonth, PERSONAL_CATEGORY, isFinancing } from '@/lib/finance';
import { outlayTxId, OUTLAY_CATEGORY } from '@/lib/caseBook';
import { upcomingPayouts, expectedCollections, type PayoutItem } from '@/lib/payouts';
import { balanceEnd, booksStart, accountLabel, checkEntry, isSystemEntry, kindOf, KIND_LABEL, movements, nextVoucher, sourceOf, trackedAccounts, type Movement } from '@/lib/dailybook';
import { billLeft, payBill, type PayInput } from '@/lib/bills';
import type { Bill, Case, Transaction } from '@/lib/types';
import type { Chunk } from '@/lib/paymentPlan';
import { feeOptions, owedBy, receivePayment, suggestedAccount, type FeeTarget } from '@/lib/receive';
import { feeFacts, payNewFee } from '@/lib/outlayPay';
import { useToast } from '@/components/ui/Toast';
import { Modal } from '@/components/ui/Primitives';
import { BillsCard } from './BillsCard';
import { PayDialog, type PayRequest } from './PayDialog';
import { ClientFeeModal } from './ClientFeeModal';
import { EntryModal } from './DailyBookForms';
import { ChatPasteModal } from './ChatPasteModal';

// MONEY — the one page for the money of the business, laid out like a simple accounts app:
//   • the month (this one, last one, or any other) with what came in, what went out and what is left
//   • on the LEFT everything coming IN: what was received this month, and the clients who still owe us (a Received button on each)
//   • on the RIGHT everything going OUT: what was paid this month, and what is still to pay (a Pay button on each)
// Nothing is folded away. Anything can be entered once, for any month, and every other screen follows.

const NAVY = 'var(--accent-ink)';
const GREEN = '#0B6E4F';
const RED = '#B5433A';
const AMBER = '#8a5a12';

const tile = (label: string, value: string, sub?: string, color?: string, testid?: string) => (
  <div key={label} data-testid={testid} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '11px 14px', background: '#fff', minWidth: 0 }}>
    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
    <div style={{ fontSize: 21, fontWeight: 700, color: color || NAVY, margin: '3px 0 1px', whiteSpace: 'nowrap' }}>{value}</div>
    {sub && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.35 }}>{sub}</div>}
  </div>
);
const card: CSSProperties = { border: '1px solid var(--line)', borderRadius: 14, background: '#fff', padding: 16, marginTop: 18 };
const h2: CSSProperties = { fontSize: 16, fontWeight: 700, color: NAVY, margin: 0 };
const short = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—');

// ---- where the money is: every account, and whether its balance can be trusted ------------------------------------
function AccountsStrip({ go }: { go: (tab: string) => void }) {
  const { bankAccounts, transactions, setTransactions, transfers, personalExpenses } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const moves = useMemo(() => movements(bankAccounts, transactions, transfers), [bankAccounts, transactions, transfers]);
  const from = booksStart(bankAccounts);
  const loose = useMemo(() => moves.filter(m => m.src === 'tx' && !m.assigned && m.date >= from), [moves, from]);
  const before = useMemo(() => (from ? transactions.filter(t => t.date < from) : []), [transactions, from]);
  const [target, setTarget] = useState('');
  const total = tracked.reduce((s, a) => s + balanceEnd(a, todayStr, moves), 0);
  const thisM = todayStr.slice(0, 7);
  const homeNow = personalExpenses.filter(p => p.date.slice(0, 7) === thisM).reduce((s, p) => s + p.amount, 0);
  const homePrev = personalExpenses.filter(p => p.date.slice(0, 7) === shiftMonth(thisM, -1)).reduce((s, p) => s + p.amount, 0);

  function assign() {
    const acc = target || tracked[0]?.id;
    if (!acc) { toast('Choose the account first'); return; }
    const ids = new Set(loose.map(m => m.id));
    setTransactions(prev => prev.map(t => ids.has(t.id) ? { ...t, account: acc } : t));
    toast(`${ids.size} entr${ids.size === 1 ? 'y' : 'ies'} put into ${accountLabel(bankAccounts.find(a => a.id === acc)!)}`);
  }

  if (!tracked.length) {
    return (
      <div style={{ ...card, marginTop: 0, background: '#FFF9EC', borderColor: '#F0DDB0' }} data-testid="accounts-off">
        <div style={h2}>Where is our money?</div>
        <div style={{ fontSize: 13.5, margin: '6px 0 10px' }}>The accounts are not switched on yet, so the portal cannot say how much is in the bank or in cash. Tell it once what each account holds <b>today</b> and it keeps the balances right from then on.</div>
        <button className="btn btn-primary" onClick={() => go('accounts')} data-testid="accounts-setup">Switch the accounts on →</button>
      </div>
    );
  }
  return (
    <div style={{ ...card, marginTop: 0 }} data-testid="accounts-strip">
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
        <div style={h2}>Where is our money?</div>
        <button className="btn btn-sm btn-ghost" onClick={() => go('accounts')}>Daily Book →</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, margin: '12px 0 6px' }}>
        {tracked.map(a => {
          const bal = balanceEnd(a, todayStr, moves);
          return <div key={a.id} data-testid="acct-tile" data-account={a.id}>{tile(accountLabel(a), money(bal), KIND_LABEL[kindOf(a)], bal < 0 ? RED : NAVY)}</div>;
        })}
        <div data-testid="acct-total">{tile('All accounts', money(total), 'what we hold today', total < 0 ? RED : GREEN)}</div>
        <div data-testid="home-tile">{tile('Household taken out', money(homeNow), `this month · last month ${money(homePrev)}`, homeNow > 0 ? AMBER : GREEN)}</div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.55 }} data-testid="books-note">
        Each balance = what the account held on <b>{from ? fmtDate(from) : 'its opening date'}</b> plus every entry after that day.
        {before.length > 0 && <> {before.length} older entr{before.length === 1 ? 'y is' : 'ies are'} dated before that day, so {before.length === 1 ? 'it is' : 'they are'} <b>not</b> in these balances (they are still in the Monthly Report and on the client files).</>}
      </div>
      {loose.length > 0 && (
        <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#FFF4D6', fontSize: 13 }} data-testid="loose-box">
          <b data-testid="loose-count">{loose.length}</b> entr{loose.length === 1 ? 'y has' : 'ies have'} no account chosen, so {loose.length === 1 ? 'it was' : 'they were'} counted in <b>{tracked.find(a => a.id === loose[0].account)?.bankName || 'the default account'}</b>
          {' '}(<b>{money(loose.reduce((s, m) => s + (m.kind === 'in' ? m.amount : -m.amount), 0))}</b> net). If that is not right, put them in the account they really went through:
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <select value={target || tracked[0].id} onChange={e => setTarget(e.target.value)} data-testid="loose-account" style={{ maxWidth: 240 }}>
              {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
            </select>
            <button className="btn btn-sm btn-primary" onClick={assign} data-testid="loose-assign">Put all {loose.length} in this account</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- one line of the month: an entry that came in or went out ------------------------------------------------------
function EntryLine({ t, mv, acctName, onEdit, onRemove, sure }: { t: Transaction; mv: Movement; acctName: string; onEdit: () => void; onRemove: () => void; sure: boolean }) {
  const isIn = t.type === 'Income';
  const system = mv.system;
  return (
    <div data-testid="mp-row" data-kind={isIn ? 'in' : 'out'} data-id={t.id} style={{ display: 'grid', gridTemplateColumns: '54px minmax(0,1fr) auto', gap: 10, alignItems: 'center', padding: '9px 12px', borderBottom: '1px solid #E3E8EF' }}>
      <span style={{ fontSize: 12.5, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{short(t.date)}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.party || t.category}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t.party ? `${t.category}` : ''}{t.note ? `${t.party ? ' · ' : ''}${t.note}` : ''}{acctName ? ` · ${acctName}` : ''}
          {isFinancing(t) && <span data-testid="mp-financing-tag" style={{ color: AMBER }}>{` · ${t.category === PERSONAL_CATEGORY ? 'personal — not a business cost' : isIn ? 'not income' : 'not a cost'}`}</span>}
        </span>
      </span>
      <span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
        <b style={{ fontSize: 14, color: isIn ? GREEN : RED }}>{isIn ? '+' : '−'}{money(t.amount)}</b>
        <span className="no-print" style={{ display: 'block' }}>
          {!system
            ? (<>
                <button type="button" className="btn btn-sm btn-ghost" onClick={onEdit} data-testid="mp-edit" style={{ padding: '0 6px' }}>Edit</button>
                <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={onRemove} data-testid="mp-remove" style={{ padding: '0 6px' }}>{sure ? 'Sure? Remove' : 'Remove'}</button>
              </>)
            : <span style={{ fontSize: 11, color: 'var(--faint)' }} title="Made on another screen — change it where it was made">{sourceOf({ id: t.id, category: t.category, note: t.note, caseId: t.caseId, campaignId: t.campaignId, adSpendId: t.adSpendId, loanId: t.loanId, personalId: t.personalId })}</span>}
        </span>
      </span>
    </div>
  );
}

const PAY_LABEL: Record<string, string> = { Bill: 'Pay', 'Referral commission': 'Pay', 'Embassy / appointment fee': 'Paid today' };
const LIMIT = 40;

export function Payouts() {
  const { cases, setCases, team, payRuns, appointments, transactions, setTransactions, transfers, bankAccounts, bills, setBills, referralAgents, monthlyClosings, logActivity } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const thisMonth = todayStr.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, -1);
  const [month, setMonth] = useState(thisMonth);
  const [pay, setPay] = useState<{ req: PayRequest; apply: (p: PayInput) => string | null } | null>(null);
  const [feeOpen, setFeeOpen] = useState(false);
  const [entry, setEntry] = useState<null | { kind: 'in' | 'out'; edit?: Movement; cat?: string }>(null);
  const [paste, setPaste] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const [findIn, setFindIn] = useState('');
  const [allIn, setAllIn] = useState(false);
  const [allOut, setAllOut] = useState(false);
  const out = useMemo(() => upcomingPayouts({ cases, team, payRuns, bills, referralAgents }, todayStr, 3), [cases, team, payRuns, bills, referralAgents, todayStr]);
  const inn = useMemo(() => expectedCollections(cases, appointments, todayStr, 3), [cases, appointments, todayStr]);
  const live = useRef({ bills, transactions, cases, bankAccounts });
  live.current = { bills, transactions, cases, bankAccounts };
  const go = (tab: string) => window.dispatchEvent(new CustomEvent('goto-tab', { detail: tab }));

  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const moves = useMemo(() => movements(bankAccounts, transactions, transfers), [bankAccounts, transactions, transfers]);
  const moveOf = useMemo(() => new Map(moves.filter(m => m.src === 'tx').map(m => [m.id, m])), [moves]);
  const from = booksStart(bankAccounts);

  // ---- the month: what came in and what went out, newest first --------------------------------------------------
  const inList = useMemo(() => transactions.filter(t => t.type === 'Income' && t.date.slice(0, 7) === month).slice().sort((a, b) => b.date.localeCompare(a.date)), [transactions, month]);
  const outList = useMemo(() => transactions.filter(t => t.type === 'Expense' && t.date.slice(0, 7) === month).slice().sort((a, b) => b.date.localeCompare(a.date)), [transactions, month]);
  const totalIn = inList.reduce((s, t) => s + t.amount, 0);
  const totalOut = outList.reduce((s, t) => s + t.amount, 0);
  const left = totalIn - totalOut;
  const finIn = inList.filter(isFinancing).reduce((s, t) => s + t.amount, 0);
  const finOut = outList.filter(isFinancing).reduce((s, t) => s + t.amount, 0);
  const hold = tracked.reduce((s, a) => s + balanceEnd(a, todayStr, moves), 0);
  const entryDay = month === thisMonth ? todayStr : monthEnd(month);   // a new entry for another month starts on that month's last day
  const mvFor = (t: Transaction): Movement => moveOf.get(t.id) || {
    key: `tx:${t.id}`, id: t.id, src: 'tx', kind: t.type === 'Income' ? 'in' : 'out', date: t.date, account: t.account || '', amount: t.amount, voucher: t.voucher || '', who: t.party || '', category: t.category || '', note: t.note || '',
    caseId: t.caseId, assigned: !!t.account, system: isSystemEntry(t), order: 0,
  };
  const acctName = (t: Transaction) => (tracked.length ? bankAccounts.find(a => a.id === mvFor(t).account)?.bankName || '' : '');
  function removeEntry(t: Transaction) {
    if (sure !== t.id) { setSure(t.id); return; }
    setSure(null); setTransactions(prev => prev.filter(x => x.id !== t.id)); toast('Entry removed');
  }

  // ---- finishing the month --------------------------------------------------------------------------------------
  const run = payRuns.find(p => p.month === month);
  const closed = monthlyClosings.some(c => c.month === month);
  const lastOpen = lastMonth !== month && !monthlyClosings.some(c => c.month === lastMonth) && (transactions.some(t => t.date.slice(0, 7) === lastMonth) || payRuns.some(p => p.month === lastMonth));
  const steps: { id: string; done: boolean; title: string; note: string; btn?: string; run?: () => void }[] = [
    { id: 'accounts', done: tracked.length > 0, title: 'Say what each account holds', note: tracked.length ? `${tracked.length} account${tracked.length === 1 ? ' is' : 's are'} switched on.` : 'Once: the real balance of the bank, the cash drawer and the wallets. After that every balance is worked out by itself.', btn: tracked.length ? undefined : 'Set the balances', run: () => go('accounts') },
    { id: 'in', done: inList.length > 0, title: 'Money in', note: inList.length ? `${inList.length} entr${inList.length === 1 ? 'y' : 'ies'} · ${money(totalIn)}. A client paid? Press Received next to the client on the left.` : 'Nothing written for this month yet. A client paid? Press Received next to the client on the left. Other money: + Money in.', btn: '+ Money in', run: () => setEntry({ kind: 'in' }) },
    { id: 'out', done: outList.length > 0, title: 'Expenses', note: outList.length ? `${outList.length} entr${outList.length === 1 ? 'y' : 'ies'} · ${money(totalOut)}.` : 'Nothing written for this month yet. Paste the WhatsApp group messages — or type each one with + Money out.', btn: 'Paste from WhatsApp', run: () => setPaste(true) },
    { id: 'pay', done: !!run && run.status !== 'Draft', title: 'Salaries', note: !run ? `No pay run for ${monthLabel(month)} yet — make it, check it and approve it. It is counted as that month’s cost and shows on the right as still to pay until it is paid.` : run.status === 'Draft' ? 'The pay run is made but not approved yet.' : run.status === 'Approved' ? 'Approved — it shows on the right until you pay it.' : `Paid${run.paidDate ? ` on ${fmtDate(run.paidDate)}` : ''}.`, btn: !run ? 'Make the pay run' : run.status === 'Draft' ? 'Open the pay run' : 'Open salaries', run: () => go('payroll') },
    { id: 'close', done: closed, title: `Close ${monthLabel(month)}`, note: closed ? 'Closed — the balances are carried forward.' : 'When the lines above are right, lock the month. The report works itself out from what you entered.', btn: closed ? undefined : 'Close the month', run: () => go('closing') },
  ];
  const doneN = steps.filter(s => s.done).length;

  // ---- the kinds of payment that can be made from here -----------------------------------------------------------
  const entryError = (p: PayInput, category: string) => checkEntry({ kind: 'out', date: p.date, amount: p.amount, account: p.account, category }, live.current.bankAccounts, todayStr);

  function payBillNow(b: Bill) {
    setPay({
      req: { title: `Pay — ${b.title}`, facts: [['To', b.payee || b.title], ['Written as', b.category], ['Due date', fmtDate(b.dueDate)]], amount: billLeft(b), account: b.account, allowPartial: true },
      apply: p => {
        const err = entryError(p, b.category); if (err) return err;
        const r = payBill({ bills: live.current.bills, transactions: live.current.transactions }, b.id, p, todayStr);
        if ('error' in r) return r.error;
        setBills(() => r.bills); setTransactions(() => r.transactions);
        logActivity(`Bill paid — ${b.title}, ${money(r.tx.amount)}`);
        toast(r.closed ? (r.bills.find(x => x.id === b.id)?.active ? `Paid — next due ${fmtDate(r.bills.find(x => x.id === b.id)!.dueDate)}` : 'Paid — bill finished') : 'Part payment saved — the rest is still due');
        return null;
      },
    });
  }

  function payReferral(it: PayoutItem) {
    const c = live.current.cases.find(x => x.id === it.caseId); if (!c) return;
    setPay({
      req: { title: 'Pay referral commission', facts: [['To', it.who], ['For', it.detail]], amount: it.amount, allowPartial: true, confirmLabel: 'Paid — save it' },
      apply: p => {
        const err = entryError(p, 'Referral commission'); if (err) return err;
        const tx: Transaction = { id: `tx_ref_${c.id}_${Date.now().toString(36)}`, date: p.date, type: 'Expense', category: 'Referral commission', party: it.who, amount: Math.round(p.amount), note: `Commission on ${c.name}'s case${p.note?.trim() ? ` — ${p.note.trim()}` : ''}`, caseId: c.id, ...(p.account ? { account: p.account } : {}), voucher: nextVoucher('PV', live.current.transactions.map(t => t.voucher)) };
        setTransactions(prev => [...prev, tx]);
        setCases(prev => prev.map(x => x.id === c.id ? { ...x, referralCommissionPaid: (x.referralCommissionPaid || 0) + Math.round(p.amount) } : x));
        logActivity(`Referral commission paid — ${it.who}, ${money(tx.amount)} (${c.name})`);
        toast('Commission paid');
        return null;
      },
    });
  }

  function payOutlay(it: Pick<PayoutItem, 'caseId' | 'outlayId' | 'amount'>) {
    const c = live.current.cases.find(x => x.id === it.caseId); const o = c?.outlays?.find(x => x.id === it.outlayId);
    if (!c || !o) return;
    setPay({
      req: { title: 'Embassy / appointment fee paid', facts: [['Client', c.name], ['For', o.label], ['Planned date', o.date ? fmtDate(o.date) : 'not set']], amount: it.amount, confirmLabel: 'Paid — save it' },
      apply: p => {
        const cat = o.category || OUTLAY_CATEGORY;
        const err = entryError(p, cat); if (err) return err;
        const id = outlayTxId(o);
        if (live.current.transactions.some(t => t.id === id)) return 'This payment is already in the books.';
        const tx: Transaction = { id, date: p.date, type: 'Expense', category: cat, party: c.name, amount: Math.round(p.amount), note: `${o.label} — ${c.queryNo || c.referenceCode}${p.note?.trim() ? ` — ${p.note.trim()}` : ''}`, caseId: c.id, ...(p.account ? { account: p.account } : {}), voucher: nextVoucher('PV', live.current.transactions.map(t => t.voucher)) };
        setTransactions(prev => [...prev, tx]);
        setCases(prev => prev.map(x => x.id === c.id ? { ...x, outlays: (x.outlays || []).map(oo => oo.id === o.id ? { ...oo, posted: true, txId: id, date: p.date, amount: Math.round(p.amount) } : oo) } : x));
        logActivity(`Embassy / appointment fee paid — ${c.name}, ${money(tx.amount)}`);
        toast('Payment written in the Daily Book');
        return null;
      },
    });
  }

  // A fee nobody planned on the client file: the payout and the Daily Book entry are made together.
  function payNewFeeNow(c: Case, fee: { label: string; category: string }, amount: number) {
    setFeeOpen(false);
    setPay({
      req: { title: `Fee paid for ${c.name}`, facts: feeFacts(c, fee.label), amount, confirmLabel: 'Paid — save it' },
      apply: p => {
        const r = payNewFee({ cases: live.current.cases, transactions: live.current.transactions, bankAccounts: live.current.bankAccounts }, c.id, fee, p, todayStr);
        if ('error' in r) return r.error;
        setCases(prev => prev.map(x => (x.id === c.id ? { ...x, outlays: [...(x.outlays || []), r.outlay] } : x)));
        setTransactions(prev => [...prev, r.tx]);
        logActivity(`Embassy / appointment fee paid — ${c.name}, ${money(r.tx.amount)} (${fee.label})`);
        toast('Payment written in the Daily Book and on the client file');
        return null;
      },
    });
  }

  // A client has paid: the same entry the client file writes, made here where the list of dues is.
  function receive(ch: Chunk & { name: string }) {
    const c = live.current.cases.find(x => x.id === ch.caseId); if (!c) return;
    const opts = feeOptions(c);
    const targetOf = (p?: string) => ((p && opts.some(o => o.value === p) ? p : opts[0].value) as FeeTarget);
    setPay({
      req: {
        title: `Payment received — ${c.name}`, direction: 'in',
        facts: [['Client', c.name], ['For', ch.label], ['Owes in all', money(owedBy(c))]],
        amount: Math.min(ch.remaining, owedBy(c)),
        choice: opts.length > 1 ? { label: 'Applies to', options: opts, value: opts[0].value } : undefined,
        accountFor: (date, choice) => suggestedAccount(live.current.bankAccounts, live.current.transactions, c.id, targetOf(choice), date),
      },
      apply: p => {
        const r = receivePayment(
          { cases: live.current.cases, transactions: live.current.transactions, bankAccounts: live.current.bankAccounts },
          c.id, { target: targetOf(p.choice), date: p.date, amount: p.amount, account: p.account, note: p.note }, todayStr);
        if ('error' in r) return r.error;
        const mine = r.cases.find(x => x.id === c.id)!;
        setCases(prev => prev.map(x => (x.id === c.id ? mine : x)));
        setTransactions(prev => [...prev, r.tx]);
        logActivity(`Payment received — ${c.name}, ${money(r.tx.amount)} (${r.tx.category})`);
        toast(r.owedAfter > 0 ? `Saved — ${c.name} still owes ${money(r.owedAfter)}` : `Saved — ${c.name} has paid in full`);
        return null;
      },
    });
  }


  const startPay = (it: PayoutItem) => {
    if (it.kind === 'Bill') { const b = bills.find(x => x.id === it.billId); if (b) payBillNow(b); }
    else if (it.kind === 'Referral commission') payReferral(it);
    else if (it.kind === 'Embassy / appointment fee') payOutlay(it);
  };

  // ---- the two lists on the right and left: what is still to come in, what is still to pay ---------------------------
  const owing = useMemo(() => [...inn.overdue.chunks, ...inn.months.flatMap(m => m.chunks), ...inn.later.chunks, ...inn.undated.chunks].map(ch => ({ ch, c: cases.find(x => x.id === ch.caseId) })), [inn, cases]);
  const q = findIn.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const owingShown = owing.filter(({ ch, c }) => !q || ch.name.toLowerCase().includes(q) || (c?.queryNo || '').toLowerCase().includes(q) || (c?.referenceCode || '').toLowerCase().includes(q) || (qDigits.length >= 4 && (c?.phone || '').replace(/\D/g, '').includes(qDigits)));
  // Salaries are one line per pay day (“8 staff”), not one line per person — the Pay Run has the people.
  const toPay = useMemo(() => {
    const all = [...out.overdue.items, ...out.months.flatMap(m => m.items), ...out.later.items, ...out.undated.items];
    const rows: (PayoutItem & { people?: number })[] = []; const at = new Map<string, number>();
    for (const it of all) {
      if (it.kind !== 'Salary') { rows.push(it); continue; }
      const k = `${it.date}|${it.detail}`; const i = at.get(k);
      if (i === undefined) { at.set(k, rows.length); rows.push({ ...it, people: 1 }); continue; }
      const g = rows[i]; g.amount += it.amount; g.people = (g.people || 1) + 1; g.sure = g.sure && it.sure; g.who = `${g.people} staff`;
    }
    return rows;
  }, [out]);
  const owingRows = allIn || q ? owingShown : owingShown.slice(0, LIMIT);
  const toPayRows = allOut ? toPay : toPay.slice(0, LIMIT);
  const lastLabel = monthLabel(lastMonth), thisLabel = monthLabel(thisMonth);
  const seg = (on: boolean, warn?: boolean): CSSProperties => ({ padding: '8px 16px', fontWeight: 700, fontSize: 13.5, borderRadius: 10, border: `1px solid ${on ? NAVY : warn ? '#EBD9B4' : 'var(--line)'}`, background: on ? NAVY : warn ? '#FFF8EC' : '#fff', color: on ? '#fff' : warn ? AMBER : NAVY, cursor: 'pointer' });
  const colHead = (label: string, color: string, total: string, testid: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '10px 14px', borderRadius: 12, background: `color-mix(in srgb, ${color} 9%, white)`, border: `1px solid color-mix(in srgb, ${color} 28%, white)` }}>
      <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color }}>{label}</span>
      <b data-testid={testid} style={{ fontSize: 19, color }}>{total}</b>
    </div>
  );
  const sub = (title: string, note: string | null, right?: React.ReactNode, testid?: string) => (
    <div data-testid={testid} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'baseline', margin: '16px 2px 8px' }}>
      <div><span style={h2}>{title}</span>{note && <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>{note}</span>}</div>
      {right}
    </div>
  );
  const box: CSSProperties = { border: '1px solid var(--line)', borderRadius: 12, background: '#fff', overflow: 'hidden' };
  const empty = (t: string) => <div style={{ padding: '14px', fontSize: 13, color: 'var(--muted)' }}>{t}</div>;

  return (
    <div data-testid="payouts-page">
      {!tracked.length && <AccountsStrip go={go} />}

      {/* the month */}
      <div style={{ ...card, marginTop: tracked.length ? 0 : 18 }} data-testid="mp-month">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" style={seg(month === lastMonth, lastOpen && month !== lastMonth)} onClick={() => setMonth(lastMonth)} data-testid="mp-last" data-on={month === lastMonth ? '1' : '0'}>Last month · {lastLabel}{lastOpen && month !== lastMonth ? ' — not finished' : ''}</button>
          <button type="button" style={seg(month === thisMonth)} onClick={() => setMonth(thisMonth)} data-testid="mp-this" data-on={month === thisMonth ? '1' : '0'}>This month · {thisLabel}</button>
          <label style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>Another month
            <input type="month" value={month} max={thisMonth} onChange={e => e.target.value && setMonth(e.target.value > thisMonth ? thisMonth : e.target.value)} data-testid="mp-pick" style={{ width: 160 }} />
          </label>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-primary" onClick={() => setEntry({ kind: 'in' })} data-testid="mp-add-in">+ Money in</button>
          <button type="button" className="btn btn-primary" onClick={() => setEntry({ kind: 'out' })} data-testid="mp-add-out">+ Money out</button>
          <button type="button" className="btn" onClick={() => setPaste(true)} data-testid="mp-paste" title="Paste the expense messages from the WhatsApp group">📋 Paste from WhatsApp</button>
          <button type="button" className="btn" onClick={() => setEntry({ kind: 'out', cat: PERSONAL_CATEGORY })} data-testid="mp-personal" title="Money the Head Manager takes for personal use — not a business cost">Personal withdrawal</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, marginTop: 14 }}>
          {tile(`Came in — ${monthLabel(month)}`, money(totalIn), `${inList.length} entr${inList.length === 1 ? 'y' : 'ies'}`, GREEN, 'mp-tile-in')}
          {tile(`Went out — ${monthLabel(month)}`, money(totalOut), `${outList.length} entr${outList.length === 1 ? 'y' : 'ies'}`, RED, 'mp-tile-out')}
          {tile('Left', `${left < 0 ? '− ' : ''}${money(Math.abs(left))}`, 'came in minus went out', left < 0 ? RED : GREEN, 'mp-tile-left')}
          {tracked.length > 0 && tile('Money we hold today', money(hold), `in ${tracked.length} account${tracked.length === 1 ? '' : 's'}`, hold < 0 ? RED : NAVY, 'mp-tile-hold')}
        </div>
        {(finIn > 0 || finOut > 0) && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, lineHeight: 1.5 }} data-testid="mp-financing-note">Loans, capital and personal withdrawals are real money movements, so they are in the totals above ({finIn > 0 ? `${money(finIn)} in` : ''}{finIn > 0 && finOut > 0 ? ' · ' : ''}{finOut > 0 ? `${money(finOut)} out` : ''}) — but they are <b>not income or cost</b>, so the Monthly Report leaves them out.</div>}
        {from && month < from.slice(0, 7) && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, lineHeight: 1.5 }} data-testid="mp-before-note">Your accounts start on <b>{fmtDate(from)}</b>. Entries for {monthLabel(month)} are kept in this list and in the Monthly Report, but they do not change today’s account balances.</div>}
      </div>

      {/* finishing the month */}
      <div style={card} data-testid="mp-finish">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
          <div style={h2}>Finish {monthLabel(month)}</div>
          <span data-testid="mp-finish-progress" style={{ fontWeight: 700, color: doneN === steps.length ? GREEN : AMBER }}>{doneN} of {steps.length} done</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 10, marginTop: 12 }}>
          {steps.map((s, i) => (
            <div key={s.id} data-testid="mp-step" data-step={s.id} data-done={s.done ? '1' : '0'} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '11px 13px', background: s.done ? '#F2F8F5' : '#fff', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                <span style={{ width: 24, height: 24, borderRadius: 12, background: s.done ? GREEN : '#EEF1F4', color: s.done ? '#fff' : NAVY, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, flex: '0 0 auto' }}>{s.done ? '✓' : i + 1}</span>
                <b style={{ fontSize: 13.5 }}>{s.title}</b>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.45, flex: 1 }}>{s.note}</div>
              {s.btn && <div><button type="button" className="btn btn-sm" onClick={s.run} data-testid="mp-step-go">{s.btn}</button></div>}
            </div>
          ))}
        </div>
      </div>

      {/* money in (left) and money out (right) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 430px), 1fr))', gap: 18, marginTop: 18, alignItems: 'start' }} data-testid="mp-columns">
        <div data-testid="mp-col-in">
          {colHead('Money in', GREEN, money(totalIn), 'mp-total-in')}
          {sub(`Received in ${monthLabel(month)}`, null, undefined, 'mp-in-head')}
          <div style={box} data-testid="mp-in-list">
            {inList.length === 0 ? empty('Nothing received in this month yet.') : inList.map(t => <EntryLine key={t.id} t={t} mv={mvFor(t)} acctName={acctName(t)} sure={sure === t.id} onEdit={() => setEntry({ kind: 'in', edit: mvFor(t) })} onRemove={() => removeEntry(t)} />)}
          </div>

          <div data-testid="coming-in">
            {sub('Clients who still owe us', `${money(inn.total)} in all${inn.overdue.amount > 0 ? ` · ${money(inn.overdue.amount)} late` : ''}`, <button type="button" className="btn btn-sm btn-ghost" onClick={() => go('billing')}>Who owes us →</button>)}
            <span data-testid="in-total" style={{ display: 'none' }}>{money(inn.total)}</span>
            <input value={findIn} onChange={e => setFindIn(e.target.value)} placeholder="Find a client — name, phone or file number" data-testid="in-find" style={{ marginBottom: 8 }} />
            <div style={box}>
              {owingRows.length === 0 ? empty(owing.length ? 'No client matches.' : 'No client owes anything.') : owingRows.map(({ ch }, i) => (
                <div key={i} data-testid="in-row" style={{ display: 'grid', gridTemplateColumns: '54px minmax(0,1fr) auto auto', gap: 10, alignItems: 'center', padding: '9px 12px', borderBottom: '1px solid #E3E8EF' }}>
                  <span style={{ fontSize: 12.5, whiteSpace: 'nowrap', color: ch.status === 'Overdue' ? RED : 'var(--muted)' }}>{ch.due ? short(ch.due) : <span style={{ color: AMBER }}>no date</span>}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.name}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.label}{ch.status === 'Overdue' ? ' · late' : ''}{ch.waitingFor && !ch.due ? ` · waiting for ${ch.waitingFor}` : ''}</span>
                  </span>
                  <b style={{ fontSize: 14, whiteSpace: 'nowrap' }}>{money(ch.remaining)}</b>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => receive(ch)} data-testid="in-receive">Received</button>
                </div>
              ))}
            </div>
            {!allIn && !q && owingShown.length > LIMIT && <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setAllIn(true)}>Show all {owingShown.length}</button>}
          </div>
        </div>

        <div data-testid="mp-col-out">
          {colHead('Money out', RED, money(totalOut), 'mp-total-out')}
          {sub(`Paid in ${monthLabel(month)}`, null, undefined, 'mp-out-head')}
          <div style={box} data-testid="mp-out-list">
            {outList.length === 0 ? empty('Nothing paid in this month yet.') : outList.map(t => <EntryLine key={t.id} t={t} mv={mvFor(t)} acctName={acctName(t)} sure={sure === t.id} onEdit={() => setEntry({ kind: 'out', edit: mvFor(t) })} onRemove={() => removeEntry(t)} />)}
          </div>

          <div data-testid="going-out">
            {sub('Still to pay', `${money(out.total)} in all${out.overdue.total > 0 ? ` · ${money(out.overdue.total)} late` : ''}${out.estimated > 0 ? ` · ${money(out.estimated)} is an estimate` : ''}`, <button type="button" className="btn btn-sm" onClick={() => setFeeOpen(true)} data-testid="fee-add">+ Embassy / appointment fee paid</button>)}
            <span data-testid="payouts-total" style={{ display: 'none' }}>{money(out.total)}</span>
            <div style={box}>
              {toPayRows.length === 0 ? empty('Nothing is waiting to be paid out.') : toPayRows.map((it, i) => (
                <div key={i} data-testid="payout-row" data-kind={it.kind} style={{ display: 'grid', gridTemplateColumns: '54px minmax(0,1fr) auto auto', gap: 10, alignItems: 'center', padding: '9px 12px', borderBottom: '1px solid #E3E8EF' }}>
                  <span style={{ fontSize: 12.5, whiteSpace: 'nowrap', color: it.date && it.date < todayStr ? RED : 'var(--muted)' }}>{it.date ? short(it.date) : <span style={{ color: AMBER }}>no date</span>}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.who}{!it.sure && <span style={{ marginLeft: 6, fontSize: 11, color: AMBER, fontWeight: 700 }}>ESTIMATE</span>}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.kind}{it.detail ? ` · ${it.detail}` : ''}</span>
                  </span>
                  <b style={{ fontSize: 14, whiteSpace: 'nowrap' }}>{money(it.amount)}</b>
                  {it.payable
                    ? <button type="button" className="btn btn-sm btn-primary" data-testid="pay-btn" onClick={() => startPay(it)}>{PAY_LABEL[it.kind] || 'Pay'}</button>
                    : it.go ? <button type="button" className="btn btn-sm" data-testid="pay-go" onClick={() => go(it.go!)}>Open Pay Run →</button>
                    : <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>comes again</span>}
                </div>
              ))}
            </div>
            {!allOut && toPay.length > LIMIT && <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setAllOut(true)}>Show all {toPay.length}</button>}
          </div>
        </div>
      </div>

      {tracked.length > 0 && <div style={{ marginTop: 18 }}><AccountsStrip go={go} /></div>}
      <BillsCard onPay={payBillNow} />

      <Modal open={!!entry} onClose={() => setEntry(null)}>
        {entry && <EntryModal kind={entry.kind} edit={entry.edit} startCategory={entry.cat} startDate={entryDay} onClose={() => setEntry(null)} go={go} />}
      </Modal>
      <Modal open={paste} onClose={() => setPaste(false)} wide>
        {paste && <ChatPasteModal onClose={() => setPaste(false)} startDate={entryDay} />}
      </Modal>
      <ClientFeeModal open={feeOpen} onClose={() => setFeeOpen(false)} onNew={payNewFeeNow} onPlanned={(c, o) => { setFeeOpen(false); payOutlay({ caseId: c.id, outlayId: o.id, amount: o.amount }); }} />
      <PayDialog req={pay?.req || null} onConfirm={p => (pay ? pay.apply(p) : null)} onClose={() => setPay(null)} />
    </div>
  );
}
