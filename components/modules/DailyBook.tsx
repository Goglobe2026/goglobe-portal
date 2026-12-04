'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, today } from '@/lib/constants';
import { monthLabel, PERSONAL_CATEGORY } from '@/lib/finance';
import {
  CLIENT_BALANCES_CODE, CLIENT_BALANCES_NAME, KIND_LABEL, accountLabel, booksStart, dayRegister, defaultAccount, makeClosing, movements, numberUnnumbered, shiftDay, sourceOf, trackedAccounts,
  STAGE_LABEL, unassignedCount, type AccountDay, type MoveKind, type Movement,
} from '@/lib/dailybook';
import { exportToCsv } from '@/lib/csv';
import { printSheet } from '@/lib/printSheet';
import { Modal } from '@/components/ui/Primitives';
import { Panel, BarList, Callout } from '@/components/ui/Kit';
import { useToast } from '@/components/ui/Toast';
import { EntryModal, SetupDialog } from './DailyBookForms';
import { ChatPasteModal } from './ChatPasteModal';

// The Daily Book: one day at a time. Every account with its opening and closing balance, every entry of the day with its
// voucher number and the account it touched, the cash count that closes the day, and — kept apart from the money we hold —
// the money clients still have to pay.

const GREEN = 'hsl(152 62% 32%)';
const RED = 'hsl(352 62% 44%)';
const AMBER = 'hsl(28 88% 42%)';
const KIND_ICON: Record<string, string> = { cash: '💵', bank: '🏦', wallet: '📱', savings: '🐷' };
const signed = (n: number) => `${n < 0 ? '− ' : n > 0 ? '+ ' : ''}${money(Math.abs(n))}`;

function Line({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return <div className="flex justify-between gap-3 text-[12.5px] py-[2px]"><span className="text-[var(--muted)]">{label}</span><span className="font-mono-ui font-semibold whitespace-nowrap" style={{ color: tone }}>{value}</span></div>;
}

function AccountCard({ a }: { a: AccountDay }) {
  const acc = a.account;
  return (
    <div className="rounded-[20px] bg-white p-4" style={{ border: '1px solid var(--accent-line)', boxShadow: '0 16px 30px -26px var(--accent)' }} data-testid="acct-card" data-code={acc.code}>
      <div className="flex items-center gap-2 flex-wrap">
        <span className="w-8 h-8 rounded-full flex items-center justify-center flex-none text-[16px]" style={{ background: 'var(--accent-soft-2)' }} aria-hidden data-testid="acct-code" title={KIND_LABEL[a.kind]}>{KIND_ICON[a.kind]}</span>
        <span className="text-[10.5px] font-bold uppercase tracking-[.08em] text-[var(--muted)]">{KIND_LABEL[a.kind]}</span>
      </div>
      <div className="text-[14px] font-semibold mt-2 truncate" title={acc.bankName}>{acc.bankName}</div>
      {acc.takes && <div className="text-[11px] font-semibold" style={{ color: GREEN }} data-testid="acct-takes">{acc.takes === 'advance' ? '← client advances land here' : '← client balances land here'}</div>}
      <div className="font-display text-[27px] font-semibold leading-tight whitespace-nowrap" style={{ color: a.closing < 0 ? RED : 'var(--accent-ink)' }} data-testid="acct-closing">{a.closing < 0 ? '− ' : ''}{money(Math.abs(a.closing))}</div>
      <div className="text-[11px] text-[var(--muted)] mb-2">at the end of the day</div>
      <Line label="Opening" value={money(a.opening)} />
      {a.moneyIn > 0 && <Line label="Money in" value={`+ ${money(a.moneyIn)}`} tone={GREEN} />}
      {a.moneyOut > 0 && <Line label="Money out" value={`− ${money(a.moneyOut)}`} tone={RED} />}
      {a.moveIn > 0 && <Line label="Moved in" value={`+ ${money(a.moveIn)}`} tone="hsl(214 70% 44%)" />}
      {a.moveOut > 0 && <Line label="Moved out" value={`− ${money(a.moveOut)}`} tone="hsl(214 70% 44%)" />}
    </div>
  );
}

export function DailyBook({ go }: { go: (tab: string) => void }) {
  const { bankAccounts, transactions, setTransactions, transfers, setTransfers, dayClosings, setDayClosings, cases, session, team } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const [date, setDate] = useState(todayStr);
  const [modal, setModal] = useState<null | { kind: MoveKind; edit?: Movement; cat?: string }>(null);
  const [setup, setSetup] = useState(false);
  const [paste, setPaste] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const start = booksStart(bankAccounts);

  const reg = useMemo(() => dayRegister(date, bankAccounts, transactions, transfers, cases, dayClosings), [date, bankAccounts, transactions, transfers, cases, dayClosings]);
  const unassigned = useMemo(() => unassignedCount(bankAccounts, transactions), [bankAccounts, transactions]);
  const defaultId = defaultAccount(bankAccounts)?.id || '';
  function confirmAllDefault() {
    const ids = new Set(movements(bankAccounts, transactions, transfers).filter(m => m.src === 'tx' && !m.assigned).map(m => m.id));
    setTransactions(prev => prev.map(t => (ids.has(t.id) ? { ...t, account: defaultId } : t)));
    toast(`${ids.size} entr${ids.size === 1 ? 'y' : 'ies'} put in ${bankAccounts.find(a => a.id === defaultId)?.bankName}`);
  }

  // Entries made on other screens (a client payment, a salary) get their voucher number here, in date order, once.
  const numbering = useRef(false);
  useEffect(() => {
    if (!tracked.length || numbering.current) return;
    const map = numberUnnumbered(transactions, start);
    if (!map.size) return;
    numbering.current = true;
    setTransactions(prev => {
      const m = numberUnnumbered(prev, start);
      return m.size ? prev.map(t => (m.has(t.id) ? { ...t, voucher: m.get(t.id) } : t)) : prev;
    });
    const t = setTimeout(() => { numbering.current = false; }, 600);
    return () => clearTimeout(t);
  }, [tracked.length, transactions, start, setTransactions]);

  // cash count
  const [counted, setCounted] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const closed = reg.closed;
  useEffect(() => { setCounted(closed ? String(closed.counted) : ''); setCloseNote(closed?.note || ''); }, [date, closed?.id, closed?.counted, closed?.note]); // eslint-disable-line react-hooks/exhaustive-deps
  const byName = session?.type === 'ceo' ? 'Head Manager' : team.find(t => session && session.type === 'employee' && t.id === session.staffId)?.name || 'Staff';

  function closeDay() {
    const n = Number(counted);
    if (counted.trim() === '' || !Number.isFinite(n) || n < 0) { toast('Count the cash in the drawer and type the amount'); return; }
    const row = makeClosing(reg, n, closeNote, byName, new Date().toISOString());
    if (!row) { toast('Nothing to count — no cash account yet'); return; }
    setDayClosings(prev => [...prev.filter(c => c.date !== date), row]);
    toast(Math.abs(row.diff) < 0.005 ? 'Day closed — the cash is exactly right' : `Day closed — cash is ${row.diff > 0 ? 'more' : 'less'} by ${money(Math.abs(row.diff))}`);
  }
  function reopenDay() { setDayClosings(prev => prev.filter(c => c.date !== date)); toast('Day reopened'); }

  function setAccountOf(m: Movement, account: string) { setTransactions(prev => prev.map(t => (t.id === m.id ? { ...t, account } : t))); toast('Account changed'); }
  function remove(m: Movement) {
    if (confirmDel !== m.key) { setConfirmDel(m.key); return; }
    if (m.src === 'transfer') setTransfers(prev => prev.filter(t => t.id !== m.id)); else setTransactions(prev => prev.filter(t => t.id !== m.id));
    setConfirmDel(null); toast('Entry removed');
  }

  // this month so far
  const month = date.slice(0, 7);
  const monthTx = useMemo(() => transactions.filter(t => t.date.slice(0, 7) === month && (!start || t.date >= start)), [transactions, month, start]);
  const monthIn = monthTx.filter(t => t.type === 'Income').reduce((s, t) => s + t.amount, 0);
  const monthOut = monthTx.filter(t => t.type === 'Expense').reduce((s, t) => s + t.amount, 0);
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    monthTx.filter(t => t.type === 'Expense').forEach(t => m.set(t.category, (m.get(t.category) || 0) + t.amount));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
  }, [monthTx]);

  function exportMonth() {
    const nameOf = (id?: string) => bankAccounts.find(a => a.id === id);
    const rows = movements(bankAccounts, transactions, transfers)
      .filter(m => m.date.slice(0, 7) === month && (!start || m.date >= start))
      .map(m => {
        const a = nameOf(m.account), b = nameOf(m.toAccount);
        return {
          Date: m.date, Voucher: m.voucher, Type: m.kind === 'in' ? 'Money in' : m.kind === 'out' ? 'Money out' : 'Moved',
          'Account no.': a?.code || '', Account: a?.bankName || '', 'To account': b?.bankName || '', Who: m.who, Category: m.category, Note: m.note,
          'Money in': m.kind === 'in' ? m.amount : '', 'Money out': m.kind === 'out' ? m.amount : '', Moved: m.kind === 'move' ? m.amount : '',
        };
      });
    if (!rows.length) { toast('No entries in this month yet'); return; }
    exportToCsv(`goglobe-daily-book-${month}`, rows);
  }

  function copySummary() {
    const lines = [
      `GoGlobe Consultant — Daily Book — ${fmtDate(date)}`,
      ...reg.accounts.map(a => `${a.account.code} ${a.account.bankName}: opening ${money(a.opening)}, in ${money(a.moneyIn)}, out ${money(a.moneyOut)}, closing ${money(a.closing)}`),
      `All money we hold: ${money(reg.closing)}`,
      `${CLIENT_BALANCES_CODE} ${CLIENT_BALANCES_NAME}: ${money(reg.clients.closing)}`,
      closed ? `Cash counted ${money(closed.counted)} — ${Math.abs(closed.diff) < 0.005 ? 'balanced' : `${closed.diff > 0 ? 'excess' : 'shortage'} ${money(Math.abs(closed.diff))}`}` : 'Day not closed yet',
    ];
    try { void navigator.clipboard.writeText(lines.join('\n')); toast('Summary copied — paste it in WhatsApp'); } catch { toast('Could not copy on this browser'); }
  }

  // ---------- not switched on yet ----------
  if (!tracked.length) {
    return (
      <div data-testid="daybook-start">
        <Callout tone="info" title="Start your Daily Book">
          <div className="text-[13.5px] leading-relaxed">
            Right now the bank balances here are typed in by hand, and nothing says <b>which account</b> a payment went into. The Daily Book fixes that in three steps:
            <ol className="mt-2 mb-0 pl-5 list-decimal">
              <li>Give each account a <b>number</b> (Cash in hand 1001, Bank 1101, Savings 1301 …) and its opening balance.</li>
              <li>Every payment in or out says which account it used — the balance of each account is then worked out <b>by itself, every day</b>.</li>
              <li>At the end of the day, count the cash and close the day. A shortage or excess is flagged.</li>
            </ol>
            <div className="mt-2">Money that clients have been charged but have <b>not paid yet</b> stays in its own line, <b>“{CLIENT_BALANCES_NAME}”</b>, and moves into an account on the day they pay.</div>
          </div>
          <div className="mt-3"><button className="btn btn-primary" onClick={() => setSetup(true)} data-testid="daybook-switch-on">Set up my accounts →</button></div>
        </Callout>
        <SetupDialog open={setup} onClose={() => setSetup(false)} />
      </div>
    );
  }

  const isToday = date === todayStr;
  const net = reg.closing - reg.opening;
  const entryRows = reg.items;
  const accName = (id?: string) => bankAccounts.find(a => a.id === id);

  return (
    <div data-testid="daybook">
      {/* day picker + actions */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4 no-print">
        <div className="flex items-center gap-2 flex-wrap">
          <button className="btn" onClick={() => setDate(shiftDay(date, -1))} data-testid="db-prev">‹ Earlier day</button>
          <input type="date" value={date} max={todayStr} onChange={e => e.target.value && setDate(e.target.value > todayStr ? todayStr : e.target.value)} style={{ width: 170 }} aria-label="Day" data-testid="db-date" />
          <button className="btn" disabled={isToday} onClick={() => setDate(shiftDay(date, 1))} data-testid="db-next">Later day ›</button>
          {!isToday && <button className="btn btn-sm btn-ghost" onClick={() => setDate(todayStr)}>Today</button>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button className="btn btn-primary" onClick={() => setModal({ kind: 'in' })} data-testid="db-add-in">+ Money in</button>
          <button className="btn btn-primary" onClick={() => setModal({ kind: 'out' })} data-testid="db-add-out">+ Money out</button>
          <button className="btn" onClick={() => setModal({ kind: 'move' })} data-testid="db-add-move">⇄ Move money</button>
          <button className="btn" onClick={() => setPaste(true)} data-testid="db-paste" title="Paste the day’s expense messages from the WhatsApp group">📋 Paste from WhatsApp</button>
          <button className="btn" onClick={() => setModal({ kind: 'out', cat: PERSONAL_CATEGORY })} data-testid="db-add-personal" title="Money the Head Manager takes for personal use — not a business cost">Personal withdrawal</button>
          <button className="btn btn-ghost" onClick={copySummary} data-testid="db-copy">Copy summary</button>
          <button className="btn btn-ghost" onClick={() => printSheet()} data-testid="db-print">Print</button>
        </div>
      </div>

      {unassigned > 0 && (
        <div className="mb-4 no-print"><Callout tone="warn" title={`${unassigned} entr${unassigned === 1 ? 'y has' : 'ies have'} no account chosen`}>
          <span className="text-[13px]">They are counted in <b>{accountLabel(tracked.find(a => a.id === defaultId) || tracked[0])}</b> until you pick the right one — use the account box on the entry’s row (highlighted). If they all really belong there, confirm them in one go.</span>
          <div className="mt-2"><button className="btn btn-sm" onClick={confirmAllDefault} data-testid="db-confirm-default">Yes, all of them are in {tracked.find(a => a.id === defaultId)?.bankName}</button></div>
        </Callout></div>
      )}

      <div id="invoice-print-area">
        <div className="hidden print:block" style={{ marginBottom: 10 }}><b>GoGlobe Consultant — Daily Book</b> · {fmtDate(date)}</div>
        {/* every account, then the client balances kept apart */}
        <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))' }} data-testid="acct-strip">
          {reg.accounts.map(a => <AccountCard key={a.account.id} a={a} />)}
          <div className="rounded-[20px] p-4" style={{ border: `2px solid #0B6E4F`, background: 'color-mix(in srgb, #0B6E4F 6%, white)' }} data-testid="total-card">
            <div className="text-[10.5px] font-bold uppercase tracking-[.08em]" style={{ color: '#0B6E4F' }}>All money we hold</div>
            <div className="text-[12px] text-[var(--muted)]">{tracked.length} account{tracked.length === 1 ? '' : 's'} added together</div>
            <div className="font-display text-[27px] font-semibold leading-tight mt-2 whitespace-nowrap" style={{ color: '#0B6E4F' }} data-testid="total-closing">{reg.closing < 0 ? '− ' : ''}{money(Math.abs(reg.closing))}</div>
            <div className="text-[11px] text-[var(--muted)] mb-2">at the end of the day</div>
            <Line label="Opening" value={money(reg.opening)} />
            <Line label="Money in" value={`+ ${money(reg.moneyIn)}`} tone={GREEN} />
            <Line label="Money out" value={`− ${money(reg.moneyOut)}`} tone={RED} />
            <Line label="Change" value={signed(net)} tone={net >= 0 ? GREEN : RED} />
          </div>
          <div className="rounded-[20px] p-4" style={{ border: `2px dashed ${AMBER}`, background: `color-mix(in srgb, ${AMBER} 5%, white)` }} data-testid="clients-card">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-8 h-8 rounded-full flex items-center justify-center flex-none text-[16px]" style={{ background: '#FCF1DC' }} aria-hidden title="Clients will pay this later">⏳</span>
              <span className="text-[10.5px] font-bold uppercase tracking-[.08em]" style={{ color: AMBER }}>Not money in hand</span>
            </div>
            <div className="text-[14px] font-semibold mt-2">{CLIENT_BALANCES_NAME}</div>
            <div className="font-display text-[27px] font-semibold leading-tight whitespace-nowrap" style={{ color: AMBER }} data-testid="clients-closing">{money(reg.clients.closing)}</div>
            <div className="text-[11px] text-[var(--muted)] mb-2">clients will pay this later</div>
            <Line label="Opening" value={money(reg.clients.opening)} />
            {reg.clients.billed > 0 && <Line label="New files" value={`+ ${money(reg.clients.billed)}`} tone={AMBER} />}
            {reg.clients.collected > 0 && <Line label="Paid in" value={`− ${money(reg.clients.collected)}`} tone={GREEN} />}
            {Math.abs(reg.clients.adjust) > 0.004 && <Line label="Other" value={signed(reg.clients.adjust)} />}
            <button className="btn btn-sm mt-2 no-print" onClick={() => go('billing')} data-testid="clients-go">Who owes us →</button>
          </div>
        </div>

        {/* the day's entries */}
        <div className="mt-5">
          <Panel title={`Entries — ${fmtDate(date)}`} subtitle={`${entryRows.length} entr${entryRows.length === 1 ? 'y' : 'ies'} · every one says which account it used`} flush testid="db-entries">
            {entryRows.length === 0 ? (
              <div className="p-6 text-center text-[13.5px] text-[var(--muted)]" data-testid="db-empty">No entries on this day. Use <b>+ Money in</b>, <b>+ Money out</b> or <b>Move money</b> above — or record a client’s payment on their case.</div>
            ) : (
              <div className="overflow-auto">
                <table data-testid="db-table">
                  <thead><tr><th>Voucher</th><th>Details</th><th>Account</th><th style={{ textAlign: 'right' }}>Money in</th><th style={{ textAlign: 'right' }}>Money out</th><th style={{ textAlign: 'right' }}>Moved</th><th className="no-print" /></tr></thead>
                  <tbody>
                    {entryRows.map(m => (
                      <tr key={m.key} data-testid="db-row" data-voucher={m.voucher} data-kind={m.kind}>
                        <td className="font-mono-ui text-xs whitespace-nowrap">{m.voucher || '—'}</td>
                        <td>
                          <div className="font-medium">{m.kind === 'move' ? 'Moved between accounts' : (m.who || m.category)}</div>
                          <div className="text-[12px] text-[var(--muted)]">{m.kind === 'move' ? '' : `${m.category}`}{m.note ? `${m.kind === 'move' ? '' : ' · '}${m.note}` : ''}
                            {m.system && m.src === 'tx' && <span className="chip ml-2" style={{ fontSize: 10.5, padding: '1px 8px' }} title="Made on another screen — change the amount there">{sourceOf({ id: m.id, category: m.category, note: m.note, caseId: m.caseId, campaignId: transactions.find(t => t.id === m.id)?.campaignId, adSpendId: transactions.find(t => t.id === m.id)?.adSpendId, loanId: transactions.find(t => t.id === m.id)?.loanId, personalId: transactions.find(t => t.id === m.id)?.personalId })}</span>}
                          </div>
                        </td>
                        <td style={{ minWidth: 190 }}>
                          {m.kind === 'move'
                            ? <span className="text-[12.5px]"><b className="font-mono-ui">{accName(m.account)?.code}</b> {accName(m.account)?.bankName} <span className="text-[var(--muted)]">→</span> <b className="font-mono-ui">{accName(m.toAccount)?.code}</b> {accName(m.toAccount)?.bankName}</span>
                            : (
                              <>
                                <select value={m.account} onChange={e => setAccountOf(m, e.target.value)} aria-label="Account" data-testid="row-account" className="no-print"
                                  style={{ width: '100%', borderColor: m.assigned ? undefined : AMBER, background: m.assigned ? undefined : '#FFF8E6' }} title={m.assigned ? '' : 'No account was chosen — counted in the default account'}>
                                  {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
                                </select>
                                <span className="hidden print:inline font-mono-ui text-xs">{accountLabel(accName(m.account) || tracked[0])}</span>
                                {!m.assigned && <div className="text-[11px] mt-0.5 no-print" style={{ color: AMBER }}>no account chosen</div>}
                                {m.auto && <div className="text-[11px] mt-0.5 no-print" style={{ color: GREEN }} data-testid="row-auto" title="Placed by “Where client money goes” — pick another account here to override">auto · {STAGE_LABEL[m.auto]} money</div>}
                              </>
                            )}
                        </td>
                        <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: GREEN }}>{m.kind === 'in' ? `+${money(m.amount)}` : ''}</td>
                        <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: RED }}>{m.kind === 'out' ? `−${money(m.amount)}` : ''}</td>
                        <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'hsl(214 70% 44%)' }}>{m.kind === 'move' ? money(m.amount) : ''}</td>
                        <td className="no-print" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                          {(!m.system || m.src === 'transfer') ? (
                            <>
                              <button className="btn btn-sm btn-ghost" onClick={() => setModal({ kind: m.kind, edit: m }) } data-testid="row-edit">Edit</button>
                              <button className={`btn btn-sm btn-ghost btn-danger`} onClick={() => remove(m)} data-testid="row-delete">{confirmDel === m.key ? 'Sure? Remove' : 'Remove'}</button>
                            </>
                          ) : <span className="text-[11.5px] text-[var(--faint)]">change it where it was made</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: 'var(--accent-soft)' }}>
                      <td colSpan={3} className="font-bold" style={{ padding: '10px 14px' }}>Day total</td>
                      <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: GREEN }} data-testid="db-total-in">+{money(reg.moneyIn)}</td>
                      <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: RED }} data-testid="db-total-out">−{money(reg.moneyOut)}</td>
                      <td /><td className="no-print" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Panel>
        </div>

        {/* closing the day */}
        <div className="mt-4">
          <Panel title="Close the day — count the cash" subtitle={reg.cashAccount ? `Count what is physically in ${reg.cashAccount.bankName} and compare it with the book` : 'Add a Cash in hand account to count cash'} testid="db-close">
            {reg.cashAccount && (
              <div className="grid gap-4 items-end" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
                <div>
                  <div className="text-[12px] text-[var(--muted)]">The book says there should be</div>
                  <div className="font-display text-[24px] font-semibold" data-testid="close-expected">{money(reg.expectedCash)}</div>
                </div>
                <label style={{ margin: 0 }}>Cash really counted
                  <input type="number" min={0} value={counted} onChange={e => setCounted(e.target.value)} placeholder="Count the drawer" data-testid="close-counted" className="no-print-border" />
                </label>
                <label style={{ margin: 0 }}>Remark (optional)
                  <input value={closeNote} onChange={e => setCloseNote(e.target.value)} placeholder="e.g. 500 given to peon, slip pending" data-testid="close-note" />
                </label>
                <div>
                  <div className="text-[12px] text-[var(--muted)]">Status</div>
                  {closed
                    ? (Math.abs(closed.diff) < 0.005
                      ? <span className="stamp" style={{ color: '#0B6E4F', background: '#E4F5EC', borderColor: '#BFE5D2' }} data-testid="close-status"><span className="stamp-dot" />Closed · balanced</span>
                      : <span className="stamp" style={{ color: '#B5433A', background: '#FCEBE8', borderColor: '#F4CFCA' }} data-testid="close-status"><span className="stamp-dot" />Closed · {closed.diff > 0 ? 'excess' : 'shortage'} {money(Math.abs(closed.diff))}</span>)
                    : <span className="text-[13px] text-[var(--muted)]" data-testid="close-status">Not closed yet</span>}
                </div>
              </div>
            )}
            {reg.cashAccount && (
              <div className="flex items-center gap-2 flex-wrap mt-4 no-print">
                <button className="btn btn-primary" onClick={closeDay} data-testid="close-save">{closed ? 'Update the count' : 'Close the day'}</button>
                {closed && <button className="btn" onClick={reopenDay} data-testid="close-reopen">Reopen day</button>}
                {closed && <span className="text-[12px] text-[var(--muted)]">Closed by {closed.by} · counted {money(closed.counted)} against {money(closed.expected)} in the book</span>}
              </div>
            )}
            {reg.changedAfterClosing && closed && (
              <div className="mt-3"><Callout tone="warn" title="The book changed after this day was closed">
                <span className="text-[13px]" data-testid="close-changed">When the day was closed the book said {money(closed.expected)}; now it says {money(reg.expectedCash)}. An entry for this day was added, changed or removed afterwards. Count again and press <b>Update the count</b>.</span>
              </Callout></div>
            )}
          </Panel>
        </div>
      </div>

      {/* the month so far */}
      <div className="grid gap-4 mt-4 max-lg:grid-cols-1 no-print" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <Panel title={`${monthLabel(month)} so far`} subtitle="Daily expenses by category" testid="db-month"
          action={<button className="btn btn-sm" onClick={exportMonth} data-testid="db-export">Export the month (CSV)</button>}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div className="rounded-xl p-3" style={{ background: 'color-mix(in srgb, hsl(152 62% 32%) 8%, white)' }}><div className="text-[11px] uppercase font-bold tracking-wide" style={{ color: GREEN }}>Money in</div><div className="font-display text-[19px] font-semibold" style={{ color: GREEN }} data-testid="month-in">{money(monthIn)}</div></div>
            <div className="rounded-xl p-3" style={{ background: 'color-mix(in srgb, hsl(352 62% 44%) 8%, white)' }}><div className="text-[11px] uppercase font-bold tracking-wide" style={{ color: RED }}>Money out</div><div className="font-display text-[19px] font-semibold" style={{ color: RED }} data-testid="month-out">{money(monthOut)}</div></div>
          </div>
          {byCat.length === 0 ? <div className="text-[13.5px] text-[var(--muted)]">Nothing was spent in this month yet.</div>
            : <BarList color={RED} valueFmt={n => `${money(n)} · ${Math.round((n / (monthOut || 1)) * 100)}%`} rows={byCat.slice(0, 10)} />}
        </Panel>
        <Panel title="How to use this page" subtitle="Four habits, two minutes a day" testid="db-help">
          <ol className="m-0 pl-5 list-decimal text-[13.5px] leading-relaxed text-[#33405a]">
            <li>A client paid? Record it on their <b>case</b> and choose the account it went into.</li>
            <li>Paid a bill or a salary? <b>+ Money out</b> — pick the category and the account you paid from.</li>
            <li>Took cash to the bank, or set money aside? <b>Move money</b> — it is not income or expense.</li>
            <li>At night, count the cash and <b>Close the day</b>. A shortage shows in red.</li>
          </ol>
          <div className="mt-3 flex gap-2 flex-wrap">
            <button className="btn btn-sm" onClick={() => setSetup(true)} data-testid="db-accounts">Accounts &amp; numbers</button>
          </div>
        </Panel>
      </div>

      <Modal open={!!modal} onClose={() => setModal(null)}>
        {modal && <EntryModal kind={modal.kind} edit={modal.edit} startCategory={modal.cat} startDate={date} onClose={() => setModal(null)} go={go} />}
      </Modal>
      <Modal open={paste} onClose={() => setPaste(false)} wide>
        {paste && <ChatPasteModal onClose={() => setPaste(false)} />}
      </Modal>
      <SetupDialog open={setup} onClose={() => setSetup(false)} />
    </div>
  );
}
