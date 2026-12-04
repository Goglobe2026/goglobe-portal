'use client';
import { Fragment, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, genId, today } from '@/lib/constants';
import { EXPENSE_GROUPS, accountLabel, trackedAccounts } from '@/lib/dailybook';
import { BILL_STARTERS, REPEATS, REPEAT_LABEL, billLeft, billStatus, billsSummary, checkBill, makeBill, sortBills, type BillDraft } from '@/lib/bills';
import type { Bill, BillRepeat } from '@/lib/types';
import { Modal, ModalTitle, ModalFoot, Field } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

// Bills & regular payments: rent, electricity, internet, ad vendors, suppliers. Entered once with a due date;
// “Pay” (in the page that owns this card) writes the expense and moves a repeating bill on to its next date.

const NAVY = 'var(--accent-ink)';
const GREEN = '#0B6E4F', RED = '#B5433A', AMBER = '#8a5a12';
const th: CSSProperties = { background: NAVY, color: '#fff', padding: '9px 11px', fontSize: 12, fontWeight: 700, textAlign: 'left', whiteSpace: 'nowrap' };
const td: CSSProperties = { padding: '9px 11px', fontSize: 13, borderBottom: '1px solid #E3E8EF', verticalAlign: 'middle' };
const CATEGORIES = EXPENSE_GROUPS.filter(g => g.label !== 'Personal use').flatMap(g => g.items);

const CHIP: Record<string, { bg: string; fg: string }> = {
  overdue: { bg: '#FCEBE8', fg: RED }, today: { bg: '#FFF4D6', fg: AMBER }, soon: { bg: '#FFF4D6', fg: AMBER }, later: { bg: '#E4F5EC', fg: GREEN }, done: { bg: '#EEF1F4', fg: '#5b6b7c' },
};

export function BillsCard({ onPay }: { onPay: (b: Bill) => void }) {
  const { bills, setBills, transactions } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const [form, setForm] = useState<{ bill?: Bill; start?: Partial<BillDraft> } | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const sum = useMemo(() => billsSummary(bills, todayStr), [bills, todayStr]);
  const list = sortBills(bills).filter(b => showDone || b.active);
  const doneN = bills.filter(b => !b.active).length;

  function stop(b: Bill) {
    if (sure !== b.id) { setSure(b.id); return; }
    setSure(null);
    if (!b.payments.length) setBills(prev => prev.filter(x => x.id !== b.id));
    else setBills(prev => prev.map(x => x.id === b.id ? { ...x, active: false } : x));
    toast(b.payments.length ? 'Bill stopped — its payment history is kept' : 'Bill removed');
  }

  return (
    <div data-testid="bills-card" style={{ border: '1px solid var(--line)', borderRadius: 14, background: '#fff', padding: 16, marginTop: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: NAVY }}>Bills &amp; regular payments</div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Rent, electricity, internet, ad vendors, suppliers — put each one in once with its due date. Press <b>Pay</b> when it is paid and the entry is written for you.</div>
        </div>
        <button className="btn btn-primary" onClick={() => setForm({})} data-testid="bill-add">+ Add a bill</button>
      </div>

      {sum.openN > 0 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '12px 0 4px' }} data-testid="bills-summary">
          <span className="stamp" style={{ color: sum.overdueN ? RED : GREEN, background: sum.overdueN ? '#FCEBE8' : '#E4F5EC', borderColor: 'transparent' }} data-testid="bills-late"><span className="stamp-dot" />{sum.overdueN ? `${sum.overdueN} late · ${money(sum.overdue)}` : 'Nothing late'}</span>
          <span className="stamp" style={{ color: AMBER, background: '#FFF4D6', borderColor: 'transparent' }} data-testid="bills-soon"><span className="stamp-dot" />Due in the next 7 days: {sum.soonN ? `${sum.soonN} · ${money(sum.soon)}` : 'none'}</span>
          <span className="stamp" style={{ color: NAVY, background: '#EEF1F4', borderColor: 'transparent' }} data-testid="bills-month"><span className="stamp-dot" />Still to pay this month: {money(sum.monthTotal)}</span>
        </div>
      )}

      {bills.length === 0 ? (
        <div style={{ marginTop: 14 }} data-testid="bills-empty">
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>No bills yet. Press the one you pay regularly and fill the amount and the date:</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {BILL_STARTERS.map(s => <button key={s.title} className="btn btn-sm" data-testid="bill-starter" onClick={() => setForm({ start: { title: s.title, category: s.category, repeat: s.repeat } })}>{s.icon} {s.title}</button>)}
          </div>
        </div>
      ) : (
        <div style={{ overflowX: 'auto', marginTop: 12, borderRadius: 10, border: '1px solid var(--line)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
            <thead><tr><th style={th}>Status</th><th style={th}>Bill</th><th style={th}>Repeats</th><th style={th}>Next due</th><th style={{ ...th, textAlign: 'right' }}>Amount</th><th style={th} /></tr></thead>
            <tbody>
              {list.map(b => {
                const st = billStatus(b, todayStr), c = CHIP[st.state];
                return (
                  <Fragment key={b.id}>
                    <tr data-testid="bill-row" data-bill={b.id} data-state={st.state} style={{ opacity: b.active ? 1 : .6 }}>
                      <td style={td}><span className="stamp" style={{ color: c.fg, background: c.bg, borderColor: 'transparent' }}><span className="stamp-dot" />{st.label}</span></td>
                      <td style={td}><b>{b.title}</b><div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{b.payee ? `${b.payee} · ` : ''}{b.category}</div></td>
                      <td style={td}>{REPEAT_LABEL[b.repeat]}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{b.active ? fmtDate(b.dueDate) : '—'}</td>
                      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{money(b.active ? billLeft(b) : b.amount)}{(b.partPaid || 0) > 0 && b.active && <div style={{ fontSize: 11, fontWeight: 400, color: AMBER }}>part paid</div>}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {b.active && <button className="btn btn-sm btn-primary" data-testid="bill-pay" onClick={() => onPay(b)}>Pay</button>}{' '}
                        {b.active && <button className="btn btn-sm btn-ghost" data-testid="bill-edit" onClick={() => setForm({ bill: b })}>Edit</button>}{' '}
                        {b.payments.length > 0 && <button className="btn btn-sm btn-ghost" data-testid="bill-history" onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Hide' : 'History'}</button>}{' '}
                        {b.active && <button className="btn btn-sm btn-ghost btn-danger" data-testid="bill-stop" onClick={() => stop(b)} onBlur={() => setSure(null)}>{sure === b.id ? 'Sure?' : b.payments.length ? 'Stop' : 'Remove'}</button>}
                      </td>
                    </tr>
                    {open === b.id && (
                      <tr data-testid="bill-history-rows"><td colSpan={6} style={{ ...td, background: '#F8FAFC', fontSize: 12.5 }}>
                        {[...b.payments].reverse().slice(0, 8).map(p => {
                          const tx = transactions.find(t => t.id === p.txId);
                          return <div key={p.txId}>Paid {fmtDate(p.date)} · {money(p.amount)} · for the {fmtDate(p.forDue)} date{tx?.voucher ? ` · ${tx.voucher}` : ''}</div>;
                        })}
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {doneN > 0 && <button className="btn btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setShowDone(v => !v)} data-testid="bills-show-done">{showDone ? 'Hide' : 'Show'} {doneN} paid / stopped bill{doneN === 1 ? '' : 's'}</button>}

      <Modal open={!!form} onClose={() => setForm(null)}>
        {form && <BillForm bill={form.bill} start={form.start} onClose={() => setForm(null)} />}
      </Modal>
    </div>
  );
}

function BillForm({ bill, start, onClose }: { bill?: Bill; start?: Partial<BillDraft>; onClose: () => void }) {
  const { bankAccounts, setBills } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = trackedAccounts(bankAccounts);
  const [d, setD] = useState<BillDraft>({
    title: bill?.title || start?.title || '', payee: bill?.payee || '', category: bill?.category || start?.category || 'Other',
    amount: bill?.amount || 0, dueDate: bill?.dueDate || '', repeat: bill?.repeat || start?.repeat || 'Monthly', account: bill?.account || '', note: bill?.note || '',
  });
  const set = <K extends keyof BillDraft>(k: K, v: BillDraft[K]) => setD(x => ({ ...x, [k]: v }));

  function save() {
    const err = checkBill(d);
    if (err) { toast(err); return; }
    if (bill) {
      setBills(prev => prev.map(b => b.id === bill.id ? {
        ...b, title: d.title.trim(), payee: d.payee.trim(), category: d.category, amount: Number(d.amount), dueDate: d.dueDate, repeat: d.repeat,
        anchorDay: d.repeat === 'Monthly' || d.repeat === 'Yearly' ? Number(d.dueDate.slice(8, 10)) : undefined, account: d.account || undefined, note: d.note?.trim() || undefined,
      } : b));
      toast('Bill updated');
    } else {
      setBills(prev => [...prev, makeBill(d, genId('bl'), new Date().toISOString())]);
      toast('Bill added');
    }
    onClose();
  }

  return (
    <>
      <ModalTitle>{bill ? 'Change this bill' : 'Add a bill'}</ModalTitle>
      {!bill && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {BILL_STARTERS.map(s => <button key={s.title} type="button" className="btn btn-sm btn-ghost" data-testid="bill-quick" onClick={() => setD(x => ({ ...x, title: s.title, category: s.category, repeat: s.repeat }))}>{s.icon} {s.title}</button>)}
        </div>
      )}
      <Field label="What is it for?"><input value={d.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Office rent" data-testid="bill-title" autoFocus /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Who gets the money?"><input value={d.payee} onChange={e => set('payee', e.target.value)} placeholder="e.g. Landlord, K-Electric" data-testid="bill-payee" /></Field>
        <Field label="Written in the books as">
          <select value={d.category} onChange={e => set('category', e.target.value)} data-testid="bill-category">
            {EXPENSE_GROUPS.filter(g => g.label !== 'Personal use').map(g => <optgroup key={g.label} label={g.label}>{g.items.map(i => <option key={i} value={i}>{i}</option>)}</optgroup>)}
            {!CATEGORIES.includes(d.category) && <option value={d.category}>{d.category}</option>}
          </select>
        </Field>
        <Field label="Amount (PKR)"><input type="number" min={0} value={d.amount || ''} onChange={e => set('amount', Number(e.target.value))} data-testid="bill-amount" /></Field>
        <Field label="Due date"><input type="date" value={d.dueDate} min={bill ? undefined : undefined} onChange={e => set('dueDate', e.target.value)} data-testid="bill-due" /></Field>
        <Field label="How often?">
          <select value={d.repeat} onChange={e => set('repeat', e.target.value as BillRepeat)} data-testid="bill-repeat">
            {REPEATS.map(r => <option key={r} value={r}>{REPEAT_LABEL[r]}</option>)}
          </select>
        </Field>
        {tracked.length > 0 && (
          <Field label="Usually paid from">
            <select value={d.account || ''} onChange={e => set('account', e.target.value)} data-testid="bill-account">
              <option value="">Choose when paying</option>
              {tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
            </select>
          </Field>
        )}
      </div>
      <Field label="Note (optional)"><input value={d.note || ''} onChange={e => set('note', e.target.value)} placeholder="e.g. account no. / reference" /></Field>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{d.dueDate && d.dueDate < todayStr ? 'This date has already passed — it will show as late until it is paid.' : 'A repeating bill moves to its next date by itself once you press Pay.'}</div>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="bill-save">{bill ? 'Save changes' : 'Add the bill'}</button>
      </ModalFoot>
    </>
  );
}
