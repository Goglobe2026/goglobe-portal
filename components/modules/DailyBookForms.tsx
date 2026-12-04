'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, genId, today } from '@/lib/constants';
import type { AccountKind, BankAccount, Transaction, Transfer } from '@/lib/types';
import {
  EXPENSE_GROUPS, INCOME_CATEGORIES, KIND_LABEL, QUICK_EXPENSES, QUICK_INCOME, KIND_ORDER, accountLabel, balanceEnd, checkEntry, defaultAccount, kindOf, movements, nextCode, nextVoucher, prefixFor,
  r2, setupSuggestion, trackedAccounts, type AccountDraft, type MoveKind, type Movement,
} from '@/lib/dailybook';
import { Modal, ModalTitle, ModalFoot, Field } from '@/components/ui/Primitives';
import { Callout } from '@/components/ui/Kit';
import { PERSONAL_CATEGORY } from '@/lib/finance';
import { PERSONAL_TYPES, addPersonal, checkPersonal } from '@/lib/personal';
import { useToast } from '@/components/ui/Toast';

// ---------------------------------------------------------------------------
// The two forms of the Daily Book: one for an entry (money in, money out, or a move between accounts),
// and one for switching the accounts on / changing their numbers and opening balances.
// ---------------------------------------------------------------------------

const TITLE: Record<MoveKind, string> = { in: 'Money in', out: 'Money out', move: 'Move money between accounts' };

export function EntryModal({ kind, edit, startDate, startCategory, onClose, go }: { kind: MoveKind; edit?: Movement; startDate?: string; startCategory?: string; onClose: () => void; go?: (tab: string) => void }) {
  const { bankAccounts, transactions, setTransactions, transfers, setTransfers, personalExpenses, setPersonalExpenses } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const def = defaultAccount(bankAccounts);
  const oldTx = edit?.src === 'tx' ? transactions.find(t => t.id === edit.id) : undefined;
  const oldMove = edit?.src === 'transfer' ? transfers.find(t => t.id === edit.id) : undefined;

  const [date, setDate] = useState(edit?.date || startDate || todayStr);
  const [amount, setAmount] = useState<number>(edit?.amount || 0);
  const [account, setAccount] = useState(edit ? edit.account : def?.id || '');
  const [toAccount, setToAccount] = useState(edit?.toAccount || '');
  const [category, setCategory] = useState(edit && edit.kind !== 'move' ? edit.category : startCategory || (kind === 'in' ? INCOME_CATEGORIES[0] : EXPENSE_GROUPS[0].items[0]));
  const [who, setWho] = useState(edit?.who || '');
  const [note, setNote] = useState(edit?.note || '');
  const [pType, setPType] = useState(PERSONAL_TYPES[0]);
  const personal = kind === 'out' && category === PERSONAL_CATEGORY && !edit;   // money taken for personal use — also written in Personal expenses

  const moves = useMemo(() => movements(bankAccounts, transactions, transfers), [bankAccounts, transactions, transfers]);
  // what the account will hold after this entry — shown so a wrong amount is noticed before saving
  const after = (id: string, sign: 1 | -1) => {
    const a = bankAccounts.find(x => x.id === id); if (!a || !tracked.some(t => t.id === id)) return null;
    const others = moves.filter(m => m.key !== edit?.key);
    return r2(balanceEnd(a, date || todayStr, others) + sign * (Number(amount) || 0));
  };
  const fromAfter = kind === 'in' ? after(account, 1) : after(account, -1);
  const low = kind !== 'in' && fromAfter !== null && fromAfter < 0 && Number(amount) > 0;

  function save() {
    const err = checkEntry({ kind, date, amount, account, toAccount, category, who }, bankAccounts, todayStr);
    if (err) { toast(err); return; }
    const amt = r2(amount);
    if (kind === 'move') {
      const used = transfers.map(t => t.voucher);
      if (oldMove) {
        setTransfers(prev => prev.map(t => t.id === oldMove.id ? { ...t, date, from: account, to: toAccount, amount: amt, note: note.trim() } : t));
      } else {
        const row: Transfer = { id: genId('tr'), date, from: account, to: toAccount, amount: amt, note: note.trim(), voucher: nextVoucher('TV', used) };
        setTransfers(prev => [...prev, row]);
      }
      toast('Money moved');
    } else if (personal) {
      const perr = checkPersonal({ date, person: who, amount: amt, account }, bankAccounts, todayStr);
      if (perr) { toast(perr); return; }
      const next = addPersonal({ personalExpenses, transactions, transfers }, { date, person: who, amount: amt, category: pType, note, account });
      setPersonalExpenses(() => next.personalExpenses); setTransactions(() => next.transactions);
      toast('Personal withdrawal recorded — account balance and Personal expenses are updated');
    } else if (oldTx) {
      setTransactions(prev => prev.map(t => t.id === oldTx.id ? { ...t, date, amount: amt, category, party: who.trim(), note: note.trim(), account: account || undefined } : t));
      toast('Entry updated');
    } else {
      const row: Transaction = {
        id: genId('tx'), date, type: kind === 'in' ? 'Income' : 'Expense', category, party: who.trim(), amount: amt, note: note.trim(),
        ...(account ? { account } : {}), voucher: nextVoucher(prefixFor(kind), transactions.map(t => t.voucher)),
      };
      setTransactions(prev => [...prev, row]);
      toast(kind === 'in' ? 'Money in recorded' : 'Expense recorded');
    }
    onClose();
  }

  const accountOptions = tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>);
  return (
    <>
      <ModalTitle>{edit ? `Change entry${edit.voucher ? ` — ${edit.voucher}` : ''}` : TITLE[kind]}</ModalTitle>
      {kind === 'in' && !edit && (
        <Callout tone="info" title="Money from a client?">
          <span className="text-[13px]">Press <b>Received</b> next to the client on the <b>Money</b> page (or <b>Cases → Record payment</b>) so their balance goes down by itself — you choose the account there too. Use this form for other money coming in.</span>
          {go && <div className="mt-2"><button className="btn btn-sm" onClick={() => { onClose(); go('money'); }}>Show the clients who owe us →</button></div>}
        </Callout>
      )}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <Field label="Date"><input type="date" value={date} max={todayStr} onChange={e => setDate(e.target.value)} data-testid="entry-date" /></Field>
        <Field label="Amount (PKR)"><input type="number" min={0} value={amount || ''} onChange={e => setAmount(Number(e.target.value))} data-testid="entry-amount" autoFocus /></Field>
      </div>
      {kind === 'move' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Take money out of">
            <select value={account} onChange={e => setAccount(e.target.value)} data-testid="entry-from">
              <option value="">Choose…</option>{accountOptions}
            </select>
          </Field>
          <Field label="Put it into">
            <select value={toAccount} onChange={e => setToAccount(e.target.value)} data-testid="entry-to">
              <option value="">Choose…</option>{accountOptions}
            </select>
          </Field>
        </div>
      ) : (
        <>
        {!edit && !personal && (
          <div className="mb-3" data-testid="quick-cats">
            <div className="text-[12px] font-semibold text-[var(--muted)] mb-1.5">{kind === 'in' ? 'Press what it is for' : 'Press what you paid for'}</div>
            <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))' }}>
              {(kind === 'in' ? QUICK_INCOME : QUICK_EXPENSES).map(q => {
                const on = category === q.cat;
                return (
                  <button key={q.cat} type="button" onClick={() => setCategory(q.cat)} data-testid={`quick-${q.cat}`} aria-pressed={on}
                    className="rounded-xl px-2 py-2 text-[12px] font-semibold flex flex-col items-center gap-0.5 text-center leading-tight"
                    style={{ border: `1.5px solid ${on ? (kind === 'in' ? '#0B6E4F' : '#B5433A') : 'var(--line)'}`, background: on ? (kind === 'in' ? '#E4F5EC' : '#FBE9E6') : '#fff', cursor: 'pointer', color: on ? (kind === 'in' ? '#0B6E4F' : '#B5433A') : '#33405a' }}>
                    <span style={{ fontSize: 20 }} aria-hidden>{q.icon}</span>{q.cat}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={kind === 'in' ? 'What is it for?' : 'Category'}>
            <select value={category} onChange={e => setCategory(e.target.value)} data-testid="entry-category">
              {kind === 'in'
                ? INCOME_CATEGORIES.map(c => <option key={c}>{c}</option>)
                : EXPENSE_GROUPS.filter(g => !edit || g.label !== 'Personal use').map(g => <optgroup key={g.label} label={g.label}>{g.items.map(c => <option key={c}>{c}</option>)}</optgroup>)}
              {edit && edit.kind !== 'move' && !(kind === 'in' ? INCOME_CATEGORIES : EXPENSE_GROUPS.flatMap(g => g.items)).includes(edit.category) && <option>{edit.category}</option>}
            </select>
            <div className="text-[11.5px] text-[var(--muted)] mt-1">{personal ? <>Money taken for personal use. It lowers the account, shows in <b>Personal expenses</b>, and is <b>not</b> a business cost.</> : <>Lending, borrowing or a loan payment? Use the <b>Loans</b> tab so the loan balance stays right.</>}</div>
          </Field>
          {tracked.length > 0 && (
            <Field label={kind === 'in' ? 'Received into' : 'Paid from'}>
              <select value={account} onChange={e => setAccount(e.target.value)} data-testid="entry-account">
                <option value="">Choose…</option>{accountOptions}
              </select>
            </Field>
          )}
        </div>
        </>
      )}
      {kind !== 'move' && <Field label={kind === 'in' ? 'Received from' : personal ? 'Who took it' : 'Paid to'}><input value={who} onChange={e => setWho(e.target.value)} placeholder={kind === 'in' ? 'Name' : personal ? 'e.g. Head Manager' : 'e.g. landlord, shop, person'} data-testid="entry-who" /></Field>}
      {personal && <Field label="What kind of personal money is it?"><select value={pType} onChange={e => setPType(e.target.value)} data-testid="entry-ptype">{PERSONAL_TYPES.map(c => <option key={c}>{c}</option>)}</select></Field>}
      <Field label="Note (optional)"><input value={note} onChange={e => setNote(e.target.value)} placeholder="A few words so you remember what this was" data-testid="entry-note" /></Field>
      {kind === 'move' && (
        <div className="flex gap-2 flex-wrap -mt-1 mb-3">
          {([['cash', 'bank', 'Cash → Bank'], ['bank', 'cash', 'Bank → Cash'], ['bank', 'savings', 'Bank → Savings'], ['cash', 'savings', 'Cash → Savings']] as const).map(([f, t, label]) => {
            const fa = tracked.find(a => kindOf(a) === f); const ta = tracked.find(a => kindOf(a) === t);
            if (!fa || !ta) return null;
            return <button key={label} type="button" className="btn btn-sm btn-ghost" onClick={() => { setAccount(fa.id); setToAccount(ta.id); }}>{label}</button>;
          })}
        </div>
      )}
      {account && Number(amount) > 0 && fromAfter !== null && (
        <div className="text-[12.5px] mb-3 rounded-xl px-3 py-2" style={{ background: low ? '#FCF1DC' : 'var(--accent-soft)', color: low ? '#8A5A00' : '#33405a' }} data-testid="entry-after">
          After this, <b>{bankAccounts.find(a => a.id === account)?.bankName}</b> will hold <b>{money(fromAfter)}</b>{low ? ' — that is below zero. Check the amount, or move money in first.' : '.'}
          {kind === 'move' && toAccount && after(toAccount, 1) !== null && <> <b>{bankAccounts.find(a => a.id === toAccount)?.bankName}</b> will hold <b>{money(after(toAccount, 1)!)}</b>.</>}
        </div>
      )}
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="entry-save">{edit ? 'Save changes' : kind === 'move' ? 'Move money' : 'Save entry'}</button>
      </ModalFoot>
    </>
  );
}

// ---------------------------------------------------------------------------
// Accounts: switch the Daily Book on, add an account, change a number or an opening balance.
// ---------------------------------------------------------------------------

interface Row extends AccountDraft { date: string; key: string }

export function SetupModal({ onClose }: { onClose: () => void }) {
  const { bankAccounts, setBankAccounts } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const [rows, setRows] = useState<Row[]>(() => {
    const byId = new Map(bankAccounts.map(a => [a.id, a]));
    return setupSuggestion(bankAccounts).map((d, i) => ({ ...d, date: (d.id && byId.get(d.id)?.openingDate) || todayStr, key: d.id || `new${i}` }));
  });
  const first = !bankAccounts.some(a => typeof a.opening === 'number');
  const set = (key: string, patch: Partial<Row>) => setRows(prev => prev.map(r => r.key === key ? { ...r, ...patch } : r));

  function addRow(kind: AccountKind) {
    const fake = rows.map(r => ({ code: r.code }) as BankAccount);
    const code = nextCode(fake, kind);
    setRows(prev => [...prev, { bankName: '', accountTitle: '', accountNumber: '—', kind, code, opening: 0, date: todayStr, key: `n${Date.now()}${prev.length}` }]);
  }

  function save() {
    const codes = rows.map(r => r.code.trim());
    if (rows.some(r => !r.bankName.trim())) { toast('Give every account a name'); return; }
    if (codes.some(c => !/^\d{3,6}$/.test(c))) { toast('Account numbers must be 3 to 6 digits, like 1001'); return; }
    if (new Set(codes).size !== codes.length) { toast('Two accounts have the same number'); return; }
    if (rows.some(r => !(Number.isFinite(r.opening)) || r.opening < 0)) { toast('Opening balance cannot be negative'); return; }
    if (rows.some(r => !r.date || r.date > todayStr)) { toast('Opening date must be today or earlier'); return; }
    setBankAccounts(prev => {
      const known = new Set(prev.map(a => a.id));
      const updated = prev.map(a => {
        const r = rows.find(x => x.id === a.id); if (!r) return a;
        return { ...a, bankName: r.bankName.trim(), accountNumber: r.accountNumber.trim() || '—', kind: r.kind, code: r.code.trim(), opening: r2(r.opening), openingDate: r.date, balance: r2(r.opening) };
      });
      const added: BankAccount[] = rows.filter(r => !r.id || !known.has(r.id)).map(r => ({
        id: genId('bk'), bankName: r.bankName.trim(), accountTitle: r.accountTitle.trim() || r.bankName.trim(), accountNumber: r.accountNumber.trim() || '—',
        balance: r2(r.opening), kind: r.kind, code: r.code.trim(), opening: r2(r.opening), openingDate: r.date,
      }));
      return [...updated, ...added];
    });
    toast(first ? 'Daily Book is on' : 'Accounts saved');
    onClose();
  }

  const input = { className: 'font-mono-ui', style: { width: '100%' } } as const;
  return (
    <>
      <ModalTitle>{first ? 'Switch on the Daily Book' : 'Accounts'}</ModalTitle>
      <Callout tone="info" title="How this works">
        <div className="text-[13px] leading-relaxed">
          Every account gets a <b>number</b>. Tell the book how much is in each one on the day it starts — that is the <b>opening balance</b>. From then on, every entry says which account it touched, and the balance of each account is worked out by itself, every day.
          Money <b>entries dated before an account’s start day are not counted</b> in that account.
        </div>
      </Callout>
      <div className="overflow-auto mt-3" style={{ maxHeight: '48vh' }}>
        <table data-testid="setup-table">
          <thead><tr><th style={{ width: 96 }}>Number</th><th>Name</th><th style={{ width: 175 }}>Type</th><th style={{ width: 130 }}>Opening balance</th><th style={{ width: 140 }}>As on day</th><th style={{ width: 30 }} /></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key} data-testid="setup-row">
                <td><input {...input} value={r.code} onChange={e => set(r.key, { code: e.target.value.replace(/\D/g, '') })} aria-label="Account number" data-testid="setup-code" /></td>
                <td>
                  <input value={r.bankName} onChange={e => set(r.key, { bankName: e.target.value })} placeholder="e.g. Meezan Bank" aria-label="Account name" data-testid="setup-name" style={{ width: '100%' }} />
                  {r.kind !== 'cash' && r.kind !== 'savings' && <input value={r.accountNumber === '—' ? '' : r.accountNumber} onChange={e => set(r.key, { accountNumber: e.target.value })} placeholder="Bank account no. (optional)" aria-label="Bank account number" style={{ width: '100%', marginTop: 4, fontSize: 12 }} />}
                </td>
                <td><select value={r.kind} onChange={e => set(r.key, { kind: e.target.value as AccountKind })} aria-label="Type">{KIND_ORDER.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></td>
                <td><input {...input} type="number" min={0} value={r.opening} onChange={e => set(r.key, { opening: Number(e.target.value) })} aria-label="Opening balance" data-testid="setup-opening" /></td>
                <td><input type="date" max={todayStr} value={r.date} onChange={e => set(r.key, { date: e.target.value })} aria-label="Opening date" style={{ width: '100%' }} /></td>
                <td>{!r.id && <button className="btn btn-sm btn-ghost btn-danger" title="Remove this row" onClick={() => setRows(prev => prev.filter(x => x.key !== r.key))}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2 flex-wrap mt-3">
        <button className="btn btn-sm" onClick={() => addRow('bank')} data-testid="setup-add-bank">+ Bank</button>
        <button className="btn btn-sm" onClick={() => addRow('wallet')}>+ Mobile wallet</button>
        <button className="btn btn-sm" onClick={() => addRow('savings')}>+ Savings</button>
        <button className="btn btn-sm" onClick={() => addRow('cash')}>+ Cash</button>
      </div>
      <p className="text-[12px] text-[var(--muted)] mt-3 mb-1">Money that clients have been charged but have not paid yet is <b>not</b> typed here. It is shown by itself as “Client balances (to come)”, number 3001, and moves into an account on the day the client pays.</p>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="setup-save">{first ? 'Switch on' : 'Save accounts'}</button>
      </ModalFoot>
    </>
  );
}

export function SetupDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} wide><SetupModal onClose={onClose} /></Modal>;
}
