'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { money, fmtDate, genId, today } from '@/lib/constants';
import { useToast } from '@/components/ui/Toast';
import { monthLabel, shiftMonth, casesClosedBy } from '@/lib/finance';
import { openSalaryMonth, landingMonth, dateInMonth, addItemsToDraft, removeRefsFromDraft, attendanceFor, salaryState } from '@/lib/payrollCalc';
import { parseRewards, serializeRewards, ladderFor, STEP_LABEL, stepNote, type RewardSettings, type SmallWin } from '@/lib/rewards';
import { ARIAL, NAVY, th, td, R, inputStyle, bigBtn } from '@/components/ui/docStyles';
import type { Adjustment, PayLineItem, TeamMember } from '@/lib/types';

// Small wins and step bonuses: little rewards for little efforts, bigger and bigger bonuses for bigger results.
// A reward is one tap. It joins that month's salary as "Appreciation", and the employee sees it in their own portal.

const waLink = (phone: string, text: string) => `https://wa.me/${(phone || '').replace(/[^0-9]/g, '').replace(/^0/, '92')}?text=${encodeURIComponent(text)}`;

export function RewardsTab() {
  const { team, cases, attendance, clientFeedback, adjustments, setAdjustments, payRuns, setPayRuns, rewardSettings, setRewardSettings, logActivity } = useAppData();
  const toast = useToast();
  const todayStr = today();
  const settings = useMemo(() => parseRewards(rewardSettings), [rewardSettings]);
  const staff = team.filter(t => t.employmentStatus !== 'Resigned' && t.employmentStatus !== 'Terminated');
  const [staffId, setStaffId] = useState(() => (staff.find(s => s.department === 'Sales') || staff[0])?.id || '');
  const [month, setMonth] = useState(() => openSalaryMonth(payRuns, todayStr));
  const [customAmt, setCustomAmt] = useState(''); const [customWhy, setCustomWhy] = useState('');
  const [editing, setEditing] = useState(false);
  const landing = landingMonth(payRuns, month);
  const emp = staff.find(s => s.id === staffId);
  const nameOf = (id: string) => team.find(t => t.id === id)?.name || '—';

  function give(who: TeamMember | undefined, label: string, amount: number) {
    if (!who) { toast('Choose an employee first'); return; }
    if (!(amount > 0)) { toast('Enter an amount'); return; }
    const adj: Adjustment = { id: genId('adj'), staffId: who.id, type: 'Bonus', amount: Math.round(amount), reason: label, date: dateInMonth(landing.month, todayStr) };
    const item: PayLineItem = { categoryId: 'cat_appr', label: 'Appreciation', kind: 'Earning', amount: adj.amount, posting: 'Appreciation', auto: true, refs: [adj.id], note: label };
    const res = addItemsToDraft(payRuns, landing.month, who.id, [item]);
    setAdjustments(prev => [...prev, adj]);
    if (res.added) setPayRuns(() => res.runs);
    logActivity(`Reward — ${who.name}, ${money(adj.amount)} (${label}) for ${monthLabel(landing.month)} salary`);
    toast(`${money(adj.amount)} for ${who.name} — added to ${monthLabel(landing.month)} salary`);
  }

  // given this month
  const inLocked = (id: string) => payRuns.some(r => r.status !== 'Draft' && r.lines.some(l => l.items.some(i => (i.refs || []).includes(id))));
  const given = adjustments.filter(a => a.type === 'Bonus' && a.date.slice(0, 7) === landing.month).sort((a, b) => b.date.localeCompare(a.date));
  function takeBack(a: Adjustment) {
    if (!window.confirm(`Take back ${money(a.amount)} for ${nameOf(a.staffId)}?`)) return;
    setAdjustments(prev => prev.filter(x => x.id !== a.id));
    setPayRuns(prev => removeRefsFromDraft(prev, [a.id]));
    toast('Reward taken back');
  }
  const praiseFor = (a: Adjustment) => settings.wins.find(w => w.label === a.reason)?.praise || 'Thank you for the effort you are putting in — it is noticed and appreciated.';
  const praiseText = (a: Adjustment) => { const t = team.find(x => x.id === a.staffId); return `Well done ${t?.name.split(' ')[0] || ''}! ${praiseFor(a)} ${money(a.amount)} has been added to your ${monthLabel(landing.month)} salary. — GoGlobe Consultant`; };

  // step bonuses
  const sales = staff.filter(t => t.department === 'Sales' || casesClosedBy(cases, t.id, landing.month).length > 0);
  const run = payRuns.find(r => r.month === landing.month);
  const hasStep = (id: string) => !!run?.lines.find(l => l.staffId === id)?.items.some(i => i.label === STEP_LABEL);
  function addStep(t: TeamMember, closes: number) {
    const lad = ladderFor(settings, closes); if (!lad.reached) return;
    const item: PayLineItem = { categoryId: 'cat_bonus', label: STEP_LABEL, kind: 'Earning', amount: lad.amount, posting: 'Bonus', auto: true, note: stepNote(monthLabel(landing.month), closes, lad.reached) };
    const res = addItemsToDraft(payRuns, landing.month, t.id, [item]);
    if (res.added) { setPayRuns(() => res.runs); toast(`${money(lad.amount)} step bonus added for ${t.name}`); } else toast('Create the pay run first — the step bonus is added to it automatically');
  }

  // suggestions found in the records
  const suggestions = useMemo(() => {
    const out: { key: string; who: TeamMember; label: string; amount: number }[] = [];
    const has = (id: string, label: string) => adjustments.some(a => a.staffId === id && a.type === 'Bonus' && a.date.slice(0, 7) === landing.month && a.reason === label);
    const winAmt = (id: string, d: number) => settings.wins.find(w => w.id === id)?.amount || d;
    staff.forEach(t => {
      const a = attendanceFor(t, landing.month, attendance, todayStr);
      const label = `Full attendance in ${monthLabel(landing.month)}`;
      if (a.elapsedDays >= 10 && a.absent === 0 && a.present + a.leave >= a.elapsedDays && !has(t.id, label)) out.push({ key: `att-${t.id}`, who: t, label, amount: winAmt('w_ontime', 300) });
      const five = clientFeedback.filter(f => f.consultantId === t.id && f.rating >= 5 && f.submittedAt.slice(0, 7) === landing.month).length;
      const lab5 = `${five} five-star client review${five === 1 ? '' : 's'} in ${monthLabel(landing.month)}`;
      if (five > 0 && !adjustments.some(x => x.staffId === t.id && x.type === 'Bonus' && x.date.slice(0, 7) === landing.month && /five-star client review/.test(x.reason))) out.push({ key: `fb-${t.id}`, who: t, label: lab5, amount: five * winAmt('w_review', 500) });
    });
    return out;
  }, [staff, attendance, clientFeedback, adjustments, landing.month, settings.wins, todayStr]);

  const btn = bigBtn;
  const stateText = salaryState(payRuns, landing.month) === 'Draft' ? `${monthLabel(landing.month)} has a draft pay run — rewards are added there straight away.` : `${monthLabel(landing.month)} has no pay run yet — rewards join the salary when you create it.`;
  return (
    <div data-testid="rewards-tab" style={{ fontFamily: ARIAL }}>
      <div className="card mb-4" style={{ background: '#F7F9FA', fontSize: 14.5, lineHeight: 1.6, color: '#3A4A68' }}>
        <b>Little rewards for little efforts, strong bonuses for big results.</b> Tap a small win to give it — it joins the salary and the employee sees it in their portal. The more cases someone closes in a month, the higher the step bonus they unlock.
      </div>

      <div className="flex items-center gap-3 flex-wrap mb-4">
        <div className="flex items-center gap-2">
          <button className="btn" style={btn} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <div style={{ fontSize: 18, fontWeight: 700, color: NAVY, minWidth: 160, textAlign: 'center' }} data-testid="rw-month">{monthLabel(landing.month)}</div>
          <button className="btn" style={btn} disabled={month >= todayStr.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <span style={{ fontSize: 13.5, color: '#5B6270' }} data-testid="rw-state">{landing.moved ? `${monthLabel(month)} payroll is already locked — rewards go to ${monthLabel(landing.month)}. ` : ''}{stateText}</span>
      </div>

      <h3 style={{ fontSize: 17, fontWeight: 700, color: NAVY, margin: '6px 0 8px' }}>1. Who deserves a little praise?</h3>
      <div className="flex gap-2 flex-wrap mb-3" data-testid="rw-staff">
        {staff.map(t => (
          <button key={t.id} onClick={() => setStaffId(t.id)} className="btn" data-testid="rw-staff-chip" data-on={t.id === staffId ? '1' : '0'}
            style={{ fontSize: 14.5, padding: '7px 14px', fontWeight: 700, background: t.id === staffId ? NAVY : '#fff', color: t.id === staffId ? '#fff' : NAVY, borderColor: t.id === staffId ? NAVY : '#DCE5E0' }}>{t.name}</button>
        ))}
      </div>
      <div className="grid gap-2.5 mb-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }} data-testid="rw-wins">
        {settings.wins.map(w => (
          <button key={w.id} onClick={() => give(emp, w.label, w.amount)} className="btn text-left" data-testid="rw-win" data-id={w.id}
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '12px 14px', fontSize: 14.5, background: '#fff', borderColor: '#DCE5E0' }}>
            <span style={{ fontWeight: 600, lineHeight: 1.3 }}>{w.label}</span>
            <span style={{ fontWeight: 800, color: '#0B6E4F', whiteSpace: 'nowrap' }}>+ {money(w.amount)}</span>
          </button>
        ))}
      </div>
      <div className="flex items-end gap-2 flex-wrap mb-2">
        <div style={{ flex: 2, minWidth: 220 }}><label style={{ fontSize: 13.5, fontWeight: 700, color: '#3A4A68', display: 'block', marginBottom: 4 }}>Something else</label><input value={customWhy} onChange={e => setCustomWhy(e.target.value)} style={inputStyle} placeholder="What did they do well?" data-testid="rw-custom-why" /></div>
        <div style={{ width: 150 }}><label style={{ fontSize: 13.5, fontWeight: 700, color: '#3A4A68', display: 'block', marginBottom: 4 }}>Amount (PKR)</label><input type="number" value={customAmt} onChange={e => setCustomAmt(e.target.value)} style={inputStyle} data-testid="rw-custom-amt" /></div>
        <button className="btn btn-primary" style={btn} data-testid="rw-custom-give" onClick={() => { if (!customWhy.trim()) { toast('Write what they did well'); return; } give(emp, customWhy.trim(), Number(customAmt)); setCustomAmt(''); setCustomWhy(''); }}>Give to {emp?.name.split(' ')[0] || '…'}</button>
      </div>

      {suggestions.length > 0 && (
        <>
          <h3 style={{ fontSize: 17, fontWeight: 700, color: NAVY, margin: '24px 0 8px' }}>2. Found in the records for {monthLabel(landing.month)}</h3>
          <div className="card" style={{ padding: 0, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>
              {suggestions.map(s => (
                <tr key={s.key} data-testid="rw-suggest"><td style={td}><b>{s.who.name}</b></td><td style={td}>{s.label}</td><td style={{ ...td, ...R, fontWeight: 700, color: '#0B6E4F' }}>+ {money(s.amount)}</td>
                  <td style={{ ...td, ...R }}><button className="btn btn-sm btn-primary" onClick={() => give(s.who, s.label, s.amount)} data-testid="rw-suggest-give">Give</button></td></tr>
              ))}
            </tbody></table>
          </div>
        </>
      )}

      <h3 style={{ fontSize: 17, fontWeight: 700, color: NAVY, margin: '24px 0 4px' }}>{suggestions.length ? '3' : '2'}. Step bonus — the more cases closed, the stronger the bonus</h3>
      {settings.ladderOn && settings.ladder.length > 0
        ? <div style={{ fontSize: 14, color: '#5B6270', marginBottom: 8 }}>{settings.ladder.map(s => `${s.closes} cases → ${money(s.amount)}`).join('  ·  ')}. Only the highest step reached is paid. It is added to the pay run automatically.</div>
        : <div style={{ fontSize: 14, color: '#5B6270', marginBottom: 8 }}>Step bonuses are switched off. Turn them on in “Change the menu” below.</div>}
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {sales.length === 0 ? <div style={{ padding: 18, fontSize: 15, color: '#5B6270' }}>No sales staff found.</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Employee</th><th style={{ ...th, ...R }}>Closed in {monthLabel(landing.month).split(' ')[0]}</th><th style={th}>Progress</th><th style={{ ...th, ...R }}>Step bonus</th><th style={th}></th></tr></thead>
            <tbody>{sales.map(t => {
              const closes = casesClosedBy(cases, t.id, landing.month).length;
              const lad = ladderFor(settings, closes);
              const top = settings.ladder[settings.ladder.length - 1]?.closes || 1;
              return (
                <tr key={t.id} data-testid="rw-step-row">
                  <td style={td}><b>{t.name}</b></td>
                  <td style={{ ...td, ...R, fontWeight: 700 }}>{closes}</td>
                  <td style={td}>
                    <div style={{ height: 9, background: '#E7EEF0', borderRadius: 6, minWidth: 120 }}><div style={{ width: `${Math.min(100, Math.round(closes / top * 100))}%`, height: '100%', borderRadius: 6, background: lad.reached ? '#0B6E4F' : '#1F6E8C' }} /></div>
                    <div style={{ fontSize: 12.5, color: '#5B6270', marginTop: 3 }}>{lad.next ? `${lad.toNext} more closing${lad.toNext === 1 ? '' : 's'} for ${money(lad.next.amount)}` : lad.reached ? 'Top step reached' : 'No step yet'}</div>
                  </td>
                  <td style={{ ...td, ...R, fontWeight: 700, color: lad.amount ? '#0B6E4F' : '#93A39B' }}>{lad.amount ? money(lad.amount) : '—'}</td>
                  <td style={{ ...td, ...R }}>{lad.reached && run?.status === 'Draft' && !hasStep(t.id) && <button className="btn btn-sm" onClick={() => addStep(t, closes)} data-testid="rw-step-add">Add to the pay run</button>}{lad.reached && hasStep(t.id) && <span style={{ fontSize: 13, color: '#0B6E4F', fontWeight: 700 }}>In the pay run</span>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </div>

      <h3 style={{ fontSize: 17, fontWeight: 700, color: NAVY, margin: '24px 0 8px' }}>Given for {monthLabel(landing.month)}</h3>
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {given.length === 0 ? <div style={{ padding: 18, fontSize: 15, color: '#5B6270' }} data-testid="rw-none">Nothing given yet this month.</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Date</th><th style={th}>Employee</th><th style={th}>For</th><th style={{ ...th, ...R }}>Amount</th><th style={th}></th></tr></thead>
            <tbody>{given.map(a => {
              const phone = team.find(t => t.id === a.staffId)?.phone || '';
              return (
                <tr key={a.id} data-testid="rw-given-row"><td style={td}>{fmtDate(a.date)}</td><td style={td}><b>{nameOf(a.staffId)}</b></td><td style={{ ...td, fontSize: 14 }}>{a.reason}</td><td style={{ ...td, ...R, fontWeight: 700 }}>{money(a.amount)}</td>
                  <td style={{ ...td, ...R }}>
                    {phone && <a className="btn btn-sm" href={waLink(phone, praiseText(a))} target="_blank" rel="noreferrer" data-testid="rw-praise">Send praise on WhatsApp</a>}
                    {!inLocked(a.id) && <button className="btn btn-sm btn-ghost btn-danger ml-1" onClick={() => takeBack(a)} data-testid="rw-takeback">Take back</button>}
                  </td></tr>
              );
            })}</tbody>
          </table>
        )}
      </div>

      <div className="mt-6">
        <button className="btn" onClick={() => setEditing(v => !v)} data-testid="rw-edit-toggle">{editing ? '▾ Close' : '▸ Change the menu of small wins and the step bonuses'}</button>
        {editing && <MenuEditor value={settings} onSave={v => { setRewardSettings(() => serializeRewards(v)); toast('Saved'); setEditing(false); }} />}
      </div>
    </div>
  );
}

function MenuEditor({ value, onSave }: { value: RewardSettings; onSave: (v: RewardSettings) => void }) {
  const [wins, setWins] = useState<SmallWin[]>(value.wins);
  const [ladder, setLadder] = useState(value.ladder);
  const [on, setOn] = useState(value.ladderOn);
  return (
    <div className="card mt-3" data-testid="rw-editor">
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Small wins</div>
      {wins.map((w, i) => (
        <div key={w.id} className="flex gap-2 mb-2 flex-wrap">
          <input value={w.label} onChange={e => setWins(p => p.map((x, k) => k === i ? { ...x, label: e.target.value } : x))} style={{ ...inputStyle, flex: 3, minWidth: 220 }} />
          <input type="number" value={w.amount} onChange={e => setWins(p => p.map((x, k) => k === i ? { ...x, amount: Number(e.target.value) } : x))} style={{ ...inputStyle, width: 120 }} />
          <button className="btn btn-sm btn-ghost btn-danger" onClick={() => setWins(p => p.filter((_, k) => k !== i))}>Remove</button>
        </div>
      ))}
      <button className="btn btn-sm mb-4" onClick={() => setWins(p => [...p, { id: genId('w'), label: '', amount: 300, praise: '' }])}>+ Add a small win</button>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Step bonus <label style={{ fontWeight: 400, marginLeft: 10 }}><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> switched on</label></div>
      {ladder.map((s, i) => (
        <div key={i} className="flex gap-2 items-center mb-2">
          <input type="number" value={s.closes} onChange={e => setLadder(p => p.map((x, k) => k === i ? { ...x, closes: Number(e.target.value) } : x))} style={{ ...inputStyle, width: 90 }} /><span>cases closed in a month →</span>
          <input type="number" value={s.amount} onChange={e => setLadder(p => p.map((x, k) => k === i ? { ...x, amount: Number(e.target.value) } : x))} style={{ ...inputStyle, width: 130 }} />
          <button className="btn btn-sm btn-ghost btn-danger" onClick={() => setLadder(p => p.filter((_, k) => k !== i))}>Remove</button>
        </div>
      ))}
      <button className="btn btn-sm mb-3" onClick={() => setLadder(p => [...p, { closes: (p[p.length - 1]?.closes || 0) + 2, amount: 1000 }])}>+ Add a step</button>
      <div><button className="btn btn-primary" onClick={() => onSave({ wins: wins.filter(w => w.label.trim()), ladderOn: on, ladder: ladder.filter(s => s.closes > 0 && s.amount > 0).sort((a, b) => a.closes - b.closes) })} data-testid="rw-save">Save</button></div>
    </div>
  );
}
