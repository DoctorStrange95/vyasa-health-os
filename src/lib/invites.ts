import { api } from './api';

// ─── Invite & Recommend ──────────────────────────────────────────────────────
// Opening someone's invite link remembers their code on this device for 30
// days, so signing up later still credits them. The server decides the credit.

const KEY = 'vyasa_ref';
const DAYS_30 = 30 * 86_400_000;

/** Remember the invite this visitor came from — the first one wins. */
export function rememberRef(code: string) {
  try {
    const now = Date.now();
    const cur = JSON.parse(localStorage.getItem(KEY) || 'null') as { code: string; at: number } | null;
    if (cur && now - cur.at < DAYS_30) return;
    localStorage.setItem(KEY, JSON.stringify({ code, at: now }));
  } catch { /* private mode: no credit, nothing breaks */ }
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
  stats: { opens: number; joined: number; patientsJoined: number; patientsBooked: number; colleaguesJoined: number; colleaguesApproved: number };
  colleagues: { name: string; role: string; status: string; joinedAt: string }[];
  canEmail: boolean; emailsLeft: number;
}

export const inviteApi = {
  inviter: (code: string) => api.get<Inviter>(`/public/invite/${encodeURIComponent(code)}`),
  opened: (code: string) => api.post<{ ok: true }>(`/public/invite/${encodeURIComponent(code)}/open`, {}),
  me: () => api.get<MyInvites>('/invites/me'),
  email: (email: string, note: string) => api.post<{ ok: true; emailsLeft: number }>('/invites/email', { email, note }),
};

/** Ready-to-send words for WhatsApp / SMS. */
export const shareText = {
  colleague: (link: string) => `I use Vyasa for prescriptions, patient records and online bookings — it's free for doctors. Join here: ${link}`,
  friend: (link: string) => `I use Vyasa to see doctors, keep my family's health records and order medicines. Try it: ${link}`,
  booking: (link: string, name: string) => `You can now book an appointment with ${name} online: ${link}`,
  partner: (link: string, name: string) => `Order from ${name} on Vyasa — send your prescription and get a quote: ${link}`,
};
