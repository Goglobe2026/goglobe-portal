import type { Appointment, Case } from './types';
import { CASE_STAGES } from './constants';

// The visa journey after submission. When the client attends the embassy / visa-centre appointment and hands in the passport,
// the day counter starts. From then on the portal tells the team when to ask for the visa status — and when a file is taking
// longer than it should.

/** Ask for the status at least this often (days) while the visa is still pending. */
export const CHECK_EVERY_DAYS = 7;

/**
 * The usual wait, in days, from handing in the passport to the decision. These are ROUGH working figures to start with — change the
 * number on a file ("Expected decision in … days") when the embassy or visa centre tells you something different.
 */
const USUAL_WAIT: Record<string, number> = {
  UK: 21, USA: 30, Canada: 30, Australia: 30, Schengen: 15, 'Türkiye': 15, 'New Zealand': 30,
  UAE: 7, Malaysia: 10, 'Saudi Arabia': 10, Azerbaijan: 7, Morocco: 10,
};
const FALLBACK_WAIT = 21;
export function usualWaitDays(destination: string): number { return USUAL_WAIT[destination] ?? FALLBACK_WAIT; }

/** Whole days from one YYYY-MM-DD to another (b − a). */
export function daysBetween(a: string, b: string): number {
  const x = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const y = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((y - x) / 86400000);
}
export function addDays(d: string, n: number): string {
  const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000);
  return t.toISOString().slice(0, 10);
}

/** Appointment types where the client goes to the embassy / visa centre and hands in the passport. */
export const SUBMISSION_APPOINTMENTS = ['Visa centre appointment', 'Embassy appointment'];

/**
 * When a visa-centre / embassy appointment is marked Completed, the passport is in: start the day counter on the client file and
 * move the file to "Submitted". Returns the change for the file, or null when nothing should change (a different kind of
 * appointment, not completed, the counter already running, or the file already decided).
 */
export function startClockPatch(c: Case, appt: Pick<Appointment, 'type' | 'status' | 'date'>, todayStr: string): Partial<Case> | null {
  if (appt.status !== 'Completed' || !SUBMISSION_APPOINTMENTS.includes(appt.type)) return null;
  if (c.passportSubmittedDate || c.status !== 'Active') return null;
  const when = appt.date && appt.date <= todayStr ? appt.date : todayStr;      // never a date in the future
  const patch: Partial<Case> = { passportSubmittedDate: when };
  const stageNow = CASE_STAGES.indexOf(c.caseStage as (typeof CASE_STAGES)[number]);
  if (stageNow < CASE_STAGES.indexOf('Submitted')) patch.caseStage = 'Submitted';
  return patch;
}

export type FollowUpLevel = 'waiting' | 'due' | 'late';
export interface FollowUp {
  day: number;              // days since the passport was handed in
  expected: number;         // days we expect the decision to take
  expectedBy: string;       // YYYY-MM-DD
  lastCheck: string;        // the last time the status was asked (the submission day when never)
  nextCheck: string;        // when the next follow-up is due
  checkDue: boolean;        // true when a follow-up is due today or overdue
  late: boolean;            // true when the decision is taking longer than expected
  level: FollowUpLevel;
  daysToCheck: number;      // negative = overdue
  daysLate: number;         // days past the expected date (0 when not late)
}

/** Where a client file stands on the visa journey. Null when the counter has not started or the visa is already decided. */
export function followUpOf(c: Case, todayStr: string): FollowUp | null {
  if (!c.passportSubmittedDate || c.status !== 'Active') return null;
  const day = Math.max(0, daysBetween(c.passportSubmittedDate, todayStr));
  const expected = c.expectedDays && c.expectedDays > 0 ? c.expectedDays : usualWaitDays(c.destination);
  const checks = (c.visaChecks || []).map(v => v.date).filter(Boolean).sort();
  const lastCheck = checks.length ? checks[checks.length - 1] : c.passportSubmittedDate;
  const nextCheck = addDays(lastCheck, CHECK_EVERY_DAYS);
  const daysToCheck = daysBetween(todayStr, nextCheck);
  const checkDue = daysToCheck <= 0;
  const late = day > expected;
  return {
    day, expected, expectedBy: addDays(c.passportSubmittedDate, expected), lastCheck, nextCheck, checkDue, late,
    level: late ? 'late' : checkDue ? 'due' : 'waiting', daysToCheck, daysLate: late ? day - expected : 0,
  };
}

/** One short line for lists: "Day 12 of ~21 · follow up today". */
export function followUpLine(f: FollowUp): string {
  const base = `Day ${f.day} of ~${f.expected}`;
  if (f.late) return `${base} · ${f.daysLate} day${f.daysLate === 1 ? '' : 's'} longer than expected${f.checkDue ? ' · follow up now' : ''}`;
  if (f.checkDue) return `${base} · ${f.daysToCheck < 0 ? `follow up ${-f.daysToCheck} day${f.daysToCheck === -1 ? '' : 's'} overdue` : 'follow up today'}`;
  return `${base} · next follow-up in ${f.daysToCheck} day${f.daysToCheck === 1 ? '' : 's'}`;
}

/** Files that need someone to ask for the status today, most overdue first. */
export function followUpsDue(cases: Case[], todayStr: string): { c: Case; f: FollowUp }[] {
  return cases
    .map(c => ({ c, f: followUpOf(c, todayStr) }))
    .filter((x): x is { c: Case; f: FollowUp } => !!x.f && x.f.checkDue)
    .sort((a, b) => a.f.daysToCheck - b.f.daysToCheck || b.f.day - a.f.day);
}

/** Every file on the visa journey (counter running, no decision yet), the ones needing a follow-up first. */
export function onTheJourney(cases: Case[], todayStr: string): { c: Case; f: FollowUp }[] {
  const rank = (f: FollowUp) => (f.checkDue ? 0 : f.late ? 1 : 2);
  return cases
    .map(c => ({ c, f: followUpOf(c, todayStr) }))
    .filter((x): x is { c: Case; f: FollowUp } => !!x.f)
    .sort((a, b) => rank(a.f) - rank(b.f) || a.f.daysToCheck - b.f.daysToCheck || b.f.day - a.f.day);
}

/** The text sent to a client asking where things stand — or telling them we are following up. */
export function clientUpdateMessage(c: Case, f: FollowUp): string {
  const first = (c.name || '').split(' ')[0] || 'there';
  return `Assalam o Alaikum ${first}! This is GoGlobe Consultant. Your ${c.destination} ${c.visaType} visa application was submitted on ${fmt(c.passportSubmittedDate || '')} (day ${f.day}). We are following it up with the embassy / visa centre and will tell you the moment there is news, in shaa Allah. You do not need to do anything. Your reference: ${c.referenceCode}.`;
}
function fmt(d: string) { return d ? new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''; }
