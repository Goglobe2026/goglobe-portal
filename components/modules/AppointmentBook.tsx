'use client';
import { useMemo, useState } from 'react';
import { useAppData } from '@/lib/AppDataContext';
import { fmtDate, today } from '@/lib/constants';
import type { Appointment, Case, Lead } from '@/lib/types';
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, STATUS_LABEL, appointmentsOf, bookFor, checkAppointment } from '@/lib/appointments';
import { useAppointmentStatus } from './useAppointmentStatus';
import { Modal, ModalTitle, ModalFoot, Field, SectionHead } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/Toast';

// Booking an appointment for a client. Used from the client's file and from the Appointments page — the client is
// already known, so only the appointment itself is asked for.

export function waLink(phone: string, text: string) {
  const digits = (phone || '').replace(/[^0-9]/g, '').replace(/^0/, '92');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export type Who = { kind: 'case'; c: Case } | { kind: 'lead'; l: Lead };

export function AppointmentForm({ who, startDate, onClose }: { who: Who; startDate?: string; onClose: () => void }) {
  const { setAppointments, team, logActivity } = useAppData();
  const toast = useToast();
  const client = who.kind === 'case' ? who.c : who.l;
  const assignable = useMemo(() => team.filter(t => ['Sales', 'Management'].includes(t.department) && (!t.employmentStatus || t.employmentStatus === 'Active')), [team]);
  const mine = who.kind === 'case' ? who.c.consultant : who.l.assignedTo;
  const [type, setType] = useState(who.kind === 'lead' ? 'Free consultation' : APPOINTMENT_TYPES[0]);
  const [date, setDate] = useState(startDate || today());
  const [time, setTime] = useState('10:00');
  const [anyTime, setAnyTime] = useState(false);
  const [portal, setPortal] = useState('');
  const [consultant, setConsultant] = useState(assignable.some(t => t.id === mine) ? mine : assignable[0]?.id || '');
  const [status, setStatus] = useState<Appointment['status']>('Scheduled');
  const [wa, setWa] = useState(false);
  const waiting = status === 'Watching for slot';

  function save() {
    const draft = { type, date, time, anyTime: anyTime || waiting, portal, consultant, status };
    const err = checkAppointment(draft);
    if (err) { toast(err); return; }
    const appt = bookFor(who, draft);
    setAppointments(prev => [...prev, appt]);
    logActivity(`Appointment for ${client.name} — ${type}, ${fmtDate(date)}`);
    if (wa && client.phone) {
      const msg = `Hello ${client.name}, this is GoGlobe Consultant. Your ${type.toLowerCase()} is ${waiting ? 'being arranged — we will confirm the date as soon as it opens' : `booked for ${fmtDate(date)}${anyTime ? '' : ' at ' + time}${portal.trim() ? ' — ' + portal.trim() : ''}`}. We look forward to assisting you.`;
      window.open(waLink(client.phone, msg), '_blank');
    }
    toast(`Appointment saved for ${client.name} — it is in Appointments too`);
    onClose();
  }

  return (
    <>
      <ModalTitle>Appointment — {client.name}</ModalTitle>
      <div className="text-[12.5px] text-[var(--muted)] mb-3" data-testid="appt-for">{client.phone || 'no phone saved'}{who.kind === 'case' ? ` · client file ${who.c.referenceCode || ''}` : ' · lead profile'} — the name and phone are taken from here, you do not type them again.</div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="What is it for?">
          <select value={type} onChange={e => setType(e.target.value)} data-testid="appt-type">{APPOINTMENT_TYPES.map(t => <option key={t}>{t}</option>)}</select>
        </Field>
        <Field label="Where (visa centre / portal)"><input value={portal} onChange={e => setPortal(e.target.value)} placeholder="e.g. BLS Spain, VFS Global" data-testid="appt-portal" /></Field>
      </div>
      <Field label="Is the date fixed?">
        <div className="seg" data-testid="appt-status">
          <button type="button" className={!waiting ? 'on' : ''} onClick={() => setStatus('Scheduled')} data-testid="appt-fixed">Yes — date is booked</button>
          <button type="button" className={waiting ? 'on' : ''} onClick={() => setStatus('Watching for slot')} data-testid="appt-waiting">Not yet — waiting for a date</button>
        </div>
      </Field>
      {!waiting && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" value={date} onChange={e => setDate(e.target.value)} data-testid="appt-date" /></Field>
          <Field label="Time"><input type="time" value={time} disabled={anyTime} onChange={e => setTime(e.target.value)} data-testid="appt-time" /></Field>
        </div>
      )}
      {!waiting && (
        <label className="flex items-center gap-2 text-[13px] text-[var(--muted)] -mt-1 mb-3">
          <input type="checkbox" className="!w-auto" checked={anyTime} onChange={e => setAnyTime(e.target.checked)} data-testid="appt-any" /> No fixed time — any time works
        </label>
      )}
      {waiting && (
        <Field label="Look for a date from"><input type="date" value={date} onChange={e => setDate(e.target.value)} data-testid="appt-date" /></Field>
      )}
      <Field label="Consultant"><select value={consultant} onChange={e => setConsultant(e.target.value)} data-testid="appt-consultant">{assignable.map(t => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}</select></Field>
      {client.phone && (
        <label className="flex items-center gap-2 text-[13px] text-[var(--muted)] mb-1">
          <input type="checkbox" className="!w-auto" checked={wa} onChange={e => setWa(e.target.checked)} data-testid="appt-wa" /> Open a WhatsApp message for the client after saving (you tap Send)
        </label>
      )}
      <ModalFoot>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} data-testid="appt-save">Save appointment</button>
      </ModalFoot>
    </>
  );
}

const STATUS_COLOR: Record<string, string> = { 'Watching for slot': 'var(--gold)', Scheduled: 'var(--blue)', Completed: 'var(--green)', Missed: 'var(--red)' };

/** The "Appointments" part of a client's file: what is booked for this client, and a button to book another. */
export function FileAppointments({ c }: { c: Case }) {
  const { appointments, setAppointments, cases } = useAppData();
  const [booking, setBooking] = useState(false);
  const mine = useMemo(() => appointmentsOf(c, appointments, cases), [c, appointments, cases]);
  const todayStr = today();
  const setStatus = useAppointmentStatus();
  const remove = (id: string) => setAppointments(prev => prev.filter(a => a.id !== id));
  return (
    <div data-testid="file-appointments">
      <SectionHead title="Appointments" count={mine.length ? `${mine.length} for this client — they also show in Appointments` : 'none booked yet'} action={
        <button className="btn btn-sm btn-primary ml-auto" onClick={() => setBooking(true)} data-testid="appt-book">+ Book an appointment</button>
      } />
      {mine.length > 0 ? (
        <div className="card p-0 overflow-auto mb-3">
          <table>
            <thead><tr><th>Date</th><th>What</th><th>Where</th><th>Status</th><th /></tr></thead>
            <tbody>
              {mine.map(a => (
                <tr key={a.id} data-testid="file-appt-row">
                  <td className="font-mono-ui text-xs whitespace-nowrap">{a.status === 'Watching for slot' ? <span className="text-[var(--muted)]">waiting</span> : <>{fmtDate(a.date)}{a.time ? ` · ${a.time}` : ''}{a.date === todayStr && <span className="chip ml-1.5">today</span>}</>}</td>
                  <td>{a.type}</td>
                  <td>{a.portal && a.portal !== '—' ? a.portal : <span className="text-[var(--muted)]">—</span>}</td>
                  <td><select className="border-none bg-transparent font-medium p-0.5" style={{ color: STATUS_COLOR[a.status] }} value={a.status} onChange={e => setStatus(a.id, e.target.value as Appointment['status'])} data-testid="file-appt-status">{APPOINTMENT_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></td>
                  <td style={{ textAlign: 'right' }}><button className="btn btn-sm btn-ghost btn-danger" onClick={() => remove(a.id)} data-testid="file-appt-remove">Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="text-[13px] text-[var(--muted)] mb-3">Press “+ Book an appointment” — it is saved on this file and appears in the Appointments page by itself.</div>}
      <Modal open={booking} onClose={() => setBooking(false)}>{booking && <AppointmentForm who={{ kind: 'case', c }} onClose={() => setBooking(false)} />}</Modal>
    </div>
  );
}
