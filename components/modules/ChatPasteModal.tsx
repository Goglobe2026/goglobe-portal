'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, today } from '@/lib/constants';
import { EXPENSE_GROUPS, accountLabel, defaultAccount, trackedAccounts } from '@/lib/dailybook';
import { PERSONAL_CATEGORY } from '@/lib/finance';
import { detectDayFirst, parseChat, saveParsed, type ParsedLine } from '@/lib/chatPaste';
import { ModalTitle, ModalFoot } from '@/components/ui/Primitives';
import { Callout } from '@/components/ui/Kit';
import { useToast } from '@/components/ui/Toast';

// Paste from WhatsApp. The expenses are posted in a WhatsApp group each day; paste them here, check the lines the
// portal has understood, and save them all at once. Household spending is ticked as personal so it never lands
// in business costs. Nothing is written until Save is pressed.

type Row = ParsedLine & { on: boolean };
const BUSINESS_CATEGORIES = EXPENSE_GROUPS.filter(g => g.label !== 'Personal use');
const RED = '#B5433A', AMBER = '#8a5a12';

export function ChatPasteModal({ onClose, startDate }: { onClose: () => void; startDate?: string }) {
  const { bankAccounts, transactions, setTransactions, personalExpenses, setPersonalExpenses } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const tracked = useMemo(() => trackedAccounts(bankAccounts), [bankAccounts]);
  const [text, setText] = useState('');
  const [date, setDate] = useState(startDate && startDate <= todayStr ? startDate : todayStr);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [dayFirst, setDayFirst] = useState<boolean | null>(null);
  const [account, setAccount] = useState(defaultAccount(bankAccounts)?.id || '');
  const [person, setPerson] = useState('Head Manager');

  function read(df: boolean | null = dayFirst) {
    if (!text.trim()) { toast('Paste the messages first'); return; }
    const detected = df ?? detectDayFirst(text);
    const parsed = parseChat(text, { defaultDate: date, todayStr, dayFirst: detected ?? true, existing: transactions });
    setDayFirst(detected ?? true);
    setRows(parsed.map(p => ({ ...p, on: !p.skip && !p.dup })));
    if (!parsed.length) toast('No line with an amount was found');
  }
  const patch = (id: string, p: Partial<Row>) => setRows(prev => (prev || []).map(r => (r.id === id ? { ...r, ...p } : r)));
  const usable = (rows || []).filter(r => r.on && !r.skip && r.amount > 0);
  const biz = usable.filter(r => !r.personal), home = usable.filter(r => r.personal);
  const sum = (xs: Row[]) => xs.reduce((s, r) => s + r.amount, 0);

  function save() {
    if (!usable.length) { toast('Tick at least one line'); return; }
    if (tracked.length && !account) { toast('Choose the account the money was paid from'); return; }
    if (usable.some(r => !r.text.trim())) { toast('Every ticked line needs a few words about what it was for'); return; }
    const res = saveParsed({ transactions, personalExpenses }, usable, { account, accounts: bankAccounts, person: person.trim() || 'Head Manager', todayStr });
    setTransactions(() => res.transactions); setPersonalExpenses(() => res.personalExpenses);
    toast(`${res.business + res.personal} entries saved — ${money(res.businessTotal)} business${res.personal ? `, ${money(res.personalTotal)} household` : ''}`);
    onClose();
  }

  return (
    <div data-testid="chat-paste">
      <ModalTitle>Paste the expenses from WhatsApp</ModalTitle>
      {!rows ? (
        <>
          <div className="text-[13px] text-[var(--muted)] mb-2">Copy the day’s messages from the expense group and paste them here — or a simple list like <b>Chai 500</b>, <b>Petrol 2000</b>. Every line with an amount becomes an entry for you to check. Nothing is saved yet.</div>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={10} placeholder={'[30/11/2026, 9:14 AM] Ali: Chai 500\n[30/11/2026, 10:02 AM] Sara: Bijli bill 14500\nPetrol 2000'} data-testid="paste-text" style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }} />
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <label style={{ margin: 0 }} className="text-[12.5px]">Messages with no date are put on
              <input type="date" value={date} max={todayStr} onChange={e => setDate(e.target.value)} data-testid="paste-date" style={{ marginLeft: 8, width: 160 }} />
            </label>
          </div>
          <ModalFoot>
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={() => read()} data-testid="paste-read">Read the messages</button>
          </ModalFoot>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap mb-2 text-[12.5px]">
            <span data-testid="paste-found"><b>{rows.filter(r => !r.skip).length}</b> expense line{rows.filter(r => !r.skip).length === 1 ? '' : 's'} found{rows.some(r => r.skip) ? `, ${rows.filter(r => r.skip).length} left out` : ''}</span>
            <span className="text-[var(--muted)]">Dates read as {dayFirst ? 'day / month / year' : 'month / day / year'} · <button type="button" className="btn btn-sm btn-ghost" onClick={() => read(!dayFirst)} data-testid="paste-swap">Swap</button> · <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows(null)} data-testid="paste-back">Paste again</button></span>
          </div>
          <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 10, maxHeight: '48vh', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
              <thead><tr style={{ background: 'var(--accent-ink)', color: '#fff', fontSize: 12, textAlign: 'left', position: 'sticky', top: 0 }}>
                <th style={{ padding: '8px 10px' }} /><th style={{ padding: '8px 10px' }}>Date</th><th style={{ padding: '8px 10px' }}>What for</th><th style={{ padding: '8px 10px' }}>Category</th><th style={{ padding: '8px 10px' }}>Household?</th><th style={{ padding: '8px 10px', textAlign: 'right' }}>Amount</th>
              </tr></thead>
              <tbody>
                {rows.map(r => r.skip ? (
                  <tr key={r.id} data-testid="paste-skip" style={{ color: 'var(--muted)', background: '#F8FAFC' }}>
                    <td style={{ padding: '7px 10px' }} /><td style={{ padding: '7px 10px', fontSize: 12.5 }}>{fmtDate(r.date)}</td>
                    <td colSpan={3} style={{ padding: '7px 10px', fontSize: 12.5 }}>{r.raw} <i>— {r.skip}</i></td>
                    <td style={{ padding: '7px 10px', textAlign: 'right', fontSize: 12.5 }}>{money(r.amount)}</td>
                  </tr>
                ) : (
                  <tr key={r.id} data-testid="paste-row" data-on={r.on ? '1' : '0'} style={{ borderBottom: '1px solid #E3E8EF', opacity: r.on ? 1 : .55 }}>
                    <td style={{ padding: '6px 10px' }}><input type="checkbox" checked={r.on} onChange={e => patch(r.id, { on: e.target.checked })} data-testid="paste-on" style={{ width: 'auto' }} /></td>
                    <td style={{ padding: '6px 10px', whiteSpace: 'nowrap', fontSize: 12.5 }}>{fmtDate(r.date)}{r.sender && <div className="text-[11px] text-[var(--muted)]">{r.sender}</div>}</td>
                    <td style={{ padding: '6px 10px' }}>
                      <input value={r.text} onChange={e => patch(r.id, { text: e.target.value })} data-testid="paste-what" style={{ minWidth: 150 }} />
                      {r.dup && <div style={{ fontSize: 11, color: AMBER }}>Same amount already entered that day — left unticked</div>}
                    </td>
                    <td style={{ padding: '6px 10px' }}>
                      {r.personal ? <span className="text-[12px] text-[var(--muted)]">Personal expenses</span> : (
                        <select value={r.category} onChange={e => patch(r.id, { category: e.target.value, sure: true })} data-testid="paste-cat" style={{ minWidth: 150, borderColor: r.sure ? undefined : AMBER }}>
                          {BUSINESS_CATEGORIES.map(g => <optgroup key={g.label} label={g.label}>{g.items.map(i => <option key={i} value={i}>{i}</option>)}</optgroup>)}
                        </select>
                      )}
                    </td>
                    <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                      <input type="checkbox" checked={r.personal} data-testid="paste-home" style={{ width: 'auto' }}
                        onChange={e => patch(r.id, e.target.checked ? { personal: true, category: PERSONAL_CATEGORY } : { personal: false, category: 'Other', sure: false })} />
                    </td>
                    <td style={{ padding: '6px 10px', textAlign: 'right' }}><input type="number" min={0} value={r.amount || ''} onChange={e => patch(r.id, { amount: Number(e.target.value) })} data-testid="paste-amt" style={{ width: 110, textAlign: 'right' }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {home.length > 0 && (
            <div className="mt-3"><Callout tone="warn" title="Household spending">
              <span className="text-[13px]" data-testid="paste-home-note">{home.length} line{home.length === 1 ? ' is' : 's are'} ticked as household ({money(sum(home))}). {home.length === 1 ? 'It goes' : 'They go'} to <b>Personal expenses</b> — taken out of the account, but never counted as a business cost.
                <label style={{ margin: '6px 0 0', display: 'block' }}>Taken by <input value={person} onChange={e => setPerson(e.target.value)} data-testid="paste-person" style={{ width: 220, marginLeft: 6 }} /></label></span>
            </Callout></div>
          )}
          <div className="grid gap-3 mt-3 items-end" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            {tracked.length > 0 && (
              <label style={{ margin: 0 }}>Paid from which account?
                <select value={account} onChange={e => setAccount(e.target.value)} data-testid="paste-account"><option value="">Choose…</option>{tracked.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select>
              </label>
            )}
            <div className="text-[13px]" data-testid="paste-total">
              <div><span className="text-[var(--muted)]">Business costs</span> <b style={{ color: RED }}>{money(sum(biz))}</b> <span className="text-[var(--muted)]">({biz.length})</span></div>
              <div><span className="text-[var(--muted)]">Household</span> <b style={{ color: AMBER }}>{money(sum(home))}</b> <span className="text-[var(--muted)]">({home.length})</span></div>
            </div>
          </div>
          <ModalFoot>
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={save} data-testid="paste-save" disabled={!usable.length}>Save {usable.length} entr{usable.length === 1 ? 'y' : 'ies'}</button>
          </ModalFoot>
        </>
      )}
    </div>
  );
}
