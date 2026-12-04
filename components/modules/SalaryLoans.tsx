'use client';
import { Fragment, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, today } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { Modal } from '@/components/ui/Primitives';
import { isOpen, remaining, schedule, summary } from '@/lib/loans';
import { ARIAL, NAVY, th, td, R, bigBtn } from '@/components/ui/docStyles';
import { LoanForm, PaymentForm } from './LoansView';
import type { Loan } from '@/lib/types';

// Money lent to staff, directors and the Head Manager. It is not income or cost; it is money that has to come back.
// A staff loan can be taken out of each salary automatically; every other repayment is written by hand, into an account.

export function StaffLoans() {
  const { loans, setLoans, setTransactions } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const [adding, setAdding] = useState(false);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [open, setOpen] = useState('');
  const [showAll, setShowAll] = useState(false);

  const mine = loans.filter(l => l.direction === 'Given' && l.borrowerType && l.borrowerType !== 'Other');
  const rows = mine.filter(l => showAll || isOpen(l)).slice().sort((a, b) => b.startDate.localeCompare(a.startDate));
  const owed = mine.reduce((s, l) => s + (isOpen(l) ? remaining(l) : 0), 0);
  const byWho = (t: string) => mine.filter(l => l.borrowerType === t).reduce((s, l) => s + (isOpen(l) ? remaining(l) : 0), 0);
  const fromSalary = mine.filter(l => l.recovery === 'Salary' && isOpen(l)).reduce((s, l) => s + Math.min(l.instalment || remaining(l), remaining(l)), 0);
  const behind = summary(mine, todayStr);
  function commit(n: { loans: Loan[]; transactions: ReturnType<typeof useAppData>['transactions'] }) { setLoans(() => n.loans); setTransactions(() => n.transactions); }

  const tile = (id: string, label: string, value: string, hint: string, color?: string) => (
    <div key={id} className="card" data-testid={id}><div style={{ fontSize: 13.5, fontWeight: 700, color: '#5B6270' }}>{label}</div><div style={{ fontSize: 24, fontWeight: 700, color: color || NAVY }}>{value}</div><div style={{ fontSize: 13, color: '#5B6270' }}>{hint}</div></div>
  );
  return (
    <div data-testid="staff-loans" style={{ fontFamily: ARIAL }}>
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div style={{ fontSize: 15, color: '#5B6270', maxWidth: 680, lineHeight: 1.6 }}>
          <b style={{ color: NAVY }}>Loans to staff, directors and the Head Manager.</b> Write who took money, how much, and how it comes back. A staff loan can be taken out of each salary automatically; any other payment back is recorded here and goes into the Daily Book on the day it is received.
        </div>
        <button className="btn btn-primary" style={bigBtn} onClick={() => setAdding(true)} data-testid="sl-add">+ Lend money</button>
      </div>
      <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {tile('sl-owed', 'Owed to the company', money(owed), `${mine.filter(isOpen).length} open loan${mine.filter(isOpen).length === 1 ? '' : 's'}`)}
        {tile('sl-staff', 'By staff', money(byWho('Employee')), 'employees')}
        {tile('sl-board', 'By directors & Head Manager', money(byWho('Director') + byWho('Head Manager')), 'taken from the company account')}
        {tile('sl-salary', 'Coming back from salary', money(fromSalary), behind.overdueCount ? `${behind.overdueCount} behind schedule` : 'with each pay run', '#0B6E4F')}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {rows.length === 0 ? <div style={{ padding: 20, fontSize: 15, color: '#5B6270' }} data-testid="sl-none">No loans to staff or directors yet. Press “Lend money” to write the first one.</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Who</th><th style={{ ...th, ...R }}>Lent</th><th style={{ ...th, ...R }}>Paid back</th><th style={{ ...th, ...R }}>Balance</th><th style={th}>Comes back</th><th style={th}></th></tr></thead>
            <tbody>{rows.map(l => {
              const s = schedule(l, todayStr);
              return (
                <Fragment key={l.id}>
                  <tr data-testid="sl-row" data-id={l.id}>
                    <td style={td}><b>{l.party}</b> <span className="chip" style={{ background: '#EEE9FA', color: '#5B3FA8' }}>{l.borrowerType}</span><div style={{ fontSize: 13, color: '#5B6270' }}>since {fmtDate(l.startDate)}{l.notes ? ` · ${l.notes}` : ''}</div></td>
                    <td style={{ ...td, ...R }}>{money(l.principal)}</td>
                    <td style={{ ...td, ...R }}>{money(l.amountRepaid)}</td>
                    <td style={{ ...td, ...R, fontWeight: 700, color: remaining(l) > 0 ? '#B5433A' : '#0B6E4F' }} data-testid="sl-balance">{remaining(l) > 0 ? money(remaining(l)) : 'Cleared'}</td>
                    <td style={{ ...td, fontSize: 14 }}>{l.recovery === 'Salary' ? <>From each salary — {money(l.instalment || 0)} a month</> : s ? <>{money(s.instalment)} a month · next {fmtDate(s.nextDue)}{s.overdue ? <span style={{ color: '#B5433A', fontWeight: 700 }}> · {money(s.behind)} behind</span> : ''}</> : 'Paid back by hand'}</td>
                    <td style={{ ...td, ...R }}>
                      {isOpen(l) && <button className="btn btn-sm btn-primary" onClick={() => setPayFor(l.id)} data-testid="sl-pay">Payment received</button>}
                      <button className="btn btn-sm btn-ghost ml-1" onClick={() => setOpen(open === l.id ? '' : l.id)} data-testid="sl-history">{open === l.id ? 'Hide' : 'History'}{(l.payments || []).length ? ` (${(l.payments || []).length})` : ''}</button>
                    </td>
                  </tr>
                  {open === l.id && (
                    <tr><td colSpan={6} style={{ ...td, background: '#F7F9FA' }}>
                      {(l.payments || []).length === 0 ? <span style={{ color: '#5B6270' }}>Nothing paid back yet.</span> : (l.payments || []).slice().sort((a, b) => b.date.localeCompare(a.date)).map(p => (
                        <div key={p.id} className="flex justify-between" style={{ fontSize: 14, maxWidth: 520 }} data-testid="sl-pay-row"><span>{fmtDate(p.date)}{p.note ? ` · ${p.note}` : ''}</span><b>{money(p.amount)}</b></div>
                      ))}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}</tbody>
          </table>
        )}
      </div>
      <label className="flex items-center gap-2 mt-2" style={{ fontSize: 14 }}><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} data-testid="sl-showall" /> Show loans that are already cleared</label>

      <Modal open={adding} onClose={() => setAdding(false)} wide>
        {adding && <LoanForm onClose={() => setAdding(false)} onSave={n => { commit(n); setAdding(false); toast('Loan saved'); }} />}
      </Modal>
      <Modal open={!!payFor} onClose={() => setPayFor(null)}>
        {payFor && <PaymentForm loanId={payFor} onClose={() => setPayFor(null)} onSave={(n, msg) => { commit(n); setPayFor(null); toast(msg); }} />}
      </Modal>
    </div>
  );
}
