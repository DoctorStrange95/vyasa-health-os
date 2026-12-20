import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { takingNow } from '@/lib/rxCourse';
import { isResulted, resultValues, withoutTestName } from '@/lib/labs';

/** What the referring doctor sent along (only what they ticked, with the patient's agreement). */
export interface ReferralPacket {
  note?: { date?: string; complaint?: string; history?: string; exam?: string; diagnosis?: string; advice?: string };
  meds?: { drug: string; dose?: string; frequency?: string; duration?: string; by?: string }[];
  vitals?: { at?: string; bp?: string; pulse?: string; temp?: string; spo2?: string; weight?: string; sugar?: string; sugarWhen?: 'fasting' | 'pp' | 'random' };
  labs?: { test: string; result?: string; date?: string }[];
  files?: { id: string; title: string; kind?: string; mime: string; date?: string; fromPatient?: boolean }[];
  /** The past visits the referring doctor chose to send: the specialist reads them after accepting. */
  visitIds?: string[];
}

/** The specialist's reply: what they found and changed, and who follows the patient up next. */
export interface ReferralReply {
  visitId?: string; diagnosis?: string; summary?: string; advice?: string; tests?: string; followUp?: string;
  followUpBy: 'back' | 'me' | 'both';
  /** When it was sent back (each visit's entry in `replies`). */
  at?: string;
  /** Read from the specialist's consultation as it is now: when it was last changed, and notes added later. */
  updatedAt?: string | null;
  addenda?: { text: string; at: string; by: string }[];
  meds: { drug: string; dose?: string; route?: string; frequency?: string; duration?: string; instructions?: string }[];
}

export interface Referral {
  id: number;
  referringDoctorId: number; referringDoctorName: string; referringDoctorSpecialty: string; referringDoctorPhoto: string;
  receivingDoctorId: number; receivingDoctorName: string; receivingDoctorSpecialty: string; receivingDoctorPhoto: string;
  /** Only for the doctor who referred: to tell the other doctor on WhatsApp (the chat opens directly). */
  receivingDoctorPhone?: string;
  /** This doctor's own record of the patient (the specialist gets theirs on accepting). */
  patientId: string | null; patientName: string; patientAge: number | null; patientGender: string; patientPhone: string;
  reason: string; notes: string; clinicalInfo: string;
  urgency: 'routine' | 'urgent' | 'emergency';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  declinedReason: string;
  createdAt: string; acceptedAt: string | null; declinedAt: string | null;
  consent?: boolean;
  packet?: ReferralPacket | null;
  sentAlong?: { note: boolean; meds: number; vitals: boolean; labs: number; files: number; visits?: number } | null;
  reply?: ReferralReply | null; repliedAt?: string | null;
  /** Every visit the specialist sent back, oldest first. */
  replies?: ReferralReply[];
}

/** A doctor to refer to: one of my hospital's doctors, or a doctor listed on Vyasa. */
export interface DoctorChoice { id: number; name: string; specialty: string; city?: string; profilePhotoUrl?: string | null; where: 'hospital' | 'vyasa' }

/** A referral waiting for a doctor who is not on Vyasa yet (sent as a link on WhatsApp). */
export interface ReferralInvite {
  token: string; doctorName: string; doctorPhone: string; doctorSpecialty: string;
  patientName: string; patientAge: number | null; patientGender: string; reason: string; urgency: Referral['urgency'];
  createdAt: string; link: string;
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';

export const referralsApi = {
  forPatient: (patientId: string) => api.get<Referral[]>(`/referrals/for-patient/${encodeURIComponent(patientId)}`),
  fileLink: (id: number, fileId: string) => api.get<{ url: string }>(`/referrals/${id}/files/${encodeURIComponent(fileId)}/link`),
  reply: (id: number, body: ReferralReply) => api.post<{ ok: true }>(`/referrals/${id}/reply`, body),
  doctors: (q: string) => api.get<DoctorChoice[]>(`/referrals/doctors?q=${encodeURIComponent(q)}`),
  invites: () => api.get<ReferralInvite[]>('/referrals/invites'),
  cancelInvite: (token: string) => api.post<{ ok: true }>(`/referrals/invites/${encodeURIComponent(token)}/cancel`, {}),
  claim: (token: string) => api.post<{ ok: true; id: number }>('/referrals/claim', { token }),
  /** Before signing in: who sent the referral link (nothing about the patient). */
  publicInvite: async (token: string) => {
    const r = await fetch(`${API_BASE}/public/referral-invite/${encodeURIComponent(token)}`);
    if (!r.ok) throw new Error('This referral link is not valid');
    return r.json() as Promise<{ from: { name: string; specialty: string; city: string }; to: string; urgency: string; state: 'waiting' | 'opened' | 'cancelled' | 'expired' }>;
  },
};

// A referral link opened on this device: kept until the doctor signs in (or joins), then received.
const LINK_KEY = 'vyasa_referral_link';
export function rememberReferralLink(token: string) { try { localStorage.setItem(LINK_KEY, JSON.stringify({ token, at: Date.now() })); } catch { /* private mode */ } }
export function pendingReferralLink(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(LINK_KEY) || 'null') as { token: string; at: number } | null;
    return v && Date.now() - v.at < 30 * 86_400_000 ? v.token : null;
  } catch { return null; }
}
export function clearReferralLink() { try { localStorage.removeItem(LINK_KEY); } catch { /* ignore */ } }

/** wa.me to that number (Indian numbers get 91 in front), or to "choose a chat". */
export function waTo(phone: string | undefined, text: string): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits.replace(/^0+/, '') : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** The link that opens one referral for the doctor it was sent to (signing in first if needed). */
export const referralLink = (id: number) => `https://app.vyasaa.com/app/referrals?tab=received&open=${id}`;

/** What went along, in words, for the message ("notes, 2 medicines, vitals"). */
export function sentAlongWords(s?: Referral['sentAlong']): string[] {
  if (!s) return [];
  return [s.visits && `${s.visits} past visit${s.visits === 1 ? '' : 's'}`, s.note && 'consultation note', s.meds && `${s.meds} medicine${s.meds === 1 ? '' : 's'}`, s.vitals && 'vitals', s.labs && `${s.labs} lab result${s.labs === 1 ? '' : 's'}`, s.files && `${s.files} document${s.files === 1 ? '' : 's'}`].filter(Boolean) as string[];
}

/** The WhatsApp message for a referral: who, why, and the link to see the patient (and join, if new). */
export function referralMessage(r: {
  toName: string; fromName: string; patientName: string; patientAge?: number | string | null; patientGender?: string;
  reason: string; urgency?: string; link: string; newToVyasa: boolean; sentAlong?: string[];
}): string {
  const dr = (n: string) => (/^\s*dr\b/i.test(n) ? n.trim() : `Dr ${n.trim()}`);
  const who = [r.patientName, [r.patientAge, r.patientGender].filter(Boolean).join('')].filter(Boolean).join(', ');
  const urgent = r.urgency && r.urgency !== 'routine' ? ` (${r.urgency.toUpperCase()})` : '';
  return [
    `Dear ${dr(r.toName)},`,
    `I am referring ${who} to you${urgent}.`,
    `Reason: ${r.reason}`,
    r.sentAlong?.length ? `I have shared the ${r.sentAlong.join(', ')} with you on Vyasa.` : '',
    r.newToVyasa
      ? `Please open this link to see the referral and send me your opinion — joining Vyasa is free and takes a minute:\n${r.link}`
      : `Open it on Vyasa (sign in if asked) to see the patient and reply:\n${r.link}`,
    `— ${dr(r.fromName)}`,
  ].filter(Boolean).join('\n\n');
}

/** What can be sent along for a patient of this clinic, from what the app already holds. */
export function packetSources(patientId: string) {
  const s = useAppStore.getState();
  const visits = [...(s.visits[patientId] ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const last = visits[0];
  // The consultations that can go with a referral (newest first); the doctor picks which.
  const pastVisits = visits.filter(v => !v.voidedAt).map(v => ({
    id: v.id, date: v.date, doctorName: v.doctorName ?? '', what: [v.diagnosis, v.chiefComplaint].map(x => x?.trim()).find(Boolean) ?? 'Consultation',
  }));
  const meds = takingNow(s.prescriptions[patientId] ?? []);
  const vit = [...(s.vitals[patientId] ?? [])].sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''))[0];
  // Any test with a result: typed as one line, value by value (CBC, LFT…), or approved by the lab with its report.
  const labs = (s.labOrders[patientId] ?? []).filter(isResulted)
    .sort((a, b) => (b.resultTime ?? b.orderedAt).localeCompare(a.resultTime ?? a.orderedAt)).slice(0, 15);
  const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  return {
    pastVisits,
    note: last ? {
      date: day(last.date), complaint: last.chiefComplaint ?? '', history: last.hopi ?? '',
      exam: [last.generalExam, last.systemicExam].filter(x => x?.trim()).join('\n'), diagnosis: [last.diagnosis, last.secondaryDx].filter(x => x?.trim()).join('; '),
      advice: last.advice ?? '',
    } : null,
    meds: meds.map(m => ({ drug: m.drug, dose: m.dose, frequency: m.frequency, duration: m.duration, by: m.prescribedBy })),
    vitals: vit ? {
      at: day(vit.time), bp: vit.bp ?? '', pulse: vit.pulse ? String(vit.pulse) : '', temp: vit.temp ? String(vit.temp) : '',
      spo2: vit.spo2 ? String(vit.spo2) : '', weight: vit.weight ? String(vit.weight) : '', sugar: vit.sugar ? String(vit.sugar) : '',
      ...(vit.sugar ? { sugarWhen: vit.sugarWhen ?? 'random' } : {}),
    } : null,
    labs: labs.map(l => {
      // Every value, high ones with ↑ and low ones with ↓ (the test's name is beside it already).
      const values = resultValues(l, true) || withoutTestName(l.testName, l.result ?? '');
      const result = values || (l.hasReport || l.reportDataUrl ? 'report attached' : 'done');
      return { test: l.testName, result, date: day(l.resultTime ?? l.orderedAt) };
    }),
  };
}
