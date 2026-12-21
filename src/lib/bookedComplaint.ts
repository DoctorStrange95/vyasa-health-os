import type { AppointmentEntry as Appointment } from '@/types';
import { localDate } from './utils';

/** Words the app fills in when nobody wrote a reason: not a complaint. */
const FILLER = /^(opd( appointment| visit)?|walk-?in|appointment)$/i;

/**
 * What the patient (or the front desk) wrote as the reason for coming, ready to use as the
 * chief complaint. A partner's booking reads "Booked by <pharmacy> · <reason>": only the reason.
 */
export function complaintOf(reason?: string | null): string {
  const r = (reason ?? '').trim().replace(/^Booked by [^·]*(·\s*|$)/i, '').trim();
  return FILLER.test(r) ? '' : r;
}

const NOW_FIRST: Partial<Record<Appointment['status'], number>> = { 'in-consult': 0, 'checked-in': 1, confirmed: 2, scheduled: 2 };

/** This patient's appointment today (India calendar day): the one being seen now first, then the earliest. */
export function todaysAppointment(appointments: Appointment[], patientId: string | undefined): Appointment | undefined {
  if (!patientId) return undefined;
  const today = localDate();
  return appointments
    .filter(a => a.patientId === patientId && a.date === today && NOW_FIRST[a.status] !== undefined)
    .sort((a, b) => (NOW_FIRST[a.status]! - NOW_FIRST[b.status]!) || (a.time ?? '').localeCompare(b.time ?? ''))[0];
}
