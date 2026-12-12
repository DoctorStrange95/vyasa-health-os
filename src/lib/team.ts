import { api } from '@/lib/api';

// ─── My Team: the clinic's own CRM ───────────────────────────────────────────
export type TeamStatus = 'approved' | 'pending' | 'suspended';
export interface TeamMember {
  id: number; name: string; email: string; phone: string; role: string; status: TeamStatus;
  specialty: string; degrees: string; clinicId: string; clinicName: string;
  lastSeen: string | null; lastLogin: string | null; joinedAt: string; online: boolean;
  today: { consults: number; rx: number; vitals: number; registered: number; actions: number };
  canManage: boolean;
}
export interface TeamPartner { id: number; kind: 'pharmacy' | 'lab'; name: string; status: string; today: number; open: number; waiting: number; sales: number }
export interface TeamSummary {
  appointments: number; waiting: number; inConsult: number; done: number; collected: number; consults: number;
  newPatients: number; bookingsPending: number; online: number; waitingApproval: number; partners: TeamPartner[];
}
export interface TeamData { needsClinic: boolean; clinics: { id: string; name: string }[]; members: TeamMember[]; summary: TeamSummary | null }

export const teamApi = {
  load: () => api.get<TeamData>('/team'),
  access: (id: number, on: boolean) => api.post<{ ok: boolean; status: TeamStatus }>(`/team/${id}/access`, { on }),
  resetPassword: (id: number) => api.post<{ ok: boolean; tempPassword: string; email: string }>(`/team/${id}/reset-password`, {}),
  setRole: (id: number, role: string) => api.patch<{ ok: boolean }>(`/team/${id}`, { role }),
  remove: (id: number) => api.del<{ ok: boolean }>(`/team/${id}`),
  add: (b: { name: string; email: string; phone: string; role: string; clinicId: string }) =>
    api.post<{ id: number; name: string; email: string; tempPassword: string }>('/team', b),
  approve: (id: number) => api.post<{ ok: boolean }>(`/staff/${id}/approve`, {}),
  decline: (id: number) => api.post<{ ok: boolean }>(`/staff/${id}/reject`, {}),
};
