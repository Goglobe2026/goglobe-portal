'use client';
import { useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { fmtDate, genId, today, CASE_STAGES } from '@/lib/constants';
import { SectionHead } from '@/components/ui/Primitives';
import { CHECK_EVERY_DAYS, clientUpdateMessage, daysBetween, followUpLine, followUpOf, usualWaitDays } from '@/lib/visaFollowUp';
import { approvalMessage, parseBrand, reviewLinks, reviewState, waLink } from '@/lib/brand';
import type { Case } from '@/lib/types';

const LEVEL_STYLE = {
  waiting: { bg: 'var(--navy-50)', fg: 'var(--navy)', label: 'Waiting' },
  due: { bg: '#FCF1DC', fg: '#8A5A00', label: 'Follow up now' },
  late: { bg: '#FBE4E1', fg: 'var(--red)', label: 'Taking longer than expected' },
} as const;

/**
 * The visa journey on a client file. Before the passport is handed in nothing shows. After the embassy / visa-centre appointment
 * the day counter runs and the team is reminded to ask for the visa status; once the visa is approved the panel congratulates the
 * client, asks for a review and for friends and family.
 */
export function VisaJourney({ c, onDecision }: { c: Case; onDecision: (s: 'Approved' | 'Refused') => void }) {
  const { setCases, logActivity } = useAppData();
  const toast = useToast();
  const [startDate, setStartDate] = useState(today());
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const stageIdx = CASE_STAGES.indexOf(c.caseStage as (typeof CASE_STAGES)[number]);
  const patch = (p: Partial<Case>) => setCases(prev => prev.map(x => x.id === c.id ? { ...x, ...p } : x));
  const t = today();
  const f = followUpOf(c, t);

  if (c.status === 'Approved') return <ApprovedPanel c={c} />;
  if (c.status !== 'Active') return null;
  if (!c.passportSubmittedDate && stageIdx < CASE_STAGES.indexOf('Appointment Booking')) return null;

  // ---- the counter has not started yet
  if (!c.passportSubmittedDate || !f) {
    return (
      <div data-testid="vj-panel" data-state="not-started">
        <SectionHead title="Visa journey" count="passport not submitted yet" />
        <div className="rounded-lg p-3.5 mb-4" style={{ border: '1px solid var(--line)', background: '#F7F9FC' }}>
          <div className="text-[13px] mb-2.5">The day counter starts by itself when the embassy / visa-centre appointment is marked <b>Completed</b>. If the passport was handed in another way, set the day here.</div>
          <div className="flex gap-2 items-end flex-wrap">
            <div><label className="text-[11.5px]">Passport submitted on</label><input type="date" value={startDate} max={t} onChange={e => setStartDate(e.target.value)} data-testid="vj-start-date" /></div>
            <button className="btn btn-sm btn-primary" data-testid="vj-start-btn" onClick={() => {
              if (!startDate) { toast('Choose the day the passport was submitted'); return; }
              patch({ passportSubmittedDate: startDate, caseStage: stageIdx < CASE_STAGES.indexOf('Submitted') ? 'Submitted' : c.caseStage });
              logActivity(`${c.name} — passport submitted ${fmtDate(startDate)}, visa day counter started`);
              toast('Day counter started — you will be reminded to follow up');
            }}>Start the day counter</button>
          </div>
        </div>
      </div>
    );
  }

  // ---- the counter is running
  const st = LEVEL_STYLE[f.level];
  const pct = Math.min(100, Math.round((f.day / f.expected) * 100));
  const checks = [...(c.visaChecks || [])].sort((a, b) => b.date.localeCompare(a.date));
  function logCheck() {
    const text = note.trim();
    if (!text) { toast('Write what you heard — e.g. “Called the visa centre: still in process”'); return; }
    patch({ visaChecks: [...(c.visaChecks || []), { id: genId('vc'), date: today(), note: text }] });
    logActivity(`${c.name} — visa status followed up (day ${f!.day}): ${text}`);
    setNote(''); toast(`Follow-up saved — next one in ${CHECK_EVERY_DAYS} days`);
  }
  return (
    <div data-testid="vj-panel" data-state="running" data-level={f.level}>
      <SectionHead title="Visa journey" count={`passport submitted ${fmtDate(c.passportSubmittedDate)}`} />
      <div className="rounded-xl p-4 mb-4" style={{ border: '1px solid var(--line)', background: st.bg }}>
        <div className="flex items-center gap-4 flex-wrap">
          <div className="text-center" style={{ minWidth: 86 }}>
            <div className="font-display text-[34px] font-semibold leading-none" style={{ color: st.fg }} data-testid="vj-day">{f.day}</div>
            <div className="text-[11px] uppercase tracking-wide font-semibold text-[var(--muted)] mt-1">days since submission</div>
          </div>
          <div className="flex-1 min-w-[220px]">
            <div className="text-[13.5px] font-semibold" style={{ color: st.fg }} data-testid="vj-status">{st.label} · {followUpLine(f)}</div>
            <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ background: 'rgba(0,0,0,.08)' }}><div className="h-full rounded-full" style={{ width: pct + '%', background: st.fg }} /></div>
            <div className="text-[12px] text-[var(--muted)] mt-1.5">Decision expected by about <b>{fmtDate(f.expectedBy)}</b> · last asked: {c.visaChecks?.length ? fmtDate(f.lastCheck) : 'not yet'} · next follow-up {f.checkDue ? <b>today</b> : <>on <b>{fmtDate(f.nextCheck)}</b></>}</div>
          </div>
        </div>

        <div className="mt-3.5 pt-3.5" style={{ borderTop: '1px solid rgba(0,0,0,.08)' }}>
          <label className="text-[12px] font-semibold">Log a follow-up</label>
          <div className="flex gap-2 mt-1 flex-wrap">
            <input style={{ flex: '1 1 260px' }} value={note} onChange={e => setNote(e.target.value)} placeholder="What did you hear? e.g. Called the visa centre — still in process" data-testid="vj-log-note" onKeyDown={e => e.key === 'Enter' && logCheck()} />
            <button className="btn btn-sm btn-primary" onClick={logCheck} data-testid="vj-log-save">Save follow-up</button>
            {c.phone && <a className="btn btn-sm" style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)', color: '#fff' }} target="_blank" rel="noreferrer" href={waLink(c.phone, clientUpdateMessage(c, f))} data-testid="vj-wa">Update the client on WhatsApp</a>}
          </div>
        </div>

        <div className="mt-3.5 flex gap-2 flex-wrap items-center">
          <button className="btn btn-sm" style={{ background: 'var(--green)', color: '#fff', borderColor: 'transparent' }} data-testid="vj-approve" onClick={() => {
            if (!window.confirm(`Mark ${c.name}'s visa as APPROVED? (Alhamdulillah!)`)) return;
            onDecision('Approved'); toast('Alhamdulillah — visa approved! Now ask the client for a review below.');
          }}>🎉 Visa approved</button>
          <button className="btn btn-sm btn-danger" data-testid="vj-refuse" onClick={() => {
            if (!window.confirm(`Mark ${c.name}'s visa as REFUSED?`)) return;
            onDecision('Refused');
          }}>Visa refused</button>
          <button className="btn btn-sm btn-ghost ml-auto" onClick={() => setEditing(e => !e)} data-testid="vj-edit-toggle">{editing ? 'Done' : 'Change dates'}</button>
        </div>
        {editing && (
          <div className="grid grid-cols-2 gap-3 mt-3 max-md:grid-cols-1">
            <div><label className="text-[11.5px]">Passport submitted on</label>
              <input type="date" value={c.passportSubmittedDate} max={t} onChange={e => e.target.value && patch({ passportSubmittedDate: e.target.value })} data-testid="vj-edit-date" /></div>
            <div><label className="text-[11.5px]">Expected decision in (days) — usual for {c.destination}: {usualWaitDays(c.destination)}</label>
              <input type="number" min={1} value={c.expectedDays ?? ''} placeholder={String(usualWaitDays(c.destination))} onChange={e => patch({ expectedDays: e.target.value ? Math.max(1, Math.round(+e.target.value)) : undefined })} data-testid="vj-edit-expected" /></div>
          </div>
        )}
      </div>

      {checks.length > 0 && (
        <div className="mb-4" data-testid="vj-checks">
          <div className="text-[12px] uppercase tracking-wide font-semibold text-[var(--muted)] mb-1.5">Follow-ups so far</div>
          {checks.map(v => (
            <div key={v.id} className="flex gap-3 text-[13px] py-1.5" style={{ borderTop: '1px solid var(--line)' }} data-testid="vj-check-row">
              <span className="font-mono-ui text-xs text-[var(--muted)]" style={{ minWidth: 92 }}>{fmtDate(v.date)} · day {Math.max(0, daysBetween(c.passportSubmittedDate as string, v.date))}</span>
              <span>{v.note}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** After an approval: congratulate, ask for a review on Google / Facebook / the website, ask for friends and family. */
function ApprovedPanel({ c }: { c: Case }) {
  const { cases, setCases, brandSettings, logActivity } = useAppData();
  const toast = useToast();
  const brand = parseBrand(brandSettings);
  const links = reviewLinks(brand);
  const rs = reviewState(c);
  const took = c.passportSubmittedDate && c.decisionDate ? Math.max(0, daysBetween(c.passportSubmittedDate, c.decisionDate)) : null;
  const brought = c.queryNo ? cases.filter(x => x.referredByQueryNo === c.queryNo) : [];
  const patch = (p: Partial<Case>) => setCases(prev => prev.map(x => x.id === c.id ? { ...x, ...p } : x));
  const statusUrl = typeof window !== 'undefined' ? `${window.location.origin}/case-status/${c.referenceCode}` : '';
  const RS_LABEL = { toAsk: 'Review not asked yet', asked: 'Review requested', opened: 'Client opened the review link', posted: 'Review posted ✓' } as const;
  const RS_COLOR = { toAsk: 'var(--gold)', asked: 'var(--blue)', opened: 'var(--blue)', posted: 'var(--green)' } as const;

  function markAsked() {
    patch({ reviewAskedAt: c.reviewAskedAt || today(), referralAskedAt: c.referralAskedAt || today() });
    logActivity(`${c.name} — review & referral request sent`);
  }
  return (
    <div data-testid="vj-panel" data-state="approved">
      <SectionHead title="Visa approved 🎉" count={c.decisionDate ? `${fmtDate(c.decisionDate)}${took !== null ? ` · ${took} day${took === 1 ? '' : 's'} after submission` : ''}` : ''} />
      <div className="rounded-xl p-4 mb-4" style={{ border: '1px solid var(--line)', background: 'var(--green-50)' }}>
        <div className="flex items-center gap-2 flex-wrap mb-2.5">
          <span className="chip" style={{ background: '#fff', color: RS_COLOR[rs], fontWeight: 600 }} data-testid="vj-review-state" data-state={rs}>{RS_LABEL[rs]}</span>
          {c.referralAskedAt && <span className="chip" style={{ background: '#fff' }}>Referral asked {fmtDate(c.referralAskedAt)}</span>}
          <span className="chip" style={{ background: '#fff' }} data-testid="vj-brought">{brought.length ? `Brought ${brought.length} new client${brought.length === 1 ? '' : 's'}` : 'No referrals yet'}</span>
        </div>
        <div className="text-[13px] mb-3">Congratulate the client and ask — kindly — for a short review and for friends and family who need visa help. The message already has your review links and this client’s number so you can thank them properly.</div>
        {links.length === 0 && <div className="text-[12.5px] mb-3 rounded-lg px-3 py-2" style={{ background: '#FCF1DC', color: '#8A5A00' }} data-testid="vj-nolinks">No review links saved yet. The Head Manager adds the Google, Facebook and website links in <b>Brand &amp; Reviews</b> (Marketing menu).</div>}
        <div className="flex gap-2 flex-wrap items-center">
          {c.phone
            ? <a className="btn btn-sm" style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)', color: '#fff' }} target="_blank" rel="noreferrer" onClick={markAsked}
                href={waLink(c.phone, approvalMessage(c, brand, statusUrl))} data-testid="vj-review-wa">{c.reviewAskedAt ? 'Send the review request again' : 'Send review request on WhatsApp'}</a>
            : <span className="text-[12.5px] text-[var(--muted)]">Add a phone number to send the request on WhatsApp.</span>}
          {rs !== 'posted'
            ? <button className="btn btn-sm" data-testid="vj-review-posted" onClick={() => { patch({ reviewConfirmed: true, reviewAskedAt: c.reviewAskedAt || today() }); toast('Marked — the client has posted a review'); }}>The client posted a review</button>
            : <button className="btn btn-sm btn-ghost" onClick={() => patch({ reviewConfirmed: false })}>Undo “posted”</button>}
          <button className="btn btn-sm btn-ghost" onClick={() => window.dispatchEvent(new CustomEvent('goto-tab', { detail: 'testimonials' }))}>Add a success story →</button>
        </div>
      </div>
    </div>
  );
}
