import { api, getAccessToken } from '@/lib/api';

export type RoleGroup = 'patient' | 'doctor' | 'staff' | 'pharmacy' | 'lab';
export type Stage = 'pending' | 'blocked' | 'new' | 'active' | 'loyal' | 'inactive';
export interface CrmPerson {
  id: number; name: string; email: string; phone: string; role: string; group: RoleGroup; city: string; state: string; specialty: string;
  business: string; status: string; joinedAt: string; approvedAt: string | null; lastLogin: string | null; logins: number;
  stage: Stage; activity: number; activityLabel: string;
  tags: string[]; openFollowups: number; dueFollowups: number; notes: number;
}
export interface CrmList {
  total: number; page: number; pageSize: number; people: CrmPerson[];
  segments: { key: string; label: string; hint: string; count: number }[];
  roles: { key: RoleGroup; count: number }[];
  tags: { tag: string; count: number }[];
}
export interface CrmDetail {
  person: CrmPerson; stats: { label: string; value: string }[];
  timeline: { at: string; kind: string; text: string }[];
  notes: { id: number; body: string; at: string; author: string }[];
  followups: { id: number; due: string; note: string; done: boolean; at: string; author: string }[];
}
export interface CrmOverview {
  total: number;
  roles: { key: RoleGroup; total: number; new7: number; active: number; inactive: number; pending: number }[];
  stages: Partial<Record<Stage, number>>;
  signups: { day: string; total: number; byRole: Record<RoleGroup, number> }[];
  attention: { key: string; label: string; hint: string; count: number }[];
  latest: CrmPerson[];
  dueFollowups: number;
}
export interface CrmFilters { q?: string; role?: RoleGroup | ''; segment?: string; tag?: string; city?: string; stage?: Stage | ''; sort?: string; page?: number }

const qs = (f: CrmFilters) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  return p.toString();
};

export const crmApi = {
  overview: () => api.get<CrmOverview>('/admin/crm/overview'),
  people: (f: CrmFilters) => api.get<CrmList>(`/admin/crm/people?${qs(f)}`),
  person: (id: number) => api.get<CrmDetail>(`/admin/crm/people/${id}`),
  addNote: (id: number, body: string) => api.post<CrmDetail['notes'][number]>(`/admin/crm/people/${id}/notes`, { body }),
  deleteNote: (noteId: number) => api.del<{ ok: true }>(`/admin/crm/notes/${noteId}`),
  setTags: (id: number, tags: string[]) => api.put<{ tags: string[] }>(`/admin/crm/people/${id}/tags`, { tags }),
  addFollowup: (id: number, due: string, note: string) => api.post<CrmDetail['followups'][number]>(`/admin/crm/people/${id}/followups`, { due, note }),
  setFollowupDone: (fid: number, done: boolean) => api.patch<{ ok: true }>(`/admin/crm/followups/${fid}`, { done }),
  followups: () => api.get<{ id: number; due: string; note: string; userId: number; name: string; role: string; phone: string }[]>('/admin/crm/followups'),
  /** Download the filtered list as a spreadsheet. */
  async exportCsv(f: CrmFilters) {
    const base = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';
    const res = await fetch(`${base}/admin/crm/people.csv?${qs({ ...f, page: undefined })}`, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
    if (!res.ok) throw new Error('Could not export');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url; a.download = `vyasa-people-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

export const ROLE_LABEL: Record<RoleGroup, string> = { patient: 'Patients', doctor: 'Doctors & clinics', staff: 'Clinic staff', pharmacy: 'Pharmacies', lab: 'Labs' };
export const ROLE_ONE: Record<RoleGroup, string> = { patient: 'Patient', doctor: 'Doctor', staff: 'Staff', pharmacy: 'Pharmacy', lab: 'Lab' };
export const STAGE: Record<Stage, [string, string]> = {
  pending: ['Waiting approval', 'bg-amber-100 text-amber-800'],
  blocked: ['Blocked', 'bg-red-50 text-red-700'],
  new: ['New', 'bg-sky-100 text-sky-800'],
  active: ['Active', 'bg-emerald-50 text-emerald-700'],
  loyal: ['Loyal', 'bg-teal-600 text-white'],
  inactive: ['Inactive', 'bg-slate-100 text-slate-500'],
};
export function ago(d: string | null): string {
  if (!d) return 'never';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 60) return m <= 1 ? 'just now' : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  return days < 60 ? `${days} day${days === 1 ? '' : 's'} ago` : new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
