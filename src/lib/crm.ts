import { api, getAccessToken } from '@/lib/api';

export type RoleGroup = 'patient' | 'doctor' | 'staff' | 'pharmacy' | 'lab';
export type Stage = 'pending' | 'blocked' | 'new' | 'active' | 'loyal' | 'inactive';
export interface CrmPerson {
  id: number; name: string; email: string; phone: string; role: string; group: RoleGroup; city: string; state: string; specialty: string;
  business: string; status: string; joinedAt: string; approvedAt: string | null; lastLogin: string | null; logins: number;
  stage: Stage; activity: number; activityLabel: string;
  tags: string[]; openFollowups: number; dueFollowups: number; notes: number;
  /** Invite & Recommend (older servers leave these out). */
  invitedBy?: { id: number; name: string } | null; invited?: number;
}
export interface CrmList {
  total: number; page: number; pageSize: number; people: CrmPerson[];
  segments: { key: string; label: string; hint: string; count: number }[];
  roles: { key: RoleGroup; count: number }[];
  tags: { tag: string; count: number }[];
}
export interface CrmDetail {
  person: CrmPerson; stats: { label: string; value: string }[];
  /** Everything they filled in: registration, qualifications, consults, clinics. Older servers leave it out. */
  profile?: CrmProfile;
  timeline: { at: string; kind: string; text: string }[];
  notes: { id: number; body: string; at: string; author: string }[];
  followups: { id: number; due: string; note: string; done: boolean; at: string; author: string }[];
}
export interface CrmClinic {
  id: string; name: string; address: string; place: string; phone: string; fee: number | null; pinned: boolean; public: boolean;
  schedule: { day: number; open: boolean; sessions?: { start: string; end: string }[] }[];
}
export interface CrmHospitalLogin { name: string; login: string; tempPassword: string; phone?: string; hasLogin?: boolean; id?: number }
/** Doctor details still sitting on an account (a hospital that signed up as a doctor). */
export interface CrmDoctorDetails { name: string; degrees: string; specialty: string; regNo: string; council: string; regState: string; hasAny: boolean }
export interface CrmHospitalDoctor { name: string; regNo: string; council: string; phone: string; email: string; degrees?: string; specialty?: string }
export interface CrmEditable {
  group: RoleGroup;
  fields: { key: string; label: string; max: number; kind: 'text' | 'int' }[];
  values: Record<string, string>;
}
export interface CrmProfile {
  sections: { title: string; items: { label: string; value: string; warn?: boolean }[]; text?: string }[];
  clinics: CrmClinic[]; photoUrl: string; publicUrl: string;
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
  /** Remove a test / fake account: signed out, anonymised and hidden everywhere (medical records kept). */
  removeAccount: (id: number) => api.del<{ ok: boolean }>(`/admin/crm/people/${id}?confirm=DELETE`),
  addNote: (id: number, body: string) => api.post<CrmDetail['notes'][number]>(`/admin/crm/people/${id}/notes`, { body }),
  deleteNote: (noteId: number) => api.del<{ ok: true }>(`/admin/crm/notes/${noteId}`),
  setTags: (id: number, tags: string[]) => api.put<{ tags: string[] }>(`/admin/crm/people/${id}/tags`, { tags }),
  addFollowup: (id: number, due: string, note: string) => api.post<CrmDetail['followups'][number]>(`/admin/crm/people/${id}/followups`, { due, note }),
  setFollowupDone: (fid: number, done: boolean) => api.patch<{ ok: true }>(`/admin/crm/followups/${fid}`, { done }),
  /** A message straight to one person's bell inside Vyasa. */
  notify: (id: number, m: { title: string; message: string; link: string; push?: boolean }) => api.post<{ id: number; at: string; alerted?: number }>(`/admin/crm/people/${id}/notify`, m),
  /** What the super admin may correct for this person (registration, qualifications, shop details). */
  details: (id: number) => api.get<CrmEditable>(`/admin/crm/people/${id}/details`),
  /** Save corrections; the person is told unless notify is false. */
  saveDetails: (id: number, values: Record<string, string>, reason: string, notify: boolean) =>
    api.patch<{ ok: true; changed: number }>(`/admin/crm/people/${id}/details`, { values, reason, notify }),
  /** A doctor sign-up that is really a hospital → the hospital's admin login (+ the certificate's doctor). */
  convertToHospital: (id: number, b: { orgType: 'hospital' | 'clinic'; orgName: string; doctor?: CrmHospitalDoctor }) =>
    api.post<{ hospital: { orgName: string; login: string; tempPassword: string; phone?: string }; doctor: CrmHospitalLogin | null }>(`/admin/crm/people/${id}/convert-to-hospital`, b),
  /** A new temporary password for someone, to share (they choose their own at sign-in). */
  tempPassword: (id: number) => api.post<CrmHospitalLogin>(`/admin/crm/people/${id}/temp-password`, {}),
  /** A one-time sign-in link for someone (14 days). */
  loginLink: (id: number) => api.post<{ url: string; name: string; phone: string }>(`/admin/crm/people/${id}/login-link`, {}),
  /** Add a doctor (certificate name + registration no.) to a hospital account. */
  addHospitalDoctor: (id: number, d: CrmHospitalDoctor) => api.post<CrmHospitalLogin>(`/admin/crm/people/${id}/hospital-doctor`, d),
  doctorDetails: (id: number) => api.get<CrmDoctorDetails>(`/admin/crm/people/${id}/doctor-details`),
  /** A new hospital / clinic account with an admin login. */
  createHospital: (b: Record<string, string>) => api.post<{ userId: number; login: string; tempPassword: string; phone?: string }>('/admin/crm/hospitals', b),
  /** How many of this person's devices have phone alerts on. */
  alerts: (id: number) => api.get<{ devices: number }>(`/admin/crm/people/${id}/alerts`),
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

// ─── Campaigns ───────────────────────────────────────────────────────────────
export type Channel = 'email' | 'inapp' | 'both';
export interface Audience { segment?: string; role?: RoleGroup | ''; tag?: string; city?: string; stage?: Stage | '' }
export interface Campaign {
  id: number; name: string; channel: Channel; subject: string; body: string; ctaLabel: string; ctaUrl: string; audience: Audience;
  /** A picture across the top of the email (optional). */
  imageUrl?: string; imageAlt?: string;
  /** Also sent as a phone alert (to people who switched alerts on). */
  push?: boolean;
  status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled'; scheduledAt: string | null; createdAt: string; startedAt: string | null; finishedAt: string | null;
  stats: { recipients: number; sent: number; failed: number; queued: number; opened: number; clicked: number; unsubscribed: number };
}
export interface CampaignDetail extends Campaign {
  recipients: { userId: number; name: string; email: string; role: string; status: string; error: string; sentAt: string | null; openedAt: string | null; clickedAt: string | null }[];
}
export type CampaignDraft = Pick<Campaign, 'name' | 'channel' | 'subject' | 'body' | 'ctaLabel' | 'ctaUrl' | 'audience' | 'push' | 'imageUrl' | 'imageAlt'>;

export interface DirectEmail { subject: string; body: string; imageUrl?: string; imageAlt?: string; ctaLabel?: string; ctaUrl?: string }
export const campaignApi = {
  /** Keep a picture for an email; returns the address the email uses. */
  uploadImage: (data: string, name: string) => api.post<{ url: string }>('/admin/crm/campaigns/images', { data, name }),
  /** One email from the team to one person, sent through Brevo. */
  direct: (userId: number, d: DirectEmail) => api.post<{ ok: true; to: string }>(`/admin/crm/campaigns/direct/${userId}`, d),
  list: () => api.get<{ campaigns: Campaign[]; dailyCap: number; sentToday: number; unsubscribed: number }>('/admin/crm/campaigns'),
  get: (id: number) => api.get<CampaignDetail>(`/admin/crm/campaigns/${id}`),
  create: (d: CampaignDraft) => api.post<Campaign>('/admin/crm/campaigns', d),
  update: (id: number, d: CampaignDraft) => api.put<Campaign>(`/admin/crm/campaigns/${id}`, d),
  remove: (id: number) => api.del<{ ok: true }>(`/admin/crm/campaigns/${id}`),
  audience: (audience: Audience, channel: Channel) =>
    api.post<{ count: number; skippedOptOut: number; skippedNoEmail: number; withAlerts?: number; sample: { id: number; name: string; role: string; city: string }[] }>('/admin/crm/campaigns/audience', { audience, channel }),
  test: (id: number) => api.post<{ ok: true; to: string }>(`/admin/crm/campaigns/${id}/test`, {}),
  send: (id: number, scheduledAt?: string) => api.post<Campaign>(`/admin/crm/campaigns/${id}/send`, scheduledAt ? { scheduledAt } : {}),
  cancel: (id: number) => api.post<Campaign>(`/admin/crm/campaigns/${id}/cancel`, {}),
};

export const CAMPAIGN_STATUS: Record<Campaign['status'], [string, string]> = {
  draft: ['Draft', 'bg-slate-100 text-slate-600'],
  scheduled: ['Scheduled', 'bg-sky-100 text-sky-800'],
  sending: ['Sending', 'bg-amber-100 text-amber-800'],
  sent: ['Sent', 'bg-emerald-50 text-emerald-700'],
  cancelled: ['Cancelled', 'bg-red-50 text-red-700'],
};

/** Ready-made campaigns for the usual moments — pick one, adjust, send. */
export const STARTERS: (CampaignDraft & { key: string; why: string })[] = [
  { key: 'welcome', why: 'New patients, first week', name: 'Welcome new patients', channel: 'both', audience: { segment: 'new7', role: 'patient' },
    subject: 'Welcome to Vyasa, {first_name}',
    body: 'Hi {first_name},\n\nWelcome to Vyasa! You can now see a doctor in a few taps — at the clinic, on a call or on video — and keep your family\'s prescriptions and reports in one place.\n\nWhenever you need a doctor, we\'re here.',
    ctaLabel: 'See a doctor', ctaUrl: 'https://app.vyasaa.com/patient/ask' },
  { key: 'first_booking', why: 'Signed up, never booked', name: 'Help patients book their first visit', channel: 'both', audience: { segment: 'patients_no_booking' },
    subject: '{first_name}, see a doctor in a few taps',
    body: 'Hi {first_name},\n\nNot feeling well, or due for a check-up? Choose a clinic visit, a phone call or a video consult — a doctor confirms a time with you, and your prescription arrives on your phone.',
    ctaLabel: 'Book now', ctaUrl: 'https://app.vyasaa.com/patient/ask' },
  { key: 'clinic_setup', why: 'Doctors without clinic hours', name: 'Doctors: add your clinic hours', channel: 'both', audience: { segment: 'doctors_no_clinic' },
    subject: 'Patients near you are looking for a doctor',
    body: 'Dear Dr. {first_name},\n\nAdd your clinic address and opening days so patients nearby can find and book you. It takes a minute — “Use GPS” fills in the address.',
    ctaLabel: 'Set up my clinic', ctaUrl: 'https://app.vyasaa.com/app/clinics' },
  { key: 'pharmacy_stock', why: 'Pharmacies without a stock list', name: 'Pharmacies: set up stock & billing', channel: 'both', audience: { segment: 'pharmacy_no_stock' },
    subject: 'Run your counter on Vyasa',
    body: 'Hello {first_name},\n\nScan your medicines once and Vyasa keeps your stock, expiry and GST bills in order — and shows what to re-order.',
    ctaLabel: 'Open stock', ctaUrl: 'https://app.vyasaa.com/partner/stock' },
  { key: 'winback', why: 'Inactive for 30+ days', name: 'We miss you', channel: 'email', audience: { segment: 'inactive30' },
    subject: '{first_name}, here\'s what\'s new on Vyasa',
    body: 'Hi {first_name},\n\nIt\'s been a while! Vyasa has new ways to make care simpler. Take a look whenever you\'re ready.',
    ctaLabel: 'Open Vyasa', ctaUrl: 'https://app.vyasaa.com' },
];

/** Where a bell message can take each kind of user (pages inside Vyasa). */
export const NOTIFY_LINKS: Record<RoleGroup, [string, string][]> = {
  patient: [['/patient/ask', 'Consult a doctor'], ['/patient/book', 'Book a doctor'], ['/patient/records', 'Health records'], ['/patient/orders', 'Orders'], ['/patient', 'Home']],
  doctor: [['/app/clinics', 'Clinic setup'], ['/app/profile', 'Profile & consults'], ['/app', 'Dashboard']],
  staff: [['/app', 'Dashboard']],
  pharmacy: [['/partner/orders', 'Orders'], ['/partner/stock', 'Stock'], ['/partner/billing', 'Billing'], ['/partner/profile', 'Profile'], ['/partner', 'Dashboard']],
  lab: [['/partner/orders', 'Bookings'], ['/partner/tests', 'Tests & prices'], ['/partner/profile', 'Profile'], ['/partner', 'Dashboard']],
};

// ─── Approvals ───────────────────────────────────────────────────────────────
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export interface Applicant {
  id: number; name: string; email: string; phone: string; role: string; group: RoleGroup;
  status: ApprovalStatus; rejectionReason: string; specialty: string; degrees: string;
  regNumber: string; medicalCouncil: string; regState: string; city: string; state: string; clinicName: string;
  joinedAt: string; approvedAt: string | null; rejectedAt: string | null; lastLogin: string | null;
  logins: number; emails: number; proofAskedAt: string | null;
  sameRegAs: { id: number; name: string; status?: string }[];
  /** The hospital / clinic organisation they belong to — the parent profile (older servers leave it out). */
  hospital?: { id: string; name: string; type: 'hospital' | 'clinic'; adminId: number | null; isAdmin: boolean;
    doctors: { id: number; name: string; reg: string; specialty: string; status: string }[] } | null;
  /** When their registration certificate was uploaded (older servers leave it out). */
  certificateAt?: string | null;
  partner: {
    kind: 'pharmacy' | 'lab'; name: string; contact: string; address: string; pincode: string; gstin: string; nabl: string; licence: string;
    /** Set when a doctor opened it as their clinic's own pharmacy / lab. */
    clinic?: ClinicLink | null;
    /** An independent shop: shown on the website, in patients' "near me" lists and doctors' search (older servers leave it out). */
    listed?: boolean;
  } | null;
  /** Staff and doctors joining a clinic: the clinic approves them, not the super admin. */
  clinicDecides?: boolean; joiningClinic?: string; invitedByName?: string;
  /** A doctor's clinic pharmacy / lab (older servers leave it out). */
  clinicPartners?: { id: number; kind: 'pharmacy' | 'lab'; name: string; status: string }[];
}
export interface ClinicLink {
  id: string; name: string; address: string;
  owner: { id: number; name: string; status: string; reg: string; council: string } | null;
  addedBy: { id: number; name: string; role: string } | null;
}
/** Clinic pharmacy / lab accounts have no inbox: their placeholder address is never shown or emailed. */
export const isPlaceholderEmail = (e: string) => /\.invalid$/i.test(e);
export interface LoginSession { logged_in_at: string; ip_address: string | null; user_agent: string | null; location_label: string | null }

export const approvalsApi = {
  list: () => api.get<Applicant[]>('/admin/crm/approvals'),
  count: () => api.get<{ pending: number }>('/admin/crm/approvals/count'),
  approve: (id: number) => api.post<{ ok: true }>(`/admin/users/${id}/approve`, {}),
  reject: (id: number, reason: string) => api.post<{ ok: true }>(`/admin/users/${id}/reject`, { reason }),
  block: (id: number) => api.post<{ ok: true }>(`/admin/users/${id}/block`, {}),
  unblock: (id: number) => api.post<{ ok: true }>(`/admin/users/${id}/unblock`, {}),
  setListed: (id: number, show: boolean) => api.post<{ ok: true; listed: boolean }>(`/admin/crm/approvals/${id}/listed`, { show }),
  sessions: (id: number) => api.get<LoginSession[]>(`/admin/users/${id}/sessions`),
  requestProof: (ids?: number[]) => api.post<{ sent: number; failed: string[] }>('/admin/crm/approvals/request-proof', ids ? { ids } : {}),
  email: (id: number, subject: string, body: string) => api.post<{ ok: true }>(`/admin/crm/approvals/${id}/email`, { subject, body }),
  certificate: (id: number) => api.get<{ url: string; fileName: string }>(`/admin/crm/approvals/${id}/certificate`),
};

export const REJECT_REASONS = [
  'Registration number could not be verified',
  'Registration certificate not received',
  'Details do not match the medical council record',
  'Duplicate account',
  'Incomplete details',
];

// ─── Command centre: Live · Places · Health · Settings ───────────────────────
export type OpsCallStatus = 'not_started' | 'pay_first' | 'doctor_waiting' | 'patient_waiting' | 'on_call' | 'rx_due' | 'consulted' | 'missed';
export interface OpsCall {
  id: number; mode: 'phone' | 'video'; doctor: string; date: string; time: string; status: OpsCallStatus;
  fee: 'paid' | 'waived' | 'patient_says_paid' | 'due' | null; secs: number; doctorOnline: boolean; patientOnline: boolean;
  /** How the devices connected (directly / through the relay) or why they didn't, from what they reported. */
  connection?: string | null;
}
export interface OpsLive {
  calls: { list: OpsCall[]; counts: Partial<Record<OpsCallStatus, number>> };
  online: { total: number; groups: Record<string, number> };
  active: Record<string, { m15: number; h24: number; d7: number }>;
  searching: { total: number; byMode: Record<string, number>; waitingLong: number;
    list: { id: number; specialty: string; mode: string; city: string; since: string; expiresAt: string; doctorsAsked: number }[] };
  today: { requests_today: number; accepted_today: number; bookings_waiting: number; bookings_waiting_long: number;
    orders_waiting_partner: number; orders_waiting_long: number; orders_waiting_patient: number; joined_today: number };
}
export interface OpsPlace {
  city: string; requests: number; answered: number; unanswered: number; searching: number; doctors: number; remoteDoctors: number;
  pharmacies: number; labs: number; waitingPharmacy: number; waitingLab: number; patients: number; score: number; reasons: string[];
}
export interface OpsHealth {
  setup: { key: string; label: string; ok: boolean; detail: string }[];
  failures: { kind: string; last24h: number; last7d: number }[];
  latest: { id: number; kind: string; message: string; detail: Record<string, unknown> | null; at: string }[];
  waiting: { unanswered_requests_7d: number; bookings_waiting_2h: number; orders_unanswered_2h: number; approvals_waiting_2d: number; campaign_emails_failed: number };
  server: { upSince: string; memoryMb: number };
}
export interface OpsSettings {
  freeUntil: string; proPaymentsEnabled: boolean; proPrice: number; proListPrice: number; campaignDailyCap: number; doctorCertificateRequired: boolean;
  proPopupEnabled: boolean; guestConsult: boolean; plans: Record<PlanKind, PlanPrice>;
}
export type PlanKind = 'doctor' | 'clinic' | 'pharmacy' | 'lab';
export interface PlanPrice { price: number; list: number; on: boolean }
export interface VisitStep { key: string; label: string; hint?: string; count: number }
export interface VisitGroup { name: string; visitors: number; looked: number; signedIn: number; sent: number; proSignups: number }
export interface OpsVisitors {
  days: number; trackingSince: string | null;
  totals: { visitors: number; views: number; phone: number; newPatients: number; sent: number };
  funnel: VisitStep[]; proFunnel: VisitStep[];
  sources: VisitGroup[]; campaigns: VisitGroup[]; cities: VisitGroup[]; unknownCity: number; pages: VisitGroup[];
  chart: { day: string; visitors: number }[];
}
/** Consult forms visitors filled but didn't finish (counts only). */
export interface OpsDrafts { open: number; withEmail: number; phoneOnly: number; canRemind: number; reminded: number; finished: number }
export const opsApi = {
  visitors: (days: number) => api.get<OpsVisitors>(`/admin/crm/ops/visitors?days=${days}`),
  drafts: () => api.get<OpsDrafts>('/admin/crm/ops/consult-drafts'),
  remindDrafts: () => api.post<OpsDrafts & { sent: number }>('/admin/crm/ops/consult-drafts/remind', {}),
  live: () => api.get<OpsLive>('/admin/crm/ops/live'),
  stopSearch: (id: number) => api.post<{ ok: true; stopped: number[] }>(`/admin/crm/ops/searching/${id}/stop`, {}),
  places: () => api.get<{ places: OpsPlace[]; needHelp: number }>('/admin/crm/ops/attention'),
  health: () => api.get<OpsHealth>('/admin/crm/ops/health'),
  settings: () => api.get<{ values: OpsSettings; defaults: OpsSettings; changed: Record<string, { at: string; by: string }> }>('/admin/crm/ops/settings'),
  saveSetting: (key: keyof OpsSettings, value: unknown) => api.put<{ values: OpsSettings }>(`/admin/crm/ops/settings/${key}`, { value }),
};
export const FAILURE_LABEL: Record<string, string> = {
  email_failed: 'Emails not sent', server_error: 'Server errors', upload_failed: 'Uploads failed',
  payment_failed: 'Payments not confirmed', campaign_failed: 'Campaign emails failed', job_failed: 'Background jobs failed',
  call_failed: 'Calls that did not connect', push_failed: 'Phone notifications failed',
};
export const MODE_LABEL: Record<string, string> = { clinic: 'Clinic visit', phone: 'Phone call', video: 'Video call' };

// ─── Clinics ─────────────────────────────────────────────────────────────────
export interface CrmClinicRow {
  id: string; name: string; createdAt: string; kind: string; address: string; city: string; pinned: boolean; phone: string; fee: number | null;
  org: { id: string; name: string; gstin: string; email: string } | null;
  owner: { id: number; name: string; role: string; phone: string; email: string; status: string; lastSeen: string | null; reg: string; council: string } | null;
  team: { doctors: number; staff: number; waiting: number; online: number };
  patients: { total: number; new30: number };
  visits: { total: number; last30: number; last: string | null };
  bookings: { last30: number; waiting: number };
  money: { collected30: number; dues: number };
  partners: { id: number; kind: 'pharmacy' | 'lab'; name: string; status: string; orders30: number; sales30: number }[];
  activity: { label: string; tone: 'high' | 'active' | 'starting' | 'quiet' };
}
export interface CrmClinicDetail extends CrmClinicRow {
  people: { id: number; name: string; role: string; status: string; lastSeen: string | null; phone: string; email: string; specialty: string; reg: string; publicUrl: string }[];
  trend: { month: string; visits: number; newPatients: number }[];
  mix: { gender: { label: string; n: number }[]; age: { label: string; n: number }[] };
  bookingsByStatus: { status: string; n: number }[];
}
export const clinicsApi = {
  list: () => api.get<CrmClinicRow[]>('/admin/crm/clinics'),
  one: (id: string) => api.get<CrmClinicDetail>(`/admin/crm/clinics/${encodeURIComponent(id)}`),
};
