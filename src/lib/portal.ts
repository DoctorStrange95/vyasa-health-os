// Patient, pharmacy and lab accounts: their API and where each one lives in the app.
import { api } from '@/lib/api';
import type { Role } from '@/types';
import type { OrgInfo } from '@/store/usePadStore';
import { clearRef, pendingRef, pendingRefSource } from './invites';
import { formAndDrug } from './rxCourse';

export const PORTAL_ROLES: Role[] = ['patient', 'pharmacy', 'lab'];
export const isPortalRole = (r?: string | null) => !!r && (PORTAL_ROLES as string[]).includes(r);
/** Home page for a portal account. */
export const SEX_LABEL = { M: 'Male', F: 'Female', Other: 'Other' } as const;
export const portalHome = (r?: string | null) => (r === 'patient' ? '/patient' : '/partner');

/**
 * Where to go after signing in or signing up, when the visitor was on their
 * way somewhere (e.g. "Consult now" on the website). Only pages inside the
 * account's own portal are allowed, so the link can't send anyone elsewhere.
 */
/** Some doctors typed "Dr." into their name; pages add it themselves. */
export const bareDoctorName = (n: string | null | undefined) => String(n ?? '').replace(/^\s*(dr(\.\s*|\s+))+/i, '').trim();

export function safeNext(next: string | null | undefined, role?: string | null): string | null {
  if (!next) return null;
  const home = portalHome(role);
  if (next.startsWith('//') || next.includes('\\')) return null;
  // A patient may also come back to the doctor's page they were booking on.
  if (role === 'patient' && /^\/dr\/[A-Za-z0-9-]+(\?[^#]*)?$/.test(next)) return next;
  // A phone / video consult opened from an alert or email before signing in.
  if (/^\/call\/[A-Za-z0-9_-]{6,40}$/.test(next)) return next;
  return next === home || next.startsWith(home + '/') || next.startsWith(home + '?') ? next : null;
}

export type Relation = 'self' | 'spouse' | 'child' | 'parent' | 'sibling' | 'other';
export const RELATION_LABEL: Record<Relation, string> = {
  self: 'Me', spouse: 'Spouse', child: 'Child', parent: 'Parent', sibling: 'Brother / sister', other: 'Other',
};
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export interface PatientProfile {
  id: string; relation: Relation; name: string; dob: string | null; age: number | null;
  sex: 'M' | 'F' | 'Other'; bloodGroup: string; allergies: string[]; phone: string;
  /** Vyasa Health ID: this person's one number across every doctor on Vyasa, e.g. VY-4821-7730. */
  healthId?: string;
  /** Health card: long-term conditions and someone to call; whether the QR page shows medicines / is on. */
  conditions?: string[]; emergencyName?: string; emergencyPhone?: string; cardMeds?: boolean; cardOff?: boolean;
}

// ─── Health card ─────────────────────────────────────────────────────────────
/** What the card shows: the same on the card, its QR's emergency page and a shared record. */
export interface CardFace {
  name: string; age: number | null; sex: string; bloodGroup: string; allergies: string[]; conditions: string[];
  emergencyName: string; emergencyPhone: string; healthId: string;
}
export interface CardMed { drug: string; dose: string; frequency: string; route: string; by: string }
/** A link to the full record, made by the patient for someone, for a time. */
export interface RecordShare {
  token: string; url: string; label: string; createdAt: string; expiresAt: string;
  active: boolean; cancelled: boolean; views: number; lastViewedAt: string | null;
}
export interface HealthCardData {
  profile: PatientProfile; cardUrl: string; meds: CardMed[];
  /** Noted by their doctors but not on the card yet: add with a tap. */
  suggestions: { allergies: string[]; conditions: string[] };
  shares: RecordShare[];
}
export interface PatientFileLite { id: string; kind: string; title: string; docDate: string; mime: string; fileName: string; createdAt: string }
export interface SharedRecord {
  person: CardFace; label: string; expiresAt: string; meds: CardMed[]; records: PortalRecords; files: PatientFileLite[];
}
export const healthCardApi = {
  get: (profileId: string) => api.get<HealthCardData>(`/portal/profiles/${encodeURIComponent(profileId)}/card`),
  newQr: (profileId: string) => api.post<{ cardUrl: string }>(`/portal/profiles/${encodeURIComponent(profileId)}/card/new-qr`, {}),
  share: (profileId: string, days: 1 | 7 | 30, label: string) => api.post<RecordShare>(`/portal/profiles/${encodeURIComponent(profileId)}/shares`, { days, label }),
  cancelShare: (token: string) => api.post<RecordShare>(`/portal/shares/${encodeURIComponent(token)}/cancel`, {}),
  // public
  emergency: (token: string) => api.get<CardFace & { meds: CardMed[] | null; updatedAt: string | null }>(`/public/health-card/${encodeURIComponent(token)}`),
  shared: (token: string) => api.get<SharedRecord>(`/public/shared-records/${encodeURIComponent(token)}`),
  sharedDocLink: (token: string, id: string) => api.get<{ url: string }>(`/public/shared-records/${encodeURIComponent(token)}/documents/${encodeURIComponent(id)}/link`),
  sharedFileLink: (token: string, id: string) => api.get<{ url: string }>(`/public/shared-records/${encodeURIComponent(token)}/files/${encodeURIComponent(id)}/link`),
  sharedLabReport: (token: string, id: string) => api.get<{ reportDataUrl: string }>(`/public/shared-records/${encodeURIComponent(token)}/labs/${encodeURIComponent(id)}/report`),
};
export interface LabTest { id: string; name: string; price: number; tat?: string }
export interface PartnerInfo {
  kind: 'pharmacy' | 'lab'; name: string; contactName: string; phone: string; licenceNo: string; nablNo: string; gstin: string;
  address: string; city: string; state: string; pincode: string; lat: number | null; lng: number | null;
  hours: string; homeService: boolean; radiusKm: number | null; tests: LabTest[];
  /** A clinic's own pharmacy / lab: uses the clinic's address, so no map pin is asked. */
  inClinic?: boolean;
}
export interface PortalAccount { id: number; name: string; email: string; role: Role; phone: string; approvalStatus: string;
  /** false: opened from a doctor's login link and no password chosen yet. */
  passwordSet?: boolean; rejectionReason?: string }
/** Clinic staff working in the clinic's own pharmacy / lab: who, and whether staff (day-to-day only) or manager (everything). */
export interface ActingAs { name: string; level: 'manager' | 'staff' }
export interface PortalMe { account: PortalAccount; profiles?: PatientProfile[]; partner?: PartnerInfo | null; actingAs?: ActingAs | null;
  /** Family members whose records an old prescription link had filed under the account holder, just moved to them. */
  refiled?: { profileId: string; name: string; isNew: boolean }[] }
export interface PartnerActivity { who: string; what: string; at: string }

export interface AuthResponse {
  accessToken: string; refreshToken: string;
  user: { id: number; name: string; email: string; role: string; clinicId: string; approvalStatus?: string };
}

export const REFILED_KEY = 'vyasa.refiled';
export const portalApi = {
  sendCode: (email: string, purpose: 'signup' | 'reset') => api.post<{ ok: true }>('/portal/email-code', { email, purpose }),
  /** Sends the invite this visitor came from (if any); the server decides the credit. */
  signup: async (body: Record<string, unknown>) => {
    const r = await api.post<AuthResponse>('/portal/signup', { ...body, refCode: pendingRef(), refSource: pendingRefSource() });
    clearRef();
    return r;
  },
  resetPassword: (email: string, code: string, password: string) => api.post<{ ok: true }>('/portal/reset-password', { email, code, password }),
  /** A patient by email code only: the code signs in an existing patient, or starts a new account. */
  quickCode: (email: string, intent?: 'signin') => api.post<{ ok: true; existing: boolean }>('/portal/quick-code', { email, intent }),
  /** The code from the email → signed in. A new account needs the name; mobile, age and sex fill their own profile. */
  quickVerify: async (body: { email: string; code: string; name?: string; phone?: string; age?: number; sex?: string }) => {
    const r = await api.post<AuthResponse & { isNew: boolean }>('/portal/quick-verify', { ...body, refCode: pendingRef(), refSource: pendingRefSource() });
    clearRef();
    return r;
  },
  /** A signed-out visitor's consult form, saved so the team can send one "continue your request" email. */
  saveConsultDraft: (body: { token?: string | null; form: object; email?: string }) => api.post<{ token: string }>('/portal/consult-draft', body),
  consultDraft: (token: string) => api.get<{ form: unknown }>(`/portal/consult-draft/${encodeURIComponent(token)}`),
  consultDraftDone: (token: string) => api.post<{ ok: true }>(`/portal/consult-draft/${encodeURIComponent(token)}/done`, {}),
  me: () => api.get<PortalMe>('/portal/me').then(m => {
    // Records just moved to family members: keep the note until the patient sees it on Health records.
    if (m.refiled?.length) { try { localStorage.setItem(REFILED_KEY, JSON.stringify(m.refiled)); } catch { /* private mode */ } }
    return m;
  }),
  /** Who did what in a clinic's pharmacy / lab — owner / manager only. */
  activity: () => api.get<PartnerActivity[]>('/portal/partner/activity'),
  addProfile: (p: Partial<PatientProfile>) => api.post<PatientProfile>('/portal/profiles', p),
  updateProfile: (id: string, p: Partial<PatientProfile>) => api.patch<PatientProfile>(`/portal/profiles/${id}`, p),
  removeProfile: (id: string) => api.del<{ ok: true }>(`/portal/profiles/${id}`),
  savePartner: (p: PartnerInfo) => api.patch<PartnerInfo>('/portal/partner', p),
};

export const emptyPartner = (kind: 'pharmacy' | 'lab'): PartnerInfo => ({
  kind, name: '', contactName: '', phone: '', licenceNo: '', nablNo: '', gstin: '', address: '', city: '', state: '',
  pincode: '', lat: null, lng: null, hours: '', homeService: false, radiusKm: null, tests: [],
});

/** What is missing before a pharmacy / lab can be saved, or '' if nothing. */
export type PartnerField = 'name' | 'contactName' | 'phone' | 'licenceNo' | 'address' | 'city' | 'state' | 'pincode' | 'location' | 'gstin';
/** What's missing or wrong, per field — shown under each field of the form. */
export function partnerErrors(p: PartnerInfo): Partial<Record<PartnerField, string>> {
  const lab = p.kind === 'lab';
  const e: Partial<Record<PartnerField, string>> = {};
  if (p.name.trim().length < 2) e.name = `Enter the ${lab ? 'lab' : 'pharmacy'} name`;
  if (p.contactName.trim().length < 2) e.contactName = lab ? 'Enter the name of the person in charge' : 'Enter the pharmacist’s name';
  if (p.phone.replace(/\D/g, '').length < 10) e.phone = 'Enter a 10-digit phone number';
  if (!lab && p.licenceNo.trim().length < 3) e.licenceNo = 'Enter the drug licence number';
  if (p.address.trim().length < 5) e.address = 'Enter the address';
  if (!p.city.trim()) e.city = 'Enter the city or town';
  if (!p.state) e.state = 'Choose the state';
  if (p.pincode.replace(/\D/g, '').length !== 6) e.pincode = 'Enter the 6-digit pincode';
  if (!p.inClinic && (p.lat == null || p.lng == null)) e.location = `Set the ${lab ? 'lab' : 'shop'}'s location — tap "Use my current location" while you are there`;
  if (p.gstin && !/^[0-9A-Z]{15}$/.test(p.gstin.trim().toUpperCase())) e.gstin = 'GSTIN has 15 letters and digits';
  return e;
}
/**
 * The shop details every pharmacy / lab must have before it can use Vyasa:
 * phone, address, city, pincode and the map location (not the licence — that
 * can follow). A doctor-added pharmacy / lab starts without them.
 */
export function shopDetailsMissing(p: PartnerInfo | null): boolean {
  if (!p) return false;
  return p.phone.replace(/\D/g, '').length < 10 || p.address.trim().length < 5 || !p.city.trim()
    || p.pincode.replace(/\D/g, '').length !== 6 || (!p.inClinic && (p.lat == null || p.lng == null));
}
/** The first problem, for a single message (or '' when the form is complete). */
export function partnerProblem(p: PartnerInfo): string {
  return Object.values(partnerErrors(p))[0] ?? '';
}

export const STATES = [
  'Andaman & Nicobar', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jammu & Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

// ─── Booking and records (patient account) ───────────────────────────────────
export interface PortalBooking {
  id: number; status: 'pending' | 'confirmed' | 'cancelled'; date: string; time: string; reason: string; notes: string;
  patientName: string; profileId: string | null; createdAt: string; doctorName: string; specialty: string; doctorSlug: string;
  clinicName: string; clinicAddress: string; clinicPhone: string; fee: number | null;
  consultationType?: 'offline' | 'phone' | 'video'; meetingLink?: string;
  /** The phone / video call inside Vyasa ('/call/…'), once confirmed — until the prescription is written. */
  callLink?: string;
  /** The doctor wrote the prescription. */
  consulted?: boolean;
  /** Both were on the call; the prescription is still to come. */
  callEnded?: boolean;
  /** Confirmed, but the doctor wants payment first and hasn't received it yet. */
  payPending?: boolean;
}
export interface RecordDrug { form?: string; drug: string; strength?: string; dose?: string; route?: string; frequency?: string; duration?: string; instructions?: string }
export interface RecordVisit {
  id: string; profileId: string | null; date: string; doctorName: string; degrees: string; regNumber: string; specialty: string;
  clinicName: string; clinicAddress: string; clinicPhone: string; chiefComplaint: string; diagnosis: string; secondaryDx: string;
  vitals: Record<string, string> | null; drugs: RecordDrug[]; investigation: string; advice: string; followUp: string;
  referral: { specialty: string; doctorName: string } | null; consultationType: string;
  /** The same paper the doctor printed: the printed fields, the patient as on the clinic record. */
  // Sent by servers from this version on; older ones leave them out.
  doctorId?: number | null;
  printed?: Record<string, unknown>;
  patient?: { name: string; age: number | null; gender: string; mrn: string; allergies: string[] };
  printClinicName?: string;
  revisedAt?: string | null;
}
/** The doctor who issued a prescription: their pad, clinic letterhead, signature and booking link. */
export interface PrescriptionIssuer { pad: Record<string, unknown>; eSignUrl: string; bookingUrl: string; org: OrgInfo | null }
export interface RecordLab {
  id: string; profileId: string | null; testName: string; orderedAt: string; status: string; result: string; unit: string; refRange: string;
  params: { name: string; value: string; unit?: string; ref?: string }[] | null; resultTime: string | null; labName: string; hasReport: boolean;
  /** Approved by a lab on Vyasa: its printed report opens from /lab-bench/report. */
  labReport?: boolean;
}
export interface RecordDischarge { id: string; profileId: string | null; admitDate: string; dischargeDate: string; finalDiagnosis: string; doc: import('@/lib/dischargeDoc').DischargeDoc }
/** A report, scan or paper the doctor added to the record and shared with the patient. */
export interface RecordDocument { id: string; profileId: string | null; title: string; kind: string; mime: string; docDate: string; uploadedAt: string; uploadedBy: string }
export interface PortalRecords { issuers?: Record<string, PrescriptionIssuer>; visits: RecordVisit[]; labs: RecordLab[]; discharges?: RecordDischarge[]; documents?: RecordDocument[]; clinics: { patientId: string; profileId: string | null; mrn: string; clinicName: string; name?: string }[] }

// Public doctor directory (same data as vyasaa.com/doctors)
export interface DirectoryDoctor {
  id: number; name: string; specialty: string; qualification: string; profileSlug: string; profilePhotoUrl: string;
  yearsExperience: number; consultationFee: number | null; bookingOpen: boolean; city: string; state: string; clinicName: string; clinicAddress: string;
}
export interface DoctorChamber { id: string; name: string; fee: number | null; address: string; phone: string; city: string }
export interface DoctorProfile {
  id: number; name: string; specialty: string; qualification: string; profileSlug: string; profilePhotoUrl: string;
  acceptingPatients: boolean; consultationFee: number | null; clinics: DoctorChamber[];
  /** Takes phone / video consult requests. */
  remotePhone?: boolean; remoteVideo?: boolean;
}
export interface SlotDay { date: string; slots: string[]; totalSlots: number; bookedCount: number }

export const bookingApi = {
  doctors: (q: { search?: string; city?: string; specialty?: string }) => {
    const p = new URLSearchParams({ limit: '30' });
    if (q.search) p.set('search', q.search);
    if (q.city) p.set('city', q.city);
    if (q.specialty) p.set('specialty', q.specialty);
    return api.get<{ doctors: DirectoryDoctor[]; filters: { cities: string[]; specialties: string[] } }>(`/public/doctors?${p}`);
  },
  doctor: (slug: string) => api.get<DoctorProfile>(`/public/doctor/${encodeURIComponent(slug)}`),
  slots: (slug: string, clinicId?: string) =>
    api.get<{ days: SlotDay[] }>(`/public/doctor/${encodeURIComponent(slug)}/slots?days=14${clinicId ? `&clinic_id=${encodeURIComponent(clinicId)}` : ''}`),
  book: (b: { doctorSlug: string; clinicId?: string; profileId: string; date: string; time: string; reason: string; consultationType?: 'offline' | 'phone' | 'video' }) => api.post<PortalBooking>('/portal/bookings', b),
  mine: () => api.get<PortalBooking[]>('/portal/bookings'),
  cancel: (id: number) => api.post<{ ok: true }>(`/portal/bookings/${id}/cancel`, {}),
  records: () => api.get<PortalRecords>('/portal/records'),
  /** "Whose record is this?": move one hospital record to someone in the account, or to a new family member. */
  setRecordOwner: (patientId: string, to: { profileId: string } | { newName: string; relation: Relation }) =>
    api.post<{ ok: true; profile: PatientProfile }>(`/portal/records/${encodeURIComponent(patientId)}/owner`, to),
  labReport: (id: string) => api.get<{ reportDataUrl: string }>(`/portal/records/labs/${encodeURIComponent(id)}/report`),
};

/** "10:30" → "10:30 am" */
export function time12(t: string): string {
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m ?? 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

// ─── Ask nearby doctors (in person) ──────────────────────────────────────────
export type CareWindow = 'now' | 'morning' | 'afternoon' | 'evening' | 'any';
export type CareMode = 'clinic' | 'phone' | 'video';
export const CARE_MODES: [CareMode, string, string][] = [
  ['clinic', 'At the clinic', 'Visit a doctor near you'],
  ['phone', 'Phone call', 'The doctor calls you'],
  ['video', 'Video call', 'Talk face to face online'],
];
export const CARE_WINDOWS: [CareWindow, string][] = [['now', 'Now (within 30 min)'], ['morning', 'Morning (before 12 pm)'], ['afternoon', 'Afternoon (12–5 pm)'], ['evening', 'Evening (after 5 pm)'], ['any', 'Any time']];
export interface CareRequest {
  id: number; status: 'open' | 'accepted' | 'cancelled' | 'expired'; specialty: string; complaint: string; date: string; window: CareWindow;
  patientName: string; profileId: string | null; createdAt: string; expiresAt: string; sentTo: number; area: string;
  seenBy?: number; declinedBy?: number; radiusKm?: number | null; byDistance?: boolean;
  mode?: CareMode; meetingLink?: string;
  /** The phone / video call inside Vyasa ('/call/…'), once accepted — until the prescription is written. */
  callLink?: string;
  /** Both were on the call; the prescription is still to come. */
  callEnded?: boolean;
  /** Accepted, but the doctor wants payment first and hasn't received it yet. */
  payPending?: boolean;
  /** Asked from one doctor's page: that doctor (others only if the patient asks them too). */
  directDoctor?: string | null;
  /** Linked request: a clinic visit and the phone/video request added "too". */
  pairId?: number | null;
  /** Closed because the linked request was accepted. */
  pairAccepted?: boolean;
  /** Closed by the Vyasa team (Command centre → Live → Stop). */
  stoppedByTeam?: boolean;
  /** Accepted: the appointment it became (send reports to that doctor). */
  bookingId?: number | null;
  /** The doctor has finished the consultation this request led to. */
  done?: boolean;
  /** The server keeps searching while the patient is away: when it next widens (null when it can't go further). */
  nextWidenAt?: string | null; widenDone?: boolean;
  /** A clinic visit: phone / video doctors are asked too, if no one accepts by fallbackAt (the patient agreed). */
  fallbackMode?: 'phone' | 'video' | null; fallbackAt?: string | null;
  /** The patient's own details, for "Search again" with nothing typed again. */
  lat?: number | null; lng?: number | null; city?: string; pincode?: string; maxFee?: number | null;
  accepted: { doctorName: string; specialty: string; degrees?: string; photoUrl?: string; clinicName: string; clinicAddress: string; clinicPhone: string; time: string; lat: number | null; lng: number | null } | null;
}
export const careApi = {
  create: (b: { mode: CareMode; teleConsent?: boolean; fallbackMode?: 'phone' | 'video' | null; state?: string; doctorSlug?: string; profileId: string; specialty: string; complaint: string; date: string; window: CareWindow; lat?: number | null; lng?: number | null; city?: string; pincode?: string; radiusKm: number; maxFee?: number | null }) =>
    api.post<CareRequest>('/portal/care-requests', b),
  mine: () => api.get<CareRequest[]>('/portal/care-requests'),
  /** The same request again, now — the patient already gave every detail (and agreed to calls, if they did). */
  again: (r: CareRequest) => {
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    const remote = r.mode === 'phone' || r.mode === 'video';
    // The same day and time if it's still ahead (e.g. tomorrow morning); otherwise now.
    const end = r.window === 'morning' ? '12:00' : r.window === 'afternoon' ? '17:00' : '21:00';
    const keep = r.window !== 'now' && r.date >= today && new Date(`${r.date}T${end}:00+05:30`).getTime() > Date.now() + 30 * 60_000;
    return careApi.create({
      mode: r.mode ?? 'clinic', teleConsent: remote || !!r.fallbackMode ? true : undefined, fallbackMode: remote ? null : r.fallbackMode ?? null,
      profileId: r.profileId ?? '', specialty: r.specialty, complaint: r.complaint, date: keep ? r.date : today, window: keep ? r.window : 'now',
      lat: r.lat ?? null, lng: r.lng ?? null, city: r.city ?? '', pincode: r.pincode ?? '', radiusKm: r.radiusKm ?? 10, maxFee: r.maxFee ?? null,
    });
  },
  cancel: (id: number) => api.post<{ ok: true }>(`/portal/care-requests/${id}/cancel`, {}),
  widen: (id: number) => api.post<{ added: number; radiusKm: number | null; maxed: boolean; wide?: boolean }>(`/portal/care-requests/${id}/widen`, {}),
  /** Few doctors nearby: ask phone / video doctors too (first to accept either wins). */
  alsoRemote: (id: number, mode: 'phone' | 'video') => api.post<CareRequest>(`/portal/care-requests/${id}/also-remote`, { mode, teleConsent: true }),
  /** No one has accepted yet: clinics nearby to call or book. */
  options: (id: number) => api.get<{ clinics: CareOption[] }>(`/portal/care-requests/${id}/options`),
};
export interface CareOption {
  doctorName: string; specialty: string; slug: string; clinicName: string; address: string; phone: string;
  fee: number | null; km: number | null; lat: number | null; lng: number | null; canBook: boolean;
}

// ─── Paying for a phone / video consult ──────────────────────────────────────
export interface PaymentDue {
  appointmentId: string; date: string; time?: string; amount: number; status: 'requested' | 'reported'; ref: string; mode: string;
  /** Asked when the doctor confirmed: pay before the visit / call (not after it). */
  beforeVisit?: boolean;
  patientName: string; profileId: string | null; doctorName: string; upiId: string; qrUrl: string;
}
export const paymentsApi = {
  due: () => api.get<PaymentDue[]>('/portal/payments'),
  reportPaid: (appointmentId: string, ref: string) => api.post<{ ok: true }>(`/portal/payments/${encodeURIComponent(appointmentId)}/paid`, { ref }),
};

// ─── Orders to pharmacies and labs ───────────────────────────────────────────
export type OrderKind = 'pharmacy' | 'lab';
export type OrderStatus = 'sent' | 'quoted' | 'confirmed' | 'ready' | 'out_for_delivery' | 'sample_collected' | 'completed' | 'declined' | 'cancelled'
  /** Sent to several to compare quotes, and the patient chose another. */
  | 'not_chosen';
export type Fulfilment = 'pickup' | 'delivery' | 'visit' | 'home_collection';
export interface OrderItem {
  // medicines
  drug?: string; form?: string; strength?: string; dose?: string; route?: string; frequency?: string; duration?: string; instructions?: string;
  // tests
  name?: string; labTest?: string | null; price?: number | null;
}
export interface PartnerOrder {
  id: string; kind: OrderKind; status: OrderStatus; createdAt: string; updatedAt: string; completedAt: string | null;
  visitId: string; profileId: string | null; visitDate: string; doctorName: string;
  items: OrderItem[]; fulfilment: Fulfilment; note: string; address: string; phone: string;
  quoteTotal: number | null; partnerNote: string; slot: string; hasReport: boolean; reportName: string;
  /** 'doctor': sent by the doctor with the patient's agreement — no quote to confirm, the doctor follows each step. */
  /** 'self': tests the patient chose from the lab's own list (no prescription). */
  source?: 'doctor' | 'patient' | 'upload' | 'self' | 'written';
  /** The patient uploaded a prescription photo / PDF instead (opened through a short-lived link). */
  hasUpload?: boolean; uploadName?: string;
  /** Home delivery / collection: the spot the patient pinned on a map. */
  pin?: { lat: number; lng: number } | null;
  /** How and when the patient agreed to the doctor sending it. */
  consent?: { at: string; how: 'in_clinic' | 'phone_call' | 'video_call' } | null;
  /** Compare quotes: orders sent together share a group (groupSize = how many). */
  groupId?: string | null; groupSize?: number;
  /** With the quote: has / hasn't, one per line of items (null = everything). */
  quoteItems?: boolean[] | null;
  patient: { name: string; age: number | null; sex: string };
  partner: { id: number; name: string; phone: string; address: string; city: string; hours: string };
  /** Pharmacy's view only: the prescription as the doctor printed it. */
  rx?: { visit: RecordVisit; issuer: PrescriptionIssuer | null } | null;
  /** Pharmacy's view: what was taken from stock for this order. */
  picked?: { itemId: string; name: string; qty: number; batches: { batchNo: string; qty: number }[] }[] | null;
  /** A lab's report made on Vyasa: when the lab approved it, and its number. */
  releasedAt?: string | null; reportNo?: string;
  /** Lab's view: the sample, when work started, and the values entered so far (kept with the lab until approved). */
  sampleId?: string; collectedAt?: string | null; processingAt?: string | null;
  labValues?: { testName: string; values: { name: string; value: string; unit: string; ref: string; flag?: '' | 'H' | 'L' }[]; notes: string }[];
}
export interface NearbyPartner {
  id: number; name: string; phone: string; address: string; city: string; hours: string; homeService: boolean; km: number | null;
  matches: { requested: string; name: string | null; price: number | null }[]; knownTotal: number; missing: number;
  /** Vyasa has checked the licence (else shown as Unverified). */
  verified?: boolean;
  /** Nobody near: one of the nearest elsewhere on Vyasa. */
  far?: boolean;
}
/** A lab near the patient with its own test list and prices. */
export interface LabWithTests {
  id: number; name: string; address: string; city: string; hours: string; homeService: boolean; verified: boolean; far: boolean; km: number | null;
  tests: { name: string; price: number; tat: string }[];
}
export const FULFIL_LABEL: Record<Fulfilment, string> = {
  pickup: 'Pickup from pharmacy', delivery: 'Home delivery', visit: 'Visit the lab', home_collection: 'Home sample collection',
};
/** [label, badge classes] — worded for the patient; the pharmacy/lab screen adds its own hints. */
export const ORDER_STATUS: Record<OrderStatus, [string, string]> = {
  sent: ['Waiting for reply', 'bg-amber-50 text-amber-800'],
  quoted: ['Price received — confirm', 'bg-sky-100 text-sky-800'],
  confirmed: ['Confirmed', 'bg-teal-50 text-teal-800'],
  ready: ['Ready for pickup', 'bg-emerald-50 text-emerald-700'],
  out_for_delivery: ['Out for delivery', 'bg-emerald-50 text-emerald-700'],
  sample_collected: ['Sample collected', 'bg-violet-50 text-violet-800'],
  completed: ['Completed', 'bg-slate-100 text-slate-600'],
  declined: ['Declined', 'bg-red-50 text-red-700'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500'],
  not_chosen: ['Not chosen', 'bg-slate-100 text-slate-500'],
};
export const ORDER_OPEN: OrderStatus[] = ['sent', 'quoted', 'confirmed', 'ready', 'out_for_delivery', 'sample_collected'];
/** The patient picked this one (and it's moving on, or done). */
export const ORDER_CHOSEN: OrderStatus[] = ['confirmed', 'ready', 'out_for_delivery', 'sample_collected', 'completed'];
/** Orders sent together to compare quotes, kept together (newest first, as given). */
export function groupOrders(list: PartnerOrder[]): PartnerOrder[][] {
  const by = new Map<string, PartnerOrder[]>();
  for (const o of list) {
    const k = o.groupId || o.id;
    const g = by.get(k);
    if (g) g.push(o); else by.set(k, [o]);
  }
  return [...by.values()];
}
/** One quote line by line: how many of the order's items the business has. */
export function quoteCoverage(o: PartnerOrder): { have: number; of: number; missing: string[] } {
  const of = o.items.length;
  if (!o.quoteItems || o.quoteItems.length !== of) return { have: of, of, missing: [] };
  const missing = o.items.filter((_, k) => !o.quoteItems![k]).map(i => (o.kind === 'lab' ? i.name : i.drug) || 'item');
  return { have: of - missing.length, of, missing };
}
/** One line per medicine, as a pharmacist reads it. */
export const medicineLine = (i: OrderItem) =>
  [formAndDrug(i.form, i.drug), i.strength, i.dose, i.route, i.frequency, i.duration && `× ${i.duration}`].filter(Boolean).join(' ');

/** Let the "My orders" card know an order was placed or changed elsewhere on the page. */
export const ORDERS_CHANGED = 'vyasa:orders-changed';

export const ordersApi = {
  nearby: (q: { kind: OrderKind; visitId?: string; lat?: number; lng?: number; city?: string; pincode?: string }) => {
    const p = new URLSearchParams({ kind: q.kind });
    if (q.visitId) p.set('visitId', q.visitId);
    if (q.lat != null && q.lng != null) { p.set('lat', String(q.lat)); p.set('lng', String(q.lng)); }
    if (q.city) p.set('city', q.city);
    if (q.pincode) p.set('pincode', q.pincode);
    return api.get<{ requestedTests: string[]; partners: NearbyPartner[]; place?: string }>(`/portal/partners/nearby?${p.toString()}`);
  },
  /** Labs near me with their test lists (search by test or lab name). */
  labs: (q: { lat?: number; lng?: number; city?: string; pincode?: string; q?: string }) => {
    const p = new URLSearchParams();
    if (q.lat != null && q.lng != null) { p.set('lat', String(q.lat)); p.set('lng', String(q.lng)); }
    if (q.city) p.set('city', q.city);
    if (q.pincode) p.set('pincode', q.pincode);
    if (q.q) p.set('q', q.q);
    return api.get<{ place: string; labs: LabWithTests[] }>(`/portal/labs?${p.toString()}`);
  },
  /** Book tests chosen from one lab's list. */
  bookTests: (b: { partnerId: number; tests: string[]; fulfilment: Fulfilment; address: string; phone: string; note: string; profileId?: string ; pin?: { lat: number; lng: number } | null }) =>
    api.post<PartnerOrder>('/portal/orders/tests', b),
  /** Tests the patient writes, sent to up to 3 labs for quotes. */
  askTests: (b: { partnerIds: number[]; tests: string[]; fulfilment: Fulfilment; address: string; phone: string; note: string; profileId?: string ; pin?: { lat: number; lng: number } | null }) =>
    api.post<{ orders: PartnerOrder[] }>('/portal/orders/tests', b),
  /** To one business, or up to 3 at once to compare their quotes. */
  /** Send an uploaded prescription (photo / PDF) to up to 3 nearby pharmacies or labs. */
  upload: (b: { kind: OrderKind; partnerIds: number[]; fulfilment: Fulfilment; address: string; phone: string; note: string; profileId?: string; file: { name: string; data: string } ; pin?: { lat: number; lng: number } | null }) =>
    api.post<{ orders: PartnerOrder[] }>('/portal/orders/upload', b),
  /** A short-lived link to an uploaded prescription (patient / partner). */
  uploadLink: (id: string) => api.get<{ url: string }>(`/portal/orders/${encodeURIComponent(id)}/upload`),
  partnerUploadLink: (id: string) => api.get<{ url: string }>(`/portal/partner/orders/${encodeURIComponent(id)}/upload`),
  create: (b: { kind: OrderKind; partnerIds: number[]; visitId: string; fulfilment: Fulfilment; address: string; phone: string; note: string ; pin?: { lat: number; lng: number } | null }) =>
    api.post<{ orders: PartnerOrder[] }>('/portal/orders', b),
  mine: () => api.get<PartnerOrder[]>('/portal/orders'),
  /** None near me yet — email me when one joins. */
  notifyMe: (b: { kind: OrderKind; lat?: number; lng?: number; city?: string; pincode?: string }) => api.post<{ ok: true }>('/portal/waitlist', b),
  confirm: (id: string) => api.post<PartnerOrder>(`/portal/orders/${encodeURIComponent(id)}/confirm`, {}),
  cancel: (id: string) => api.post<PartnerOrder>(`/portal/orders/${encodeURIComponent(id)}/cancel`, {}),
  report: (id: string) => api.get<{ reportDataUrl: string; reportName: string }>(`/portal/orders/${encodeURIComponent(id)}/report`),
  // the pharmacy / lab
  incoming: () => api.get<PartnerOrder[]>('/portal/partner/orders'),
  respond: (id: string, b: { action: 'quote' | 'decline' | 'accept'; total?: number; note?: string; slot?: string; available?: boolean[] }) =>
    api.post<PartnerOrder>(`/portal/partner/orders/${encodeURIComponent(id)}/respond`, b),
  setStatus: (id: string, status: OrderStatus) => api.post<PartnerOrder>(`/portal/partner/orders/${encodeURIComponent(id)}/status`, { status }),
  /** The lab's results: kept with the lab until approved. */
  startProcessing: (id: string) => api.post<PartnerOrder>(`/portal/partner/orders/${encodeURIComponent(id)}/processing`, {}),
  saveValues: (id: string, tests: NonNullable<PartnerOrder['labValues']>, saveFormat: boolean) =>
    api.put<PartnerOrder>(`/portal/partner/orders/${encodeURIComponent(id)}/values`, { tests, saveFormat }),
  /** Approve: the report goes to the patient (and into the clinic record). */
  release: (id: string) => api.post<PartnerOrder>(`/portal/partner/orders/${encodeURIComponent(id)}/release`, {}),
  uploadReport: (id: string, dataUrl: string, fileName: string, values?: { name: string; value: string; unit?: string; ref?: string }[]) =>
    api.post<PartnerOrder>(`/portal/partner/orders/${encodeURIComponent(id)}/report`, { dataUrl, fileName, values: values ?? [] }),
};

/** Open a data: URL (a PDF or photo report) in a new tab. */
export async function openDataUrl(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob();
  window.open(URL.createObjectURL(blob), '_blank');
}
