import { api } from '@/lib/api';

// ─── My Team: the clinic's own CRM ───────────────────────────────────────────
export type TeamStatus = 'approved' | 'pending' | 'suspended';
export interface TeamMember {
  id: number; name: string; email: string; phone: string; role: string; status: TeamStatus;
  specialty: string; degrees: string; clinicId: string; clinicName: string;
  /** e.g. OPD, ICU, Front desk. (Missing from an older server.) */
  department?: string;
  /** The branches they work at. (Missing from an older server.) */
  clinicIds?: string[];
  lastSeen: string | null; lastLogin: string | null; joinedAt: string; online: boolean;
  today: { consults: number; rx: number; vitals: number; registered: number; actions: number };
  canManage: boolean;
  /** Doctors only: how patients can reach them. */
  consult?: TeamConsult | null;
}
export interface TeamConsult { listed: boolean; booking: boolean; phone: boolean; video: boolean; page: string }
export interface TeamPartner { id: number; kind: 'pharmacy' | 'lab'; name: string; status: string; today: number; open: number; waiting: number; sales: number }
export interface TeamSummary {
  appointments: number; waiting: number; inConsult: number; done: number; collected: number; consults: number;
  newPatients: number; bookingsPending: number; online: number; waitingApproval: number; partners: TeamPartner[];
}
export interface TeamData { needsClinic: boolean; clinics: { id: string; name: string; /** has an address, so it shows on the booking page */ listed?: boolean }[]; members: TeamMember[]; summary: TeamSummary | null }

export const teamApi = {
  load: () => api.get<TeamData>('/team'),
  access: (id: number, on: boolean) => api.post<{ ok: boolean; status: TeamStatus }>(`/team/${id}/access`, { on }),
  resetPassword: (id: number) => api.post<{ ok: boolean; tempPassword: string; email: string }>(`/team/${id}/reset-password`, {}),
  setRole: (id: number, role: string) => api.patch<{ ok: boolean }>(`/team/${id}`, { role }),
  remove: (id: number) => api.del<{ ok: boolean; freed?: boolean }>(`/team/${id}`),
  /** A one-time sign-in link (14 days) for a team member, to send on WhatsApp. */
  loginLink: (id: number) => api.post<{ url: string; name: string; phone: string }>(`/team/${id}/login-link`, {}),
  /** Department and the branches someone works at. */
  details: (id: number, b: { department?: string; clinicIds?: string[] }) => api.patch<{ ok: true; member: TeamMember }>(`/team/${id}/details`, b),
  add: (b: { name: string; email: string; phone: string; role: string; clinicId: string; clinicIds?: string[]; department?: string; regNo?: string; council?: string }) =>
    api.post<{ id: number; name: string; email: string; tempPassword: string }>('/team', b),
  /** Admin turns on / off how patients reach a doctor (listed, clinic bookings, phone, video). */
  consult: (id: number, c: Partial<TeamConsult>) => api.patch<{ ok: true; consult: TeamConsult }>(`/team/${id}/consult`, c),
  approve: (id: number) => api.post<{ ok: boolean }>(`/staff/${id}/approve`, {}),
  decline: (id: number) => api.post<{ ok: boolean }>(`/staff/${id}/reject`, {}),
};
