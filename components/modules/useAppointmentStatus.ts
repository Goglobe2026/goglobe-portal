'use client';
import { useAppData } from '@/lib/AppDataContext';
import { useToast } from '@/components/ui/Toast';
import { today } from '@/lib/constants';
import { fileOf } from '@/lib/appointments';
import { startClockPatch } from '@/lib/visaFollowUp';
import type { Appointment } from '@/lib/types';

/**
 * Changes an appointment's status. When a visa-centre / embassy appointment is marked Completed, the client has handed in the
 * passport — so the day counter starts on the client file by itself and the file moves to "Submitted".
 */
export function useAppointmentStatus() {
  const { appointments, setAppointments, cases, setCases, logActivity } = useAppData();
  const toast = useToast();
  return (id: string, status: Appointment['status']) => {
    const a = appointments.find(x => x.id === id);
    if (!a) return;
    setAppointments(prev => prev.map(x => x.id === id ? { ...x, status } : x));
    const file = fileOf(a, cases);
    const patch = file ? startClockPatch(file, { type: a.type, status, date: a.date }, today()) : null;
    if (file && patch) {
      setCases(prev => prev.map(c => c.id === file.id ? { ...c, ...patch } : c));
      logActivity(`${file.name} — passport submitted, visa day counter started`);
      toast(`Passport submitted — day counter started for ${file.name}. You will be reminded to follow up.`);
    }
  };
}
