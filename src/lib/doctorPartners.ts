import { api } from '@/lib/api';
import type { BackendAuthResponse } from '@/store/useAuthStore';

// ─── A doctor's partner pharmacies and labs ──────────────────────────────────
export type PartnerKind = 'pharmacy' | 'lab';
export interface PartnerLink {
  id: number; kind: PartnerKind; name: string; phone: string; email: string;
  /** requested: you asked them · asked: they asked you · linked: working together. */
  status: 'invited' | 'requested' | 'asked' | 'linked' | 'declined';
  /** Linked: prescriptions can be sent (even while Unverified). */
  live: boolean;
  /** Vyasa has checked their licence. */
  verified: boolean;
  /** They have opened their dashboard (else: send the login link again). */
  opened: boolean;
  /** Has a password of their own (else the resend is a new one-tap login link). */
  passwordSet?: boolean;
  /** The clinic's own pharmacy / lab. */
  ownClinic?: boolean; /** Shared from the hospital / clinic this doctor works at. */ viaClinic?: boolean; partnerId: number | null; partnerStatus: string | null;
  address: string; homeService: boolean; inviteLink: string; createdAt: string; linkedAt: string | null;
}
export interface FoundPartner { id: number; name: string; place: string; homeService: boolean; verified: boolean; linkStatus: string | null; nearby?: boolean; ownClinic?: boolean }
export interface FoundDoctor { id: number; name: string; specialty: string; degrees: string; clinic: string; city: string; linkStatus: string | null; nearby?: boolean }
/** A doctor a pharmacy / lab works with, as it needs them. */
export interface LinkedDoctor {
  id: number; name: string; specialty: string; degrees: string; phone: string; email: string; experience: number | null; languages: string; bio: string;
  photoUrl: string; fee: number | null; teleFee: number | null; video: boolean; phoneConsult: boolean;
  slug: string; publicUrl: string; bookable: boolean;
  clinics: { id: string; name: string; address: string; phone: string; fee: number | null; timings: string; days: string[] }[];
}
export interface SentOrder {
  id: string; kind: PartnerKind; status: string; visitId: string; visitDate: string; partnerName: string; patientName: string;
  fulfilment: string; items: number; price: number | null; note: string; slot: string; hasReport: boolean;
  createdAt: string; updatedAt: string; completedAt: string | null;
}
export interface DoctorLinkRequest {
  id: number; status: 'requested' | 'linked' | 'asked'; doctorName: string; specialty: string; clinic: string; doctorPhone: string; orders: number;
  createdAt: string; linkedAt: string | null;
}

/** What was sent from one prescription — also printed on it, so the patient knows where it went. */
export interface VisitSend {
  id: string; kind: PartnerKind; status: string; hasReport: boolean; partnerName: string; updatedAt: string;
  partnerPlace?: string; partnerPhone?: string; consentAt?: string | null; consentHow?: string | null;
}
/** The line on the patient's paper, e.g. "Medicines sent to Apollo Pharmacy, Park Street (98300 22222) at your request." */
export const sentLine = (s: VisitSend) =>
  `${s.kind === 'lab' ? 'Tests' : 'Medicines'} sent to ${s.partnerName}${s.partnerPlace ? `, ${s.partnerPlace}` : ''}${s.partnerPhone ? ` (${s.partnerPhone})` : ''} at your request.`;

/** What the doctor sees for each step of a sent order. */
export const SENT_STATUS: Record<string, [string, string]> = {
  sent: ['Waiting for them to accept', 'bg-amber-100 text-amber-800'],
  confirmed: ['Accepted', 'bg-teal-100 text-teal-800'],
  ready: ['Ready for pickup', 'bg-emerald-50 text-emerald-700'],
  out_for_delivery: ['Out for delivery', 'bg-emerald-50 text-emerald-700'],
  sample_collected: ['Sample collected', 'bg-violet-100 text-violet-800'],
  completed: ['Done', 'bg-emerald-600 text-white'],
  declined: ["Couldn't take it", 'bg-red-100 text-red-700'],
  cancelled: ['Withdrawn', 'bg-slate-100 text-slate-500'],
};
export const doneLabel = (o: { kind: PartnerKind; status: string; hasReport?: boolean }) =>
  o.status === 'completed' ? (o.kind === 'lab' ? 'Report ready' : 'Dispensed') : (SENT_STATUS[o.status]?.[0] ?? o.status);

export const doctorPartnersApi = {
  load: () => api.get<{ links: PartnerLink[]; orders: SentOrder[] }>('/doctor-partners'),
  add: (b: { kind: PartnerKind; name: string; phone: string; email: string }) => api.post<{ link: PartnerLink; whatsapp: string }>('/doctor-partners', b),
  resend: (id: number) => api.post<{ ok: boolean; whatsapp: string }>(`/doctor-partners/${id}/resend`, {}),
  search: (kind: PartnerKind, q: string) => api.get<{ near: string; results: FoundPartner[] }>(`/doctor-partners/search?kind=${kind}&q=${encodeURIComponent(q)}`),
  connect: (partnerId: number) => api.post<{ ok: boolean; linked: boolean }>('/doctor-partners/connect', { partnerId }),
  answer: (id: number, accept: boolean) => api.post<{ ok: boolean }>(`/doctor-partners/${id}/${accept ? 'accept' : 'decline'}`, {}),
  remove: (id: number) => api.del<{ ok: boolean }>(`/doctor-partners/${id}`),
  forVisit: (visitId: string) => api.get<VisitSend[]>(`/doctor-partners/visit/${encodeURIComponent(visitId)}`),
  send: (b: { linkId: number; visitId: string; fulfilment: string; address?: string; phone?: string; note?: string; consent: boolean }) =>
    api.post<{ id: string }>('/doctor-partners/send', b),
};

/** For pharmacies and labs: doctors who want to send to them. */
export const partnerLinksApi = {
  list: () => api.get<DoctorLinkRequest[]>('/portal/partner-links'),
  answer: (id: number, accept: boolean) => api.post<{ ok: boolean }>(`/portal/partner-links/${id}/${accept ? 'accept' : 'decline'}`, {}),
  doctors: (q: string) => api.get<{ near: string; results: FoundDoctor[] }>(`/portal/partner-links/doctors?q=${encodeURIComponent(q)}`),
  ask: (doctorId: number) => api.post<{ ok: boolean; linked: boolean }>('/portal/partner-links/ask', { doctorId }),
  doctor: (linkId: number) => api.get<LinkedDoctor>(`/portal/partner-links/${linkId}/doctor`),
  slots: (slug: string, clinicId: string) => api.get<{ days: { date: string; slots: string[] }[] }>(`/public/doctor/${encodeURIComponent(slug)}/slots?days=14${clinicId ? `&clinic_id=${encodeURIComponent(clinicId)}` : ''}`),
  book: (linkId: number, b: { patient_name: string; patient_phone: string; patient_age?: number; patient_gender?: string; reason?: string; preferred_date: string; preferred_time: string; clinic_id?: string; consultation_type?: 'offline' | 'video' }) =>
    api.post<{ ok: boolean; id: number }>(`/portal/partner-links/${linkId}/book`, b),
  setup: (b: { password?: string; licenceNo?: string; nablNo?: string; licenceFile?: { name: string; data: string } }) => api.post<{ ok: boolean }>('/portal/partner-links/setup', b),
};

/** A one-tap login link from a doctor's invite. */
export const loginLinkApi = {
  open: (token: string) => api.post<BackendAuthResponse & { passwordSet?: boolean; login?: { email: string; phone: string } }>(`/public/login-link/${encodeURIComponent(token)}`, {}),
  /** First sign-in of a hospital team member added without a login: their own mobile / email and a password. */
  setLogin: (b: { password: string; phone?: string; email?: string }) => api.post<{ ok: boolean; login: string }>('/auth/set-login', b),
};

/** The invite link a new pharmacy / lab opens (no account yet). */
export const partnerInviteApi = {
  get: (token: string) => api.get<{ kind: PartnerKind; name: string; phone: string; email: string; doctorName: string; clinic: string }>(`/public/partner-invite/${encodeURIComponent(token)}`),
  join: (token: string, b: Record<string, unknown>) => api.post<BackendAuthResponse>(`/public/partner-invite/${encodeURIComponent(token)}`, b),
};
