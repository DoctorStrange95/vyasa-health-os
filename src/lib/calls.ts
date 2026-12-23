// Phone / video consults inside Vyasa: the call goes straight between the two
// devices (WebRTC); the server only passes the "how to reach me" messages
// (routes/calls.ts) over the live connection. No phone numbers are shared.
import { api } from './api';

export interface CallInfo {
  role: 'doctor' | 'patient'; mode: 'phone' | 'video'; otherName: string; patientName: string;
  date: string; time: string; iceServers: RTCIceServer[];
  /** For the doctor: the patient's record, for "Write prescription" after the call. */
  patientId?: string | null;
}
export type CallSignalType = 'hello' | 'hello-back' | 'offer' | 'answer' | 'ice' | 'bye';
export interface CallSignal {
  room: string; from: 'doctor' | 'patient'; name: string; type: CallSignalType; sid: string; to: string | null;
  data: unknown; mode: 'phone' | 'video';
}

export const callApi = {
  info: (room: string) => api.get<CallInfo>(`/calls/${room}`),
  /** The doctor's side: the call connected / ended (the booking then shows "Consulted on call"). */
  state: (room: string, event: 'connected' | 'ended', secs?: number) => api.post<{ ok: true }>(`/calls/${room}/state`, { event, secs }),
  /** After a call: has the doctor written the prescription yet (Consulted), or not (Call ended)? */
  status: (room: string) => api.get<{ consulted: boolean; live: boolean; patientId: string | null }>(`/calls/${room}/status`),
  /** How this device's side connected (or didn't) — for the team. */
  diag: (room: string, d: { state: 'connected' | 'failed' | 'stuck'; route: 'direct' | 'relay' | 'unknown'; local: string[]; remote: string[]; relayOffered: boolean; device: string }) =>
    api.post<{ ok: true }>(`/calls/${room}/diag`, d),
  signal: (room: string, m: { type: CallSignalType; sid: string; to?: string | null; data?: unknown }) => api.post<{ ok: true }>(`/calls/${room}/signal`, m),
};

const IN_CALL = 'vyasa_in_call';
/** This device is in this call (refreshed every few seconds while joined), so other tabs don't ring for it. */
export function markInCall(room: string | null) {
  try { if (room) localStorage.setItem(IN_CALL, JSON.stringify({ room, at: Date.now() })); else localStorage.removeItem(IN_CALL); } catch { /* private mode */ }
}
export function inCallHere(room: string): boolean {
  try { const v = JSON.parse(localStorage.getItem(IN_CALL) ?? 'null') as { room: string; at: number } | null; return !!v && v.room === room && Date.now() - v.at < 12_000; } catch { return false; }
}

/** "/call/abc" from a full or relative link to a Vyasa call (null if it isn't one). */
export function callRoomPath(link?: string | null): string | null {
  if (!link) return null;
  const m = /\/call\/([A-Za-z0-9_-]{6,40})(?:[?#].*)?$/.exec(link);
  return m ? `/call/${m[1]}` : null;
}
