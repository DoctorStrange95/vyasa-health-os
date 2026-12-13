// In-patient care across the hospital's team: specialist opinions and transfers.
import { api } from '@/lib/api';
import type { Role } from '@/types';

/** Doctors examine, prescribe, take rounds and discharge. Everyone else on the team only views. */
export const canTreat = (role?: Role | string | null) => role === 'doctor' || role === 'clinic_admin';
/** Doctors and the hospital's admin can ask a specialist and move a patient. */
export const canCoordinate = (role?: Role | string | null) => canTreat(role) || role === 'clinic_manager' || role === 'admin';

export interface CrossConsult {
  id: number; patientId: string; reason: string; urgency: 'routine' | 'urgent' | 'emergency'; status: 'requested' | 'seen' | 'cancelled';
  opinion: string; requestedBy: { id: number; name: string }; specialist: { id: number; name: string; specialty: string };
  createdAt: string; seenAt: string | null;
}
export interface PatientTransfer {
  id: number; at: string; by: string; reason: string;
  from: { doctor: string; ward: string; bed: string }; to: { doctor: string; ward: string; bed: string };
}
export interface HospitalDoctor { id: number; name: string; specialty?: string; department?: string }

export const ipdApi = {
  load: (patientId: string) => api.get<{ consults: CrossConsult[]; transfers: PatientTransfer[] }>(`/ipd/${encodeURIComponent(patientId)}`),
  ask: (patientId: string, b: { specialistId: number; reason: string; urgency: string }) => api.post<CrossConsult>(`/ipd/${encodeURIComponent(patientId)}/consults`, b),
  answer: (id: number, opinion: string) => api.patch<CrossConsult>(`/ipd/consults/${id}`, { action: 'seen', opinion }),
  cancel: (id: number) => api.patch<{ ok: true }>(`/ipd/consults/${id}`, { action: 'cancel' }),
  transfer: (patientId: string, b: { doctorId?: number; ward?: string; bed?: string; reason: string }) =>
    api.post<{ ok: true; attendingDoctor: string; attendingDoctorId: number; ward: string; bed: string }>(`/ipd/${encodeURIComponent(patientId)}/transfer`, b),
  doctors: () => api.get<{ doctors: HospitalDoctor[] }>('/org/doctors'),
};
