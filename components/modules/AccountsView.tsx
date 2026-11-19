'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, today } from '@/lib/constants';
import { monthLabel, shiftMonth } from '@/lib/finance';
import { CLIENT_BALANCES_CODE, CLIENT_BALANCES_NAME, KIND_LABEL, accountLabel, applyRouting, balanceEnd, clientBalances, defaultAccount, freezeRouted, kindOf, movements, routing, statement, trackedAccounts } from '@/lib/dailybook';
import { exportToCsv } from '@/lib/csv';
import { printSheet } from '@/lib/printSheet';
import { Panel } from '@/components/ui/Kit';
import { useToast } from '@/components/ui/Toast';
import { SetupDialog } from './DailyBookForms';

// Accounts: the list of accounts with their numbers and balances today, and the statement of any one account for a month —
// opening balance, every line with the balance after it, closing balance.

const GREEN = 'hsl(152 62% 32%)';
const RED = 'hsl(352 62% 44%)';
const AMBER = 'hsl(28 88% 42%)';

// "Where client money goes": a client's first payment (the advance) lands in the account you run the business from, and
// everything they pay later lands in savings. It is worked out from the entries, so nothing has to be typed twice.
function RoutingPanel({ onAddAccount }: { onAddAccount: () => void }) {
  const { bankAccounts, setBankAccounts, setTransactions } = useAppData();
  const toast = useToast();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const rule = routing(bankAccounts);
  const savings = tracked.find(a => kindOf(a) === 'savings');
  const [adv, setAdv] = useState('');
  const [later, setLater] = useState('');
  const advId = adv || rule?.advance?.id || defaultAccount(bankAccounts)?.id || '';
  const laterId = later || rule?.later?.id || savings?.id || '';
  const changed = advId !== (rule?.advance?.id || '') || laterId !== (rule?.later?.id || '');
  const advPick = tracked.find(a => a.id === advId), laterPick = tracked.find(a => a.id === laterId);

  function save() {
    if (!advId || !laterId) { toast('Choose both accounts'); return; }
    if (advId === laterId) { toast('Pick two different accounts'); return; }
    // entries the old rule placed stay where they are; the new rule starts today
    setTransactions(prev => freezeRouted(bankAccounts, prev));
    setBankAccounts(prev => applyRouting(prev, advId, laterId, today()));
    setAdv(''); setLater('');
    toast('Saved — from today, client advances go to the first account and balances to the second');
  }
  function switchOff() {
    setTransactions(prev => freezeRouted(bankAccounts, prev));
    setBankAccounts(prev => applyRouting(prev, '', '', ''));
    setAdv(''); setLater('');
    toast('Rule switched off — payments with no account go to the default account again');
  }

  if (tracked.length < 2) return null;
  return (
    <Panel title="Where client money goes" subtitle="Advance to run the business — the rest they pay later to savings" testid="av-routing"
      action={rule ? <span className="chip" style={{ background: '#E3F4EA', color: '#0B6E4F' }} data-testid="av-routing-on">On since {fmtDate(rule.from)}</span> : <span className="chip">Off</span>}>
      <div className="text-[13px] text-[var(--muted)] mb-3 max-w-[640px]">
        A client’s <b>first payment on the visa fee</b> (the advance) is money you can use for salaries and bills. <b>Everything they pay after that</b> goes to savings.
        Consultation and appointment fees count as advance money. You can still change the account of any single payment.
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--muted)]">Advance (first payment) goes to</span>
          <select value={advId} onChange={e => setAdv(e.target.value)} data-testid="route-advance" className="mt-1" style={{ width: '100%' }}>
            {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--muted)]">Later payments (the balance) go to</span>
          <select value={laterId} onChange={e => setLater(e.target.value)} data-testid="route-later" className="mt-1" style={{ width: '100%' }}>
            {!laterId && <option value="">Choose an account…</option>}
            {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </select>
        </label>
      </div>
      {!savings && <div className="text-[12.5px] mt-2" style={{ color: AMBER }}>You have no savings account yet. <button className="btn btn-sm ml-1" onClick={onAddAccount}>Add one</button></div>}
      <div className="flex items-center gap-2 mt-3 flex-wrap">
        <button className="btn btn-primary btn-sm" onClick={save} disabled={!changed || !advPick || !laterPick} data-testid="route-save">{rule ? 'Save changes' : 'Switch on'}</button>
        {rule && <button className="btn btn-sm btn-ghost" onClick={switchOff} data-testid="route-off">Switch off</button>}
        <span className="text-[12px] text-[var(--faint)]">Applies to payments received from today. Payments already in the book stay where they are.</span>
      </div>
    </Panel>
  );
}

export function AccountsView({ go }: { go: (tab: string) => void }) {
  const { bankAccounts, transactions, transfers, cases } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const [pick, setPick] = useState('');
  const [month, setMonth] = useState(todayStr.slice(0, 7));
  const [setup, setSetup] = useState(false);
  const moves = useMemo(() => movements(bankAccounts, transactions, transfers), [bankAccounts, transactions, transfers]);
  const legacy = bankAccounts.filter(a => !tracked.some(t => t.id === a.id));
  const total = tracked.reduce((s, a) => s + balanceEnd(a, todayStr, moves), 0);
  const clients = useMemo(() => clientBalances(todayStr, cases, transactions), [todayStr, cases, transactions]);

  const acct = tracked.find(a => a.id === pick) || tracked[0];
  const to = `${month}-31`;
  const st = useMemo(() => (acct ? statement(acct, `${month}-01`, to, bankAccounts, transactions, transfers) : null), [acct, month, to, bankAccounts, transactions, transfers]);
  const nameOf = (id?: string) => bankAccounts.find(a => a.id === id);

  function exportStatement() {
    if (!acct || !st || !st.rows.length) { toast('No lines in this month'); return; }
    exportToCsv(`goglobe-statement-${acct.code}-${month}`, st.rows.map(r => ({
      Date: r.m.date, Voucher: r.m.voucher, Details: r.m.kind === 'move' ? `Moved ${nameOf(r.m.account)?.bankName} → ${nameOf(r.m.toAccount)?.bankName}` : `${r.m.who || r.m.category} · ${r.m.category}`, Note: r.m.note,
      'Money in': r.delta > 0 ? r.delta : '', 'Money out': r.delta < 0 ? -r.delta : '', Balance: r.balance,
    })));
  }

  if (!tracked.length) {
    return (
      <div data-testid="accounts-view" className="rounded-2xl p-6 text-[13.5px]" style={{ background: 'var(--accent-soft)' }}>
        The Daily Book is not switched on yet. <button className="btn btn-sm btn-primary ml-2" onClick={() => setSetup(true)}>Set up my accounts →</button>
        <SetupDialog open={setup} onClose={() => setSetup(false)} />
      </div>
    );
  }

  return (
    <div data-testid="accounts-view">
      <Panel title="Chart of accounts" subtitle={`Balances today, ${fmtDate(todayStr)}`} flush testid="av-list"
        action={<button className="btn btn-sm" onClick={() => setSetup(true)} data-testid="av-manage">Add account / change numbers</button>}>
        <div className="overflow-auto">
          <table>
            <thead><tr><th>Number</th><th>Account</th><th>Type</th><th style={{ textAlign: 'right' }}>Opening balance</th><th>Since</th><th style={{ textAlign: 'right' }}>Balance today</th><th className="no-print" /></tr></thead>
            <tbody>
              {tracked.map(a => (
                <tr key={a.id} data-testid="av-row" data-code={a.code}>
                  <td className="font-mono-ui text-xs font-bold">{a.code}</td>
                  <td><b>{a.bankName}</b>{a.accountNumber && a.accountNumber !== '—' && <div className="text-[12px] text-[var(--muted)]">{a.accountNumber}</div>}
                    {a.takes && <div className="text-[11.5px] font-semibold" style={{ color: GREEN }} data-testid="av-takes">{a.takes === 'advance' ? 'receives client advances' : 'receives client balances'}</div>}</td>
                  <td>{KIND_LABEL[kindOf(a)]}</td>
                  <td className="font-mono-ui text-xs" style={{ textAlign: 'right' }}>{money(a.opening || 0)}</td>
                  <td className="text-[12.5px]">{a.openingDate ? fmtDate(a.openingDate) : '—'}</td>
                  <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right' }} data-testid="av-balance">{money(balanceEnd(a, todayStr, moves))}</td>
                  <td className="no-print" style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={() => setPick(a.id)} data-testid="av-open">Statement</button></td>
                </tr>
              ))}
              <tr style={{ background: 'var(--accent-soft)' }}>
                <td /><td className="font-bold" colSpan={4}>All money we hold</td>
                <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right' }} data-testid="av-total">{money(total)}</td><td className="no-print" />
              </tr>
              <tr style={{ background: `color-mix(in srgb, ${AMBER} 5%, white)` }} data-testid="av-clients">
                <td className="font-mono-ui text-xs font-bold" style={{ color: AMBER }}>{CLIENT_BALANCES_CODE}</td>
                <td colSpan={4}><b>{CLIENT_BALANCES_NAME}</b><div className="text-[12px] text-[var(--muted)]">Not money in hand — clients will pay this later. It moves into an account on the day they pay.</div></td>
                <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', color: AMBER }}>{money(clients.closing)}</td>
                <td className="no-print" style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost" onClick={() => go('billing')}>See who →</button></td>
              </tr>
              {legacy.map(a => (
                <tr key={a.id} className="text-[var(--muted)]" data-testid="av-legacy">
                  <td className="font-mono-ui text-xs">—</td><td>{a.bankName}<div className="text-[12px]">typed-in balance, not in the Daily Book</div></td><td /><td /><td />
                  <td className="font-mono-ui text-xs" style={{ textAlign: 'right' }}>{money(a.balance)}</td><td className="no-print" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-4"><RoutingPanel onAddAccount={() => setSetup(true)} /></div>

      {acct && st && (
        <div className="mt-4">
          <Panel title={`Statement — ${acct.code} · ${acct.bankName}`} subtitle={monthLabel(month)} flush testid="av-statement"
            action={
              <div className="flex gap-2 items-center flex-wrap no-print">
                <select value={acct.id} onChange={e => setPick(e.target.value)} aria-label="Account" style={{ width: 210 }} data-testid="av-pick">{tracked.map(a => <option key={a.id} value={a.id}>{a.code} · {a.bankName}</option>)}</select>
                <button className="btn btn-sm" onClick={() => setMonth(shiftMonth(month, -1))} data-testid="av-prev">‹</button>
                <b className="text-[13px]" style={{ minWidth: 120, textAlign: 'center' }}>{monthLabel(month)}</b>
                <button className="btn btn-sm" disabled={month >= todayStr.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))} data-testid="av-next">›</button>
                <button className="btn btn-sm" onClick={exportStatement} data-testid="av-export">Export CSV</button>
                <button className="btn btn-sm btn-ghost" onClick={() => printSheet()}>Print</button>
              </div>
            }>
            <div id="invoice-print-area">
              <div className="overflow-auto">
                <table data-testid="av-st-table">
                  <thead><tr><th>Date</th><th>Voucher</th><th>Details</th><th style={{ textAlign: 'right' }}>Money in</th><th style={{ textAlign: 'right' }}>Money out</th><th style={{ textAlign: 'right' }}>Balance</th></tr></thead>
                  <tbody>
                    <tr style={{ background: 'var(--accent-soft)' }}><td colSpan={5} className="font-bold">Opening balance</td><td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right' }} data-testid="av-st-opening">{money(st.opening)}</td></tr>
                    {st.rows.map(r => (
                      <tr key={r.m.key} data-testid="av-st-row">
                        <td className="font-mono-ui text-xs whitespace-nowrap">{fmtDate(r.m.date)}</td>
                        <td className="font-mono-ui text-xs">{r.m.voucher || '—'}</td>
                        <td>{r.m.kind === 'move' ? <>Moved {r.m.account === acct.id ? <>to <b>{nameOf(r.m.toAccount)?.bankName}</b></> : <>from <b>{nameOf(r.m.account)?.bankName}</b></>}</> : <><b>{r.m.who || r.m.category}</b><span className="text-[12px] text-[var(--muted)]"> · {r.m.category}</span></>}{r.m.note && <div className="text-[12px] text-[var(--muted)]">{r.m.note}</div>}</td>
                        <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: GREEN }}>{r.delta > 0 ? `+${money(r.delta)}` : ''}</td>
                        <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: RED }}>{r.delta < 0 ? `−${money(-r.delta)}` : ''}</td>
                        <td className="font-mono-ui text-xs" style={{ textAlign: 'right' }}>{money(r.balance)}</td>
                      </tr>
                    ))}
                    {st.rows.length === 0 && <tr><td colSpan={6} className="text-center text-[var(--muted)] py-6">No lines in this month.</td></tr>}
                    <tr style={{ background: 'var(--accent-soft)' }}>
                      <td colSpan={3} className="font-bold">Closing balance</td>
                      <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', color: GREEN }} data-testid="av-st-in">+{money(st.moneyIn)}</td>
                      <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', color: RED }} data-testid="av-st-out">−{money(st.moneyOut)}</td>
                      <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right' }} data-testid="av-st-closing">{money(st.closing)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>
        </div>
      )}
      <SetupDialog open={setup} onClose={() => setSetup(false)} />
    </div>
  );
}
