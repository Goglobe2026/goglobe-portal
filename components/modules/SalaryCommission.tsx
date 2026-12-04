'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, genId, today } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { monthLabel, shiftMonth, closerOf, closedOn, casePaid, caseCharge } from '@/lib/finance';
import { openSalaryMonth, landingMonth, addItemsToDraft, removeRefsFromDraft, salaryState, autoCommission } from '@/lib/payrollCalc';
import { ARIAL, NAVY, th, td, R, inputStyle, bigBtn } from '@/components/ui/docStyles';
import type { Case, CaseBonus, PayLineItem } from '@/lib/types';

// Commission, client by client. Pick the employee, tick the clients they should be paid commission on, and the
// description is written for you. It joins that month's salary — straight into the draft pay run if there is one,
// or into the pay run when it is created. Nothing here pays anyone; payment happens with the salary.

export function CommissionTab({ initialStaff }: { initialStaff?: string }) {
  const { team, cases, setCases, transactions, payRuns, setPayRuns, logActivity } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const staff = team.filter(t => t.employmentStatus !== 'Resigned' && t.employmentStatus !== 'Terminated');
  const [staffId, setStaffId] = useState(() => (initialStaff && staff.some(s => s.id === initialStaff) ? initialStaff : (staff.find(s => s.department === 'Sales') || staff[0])?.id || ''));
  const emp = staff.find(s => s.id === staffId);
  const [month, setMonth] = useState(() => openSalaryMonth(payRuns, todayStr));
  const [rate, setRate] = useState(() => String(emp?.commissionPercent || ''));
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [amts, setAmts] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [note, setNote] = useState('');

  const landing = landingMonth(payRuns, month);
  const state = salaryState(payRuns, landing.month);
  const pct = Number(rate) || 0;

  function pickStaff(id: string) {
    setStaffId(id); setSel(new Set()); setAmts({});
    setRate(String(staff.find(s => s.id === id)?.commissionPercent || ''));
  }
  const givenOn = (c: Case) => (c.caseBonuses || []).filter(b => b.staffId === staffId && b.kind === 'Commission').reduce((s, b) => s + b.amount, 0);
  const defaultAmt = (c: Case) => Math.max(0, Math.round(casePaid(c) * pct / 100) - givenOn(c));
  const amtOf = (c: Case) => { const o = amts[c.id]; return o !== undefined && o !== '' ? Math.max(0, Math.round(Number(o)) || 0) : defaultAmt(c); };
  const describe = (c: Case) => {
    const typed = amts[c.id] !== undefined && amts[c.id] !== '';
    const basis = !typed && pct > 0 ? ` (${pct}% of ${money(casePaid(c))} paid by the client)` : '';
    return `Commission — ${c.name} · ${c.destination}${c.visaType ? ' ' + c.visaType : ''}${c.referenceCode ? ' · ' + c.referenceCode : ''}${basis}${note.trim() ? ' · ' + note.trim() : ''}`;
  };

  const recentFrom = `${shiftMonth(month, -2)}-01`;
  const mine = useMemo(() => cases
    .filter(c => c.status !== 'Refused' && (closerOf(c) === staffId || c.consultant === staffId))
    .filter(c => all || closedOn(c) >= recentFrom)
    .filter(c => !q.trim() || `${c.name} ${c.referenceCode} ${c.destination}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => closedOn(b).localeCompare(closedOn(a))), [cases, staffId, all, recentFrom, q]);

  const picked = mine.filter(c => sel.has(c.id) && amtOf(c) > 0);
  const total = picked.reduce((s, c) => s + amtOf(c), 0);
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function add() {
    if (!emp) return;
    if (!picked.length) { toast('Tick at least one client and make sure the amount is above zero'); return; }
    const made = new Map<string, CaseBonus>();
    picked.forEach(c => made.set(c.id, { id: genId('cb'), staffId: emp.id, amount: amtOf(c), note: describe(c), month: landing.month, paid: false, kind: 'Commission' }));
    const items: PayLineItem[] = picked.map(c => { const b = made.get(c.id)!; return { categoryId: 'cat_comm', label: 'Commission', kind: 'Earning', amount: b.amount, posting: 'Commission', auto: true, refs: [b.id], note: b.note }; });
    const res = addItemsToDraft(payRuns, landing.month, emp.id, items);
    setCases(prev => prev.map(c => made.has(c.id) ? { ...c, caseBonuses: [...(c.caseBonuses || []), made.get(c.id)!] } : c));
    if (res.added) setPayRuns(() => res.runs);
    logActivity(`Commission added — ${emp.name}, ${picked.length} client${picked.length === 1 ? '' : 's'}, ${money(total)} (${monthLabel(landing.month)} salary)`);
    toast(res.added ? `${money(total)} commission added to ${emp.name}'s ${monthLabel(landing.month)} pay run` : `${money(total)} commission saved — it joins ${emp.name}'s ${monthLabel(landing.month)} salary when the pay run is created`);
    setSel(new Set()); setAmts({}); setNote('');
  }

  // everything already added for the month
  const added = cases.flatMap(c => (c.caseBonuses || []).filter(b => b.kind === 'Commission' && b.month === landing.month).map(b => ({ c, b })))
    .sort((a, b) => (a.b.paid ? 1 : 0) - (b.b.paid ? 1 : 0) || a.c.name.localeCompare(b.c.name));
  const inRun = (id: string, draftOnly = false) => payRuns.some(r => (!draftOnly || r.status === 'Draft') && r.lines.some(l => l.items.some(i => (i.refs || []).includes(id))));
  const locked = (id: string) => payRuns.some(r => r.status !== 'Draft' && r.lines.some(l => l.items.some(i => (i.refs || []).includes(id))));
  function remove(c: Case, b: CaseBonus) {
    if (!window.confirm(`Take back the ${money(b.amount)} commission for ${c.name}?`)) return;
    setCases(prev => prev.map(x => x.id === c.id ? { ...x, caseBonuses: (x.caseBonuses || []).filter(y => y.id !== b.id) } : x));
    setPayRuns(prev => removeRefsFromDraft(prev, [b.id]));
    toast('Commission taken back');
  }
  const nameOf = (id: string) => team.find(t => t.id === id)?.name || '—';

  // each employee's commission for the month: automatic percent + client commissions added here
  const summary = staff.filter(t => t.commissionPercent > 0 || added.some(a => a.b.staffId === t.id)).map(t => {
    const ac = autoCommission(t, cases, transactions, landing.month);
    const auto = ac.applies ? Math.round(ac.amount) : 0;
    const picks = added.filter(a => a.b.staffId === t.id).reduce((s, a) => s + a.b.amount, 0);
    return { t, auto, picks };
  });

  const btn = bigBtn;
  return (
    <div data-testid="commission-tab" style={{ fontFamily: ARIAL }}>
      <div className="card mb-4" style={{ background: '#F7F9FA', fontSize: 14.5, lineHeight: 1.6, color: '#3A4A68' }}>
        <b>How it works:</b> choose the employee, tick the clients they should be paid commission on — the description is written for you — and press Add. It goes into that month’s salary by itself.
      </div>

      <div className="flex items-end gap-4 flex-wrap mb-4">
        <div style={{ minWidth: 240 }}>
          <label style={{ fontSize: 13.5, fontWeight: 700, color: '#3A4A68', display: 'block', marginBottom: 4 }}>Employee</label>
          <select value={staffId} onChange={e => pickStaff(e.target.value)} style={inputStyle} data-testid="comm-staff">
            {staff.map(t => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}
          </select>
        </div>
        <div>
          <label style={{ fontSize: 13.5, fontWeight: 700, color: '#3A4A68', display: 'block', marginBottom: 4 }}>Add to the salary of</label>
          <div className="flex items-center gap-2">
            <button className="btn" style={btn} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
            <div style={{ fontSize: 18, fontWeight: 700, color: NAVY, minWidth: 150, textAlign: 'center' }} data-testid="comm-month">{monthLabel(landing.month)}</div>
            <button className="btn" style={btn} disabled={month >= todayStr.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
          </div>
        </div>
        <div style={{ width: 150 }}>
          <label style={{ fontSize: 13.5, fontWeight: 700, color: '#3A4A68', display: 'block', marginBottom: 4 }}>Commission rate (%)</label>
          <input type="number" min={0} value={rate} onChange={e => setRate(e.target.value)} style={inputStyle} placeholder="e.g. 5" data-testid="comm-rate" />
        </div>
      </div>

      {landing.moved && <div className="card mb-3" style={{ background: '#FBF0DD', fontSize: 14 }} data-testid="comm-moved">{monthLabel(month)} payroll is already {salaryState(payRuns, month) === 'Paid' ? 'paid' : 'approved'}, so this commission goes into <b>{monthLabel(landing.month)}</b>.</div>}
      {emp && emp.commissionPercent > 0 && (() => {
        const ac = autoCommission(emp, cases, transactions, landing.month);
        return <div className="card mb-3" style={{ background: '#EAF3F8', fontSize: 14 }} data-testid="comm-auto-note">
          {ac.quotaMet
            ? <>{emp.name} also earns <b>{emp.commissionPercent}%</b> automatically on money collected on the files they closed{ac.amount > 0 ? <> — <b>{money(Math.round(ac.amount))}</b> so far in {monthLabel(landing.month)}</> : ''}. A client you tick below is paid exactly the amount you set and is left out of that percentage, so nobody is paid twice.</>
            : <>{emp.name} has closed <b>{ac.closes}</b> of the <b>{ac.quota}</b> files needed this month for the automatic <b>{emp.commissionPercent}%</b>, so nothing is added by itself yet. Tick the clients you want to pay commission on here.</>}
        </div>;
      })()}

      <div className="flex items-center gap-3 flex-wrap mb-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search a client or reference…" style={{ ...inputStyle, width: 280 }} data-testid="comm-search" />
        <label className="flex items-center gap-2" style={{ fontSize: 14 }}><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} data-testid="comm-all" /> Show older clients too</label>
        <span style={{ fontSize: 13.5, color: '#5B6270' }}>{all ? 'All' : `Since ${monthLabel(shiftMonth(month, -2))}`} · {mine.length} client{mine.length === 1 ? '' : 's'}</span>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {mine.length === 0 ? <div style={{ padding: 20, fontSize: 15, color: '#5B6270' }}>No clients found for {emp?.name || 'this employee'} in this period. Try “Show older clients too”.</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ ...th, width: 42 }}></th><th style={th}>Client</th><th style={{ ...th, ...R }}>Fee</th><th style={{ ...th, ...R }}>Paid so far</th><th style={{ ...th, ...R }}>Already added</th><th style={{ ...th, ...R, width: 170 }}>Commission (PKR)</th></tr></thead>
            <tbody>
              {mine.map(c => {
                const on = sel.has(c.id);
                return (
                  <tr key={c.id} data-testid="comm-row" style={{ background: on ? '#EEF7F1' : undefined }}>
                    <td style={td}><input type="checkbox" checked={on} onChange={() => toggle(c.id)} data-testid="comm-pick" /></td>
                    <td style={td}><b>{c.name}</b><div style={{ fontSize: 13, color: '#5B6270' }}>{c.destination}{c.visaType ? ` · ${c.visaType}` : ''} · {c.referenceCode} · closed {fmtDate(closedOn(c))}</div>
                      {on && amtOf(c) > 0 && <div style={{ fontSize: 12.5, color: '#0B6E4F' }} data-testid="comm-desc">{describe(c)}</div>}</td>
                    <td style={{ ...td, ...R }}>{money(caseCharge(c))}</td>
                    <td style={{ ...td, ...R }}>{money(casePaid(c))}</td>
                    <td style={{ ...td, ...R, color: givenOn(c) ? '#8a5a12' : '#93A39B' }}>{givenOn(c) ? money(givenOn(c)) : '—'}</td>
                    <td style={{ ...td, ...R }}><input type="number" min={0} value={amts[c.id] ?? ''} placeholder={String(defaultAmt(c))} onChange={e => { setAmts(p => ({ ...p, [c.id]: e.target.value })); if (!on) toggle(c.id); }} style={{ ...inputStyle, textAlign: 'right' }} data-testid="comm-amt" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex items-end gap-3 flex-wrap mt-3">
        <div style={{ flex: 1, minWidth: 260 }}>
          <label style={{ fontSize: 13.5, fontWeight: 700, color: '#3A4A68', display: 'block', marginBottom: 4 }}>Extra words for the description (optional)</label>
          <input value={note} onChange={e => setNote(e.target.value)} style={inputStyle} placeholder="e.g. paid in full, appreciated by the client" />
        </div>
        <div style={{ fontSize: 15 }}>{picked.length} client{picked.length === 1 ? '' : 's'} · <b data-testid="comm-total">{money(total)}</b></div>
        <button className="btn btn-primary" style={btn} onClick={add} disabled={!picked.length} data-testid="comm-add">Add commission to {monthLabel(landing.month)} salary</button>
      </div>
      <div style={{ fontSize: 13.5, color: '#5B6270', marginTop: 6 }} data-testid="comm-status">
        {state === 'Draft' ? `${monthLabel(landing.month)} has a draft pay run — it is added there straight away.` : state === 'none' ? `${monthLabel(landing.month)} has no pay run yet — it joins the salary when you create it.` : ''}
      </div>

      <h3 style={{ fontSize: 17, fontWeight: 700, color: NAVY, margin: '26px 0 8px' }}>Commission for {monthLabel(landing.month)}</h3>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {summary.length === 0 ? <div style={{ padding: 18, fontSize: 15, color: '#5B6270' }}>No commission yet this month.</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Employee</th><th style={{ ...th, ...R }}>Automatic (rate × collected)</th><th style={{ ...th, ...R }}>Added client by client</th><th style={{ ...th, ...R }}>Total</th></tr></thead>
            <tbody>{summary.map(({ t, auto, picks }) => (
              <tr key={t.id} data-testid="comm-sum-row"><td style={td}><b>{t.name}</b></td><td style={{ ...td, ...R }}>{auto ? `${money(auto)} (${t.commissionPercent}%)` : '—'}</td><td style={{ ...td, ...R }}>{picks ? money(picks) : '—'}</td><td style={{ ...td, ...R, fontWeight: 700 }}>{money(auto + picks)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>

      {added.length > 0 && (
        <div className="card mt-3" style={{ padding: 0, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Employee</th><th style={th}>Description</th><th style={{ ...th, ...R }}>Amount</th><th style={th}>Status</th><th style={th}></th></tr></thead>
            <tbody>{added.map(({ c, b }) => (
              <tr key={b.id} data-testid="comm-added-row"><td style={td}><b>{nameOf(b.staffId)}</b></td><td style={{ ...td, fontSize: 14 }}>{b.note}</td><td style={{ ...td, ...R }}>{money(b.amount)}</td>
                <td style={td}>{b.paid ? <span style={{ color: '#0B6E4F', fontWeight: 700 }}>Paid {fmtDate(b.paidDate || '')}</span> : inRun(b.id) ? <span style={{ color: '#1F6E8C', fontWeight: 700 }}>In the pay run</span> : <span style={{ color: '#8a5a12', fontWeight: 700 }}>Waiting for the pay run</span>}</td>
                <td style={{ ...td, ...R }}>{!b.paid && !locked(b.id) && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => remove(c, b)} data-testid="comm-remove">Take back</button>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
