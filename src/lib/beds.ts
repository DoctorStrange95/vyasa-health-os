// Beds live on each clinic (clinic.beds). Whether a bed is taken is worked
// out from admitted patients, so admission, transfer and discharge keep the
// Beds page right without a separate status to forget to update.
import type { Clinic, ClinicBed, Patient } from '@/types';

export type BedState = 'free' | 'occupied' | 'maintenance';

export const isAdmitted = (p: Patient) => p.status === 'IPD' || p.status === 'Critical';

/** The admitted patient in this bed, if any (matches the bed id, or its number in that ward). */
export function occupantOf(bed: ClinicBed, clinic: Clinic, patients: Patient[]): Patient | undefined {
  return patients.find(p => isAdmitted(p)
    && (!p.clinicId || p.clinicId === clinic.id)
    && (p.bed === bed.id || (p.bed === bed.number && (!p.ward || p.ward === bed.ward))));
}

export function bedState(bed: ClinicBed, clinic: Clinic, patients: Patient[]): BedState {
  if (occupantOf(bed, clinic, patients)) return 'occupied';
  return bed.maintenance ? 'maintenance' : 'free';
}

export function wardsOf(clinic: Clinic | undefined): string[] {
  return [...new Set((clinic?.beds ?? []).map(b => b.ward || 'General'))];
}

export function freeBeds(clinic: Clinic | undefined, patients: Patient[], ward?: string): ClinicBed[] {
  if (!clinic) return [];
  return (clinic.beds ?? []).filter(b => (!ward || b.ward === ward) && bedState(b, clinic, patients) === 'free');
}

/** "ICU · Bed 3" for a patient's bed id or number. */
export function bedLabel(p: Pick<Patient, 'ward' | 'bed' | 'clinicId'>, clinics: Clinic[]): string {
  const clinic = clinics.find(c => c.id === p.clinicId) ?? clinics.find(c => c.beds?.some(b => b.id === p.bed));
  const bed = clinic?.beds?.find(b => b.id === p.bed);
  return [bed?.ward ?? p.ward, bed ? `Bed ${bed.number}` : p.bed ? `Bed ${p.bed}` : ''].filter(Boolean).join(' · ');
}
