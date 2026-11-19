'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { fmtDate, genId, today } from '@/lib/constants';
import { Modal, ModalTitle, ModalFoot, Field, SectionHead, EmptyState } from '@/components/ui/Primitives';
import { CHECK_EVERY_DAYS, clientUpdateMessage, followUpLine, onTheJourney, type FollowUp } from '@/lib/visaFollowUp';
import { waLink } from '@/lib/brand';
import type { Case } from '@/lib/types';

type Filter = 'all' | 'due' | 'late' | 'waiting';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'due', label: 'Follow up now' }, { id: 'late', label: 'Taking longer than expected' }, { id: 'waiting', label: 'Waiting' }];
const COLORS = { waiting: ['var(--navy-50)', 'var(--navy)', 'Waiting'], due: ['#FCF1DC', '#8A5A00', 'Follow up now'], late: ['#FBE4E1', 'var(--red)', 'Longer than expected'] } as const;

function openFile(caseId: string) {
  try { sessionStorage.setItem('open-case', caseId); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('goto-tab', { detail: 'cases' }));
}

/**
 * Every client whose passport is at the embassy / visa centre. The day counter starts by itself when the appointment is marked
 * Completed; the team is told when to ask for the visa status, and which files are taking longer than they should.
 */
export function VisaFollowUps() {
  const { cases, setCases, team, logActivity } = useAppData();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [logFor, setLogFor] = useState<Case | null>(null);
  const t = today();
  const rows = useMemo(() => onTheJourney(cases, t), [cases, t]);
  const shown = rows.filter(r => filter === 'all' || (filter === 'late' ? r.f.late : filter === 'due' ? r.f.checkDue : !r.f.checkDue && !r.f.late));
  const due = rows.filter(r => r.f.checkDue).length, late = rows.filter(r => r.f.late).length;
  const consultant = (id: string) => team.find(x => x.id === id)?.name || '—';
  const approvedMonth = cases.filter(c => c.status === 'Approved' && (c.decisionDate || '').slice(0, 7) === t.slice(0, 7)).length;

  function saveCheck(c: Case, note: string) {
    setCases(prev => prev.map(x => x.id === c.id ? { ...x, visaChecks: [...(x.visaChecks || []), { id: genId('vc'), date: today(), note }] } : x));
    logActivity(`${c.name} — visa status followed up: ${note}`);
    toast(`Follow-up saved — next one in ${CHECK_EVERY_DAYS} days`);
  }

  return (
    <div data-testid="visa-followups">
      <div className="grid grid-cols-4 gap-3.5 max-lg:grid-cols-2 max-sm:grid-cols-1">
        <Stat label="Waiting on a decision" value={rows.length} note="passport submitted, no result yet" />
        <Stat label="Follow up now" value={due} tone="#8A5A00" note={`asked less recently than ${CHECK_EVERY_DAYS} days ago`} testid="vf-due" />
        <Stat label="Taking longer than expected" value={late} tone="var(--red)" note="past the usual waiting time" testid="vf-late" />
        <Stat label="Approved this month" value={approvedMonth} tone="var(--green)" note="Alhamdulillah" />
      </div>

      <div className="card mt-3.5" style={{ background: 'var(--navy-50)' }}>
        <div className="text-[12.5px]" style={{ color: 'var(--navy)' }}>
          <b>How it works.</b> When a client attends the embassy / visa-centre appointment and hands in the passport, mark that appointment <b>Completed</b> — the day counter starts by itself and the file moves to “Submitted”.
          Every {CHECK_EVERY_DAYS} days the file shows up here as <b>Follow up now</b> until someone asks for the status and logs it. The waiting time per country is a rough guide — change it on the file when the embassy tells you otherwise.
        </div>
      </div>

      <div className="flex gap-2 flex-wrap my-4" data-testid="vf-filters">
        {FILTERS.map(f => (
          <button key={f.id} onClick={() => setFilter(f.id)} className="btn btn-sm" data-testid={`vf-filter-${f.id}`}
            style={filter === f.id ? { background: 'var(--navy)', color: '#fff', borderColor: 'transparent' } : {}}>{f.label}</button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No visas are waiting yet" body="When a client attends the embassy or visa-centre appointment, mark it Completed in Appointments — the day counter starts here by itself." />
      ) : shown.length === 0 ? (
        <EmptyState title="Nothing in this list" body="Try another filter." />
      ) : (
        <>
          <SectionHead title="Visas waiting on a decision" count={`${shown.length} file${shown.length === 1 ? '' : 's'} — the ones needing a follow-up first`} />
          <div className="card p-0 overflow-auto">
            <table>
              <thead><tr><th>Client</th><th>Country</th><th>Submitted</th><th>Day</th><th>Decision expected</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {shown.map(({ c, f }) => <Row key={c.id} c={c} f={f} who={consultant(c.consultant)} onLog={() => setLogFor(c)} />)}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal open={!!logFor} onClose={() => setLogFor(null)}>
        {logFor && <LogForm c={logFor} onClose={() => setLogFor(null)} onSave={n => { saveCheck(logFor, n); setLogFor(null); }} />}
      </Modal>
    </div>
  );
}

function Stat({ label, value, note, tone, testid }: { label: string; value: number; note: string; tone?: string; testid?: string }) {
  return (
    <div className="card">
      <div className="text-[11.5px] uppercase tracking-wide font-semibold text-[var(--muted)]">{label}</div>
      <div className="font-display text-[26px] font-semibold mt-1.5" style={tone ? { color: tone } : {}} data-testid={testid}>{value}</div>
      <div className="text-[11.5px] text-[var(--faint)] mt-1">{note}</div>
    </div>
  );
}

function Row({ c, f, who, onLog, noOpen }: { c: Case; f: FollowUp; who: string; onLog: () => void; noOpen?: boolean }) {
  const [bg, fg, label] = COLORS[f.level];
  const lastNote = (c.visaChecks || []).slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  return (
    <tr data-testid="vf-row" data-case={c.id} data-level={f.level}>
      <td className="font-medium">
        {c.name}
        <div className="text-xs text-[var(--muted)]">{c.referenceCode}{who ? ` · ${who}` : ''}</div>
      </td>
      <td>{c.destination}<div className="text-xs text-[var(--muted)]">{c.visaType}</div></td>
      <td className="font-mono-ui text-xs">{fmtDate(c.passportSubmittedDate || '')}</td>
      <td><b className="font-display text-[18px]" data-testid="vf-day">{f.day}</b><div className="text-xs text-[var(--muted)]">of ~{f.expected}</div></td>
      <td className="font-mono-ui text-xs">{fmtDate(f.expectedBy)}</td>
      <td>
        <span className="chip" style={{ background: bg, color: fg, fontWeight: 600 }}>{label}</span>
        <div className="text-xs text-[var(--muted)] mt-1" style={{ maxWidth: 260 }}>{followUpLine(f)}</div>
        {lastNote && <div className="text-xs mt-1" style={{ maxWidth: 260 }}>Last: “{lastNote.note}”</div>}
      </td>
      <td>
        <div className="flex gap-1.5 justify-end flex-wrap">
          <button className="btn btn-sm btn-primary" onClick={onLog} data-testid="vf-log">Log follow-up</button>
          {c.phone && <a className="btn btn-sm" style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)', color: '#fff' }} target="_blank" rel="noreferrer" href={waLink(c.phone, clientUpdateMessage(c, f))}>WhatsApp</a>}
          {!noOpen && <button className="btn btn-sm btn-ghost" onClick={() => openFile(c.id)} data-testid="vf-open">Open file</button>}
        </div>
      </td>
    </tr>
  );
}

function LogForm({ c, onClose, onSave }: { c: Case; onClose: () => void; onSave: (note: string) => void }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  return (
    <>
      <ModalTitle>Visa follow-up — {c.name}</ModalTitle>
      <Field label="What did you ask, and what did you hear?">
        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Called the visa centre — application is in process, no decision yet" data-testid="vf-note" autoFocus />
      </Field>
      <div className="text-[12px] text-[var(--muted)] mb-3">The next follow-up will be due in {CHECK_EVERY_DAYS} days. If the visa has been decided, open the file and press “Visa approved” or “Visa refused”.</div>
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" data-testid="vf-save" onClick={() => note.trim() ? onSave(note.trim()) : toast('Write what you heard')}>Save follow-up</button>
      </ModalFoot>
    </>
  );
}

/** A team member's own visas at the embassy — shown in My Portal so each consultant is reminded about their own clients. */
export function MyVisaFollowUps({ staffId }: { staffId: string }) {
  const { cases, setCases, logActivity } = useAppData();
  const toast = useToast();
  const [logFor, setLogFor] = useState<Case | null>(null);
  const t = today();
  const mine = useMemo(() => onTheJourney(cases.filter(c => c.consultant === staffId), t), [cases, staffId, t]);
  if (!mine.length) return null;
  const due = mine.filter(r => r.f.checkDue).length;
  return (
    <div data-testid="my-visas">
      <SectionHead title="My visas at the embassy" count={`${mine.length} waiting · ${due} to follow up`} />
      <div className="card p-0 overflow-auto mb-4">
        <table>
          <thead><tr><th>Client</th><th>Country</th><th>Submitted</th><th>Day</th><th>Decision expected</th><th>Status</th><th></th></tr></thead>
          <tbody>{mine.map(({ c, f }) => <Row key={c.id} c={c} f={f} who="" noOpen onLog={() => setLogFor(c)} />)}</tbody>
        </table>
      </div>
      <Modal open={!!logFor} onClose={() => setLogFor(null)}>
        {logFor && <LogForm c={logFor} onClose={() => setLogFor(null)} onSave={n => {
          setCases(prev => prev.map(x => x.id === logFor.id ? { ...x, visaChecks: [...(x.visaChecks || []), { id: genId('vc'), date: today(), note: n }] } : x));
          logActivity(`${logFor.name} — visa status followed up: ${n}`); toast(`Follow-up saved — next one in ${CHECK_EVERY_DAYS} days`); setLogFor(null);
        }} />}
      </Modal>
    </div>
  );
}
