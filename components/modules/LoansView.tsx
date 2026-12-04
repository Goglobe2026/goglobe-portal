'use client';
import { Fragment, useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, today } from '@/lib/constants';
import type { Loan } from '@/lib/types';
import { accountLabel, balanceEnd, defaultAccount, movements, trackedAccounts } from '@/lib/dailybook';
import { addLoan, checkNewLoan, checkPayment, entriesOf, isOpen, paidBefore, recordPayment, remaining, removeLoan, removePayment, schedule, summary } from '@/lib/loans';
import { Modal, ModalTitle, ModalFoot, Field } from '@/components/ui/Primitives';
import { Panel, StatCard } from '@/components/ui/Kit';
import { useToast } from '@/components/ui/Toast';

// Daily Book → Loans. Money we lent that has to come back, and money we borrowed that has to be paid back.
// A payment written here is also written in the Daily Book, on the account you choose, so the company balance
// changes the day the money moves — and it never counts as income or cost.

const GREEN = 'hsl(152 62% 32%)';
const RED = 'hsl(352 62% 44%)';
const AMBER = 'hsl(28 88% 42%)';

export function LoansView({ go }: { go?: (tab: string) => void }) {
  const { loans, setLoans, transactions, setTransactions, transfers, bankAccounts } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const sum = useMemo(() => summary(loans, todayStr), [loans, todayStr]);
  const [adding, setAdding] = useState(false);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState<string>('');       // 'loan:<id>' or 'pay:<id>' — the second tap confirms a removal
  const [show, setShow] = useState<'open' | 'all'>('open');

  const rows = loans.filter(l => show === 'all' || isOpen(l)).slice().sort((a, b) => {
    const sa = schedule(a, todayStr), sb = schedule(b, todayStr);
    return Number(!!sb?.overdue) - Number(!!sa?.overdue) || (sa?.nextDue || '9999').localeCompare(sb?.nextDue || '9999') || b.startDate.localeCompare(a.startDate);
  });
  const acctName = (id?: string) => bankAccounts.find(a => a.id === id);

  function commit(next: { loans: Loan[]; transactions: typeof transactions }) { setLoans(() => next.loans); setTransactions(() => next.transactions); }
  const state = () => ({ loans, transactions, transfers });

  function removeOne(kind: 'loan' | 'pay', loanId: string, payId = '') {
    const key = kind === 'loan' ? `loan:${loanId}` : `pay:${payId}`;
    if (sure !== key) { setSure(key); return; }
    const next = kind === 'loan' ? removeLoan(state(), loanId) : removePayment(state(), loanId, payId);
    commit(next); setSure('');
    toast(kind === 'loan' ? 'Loan removed' : 'Payment taken back — the balance is back on the loan');
  }

  return (
    <div data-testid="loans-view">
      <div className="grid gap-3.5 mb-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <StatCard testid="loan-sum-given" label="Lent out — to recover" value={money(sum.givenLeft)} hint={sum.givenCount ? `${sum.givenCount} loan${sum.givenCount === 1 ? '' : 's'} still open` : 'nothing lent out'} color="hsl(214 70% 44%)" icon="money" />
        <StatCard testid="loan-sum-behind" label="Behind schedule" value={money(sum.overdueAmount)} hint={sum.overdueCount ? `${sum.overdueCount} borrower${sum.overdueCount === 1 ? ' is' : 's are'} late — follow up` : 'everyone is on time'} color={sum.overdueCount ? RED : GREEN} icon="complaints" />
        <StatCard testid="loan-sum-recovered" label="Recovered this month" value={money(sum.recoveredMonth)} hint="paid back into your accounts" color={GREEN} icon="qc" />
        <StatCard testid="loan-sum-taken" label="We still owe" value={money(sum.takenLeft)} hint={sum.owedLateCount ? `${money(sum.owedLateAmount)} of it is late` : sum.paidMonth ? `${money(sum.paidMonth)} paid back this month` : 'money we borrowed'} color={AMBER} icon="accounts" />
      </div>

      <Panel title="Loans" subtitle="Every payment goes into the Daily Book on the day it is paid" flush testid="loan-panel"
        action={
          <div className="flex gap-2 items-center no-print">
            <div className="seg"><button className={show === 'open' ? 'on' : ''} onClick={() => setShow('open')} data-testid="loan-show-open">Open</button><button className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')} data-testid="loan-show-all">All</button></div>
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)} data-testid="loan-add">+ Add loan</button>
          </div>
        }>
        <div className="overflow-auto">
          <table>
            <thead><tr><th>Loan</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>Paid back</th><th style={{ textAlign: 'right' }}>Balance</th><th>Next payment</th><th className="no-print" /></tr></thead>
            <tbody>
              {rows.map(l => {
                const s = schedule(l, todayStr);
                const left = remaining(l);
                const pct = l.principal > 0 ? Math.min(100, Math.round((l.amountRepaid / l.principal) * 100)) : 0;
                const given = l.direction === 'Given';
                const hist = (l.payments || []).slice().sort((a, b) => b.date.localeCompare(a.date));
                return (
                  <Fragment key={l.id}>
                    <tr data-testid="loan-row" data-id={l.id} data-dir={l.direction}>
                      <td>
                        <div className="flex items-center gap-2 flex-wrap">
                          <b>{l.party}</b>
                          <span className="chip" style={given ? { background: '#E4EEFB', color: 'hsl(214 70% 36%)' } : { background: '#FBEFD9', color: '#8a5a12' }}>{given ? 'We lent' : 'We borrowed'}</span>
                          {l.status === 'Paid Off' && <span className="chip" style={{ background: '#E3F4EA', color: '#0B6E4F' }}>Paid off</span>}
                          {given && l.borrowerType && l.borrowerType !== 'Other' && <span className="chip" style={{ background: '#EEE9FA', color: '#5B3FA8' }} data-testid="loan-who-chip">{l.borrowerType}{l.recovery === 'Salary' ? ' · paid back from salary' : ''}</span>}
                        </div>
                        <div className="text-[12px] text-[var(--muted)]">since {fmtDate(l.startDate)}{l.account && acctName(l.account) ? ` · ${given ? 'left' : 'came into'} ${acctName(l.account)!.bankName}` : ''}{l.notes ? ` · ${l.notes}` : ''}</div>
                      </td>
                      <td className="font-mono-ui text-xs" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(l.principal)}</td>
                      <td style={{ textAlign: 'right', minWidth: 120 }}>
                        <div className="font-mono-ui text-xs" style={{ whiteSpace: 'nowrap' }}>{money(l.amountRepaid)}</div>
                        <div style={{ height: 5, borderRadius: 4, background: 'var(--accent-soft)', marginTop: 4 }}><div style={{ width: `${pct}%`, height: '100%', borderRadius: 4, background: GREEN }} /></div>
                      </td>
                      <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: left > 0 ? AMBER : GREEN }} data-testid="loan-balance">{money(left)}</td>
                      <td data-testid="loan-next">
                        {s ? (
                          <>
                            <div className="text-[13px]"><b>{fmtDate(s.nextDue)}</b> · {money(s.nextAmount)}</div>
                            {s.overdue
                              ? <span className="chip" style={{ background: '#FCEEEC', color: RED }} data-testid="loan-late">{s.daysLate} day{s.daysLate === 1 ? '' : 's'} late · {money(s.behind)} behind</span>
                              : <span className="text-[12px] text-[var(--muted)]">on time · {money(s.instalment)} a month</span>}
                          </>
                        ) : <span className="text-[12px] text-[var(--muted)]">{isOpen(l) ? 'no fixed instalment' : '—'}</span>}
                      </td>
                      <td className="no-print" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {isOpen(l) && <button className="btn btn-sm btn-primary" onClick={() => setPayFor(l.id)} data-testid="loan-pay">{given ? 'Record payment received' : 'Record payment made'}</button>}
                        <button className="btn btn-sm btn-ghost ml-1" onClick={() => setOpen(open === l.id ? null : l.id)} data-testid="loan-history">{open === l.id ? 'Hide' : 'History'}{hist.length ? ` (${hist.length})` : ''}</button>
                      </td>
                    </tr>
                    {open === l.id && (
                      <tr data-testid="loan-hist-row">
                        <td colSpan={6} style={{ background: 'color-mix(in srgb, var(--accent-soft) 55%, white)' }}>
                          <table>
                            <thead><tr><th>Date</th><th>Voucher</th><th>Account</th><th>Note</th><th style={{ textAlign: 'right' }}>{given ? 'Received' : 'Paid'}</th><th className="no-print" /></tr></thead>
                            <tbody>
                              {hist.map(p => {
                                const tx = transactions.find(t => t.id === p.txId);
                                return (
                                  <tr key={p.id} data-testid="loan-pay-row">
                                    <td className="font-mono-ui text-xs whitespace-nowrap">{fmtDate(p.date)}</td>
                                    <td className="font-mono-ui text-xs">{tx?.voucher || '—'}</td>
                                    <td className="text-[12.5px]">{acctName(tx?.account || p.account)?.bankName || (tracked.length ? 'Default account' : '—')}</td>
                                    <td className="text-[12.5px] text-[var(--muted)]">{p.note || ''}</td>
                                    <td className="font-mono-ui text-xs font-bold" style={{ textAlign: 'right', color: given ? GREEN : RED, whiteSpace: 'nowrap' }}>{given ? '+' : '−'}{money(p.amount)}</td>
                                    <td className="no-print" style={{ textAlign: 'right' }}>
                                      <button className="btn btn-sm btn-ghost" onClick={() => removeOne('pay', l.id, p.id)} data-testid="loan-pay-remove">{sure === `pay:${p.id}` ? 'Sure? Tap again' : 'Take back'}</button>
                                    </td>
                                  </tr>
                                );
                              })}
                              {paidBefore(l) > 0 && (
                                <tr><td colSpan={4} className="text-[12.5px] text-[var(--muted)]">Paid back before this tracker was used (not in the Daily Book)</td><td className="font-mono-ui text-xs" style={{ textAlign: 'right' }}>{money(paidBefore(l))}</td><td className="no-print" /></tr>
                              )}
                              {!hist.length && paidBefore(l) === 0 && <tr><td colSpan={6} className="text-center text-[var(--muted)] py-3">No payments yet.</td></tr>}
                            </tbody>
                          </table>
                          <div className="flex justify-between items-center mt-2 no-print flex-wrap gap-2">
                            <span className="text-[12px] text-[var(--muted)]">{l.interestPercent ? `Agreed interest ${l.interestPercent}% — record interest you receive as “Other income”, it is not part of this balance.` : 'Interest, if any, is recorded separately as “Other income”.'}</span>
                            <button className="btn btn-sm btn-ghost" style={{ color: RED }} onClick={() => removeOne('loan', l.id)} data-testid="loan-remove">
                              {sure === `loan:${l.id}` ? `Sure? This also removes ${entriesOf(state(), l.id).length} Daily Book entr${entriesOf(state(), l.id).length === 1 ? 'y' : 'ies'}` : 'Remove this loan'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={6} className="text-center text-[var(--muted)] py-8">{loans.length ? 'No open loans — every loan is paid off. Press “All” to see them.' : 'No loans yet. Press “+ Add loan” when you lend money or borrow some.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
      {!tracked.length && (
        <div className="rounded-2xl p-4 mt-4 text-[13px]" style={{ background: 'var(--accent-soft)' }}>
          The Daily Book accounts are not switched on yet, so loan payments are saved on the loan and in “All entries” but do not change an account balance.
          {go && <button className="btn btn-sm btn-primary ml-2" onClick={() => go('accounts')}>Set up my accounts →</button>}
        </div>
      )}

      <Modal open={adding} onClose={() => setAdding(false)}>{adding && <LoanForm onClose={() => setAdding(false)} onSave={next => { commit(next); setAdding(false); toast('Loan saved'); }} />}</Modal>
      <Modal open={!!payFor} onClose={() => setPayFor(null)}>{payFor && <PaymentForm loanId={payFor} onClose={() => setPayFor(null)} onSave={(next, msg) => { commit(next); setPayFor(null); toast(msg); }} />}</Modal>
    </div>
  );
}

// What the chosen account will hold afterwards — shown so a wrong amount is noticed before saving.
function useAfter(account: string, date: string, signed: number) {
  const { bankAccounts, transactions, transfers } = useAppData();
  return useMemo(() => {
    const a = trackedAccounts(bankAccounts).find(x => x.id === account);
    if (!a || !signed) return null;
    return Math.round((balanceEnd(a, date || today(), movements(bankAccounts, transactions, transfers)) + signed) * 100) / 100;
  }, [bankAccounts, transactions, transfers, account, date, signed]);
}

function AccountPick({ value, onChange, label, testid }: { value: string; onChange: (v: string) => void; label: string; testid: string }) {
  const { bankAccounts } = useAppData();
  const tracked = trackedAccounts(bankAccounts);
  if (!tracked.length) return null;
  return (
    <Field label={label}>
      <select value={value} onChange={e => onChange(e.target.value)} data-testid={testid}>
        {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
      </select>
    </Field>
  );
}

export function LoanForm({ onClose, onSave }: { onClose: () => void; onSave: (n: { loans: Loan[]; transactions: ReturnType<typeof useAppData>['transactions'] }) => void }) {
  const { loans, transactions, transfers, bankAccounts, team } = useAppData();
  const toast = useToast();
  const tracked = trackedAccounts(bankAccounts);
  const todayStr = today();
  const staffList = team.filter(t => t.employmentStatus !== 'Resigned' && t.employmentStatus !== 'Terminated');
  const [direction, setDirection] = useState<'Given' | 'Taken'>('Given');
  const [who, setWho] = useState<'Other' | 'Employee' | 'Director' | 'Head Manager'>('Other');
  const [staffId, setStaffId] = useState(staffList[0]?.id || '');
  const [recov, setRecov] = useState<'Manual' | 'Salary'>('Manual');
  const [party, setParty] = useState('');
  const [principal, setPrincipal] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [instalment, setInstalment] = useState('');
  const [firstDue, setFirstDue] = useState('');
  const [interest, setInterest] = useState('');
  const [notes, setNotes] = useState('');
  const [record, setRecord] = useState(tracked.length > 0);
  const [account, setAccount] = useState(defaultAccount(bankAccounts)?.id || '');
  const given = direction === 'Given';
  const amt = Number(principal) || 0;
  const after = useAfter(record ? account : '', startDate, given ? -amt : amt);

  const emp = who === 'Employee' ? staffList.find(t => t.id === staffId) : undefined;
  const partyName = !given || who === 'Other' || who === 'Director' ? party : who === 'Head Manager' ? 'Head Manager' : emp?.name || '';
  const fromSalary = given && who === 'Employee' && recov === 'Salary';

  function save() {
    const err = checkNewLoan({ party: partyName, principal: amt, startDate, instalment: Number(instalment) || 0, firstDue: firstDue || (fromSalary ? startDate : undefined) }, todayStr);
    if (err) { toast(err); return; }
    if (given && who === 'Employee' && !emp) { toast('Choose the employee.'); return; }
    if (fromSalary && !(Number(instalment) > 0)) { toast('Enter the amount to take from each salary (the instalment per month).'); return; }
    const next = addLoan({ loans, transactions, transfers }, {
      direction, party: partyName, principal: amt, interestPercent: Number(interest) || 0, startDate, notes,
      instalment: Number(instalment) || 0, firstDue: firstDue || (fromSalary ? startDate : undefined), account: record && account ? account : '',
    });
    // who it went to, and whether it comes back through the pay run — only written for the new kinds, older loans stay as they were
    const tag = given && who !== 'Other' ? { borrowerType: who, ...(emp ? { staffId: emp.id } : {}), recovery: (fromSalary ? 'Salary' : 'Manual') as 'Salary' | 'Manual' } : {};
    const loansOut = Object.keys(tag).length ? next.loans.map(l => l.id === next.loan.id ? { ...l, ...tag } : l) : next.loans;
    onSave({ loans: loansOut, transactions: next.transactions });
  }

  return (
    <>
      <ModalTitle>Add a loan</ModalTitle>
      <Field label="What kind of loan is it?">
        <select value={direction} onChange={e => setDirection(e.target.value as 'Given' | 'Taken')} data-testid="loan-dir">
          <option value="Given">We lent money — someone has to pay us back</option>
          <option value="Taken">We borrowed money — we have to pay it back</option>
        </select>
      </Field>
      {given && (
        <Field label="Who is borrowing?">
          <select value={who} onChange={e => { setWho(e.target.value as typeof who); if (e.target.value !== 'Employee') setRecov('Manual'); }} data-testid="loan-who">
            <option value="Other">Someone outside the company</option>
            <option value="Employee">A staff member</option>
            <option value="Director">A director</option>
            <option value="Head Manager">The Head Manager</option>
          </select>
        </Field>
      )}
      {given && who === 'Employee' && (
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Employee"><select value={staffId} onChange={e => setStaffId(e.target.value)} data-testid="loan-staff">{staffList.map(t => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}</select></Field>
          <Field label="How will it come back?">
            <select value={recov} onChange={e => setRecov(e.target.value as 'Manual' | 'Salary')} data-testid="loan-recovery">
              <option value="Manual">They pay it back by hand (cash or bank)</option>
              <option value="Salary">Take it out of each salary</option>
            </select>
          </Field>
        </div>
      )}
      {fromSalary && <div className="text-[12.5px] text-[var(--muted)] mb-2" data-testid="loan-salary-hint">The instalment below is taken out of every pay run until the loan is cleared, and the loan balance goes down on the day the salary is paid.</div>}
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        {(!given || who === 'Other' || who === 'Director') && <Field label={given ? (who === 'Director' ? 'Director’s name' : 'Who borrowed it') : 'Who lent it to us'}><input value={party} onChange={e => setParty(e.target.value)} data-testid="loan-party" /></Field>}
        <Field label="Loan amount (PKR)"><input type="number" value={principal} onChange={e => setPrincipal(e.target.value)} data-testid="loan-amount" /></Field>
        <Field label="Date the money was given"><input type="date" value={startDate} max={todayStr} onChange={e => setStartDate(e.target.value)} data-testid="loan-start" /></Field>
        <Field label="Interest agreed (%, optional)"><input type="number" value={interest} onChange={e => setInterest(e.target.value)} /></Field>
        <Field label="Instalment per month (optional)"><input type="number" value={instalment} onChange={e => setInstalment(e.target.value)} placeholder="e.g. 25000" data-testid="loan-inst" /></Field>
        {!fromSalary && <Field label="First instalment due on"><input type="date" value={firstDue} min={startDate} onChange={e => setFirstDue(e.target.value)} data-testid="loan-firstdue" /></Field>}
      </div>
      <Field label="Note"><input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional — e.g. employee, supplier, partner" /></Field>
      {tracked.length > 0 && (
        <div className="rounded-xl p-3 mb-2" style={{ background: 'var(--accent-soft)' }}>
          <label className="flex items-center gap-2 text-[13px] cursor-pointer"><input type="checkbox" checked={record} onChange={e => setRecord(e.target.checked)} data-testid="loan-record" />
            Also write it in the Daily Book — the money {given ? 'left' : 'came into'} an account on this date</label>
          {record && (
            <div className="mt-2">
              <AccountPick value={account} onChange={setAccount} label={given ? 'Paid out of' : 'Received into'} testid="loan-account" />
              {after !== null && <div className="text-[12.5px]" style={{ color: after < 0 ? RED : 'var(--muted)' }} data-testid="loan-after">After this, that account will hold <b>{money(after)}</b>{after < 0 ? ' — below zero. Check the amount, or move money in first.' : '.'}</div>}
            </div>
          )}
          {!record && <div className="text-[12px] text-[var(--muted)] mt-1">Leave this off for an old loan that was given before the Daily Book started.</div>}
        </div>
      )}
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="loan-save">Save loan</button>
      </ModalFoot>
    </>
  );
}

export function PaymentForm({ loanId, onClose, onSave }: { loanId: string; onClose: () => void; onSave: (n: { loans: Loan[]; transactions: ReturnType<typeof useAppData>['transactions'] }, msg: string) => void }) {
  const { loans, transactions, transfers, bankAccounts } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const loan = loans.find(l => l.id === loanId)!;
  const s = schedule(loan, todayStr);
  const given = loan.direction === 'Given';
  const left = remaining(loan);
  const [amount, setAmount] = useState(String(s ? s.nextAmount : left));
  const [date, setDate] = useState(todayStr);
  const [account, setAccount] = useState((loan.account && trackedAccounts(bankAccounts).some(a => a.id === loan.account) ? loan.account : defaultAccount(bankAccounts)?.id) || '');
  const [note, setNote] = useState('');
  const amt = Number(amount) || 0;
  const after = useAfter(account, date, given ? amt : -amt);

  function save() {
    const err = checkPayment(loan, amt, date, todayStr);
    if (err) { toast(err); return; }
    const next = recordPayment({ loans, transactions, transfers }, loanId, { date, amount: amt, account, note });
    const done = next.loans.find(l => l.id === loanId)!;
    onSave({ loans: next.loans, transactions: next.transactions }, done.status === 'Paid Off' ? 'Recorded — this loan is now fully paid off' : `Recorded — ${money(remaining(done))} still to ${given ? 'recover' : 'pay'}`);
  }

  return (
    <>
      <ModalTitle>{given ? 'Payment received' : 'Payment made'} — {loan.party}</ModalTitle>
      <div className="text-[12.5px] text-[var(--muted)] mb-3">Balance still {given ? 'to recover' : 'to pay'}: <b>{money(left)}</b>{s ? <> · next instalment <b>{fmtDate(s.nextDue)}</b>{s.overdue ? <span style={{ color: RED }}> ({money(s.behind)} behind)</span> : null}</> : null}</div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <Field label="Amount (PKR)"><input type="number" value={amount} onChange={e => setAmount(e.target.value)} data-testid="lp-amount" />
          {left > 0 && Number(amount) !== left && <button type="button" className="btn btn-sm mt-1" onClick={() => setAmount(String(left))} data-testid="lp-whole">Settle the whole balance ({money(left)})</button>}</Field>
        <Field label="Date"><input type="date" value={date} max={todayStr} min={loan.startDate} onChange={e => setDate(e.target.value)} data-testid="lp-date" /></Field>
      </div>
      <AccountPick value={account} onChange={setAccount} label={given ? 'Received into' : 'Paid from'} testid="lp-account" />
      {after !== null && <div className="text-[12.5px] mb-2" style={{ color: after < 0 ? RED : 'var(--muted)' }} data-testid="lp-after">After this, that account will hold <b>{money(after)}</b>{after < 0 ? ' — below zero. Check the amount, or move money in first.' : '.'}</div>}
      <Field label="Note"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Optional — e.g. cash, bank transfer, which month" data-testid="lp-note" /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="lp-save">{given ? 'Save payment received' : 'Save payment made'}</button>
      </ModalFoot>
    </>
  );
}
