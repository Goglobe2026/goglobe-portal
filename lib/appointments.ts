import type { Appointment, Case, Lead } from './types';
import { genId } from './constants';

// ---------------------------------------------------------------------------
// Appointments belong to a client. They are booked from the client's file (or a lead's profile) and then
// show up in Appointments by themselves — nobody types a client's name and phone again. Older appointments that
// were typed in by hand are matched to a file by phone number, then by name, so nothing is lost.
// ---------------------------------------------------------------------------

export const APPOINTMENT_TYPES = ['Visa centre appointment', 'Embassy appointment', 'Free consultation', 'Document collection', 'Interview prep', 'Refusal case review'];
export const APPOINTMENT_STATUSES: Appointment['status'][] = ['Scheduled', 'Watching for slot', 'Completed', 'Missed'];
/** What each status means for the person using the page. */
export const STATUS_LABEL: Record<Appointment['status'], string> = {
  Scheduled: 'Booked', 'Watching for slot': 'Waiting for a date', Completed: 'Done', Missed: 'Missed',
};

const digits = (p?: string) => (p || '').replace(/[^0-9]/g, '').replace(/^92/, '0');

/** The client file an appointment belongs to: the one it was booked from, or — for an older, hand-typed one — the file with the same phone, then the same name. */
export function fileOf(a: Appointment, cases: Case[]): Case | undefined {
  if (a.caseId) return cases.find(c => c.id === a.caseId);
  if (a.leadId) return undefined;
  const key = digits(a.phone);
  const byPhone = key ? cases.filter(c => digits(c.phone) === key) : [];
  if (byPhone.length) return byPhone.sort((x, y) => (y.createdAt || '').localeCompare(x.createdAt || ''))[0];
  const name = a.clientName.trim().toLowerCase();
  return name ? cases.find(c => c.name.trim().toLowerCase() === name) : undefined;
}

/** Every appointment of one client file (booked from it, or matched to it). */
export const appointmentsOf = (c: Case, all: Appointment[], cases: Case[]) =>
  all.filter(a => (a.caseId ? a.caseId === c.id : fileOf(a, cases)?.id === c.id))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));

export interface AppointmentDraft { type: string; date: string; time: string; anyTime: boolean; portal: string; consultant: string; status: Appointment['status'] }

export function checkAppointment(d: AppointmentDraft): string | null {
  if (!d.type) return 'Choose what kind of appointment it is.';
  if (!d.date) return 'Choose the date.';
  if (!d.anyTime && !d.time) return 'Choose the time, or tick “No fixed time”.';
  return null;
}

/** One appointment for a client file or a lead — the name and phone come from the client, never typed again. */
export function bookFor(who: { kind: 'case'; c: Case } | { kind: 'lead'; l: Lead }, d: AppointmentDraft, makeId: (p: string) => string = genId): Appointment {
  const base = who.kind === 'case' ? { clientName: who.c.name, phone: who.c.phone, caseId: who.c.id } : { clientName: who.l.name, phone: who.l.phone, leadId: who.l.id };
  return { id: makeId('ap'), ...base, date: d.date, time: d.anyTime ? '' : d.time, type: d.type, portal: d.portal.trim(), consultant: d.consultant, status: d.status };
}

/** Who can be booked: client files that are still open, and leads that have not become files yet. */
export function bookable(cases: Case[], leads: Lead[], query: string) {
  const q = query.trim().toLowerCase(); const qd = digits(query);
  const hit = (name: string, phone: string) => !q || name.toLowerCase().includes(q) || (qd.length >= 3 && digits(phone).includes(qd));
  return {
    files: cases.filter(c => c.status !== 'Refused' && hit(c.name, c.phone)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 30),
    leads: leads.filter(l => !['Converted', 'Lost'].includes(l.stage) && hit(l.name, l.phone)).slice(0, 30),
  };
}
