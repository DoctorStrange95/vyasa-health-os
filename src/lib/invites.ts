import { api } from './api';

// ─── Invite & Recommend ──────────────────────────────────────────────────────
// Opening someone's invite link remembers their code on this device for 30
// days, so signing up later still credits them. The server decides the credit.

const KEY = 'vyasa_ref';
const DAYS_30 = 30 * 86_400_000;

/** Remember the invite this visitor came from — the first one wins. `source` 'rx' = the QR on a prescription. */
export function rememberRef(code: string, source?: 'rx') {
  try {
    const now = Date.now();
    const cur = JSON.parse(localStorage.getItem(KEY) || 'null') as { code: string; at: number } | null;
    if (cur && now - cur.at < DAYS_30) return;
    localStorage.setItem(KEY, JSON.stringify({ code, at: now, source }));
  } catch { /* private mode: no credit, nothing breaks */ }
}
/** Where the remembered invite came from ('rx' for a prescription QR). */
export function pendingRefSource(): string | undefined {
  try {
    const cur = JSON.parse(localStorage.getItem(KEY) || 'null') as { code: string; at: number; source?: string } | null;
    return cur && Date.now() - cur.at < DAYS_30 ? cur.source : undefined;
  } catch { return undefined; }
}
/** The invite code to send with a sign-up, if any. */
export function pendingRef(): string | undefined {
  try {
    const cur = JSON.parse(localStorage.getItem(KEY) || 'null') as { code: string; at: number } | null;
    return cur && Date.now() - cur.at < DAYS_30 ? cur.code : undefined;
  } catch { return undefined; }
}
export function clearRef() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
/** Count this open once per device. */
export function firstOpen(code: string): boolean {
  try {
    const k = `vyasa_ref_open_${code}`;
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, '1');
    return true;
  } catch { return false; }
}

export interface Inviter {
  code: string; name: string; kind: 'doctor' | 'patient' | 'pharmacy' | 'lab' | 'staff';
  specialty: string; city: string; photoUrl: string; profileUrl: string;
}
export interface MyInvites {
  code: string; joinUrl: string; bookingUrl: string;
  stats: { opens: number; joined: number; patientsJoined: number; patientsBooked: number; colleaguesJoined: number; colleaguesApproved: number; patientsFromPrescriptions?: number };
  colleagues: { name: string; role: string; status: string; joinedAt: string }[];
  canEmail: boolean; emailsLeft: number;
  /** For the ready-made messages (older servers leave it out). */
  me?: { name: string; degrees: string; specialty: string; city: string };
  /** The doctor's clinics patients can see: for the "book me" message. */
  clinics?: { name: string; address: string; area: string; phone: string; hours: string; directions: string }[];
}

export const inviteApi = {
  inviter: (code: string) => api.get<Inviter>(`/public/invite/${encodeURIComponent(code)}`),
  opened: (code: string) => api.post<{ ok: true }>(`/public/invite/${encodeURIComponent(code)}/open`, {}),
  me: () => api.get<MyInvites>('/invites/me'),
  email: (email: string, note: string) => api.post<{ ok: true; emailsLeft: number }>('/invites/email', { email, note }),
  /** Doctor dashboard: patients on Vyasa and what Vyasa brought them. */
  practice: () => api.get<{ patientsSeen: number; patientsOnVyasa: number; fromPrescriptions: number; patientsInvited: number; bookedOnline30d: number; reminders30d: number }>('/invites/practice'),
};

/** The universal join line: the invite page lets patients, doctors, pharmacies and labs sign up. */
export const joinLine = (joinUrl: string) => `New to Vyasa? Join free (patients, doctors, pharmacies and labs):\n${joinUrl}`;

/** Ready-to-send words for WhatsApp / SMS. */
export const shareText = {
  colleague: (link: string) => `I use Vyasa for prescriptions, patient records and online bookings — it's free for doctors. Join here: ${link}`,
  friend: (link: string) => `I use Vyasa to see doctors, keep my family's health records and order medicines. Try it: ${link}`,
  /** The booking link stays first, so WhatsApp's preview card is the doctor's. Then each clinic, then the join link. */
  booking: (link: string, name: string, about = '', clinics: NonNullable<MyInvites['clinics']> = [], joinUrl = '') => [
    `You can now book an appointment with ${name}${about ? ` (${about})` : ''} online:\n${link}`,
    ...clinics.map(c => [
      `📍 ${c.name}${c.address ? `\n${c.address}` : ''}`,
      c.hours && `🕘 ${c.hours}`,
      c.phone && `📞 ${c.phone}`,
      c.directions && `🧭 Directions: ${c.directions}`,
    ].filter(Boolean).join('\n')),
    joinUrl && joinLine(joinUrl),
  ].filter(Boolean).join('\n\n'),
  partner: (link: string, name: string) => `Order from ${name} on Vyasa — send your prescription and get a quote: ${link}`,
};

/** "MBBS, MD · Family Medicine" — what goes in brackets after a doctor's name. */
export const aboutDoctor = (me?: MyInvites['me']) => [me?.degrees, me?.specialty].map(v => (v ?? '').trim()).filter(Boolean).join(' · ');

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';
/** The picture WhatsApp shows under a shared link. */
export const cardImage = {
  invite: (code: string) => `${API}/public/card/invite/${encodeURIComponent(code)}.jpg`,
  doctor: (bookingUrl: string) => `${API}/public/card/doctor/${encodeURIComponent(bookingUrl.split('/dr/')[1] ?? '')}.jpg`,
};
