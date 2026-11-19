'use client';
import { useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, genId, today } from '@/lib/constants';
import { overallCharge, overallPaid } from './Cases';
import { closerOf, closedOn, isFinancing } from '@/lib/finance';
import { accountLabel, balanceEnd, defaultAccount, isTracked, movements, totalFunds, trackedAccounts } from '@/lib/dailybook';
import { PERSONAL_TYPES, addPersonal, checkPersonal, removePersonal } from '@/lib/personal';
import { Modal, ModalTitle, ModalFoot, Field, SectionHead } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip, Legend } from 'recharts';

function startOfWeek() {
  const d = new Date();
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return d.toISOString().slice(0, 10);
}

export function Reports({ openLoans }: { openLoans?: () => void } = {}) {
  const {
    bankAccounts, setBankAccounts, transactions, cases, leads, team,
    journalVouchers, setJournalVouchers, ceoPin, setCeoPin, revenueGoal, setRevenueGoal,
    loans, personalExpenses, setPersonalExpenses, setTransactions, transfers,
  } = useAppData();
  const toast = useToast();
  const [showBank, setShowBank] = useState(false);
  const [showJv, setShowJv] = useState(false);
  const [showPersonalExpense, setShowPersonalExpense] = useState(false);
  const [pinInput, setPinInput] = useState(ceoPin);
  const [goalInput, setGoalInput] = useState(revenueGoal);

  const totalBank = totalFunds(bankAccounts, transactions, transfers, today());
  const moves = movements(bankAccounts, transactions, transfers);
  const loansGivenOutstanding = loans.filter(l => l.direction === 'Given' && l.status === 'Active').reduce((s, l) => s + Math.max(0, l.principal - l.amountRepaid), 0);
  const loansTakenOutstanding = loans.filter(l => l.direction === 'Taken' && l.status === 'Active').reduce((s, l) => s + Math.max(0, l.principal - l.amountRepaid), 0);
  const netPosition = totalBank + loansGivenOutstanding - loansTakenOutstanding;
  const totalPersonalExpenses = personalExpenses.reduce((s, p) => s + p.amount, 0);
  const thisMonth = today().slice(0, 7);
  const incomeMonth = transactions.filter(t => t.type === 'Income' && !isFinancing(t) && t.date.slice(0, 7) === thisMonth).reduce((s, t) => s + t.amount, 0);
  const expenseMonth = transactions.filter(t => t.type === 'Expense' && !isFinancing(t) && t.date.slice(0, 7) === thisMonth).reduce((s, t) => s + t.amount, 0);

  const expenseByCategory: Record<string, number> = {};
  transactions.filter(t => t.type === 'Expense' && !isFinancing(t)).forEach(t => { expenseByCategory[t.category] = (expenseByCategory[t.category] || 0) + t.amount; });
  const totalExpense = Object.values(expenseByCategory).reduce((a, b) => a + b, 0) || 1;

  const discountedCases = cases.filter(c => c.discount > 0);
  const totalDiscounts = discountedCases.reduce((s, c) => s + c.discount, 0);

  const sales = team.filter(t => t.department === 'Sales');

  const ACTIVE_STAGES = ['New', 'Contacted', 'Qualified'] as const;
  const stageAging = ACTIVE_STAGES.map(stage => {
    const stageLeads = leads.filter(l => l.stage === stage);
    const ages = stageLeads.map(l => Math.max(0, Math.floor((Date.now() - new Date(l.createdAt).getTime()) / 86400000)));
    const avgAge = ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0;
    const oldest = stageLeads.reduce((old: typeof stageLeads[0] | null, l) =>
      (!old || l.createdAt < old.createdAt) ? l : old, null);
    return { stage, count: stageLeads.length, avgAge, oldest };
  });
  const staleLeads = leads.filter(l =>
    (['New', 'Contacted', 'Qualified'] as string[]).includes(l.stage) &&
    Math.floor((Date.now() - new Date(l.createdAt).getTime()) / 86400000) >= 7
  ).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const sow = startOfWeek();
  const weeklyData = sales.map(t => ({
    name: t.name,
    leads: leads.filter(l => l.assignedTo === t.id && l.createdAt >= sow).length,
    closed: cases.filter(c => closerOf(c) === t.id && closedOn(c) >= sow).length,
  }));

  const months: Record<string, { Income: number; Expense: number }> = {};
  transactions.forEach(t => { const m = t.date.slice(0, 7); months[m] = months[m] || { Income: 0, Expense: 0 }; months[m][t.type] += t.amount; });
  const monthKeys = Object.keys(months).sort();
  const trendData = monthKeys.map(k => ({ label: new Date(k + '-01').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }), net: months[k].Income - months[k].Expense }));
  const breakdownData = Object.entries(expenseByCategory).sort((a, b) => b[1] - a[1]).map(([category, amount]) => ({ category, amount }));

  function updateBank(id: string, val: string) {
    setBankAccounts(prev => prev.map(b => b.id === id ? { ...b, balance: Number(val) || 0 } : b));
  }
  function deleteBank(id: string) { setBankAccounts(prev => prev.filter(b => b.id !== id)); }
  function deleteJv(id: string) { setJournalVouchers(prev => prev.filter(j => j.id !== id)); }
  function savePin() {
    if (!pinInput.trim()) { toast('Enter a PIN'); return; }
    setCeoPin(pinInput);
    toast('Head Manager PIN updated');
  }
  function saveGoal() {
    const n = Number(goalInput);
    if (!n || n <= 0) { toast('Enter a valid amount'); return; }
    setRevenueGoal(String(n));
    toast('Revenue goal updated');
  }

  return (
    <div>
      <div className="card mb-3.5" style={{ background: 'linear-gradient(135deg,#14213D,#1B3358)', border: 'none', color: '#fff' }}>
        <div className="text-[11.5px] uppercase tracking-wide font-semibold" style={{ opacity: 0.75 }}>Net position right now</div>
        <div className="font-display text-[32px] font-semibold mt-1.5">{money(netPosition)}</div>
        <div className="text-[12px] mt-2" style={{ opacity: 0.85 }}>
          {money(totalBank)} in company accounts
          {loansGivenOutstanding > 0 && <> · +{money(loansGivenOutstanding)} owed to you (loans given)</>}
          {loansTakenOutstanding > 0 && <> · −{money(loansTakenOutstanding)} you owe (loans taken)</>}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3.5 max-md:grid-cols-2">
        <Metric label="Total bank + cash balance" value={money(totalBank)} />
        <Metric label="Cash flow this month" value={money(incomeMonth - expenseMonth)} color={(incomeMonth - expenseMonth) >= 0 ? 'var(--green)' : 'var(--red)'} />
        <Metric label="Income this month" value={money(incomeMonth)} />
        <Metric label="Expenses this month" value={money(expenseMonth)} />
      </div>

      <SectionHead title="Discounts given" count={`${discountedCases.length} cases discounted`} />
      <div className="grid grid-cols-2 gap-3.5 mb-2 max-md:grid-cols-1">
        <div className="card">
          <div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)]">Total discounted away</div>
          <div className="font-display text-[26px] font-semibold mt-1.5" style={{ color: 'var(--gold)' }}>{money(totalDiscounts)}</div>
          <div className="text-[11.5px] text-[var(--faint)] mt-1">Revenue given up in exchange for closing the deal</div>
        </div>
        <div className="card p-0 overflow-auto">
          <table>
            <thead><tr><th>Client</th><th>Discount</th><th>Reason</th></tr></thead>
            <tbody>
              {discountedCases.length ? discountedCases.map(c => (
                <tr key={c.id}><td className="font-medium">{c.name}</td><td className="font-mono-ui text-xs">{money(c.discount)}</td><td className="text-[var(--muted)]">{c.discountReason || '—'}</td></tr>
              )) : <tr><td colSpan={3} className="text-[var(--muted)] p-3.5">No discounts given yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <SectionHead title="Lead pipeline aging" count="how many leads are stuck at each stage, and for how long" />
      <div className="grid grid-cols-2 gap-3.5 mb-2 max-md:grid-cols-1">
        <div className="card" style={{ height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stageAging.map(s => ({ name: s.stage, days: s.avgAge }))}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} label={{ value: 'avg days', angle: -90, position: 'insideLeft', fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="days" name="Average days waiting" fill="var(--gold)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="card p-0 overflow-auto">
          <table>
            <thead><tr><th>Stage</th><th>Leads</th><th>Avg. age</th><th>Oldest</th></tr></thead>
            <tbody>
              {stageAging.map(s => (
                <tr key={s.stage}>
                  <td className="font-medium">{s.stage}</td>
                  <td className="font-mono-ui text-xs">{s.count}</td>
                  <td className="font-mono-ui text-xs" style={{ color: s.avgAge >= 7 ? 'var(--red)' : s.avgAge >= 3 ? 'var(--gold)' : 'var(--green)' }}>{s.avgAge} days</td>
                  <td className="text-[12px]">{s.oldest ? `${s.oldest.name} (${Math.floor((Date.now() - new Date(s.oldest.createdAt).getTime()) / 86400000)}d)` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {staleLeads.length > 0 && (
        <div className="card mb-2" style={{ background: 'var(--red-50)' }}>
          <div className="text-[12.5px] font-medium mb-1.5" style={{ color: 'var(--red)' }}>{staleLeads.length} lead{staleLeads.length > 1 ? 's have' : ' has'} been sitting a week or more without moving forward</div>
          <div className="flex flex-wrap gap-2">
            {staleLeads.slice(0, 8).map(l => (
              <span key={l.id} className="text-[11.5px] px-2 py-1 rounded-full" style={{ background: '#fff', border: '1px solid var(--red)', color: 'var(--red)' }}>
                {l.name} — {Math.floor((Date.now() - new Date(l.createdAt).getTime()) / 86400000)}d in {l.stage}
              </span>
            ))}
            {staleLeads.length > 8 && <span className="text-[11.5px] text-[var(--faint)] self-center">+{staleLeads.length - 8} more</span>}
          </div>
        </div>
      )}

      <SectionHead title="Weekly performance comparison" count="this week (Mon–today), all sales staff" />
      <div className="card" style={{ height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeklyData}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="leads" name="Leads this week" fill="var(--gold)" radius={[6, 6, 0, 0]} />
            <Bar dataKey="closed" name="Closed this week" fill="var(--navy)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <SectionHead title="Monthly business trend" count="net profit by month — is the business going up or down" />
      <div className="card" style={{ height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trendData}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Line type="monotone" dataKey="net" stroke="var(--navy)" strokeWidth={2} dot={{ r: 4, fill: 'var(--navy)' }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <SectionHead title="Office expenses breakdown" count="by category, all-time" />
      <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
        <div className="card" style={{ height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={breakdownData} layout="vertical">
              <CartesianGrid stroke="var(--line)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11 }} /><YAxis dataKey="category" type="category" tick={{ fontSize: 10 }} width={90} />
              <Tooltip /><Bar dataKey="amount" fill="var(--gold)" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="card p-0 overflow-auto">
          <table>
            <thead><tr><th>Category</th><th>Amount</th><th>% of total</th></tr></thead>
            <tbody>
              {breakdownData.length ? breakdownData.map(({ category, amount }) => (
                <tr key={category}><td className="font-medium">{category}</td><td className="font-mono-ui text-xs">{money(amount)}</td><td className="font-mono-ui text-xs">{Math.round(amount / totalExpense * 100)}%</td></tr>
              )) : <tr><td colSpan={3} className="text-[var(--muted)] p-3.5">No expenses recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <SectionHead title="Bank accounts & cash" count="accounts in the Daily Book work out their own balance — older ones are typed in" action={
        <button className="btn btn-sm ml-auto" onClick={() => setShowBank(true)}>+ Add account</button>
      } />
      <div className="card mb-3.5" style={{ background: 'var(--gold-50)' }}>
        <div className="text-[12.5px]" style={{ color: '#6b4e10' }}>Accounts switched on in the Daily Book show a balance worked out from their entries (change them in Finance → Daily Book → Accounts &amp; statements). Older accounts keep the balance you typed. Pulling live balances from an actual bank requires that bank&apos;s Open Banking API and their formal approval.</div>
      </div>
      <div className="card p-0 overflow-auto">
        <table>
          <thead><tr><th>Bank / account</th><th>Account title</th><th>Account no.</th><th>Balance</th><th></th></tr></thead>
          <tbody>
            {bankAccounts.map(b => (
              <tr key={b.id}>
                <td className="font-medium">{b.bankName}</td><td>{b.accountTitle}</td><td className="font-mono-ui text-xs">{b.accountNumber}</td>
                <td>{isTracked(b)
                  ? <span className="font-mono-ui text-xs font-bold" title="Worked out from the Daily Book">{b.code} · {money(balanceEnd(b, today(), moves))}</span>
                  : <input className="font-mono-ui w-32" type="number" value={b.balance} onChange={e => updateBank(b.id, e.target.value)} />}</td>
                <td>{isTracked(b)
                  ? <button className="btn btn-sm btn-ghost" disabled title="Accounts in the Daily Book are kept, so past balances stay right">Remove</button>
                  : <button className="btn btn-sm btn-ghost btn-danger" onClick={() => deleteBank(b.id)}>Remove</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SectionHead title="Journal vouchers (JV)" count={`${journalVouchers.length} entries — manual adjustments, kept separate from the automatic ledger`} action={
        <button className="btn btn-sm ml-auto" onClick={() => setShowJv(true)}>+ New JV</button>
      } />
      <div className="card p-0 overflow-auto">
        <table>
          <thead><tr><th>Date</th><th>Debit account</th><th>Credit account</th><th>Amount</th><th>Narration</th><th></th></tr></thead>
          <tbody>
            {[...journalVouchers].sort((a, b) => b.date.localeCompare(a.date)).map(j => (
              <tr key={j.id}>
                <td className="font-mono-ui text-xs">{fmtDate(j.date)}</td><td>{j.debitAccount}</td><td>{j.creditAccount}</td>
                <td className="font-mono-ui text-xs">{money(j.amount)}</td><td className="text-[var(--muted)]">{j.narration}</td>
                <td><button className="btn btn-sm btn-ghost btn-danger" onClick={() => deleteJv(j.id)}>Delete</button></td>
              </tr>
            ))}
            {!journalVouchers.length && <tr><td colSpan={6} className="text-[var(--muted)] p-3.5">No journal vouchers yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <SectionHead title="Loans" count="money you've lent out, or borrowed — tracked in the Daily Book" />
      <div className="card p-4 flex items-center gap-3 flex-wrap" data-testid="reports-loans-pointer">
        <div className="text-[13px] flex-1" style={{ minWidth: 240 }}>
          {loans.length
            ? <>Lent out and still to recover: <b>{money(loansGivenOutstanding)}</b> · borrowed and still to pay back: <b>{money(loansTakenOutstanding)}</b>.</>
            : <>No loans recorded yet.</>}
          {' '}Payments, due dates and the account each payment went into are now kept in <b>Daily Book → Loans</b>.
        </div>
        {openLoans && <button className="btn btn-primary btn-sm" onClick={openLoans} data-testid="reports-open-loans">Open Loans →</button>}
      </div>

      <SectionHead title="Personal expenses" count={`${money(totalPersonalExpenses)} total — kept separate from business costs`} action={
        <button className="btn btn-sm ml-auto" onClick={() => setShowPersonalExpense(true)}>+ Add personal expense</button>
      } />
      <div className="card mb-3.5" style={{ background: 'var(--gold-50)' }}>
        <div className="text-[12.5px]" style={{ color: '#6b4e10' }}>Money drawn out for personal use, kept separate here so it never gets mixed into real business expenses or distorts your profit numbers. When you choose the account, it also comes out of that account in the Daily Book, so every balance and monthly opening / closing stays right.</div>
      </div>
      <div className="card p-0 overflow-auto">
        <table>
          <thead><tr><th>Date</th><th>Person</th><th>Category</th><th>Amount</th><th>Note</th><th></th></tr></thead>
          <tbody>
            {[...personalExpenses].sort((a, b) => b.date.localeCompare(a.date)).map(p => (
              <tr key={p.id} data-testid="personal-row">
                <td className="font-mono-ui text-xs">{fmtDate(p.date)}</td>
                <td className="font-medium">{p.person}</td>
                <td>{p.category}</td>
                <td className="font-mono-ui text-xs">{money(p.amount)}</td>
                <td className="text-[var(--muted)]">{p.note}{p.account && bankAccounts.find(a => a.id === p.account) ? <div className="text-[11.5px]" data-testid="personal-account">taken from {bankAccounts.find(a => a.id === p.account)!.bankName}</div> : null}</td>
                <td><button className="btn btn-sm btn-ghost btn-danger" onClick={() => { const next = removePersonal({ personalExpenses, transactions, transfers }, p.id); setPersonalExpenses(() => next.personalExpenses); setTransactions(() => next.transactions); toast(p.txId ? 'Removed — the account balance is back where it was' : 'Removed'); }} data-testid="personal-delete">Delete</button></td>
              </tr>
            ))}
            {!personalExpenses.length && <tr><td colSpan={6} className="text-[var(--muted)] p-3.5">No personal expenses recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
        <div>
          <SectionHead title="Head Manager PIN" />
          <div className="card">
            <Field label="Change Head Manager login PIN"><input type="password" value={pinInput} onChange={e => setPinInput(e.target.value)} maxLength={8} /></Field>
            <button className="btn btn-sm" onClick={savePin}>Save new PIN</button>
          </div>
        </div>
        <div>
          <SectionHead title="Annual revenue goal" />
          <div className="card">
            <Field label="Target for this year (PKR)"><input type="number" value={goalInput} onChange={e => setGoalInput(e.target.value)} /></Field>
            <button className="btn btn-sm" onClick={saveGoal}>Save goal</button>
          </div>
        </div>
      </div>

      <Modal open={showBank} onClose={() => setShowBank(false)}><BankForm onClose={() => setShowBank(false)} /></Modal>
      <Modal open={showJv} onClose={() => setShowJv(false)}><JvForm onClose={() => setShowJv(false)} /></Modal>
      <Modal open={showPersonalExpense} onClose={() => setShowPersonalExpense(false)}><PersonalExpenseForm onClose={() => setShowPersonalExpense(false)} /></Modal>
    </div>
  );
}

function Metric({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="card">
      <div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)]">{label}</div>
      <div className="font-display text-[26px] font-semibold mt-1.5" style={{ color }}>{value}</div>
    </div>
  );
}

function BankForm({ onClose }: { onClose: () => void }) {
  const { setBankAccounts } = useAppData();
  const toast = useToast();
  const [bankName, setBankName] = useState(''); const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState(''); const [balance, setBalance] = useState(0);

  function save() {
    if (!bankName.trim()) { toast('Enter a bank name'); return; }
    setBankAccounts(prev => [...prev, { id: genId('bk'), bankName, accountTitle, accountNumber: accountNumber || '—', balance }]);
    toast('Account added');
    onClose();
  }

  return (
    <>
      <ModalTitle>Add bank account</ModalTitle>
      <Field label='Bank name (or "Cash in hand")'><input value={bankName} onChange={e => setBankName(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Account title"><input value={accountTitle} onChange={e => setAccountTitle(e.target.value)} /></Field>
        <Field label="Account number"><input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} /></Field>
      </div>
      <Field label="Current balance (PKR)"><input type="number" value={balance} onChange={e => setBalance(Number(e.target.value))} /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Add account</button>
      </ModalFoot>
    </>
  );
}

function JvForm({ onClose }: { onClose: () => void }) {
  const { setJournalVouchers } = useAppData();
  const toast = useToast();
  const [date, setDate] = useState(today()); const [debitAccount, setDebitAccount] = useState('');
  const [creditAccount, setCreditAccount] = useState(''); const [amount, setAmount] = useState(0); const [narration, setNarration] = useState('');

  function save() {
    if (amount <= 0) { toast('Enter an amount'); return; }
    setJournalVouchers(prev => [...prev, { id: genId('jv'), date, debitAccount: debitAccount || '—', creditAccount: creditAccount || '—', amount, narration }]);
    toast('Journal voucher saved');
    onClose();
  }

  return (
    <>
      <ModalTitle>New journal voucher</ModalTitle>
      <Field label="Date"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Debit account"><input value={debitAccount} onChange={e => setDebitAccount(e.target.value)} /></Field>
        <Field label="Credit account"><input value={creditAccount} onChange={e => setCreditAccount(e.target.value)} /></Field>
      </div>
      <Field label="Amount (PKR)"><input type="number" value={amount} onChange={e => setAmount(Number(e.target.value))} /></Field>
      <Field label="Narration"><input value={narration} onChange={e => setNarration(e.target.value)} /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save JV</button>
      </ModalFoot>
    </>
  );
}

function PersonalExpenseForm({ onClose }: { onClose: () => void }) {
  const { personalExpenses, setPersonalExpenses, transactions, setTransactions, transfers, bankAccounts } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = trackedAccounts(bankAccounts);
  const [date, setDate] = useState(todayStr); const [person, setPerson] = useState('');
  const [amount, setAmount] = useState(0); const [category, setCategory] = useState(PERSONAL_TYPES[0]);
  const [note, setNote] = useState('');
  const [account, setAccount] = useState(defaultAccount(bankAccounts)?.id || '');
  // what the account will hold afterwards — shown so a wrong amount is noticed before saving
  const acc = tracked.find(a => a.id === account);
  const after = acc && amount > 0 ? Math.round((balanceEnd(acc, date || todayStr, movements(bankAccounts, transactions, transfers)) - amount) * 100) / 100 : null;

  function save() {
    const err = checkPersonal({ date, person, amount, account }, bankAccounts, todayStr);
    if (err) { toast(err); return; }
    const next = addPersonal({ personalExpenses, transactions, transfers }, { date, person, amount, category, note, account });
    setPersonalExpenses(() => next.personalExpenses); setTransactions(() => next.transactions);
    toast(account ? 'Personal expense recorded — the account balance is updated' : 'Personal expense recorded');
    onClose();
  }

  return (
    <>
      <ModalTitle>Add personal expense</ModalTitle>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" value={date} max={todayStr} onChange={e => setDate(e.target.value)} data-testid="pe-date" /></Field>
        <Field label="Amount (PKR)"><input type="number" value={amount || ''} onChange={e => setAmount(Number(e.target.value))} data-testid="pe-amount" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Person"><input value={person} onChange={e => setPerson(e.target.value)} placeholder="Who took this out" data-testid="pe-person" /></Field>
        <Field label="Category">
          <select value={category} onChange={e => setCategory(e.target.value)} data-testid="pe-category">
            {PERSONAL_TYPES.map(c => <option key={c}>{c}</option>)}
          </select>
        </Field>
      </div>
      {tracked.length > 0 && (
        <Field label="Taken from (company account)">
          <select value={account} onChange={e => setAccount(e.target.value)} data-testid="pe-account">
            {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
          </select>
          {after !== null && <div className="text-[12.5px] mt-1" style={{ color: after < 0 ? '#B5433A' : 'var(--muted)' }} data-testid="pe-after">After this, <b>{acc!.bankName}</b> will hold <b>{money(after)}</b>{after < 0 ? ' — below zero. Check the amount, or move money in first.' : '.'} It is written in the Daily Book on this date and is not a business cost.</div>}
        </Field>
      )}
      <Field label="Note"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Optional" data-testid="pe-note" /></Field>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="pe-save">Save expense</button>
      </ModalFoot>
    </>
  );
}
