'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { fmtDate, today } from '@/lib/constants';
import { Modal, ModalTitle, ModalFoot, Field, SectionHead, EmptyState } from '@/components/ui/Primitives';
import type { Appointment } from '@/lib/types';
import { APPOINTMENT_STATUSES, STATUS_LABEL, bookable, fileOf } from '@/lib/appointments';
import { AppointmentForm, waLink, type Who } from './AppointmentBook';
import { useAppointmentStatus } from './useAppointmentStatus';

// The list of every appointment. Appointments are not typed in here: they are booked from a client's file (Cases) or a
// lead's profile and appear here by themselves. The button below only helps you pick the client first.

function addDays(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
const STATUS_COLOR: Record<string, string> = { 'Watching for slot': 'var(--gold)', Scheduled: 'var(--blue)', Completed: 'var(--green)', Missed: 'var(--red)' };

function openFile(caseId: string) {
  try { sessionStorage.setItem('open-case', caseId); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('goto-tab', { detail: 'cases' }));
}

export function Appointments() {
  const { appointments, setAppointments, team, cases } = useAppData();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [pick, setPick] = useState<null | { date: string }>(null);        // choosing a client to book for
  const [booking, setBooking] = useState<null | { who: Who; date: string }>(null);
  const [linking, setLinking] = useState<string | null>(null);              // an older appointment that has no client file yet
  const consultantName = (id: string) => team.find(t => t.id === id)?.name || 'Unassigned';

  const t0 = today(), t1 = addDays(1), weekEnd = addDays(7);
  const groups: Record<string, Appointment[]> = { 'Waiting for a date': [], Today: [], Tomorrow: [], 'This week': [], Later: [], Past: [] };
  [...appointments].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))).forEach(a => {
    if (a.status === 'Watching for slot') groups['Waiting for a date'].push(a);
    else if (a.date < t0) groups.Past.push(a);
    else if (a.date === t0) groups.Today.push(a);
    else if (a.date === t1) groups.Tomorrow.push(a);
    else if (a.date <= weekEnd) groups['This week'].push(a);
    else groups.Later.push(a);
  });

  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();
  const byDay: Record<string, Appointment[]> = {};
  appointments.forEach(a => { if (a.status !== 'Watching for slot' && a.date.slice(0, 7) === month) { (byDay[a.date] ||= []).push(a); } });

  function remove(id: string) { setAppointments(prev => prev.filter(a => a.id !== id)); }
  const setStatus = useAppointmentStatus();
  const fileFor = useMemo(() => { const o: Record<string, ReturnType<typeof fileOf>> = {}; appointments.forEach(a => { o[a.id] = fileOf(a, cases); }); return o; }, [appointments, cases]);

  return (
    <div data-testid="appointments-page">
      <div className="card mb-3.5" style={{ background: 'var(--accent-soft)' }}>
        <div className="text-[13px]"><b>How it works:</b> open a client’s file in <b>Cases</b> and press <b>+ Book an appointment</b> (or use <b>Schedule a visit</b> on a lead). It appears here by itself, with the client’s name and phone — nothing is typed twice. You can also pick the client below.</div>
      </div>
      <SectionHead title="Booking calendar" count="click a day to pick a client for it" action={
        <button className="btn btn-primary ml-auto" onClick={() => setPick({ date: today() })} data-testid="appt-pick-open">+ Book for a client</button>
      } />

      <div className="card">
        <div className="flex items-center justify-between mb-3.5">
          <button className="btn btn-sm" onClick={() => { const d = new Date(y, m - 2, 1); setMonth(d.toISOString().slice(0, 7)); }}>‹ Prev</button>
          <div className="font-display font-semibold text-[15px]">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div>
          <button className="btn btn-sm" onClick={() => { const d = new Date(y, m, 1); setMonth(d.toISOString().slice(0, 7)); }}>Next ›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 mb-1.5">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
            <div key={d} className="font-mono-ui text-[10.5px] text-[var(--faint)] text-center">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: startPad }).map((_, i) => <div key={'pad' + i} />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const d = i + 1;
            const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const dayAppts = byDay[dateStr] || [];
            const isToday = dateStr === today();
            return (
              <div key={d} onClick={() => setPick({ date: dateStr })}
                className="cursor-pointer rounded-[10px] p-1.5 min-h-16 transition-shadow hover:shadow-sm"
                style={{ border: `1px solid ${isToday ? 'var(--navy-light)' : 'var(--line)'}`, background: isToday ? 'var(--navy-50)' : '#fff' }}>
                <div className="font-mono-ui text-[11px]" style={{ color: isToday ? 'var(--navy)' : 'var(--muted)', fontWeight: isToday ? 700 : 500 }}>{d}</div>
                <div className="flex flex-wrap gap-0.5 mt-1">
                  {dayAppts.slice(0, 4).map(a => (
                    <span key={a.id} title={`${a.clientName} — ${a.type}`} className="w-[7px] h-[7px] rounded-full" style={{ background: STATUS_COLOR[a.status] }} />
                  ))}
                  {dayAppts.length > 4 && <span className="font-mono-ui text-[9.5px] text-[var(--faint)]">+{dayAppts.length - 4}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="text-[11.5px] text-[var(--faint)] mt-2.5">Dots show what is booked — blue = booked, green = done, red = missed. Clients still waiting for a date are listed below.</div>
      </div>

      {appointments.length ? (
        <>
          <SectionHead title="All appointments" count={`${appointments.length} total`} />
          {(['Waiting for a date', 'Today', 'Tomorrow', 'This week', 'Later', 'Past'] as const).map(label => groups[label].length > 0 && (
            <div key={label}>
              <SectionHead title={label} count={String(groups[label].length)} />
              <div className="card p-0 overflow-auto mb-4">
                <table>
                  <thead><tr><th>Date</th><th>Time</th><th>Client</th><th>For</th><th>Where</th><th>Consultant</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {groups[label].map(a => {
                      const file = fileFor[a.id];
                      return (
                        <tr key={a.id} data-testid="appt-row" data-case={file?.id || ''} data-lead={a.leadId || ''}>
                          <td className="font-mono-ui text-xs">{a.status === 'Watching for slot' ? <span className="text-[var(--muted)]">from {fmtDate(a.date)}</span> : fmtDate(a.date)}</td>
                          <td className="font-mono-ui text-xs">{a.status === 'Watching for slot' ? '—' : a.time || 'Any time'}</td>
                          <td className="font-medium">
                            {a.clientName}{a.phone && <div className="font-mono-ui text-xs">{a.phone}</div>}
                            {file
                              ? <button className="chip mt-1" style={{ cursor: 'pointer', border: 'none' }} onClick={() => openFile(file.id)} data-testid="appt-open-file">Client file {file.referenceCode || ''} →</button>
                              : a.leadId
                                ? <span className="chip mt-1" data-testid="appt-lead">Lead profile</span>
                                : <button className="chip mt-1" style={{ cursor: 'pointer', border: 'none', background: '#FCF1DC', color: '#8A5A00' }} onClick={() => setLinking(a.id)} data-testid="appt-unlinked">Not linked to a file — link it</button>}
                          </td>
                          <td>{a.type}</td>
                          <td>{a.portal && a.portal !== '—' ? a.portal : <span className="text-[var(--muted)]">—</span>}</td>
                          <td>{consultantName(a.consultant)}</td>
                          <td>
                            <select className="border-none bg-transparent font-medium p-0.5" style={{ color: STATUS_COLOR[a.status] }} value={a.status} onChange={e => setStatus(a.id, e.target.value as Appointment['status'])} data-testid="appt-status-pick">
                              {APPOINTMENT_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                            </select>
                          </td>
                          <td>
                            <div className="flex gap-1.5 justify-end">
                              {a.phone && <a className="btn btn-sm" style={{ background: 'linear-gradient(135deg,#1FA463,#0B6E4F)', color: '#fff' }} target="_blank" rel="noreferrer"
                                href={waLink(a.phone, `Hello ${a.clientName}, this is GoGlobe Consultant regarding your ${a.type.toLowerCase()}${a.status === 'Watching for slot' ? '' : ' on ' + fmtDate(a.date)}.`)}>WhatsApp</a>}
                              <button className="btn btn-sm btn-ghost btn-danger" onClick={() => remove(a.id)} data-testid="appt-remove">Remove</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      ) : <EmptyState title="No appointments yet" body="Open a client’s file in Cases and press “+ Book an appointment” — it will appear here by itself." />}

      <Modal open={!!pick} onClose={() => setPick(null)}>{pick && <PickClient onClose={() => setPick(null)} onPick={who => { setBooking({ who, date: pick.date }); setPick(null); }} />}</Modal>
      <Modal open={!!booking} onClose={() => setBooking(null)}>{booking && <AppointmentForm who={booking.who} startDate={booking.date} onClose={() => setBooking(null)} />}</Modal>
      <Modal open={!!linking} onClose={() => setLinking(null)}>{linking && <PickClient filesOnly title="Link this appointment to a client file" onClose={() => setLinking(null)} onPick={who => {
        if (who.kind === 'case') setAppointments(prev => prev.map(a => a.id === linking ? { ...a, caseId: who.c.id, clientName: who.c.name, phone: who.c.phone || a.phone } : a));
        setLinking(null);
      }} />}</Modal>
    </div>
  );
}

function PickClient({ onPick, onClose, filesOnly, title }: { onPick: (w: Who) => void; onClose: () => void; filesOnly?: boolean; title?: string }) {
  const { cases, leads } = useAppData();
  const [q, setQ] = useState('');
  const r = useMemo(() => bookable(cases, leads, q), [cases, leads, q]);
  return (
    <>
      <ModalTitle>{title || 'Who is the appointment for?'}</ModalTitle>
      <Field label="Search by name or phone"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Start typing…" autoFocus data-testid="appt-pick-search" /></Field>
      <div className="text-[12px] text-[var(--muted)] mb-1">Client files</div>
      <div className="card p-0 mb-3" style={{ maxHeight: 220, overflow: 'auto' }}>
        {r.files.map(c => (
          <button key={c.id} type="button" className="w-full text-left px-3 py-2 hover:bg-[var(--accent-soft)] flex justify-between gap-3" style={{ background: 'none', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer' }} onClick={() => onPick({ kind: 'case', c })} data-testid="appt-pick-file">
            <span><b>{c.name}</b> <span className="text-[12px] text-[var(--muted)]">· {c.destination}</span></span><span className="font-mono-ui text-xs text-[var(--muted)]">{c.phone}</span>
          </button>
        ))}
        {!r.files.length && <div className="p-3 text-[13px] text-[var(--muted)]">No client file found.</div>}
      </div>
      {!filesOnly && (
        <>
          <div className="text-[12px] text-[var(--muted)] mb-1">Leads (free consultation)</div>
          <div className="card p-0 mb-2" style={{ maxHeight: 160, overflow: 'auto' }}>
            {r.leads.map(l => (
              <button key={l.id} type="button" className="w-full text-left px-3 py-2 hover:bg-[var(--accent-soft)] flex justify-between gap-3" style={{ background: 'none', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer' }} onClick={() => onPick({ kind: 'lead', l })} data-testid="appt-pick-lead">
                <span><b>{l.name}</b> <span className="text-[12px] text-[var(--muted)]">· {l.destination}</span></span><span className="font-mono-ui text-xs text-[var(--muted)]">{l.phone}</span>
              </button>
            ))}
            {!r.leads.length && <div className="p-3 text-[13px] text-[var(--muted)]">No open lead found.</div>}
          </div>
        </>
      )}
      <ModalFoot><button className="btn" onClick={onClose}>Cancel</button></ModalFoot>
    </>
  );
}
