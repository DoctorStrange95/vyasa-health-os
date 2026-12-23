// Real-time care-team sync over Socket.io.
// Backend events live in vyasa-backend/src/index.ts (clinic + patient rooms):
//   join_patient / leave_patient, chat_message (persist + broadcast),
//   vitals_update, patient_status_change.
import { io, type Socket } from 'socket.io-client';
import { getAccessToken, refreshSession, tokenUserId } from './api';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { Vitals, ChatMessage } from '@/types';

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';

// One live connection per signed-in person, kept for the whole visit:
//  - every (re)connect sends the CURRENT sign-in token (they last 15 min and renew quietly), so a
//    reconnect after a network blip, a sleeping phone or a server restart is accepted;
//  - if the server still refuses the token, renew it and connect again (socket.io won't by itself);
//  - listeners live in a registry, so they survive reconnects and are put on any new connection;
//  - it closes only on sign-out (or when a different person signs in).
let socket: Socket | null = null;
let socketUser: number | null = null;
type Handler = (...args: unknown[]) => void;
const handlers = new Map<string, Set<Handler>>();
const patientRooms = new Set<string>();
let renewing = false;

function attachAll(s: Socket) {
  for (const [event, fns] of handlers) for (const fn of fns) s.on(event, fn);
}

export function connectSocket(): Socket | null {
  const token = getAccessToken();
  if (!token) return null;
  const uid = tokenUserId(token);
  // Reuse the live connection for the same person.
  if (socket && socketUser === uid) {
    if (!socket.connected && !socket.active) socket.connect();
    return socket;
  }
  // A different person signed in on this device — start over for them.
  if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null; patientRooms.clear(); }
  socketUser = uid;

  // Allow polling fallback — many mobile/corporate networks block raw websocket,
  // and without this the socket silently never connects (chat appears "broken").
  const s = io(BASE, { auth: cb => cb({ token: getAccessToken() }), transports: ['websocket', 'polling'], reconnection: true });
  socket = s;

  // Back after a drop: rejoin the patient rooms this page was following.
  s.on('connect', () => { for (const id of patientRooms) s.emit('join_patient', id); });
  // Refused (an expired sign-in): renew it and try again. Network errors retry on their own.
  s.on('connect_error', () => {
    if (s.active || renewing || socket !== s) return;
    renewing = true;
    void refreshSession().then(ok => { renewing = false; if (ok && socket === s) window.setTimeout(() => { if (socket === s && !s.connected) s.connect(); }, 1000); });
  });

  // Vitals recorded by another staff member → merge into store (dedupe by id).
  // The backend excludes the sender (socket.to), so there is no echo loop.
  s.on('vitals_update', (v: Vitals) => {
    if (!v?.patientId || !v?.id) return;
    const st = useAppStore.getState();
    const list = st.vitals[v.patientId] ?? [];
    if (list.some(x => x.id === v.id)) return;
    useAppStore.setState({ vitals: { ...st.vitals, [v.patientId]: [v, ...list] } });
  });

  // Care-team chat — backend echoes to everyone in the patient room (incl. sender).
  s.on('chat_message', (m: ChatMessage) => ingestChatMessage(m));

  attachAll(s);
  return s;
}

// The phone / tab woke up or came back online: make sure the connection is live again.
if (typeof window !== 'undefined') {
  const wake = () => { if (socket && !socket.connected && getAccessToken()) { if (!socket.active) socket.connect(); } };
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
  // Signed out: close it.
  useAuthStore.subscribe(st => { if (!st.user && socket) disconnectSocket(); });
}

// Add a chat message to the store, de-duped by id (used by the socket listener
// and the REST fallback so a message is never shown twice).
export function ingestChatMessage(m: ChatMessage) {
  if (!m?.patientId || !m?.id) return;
  const st = useAppStore.getState();
  const list = st.chatMessages[m.patientId] ?? [];
  if (list.some(x => x.id === m.id)) return;
  useAppStore.setState({ chatMessages: { ...st.chatMessages, [m.patientId]: [...list, m] } });
}

/** Sign-out only: close the connection (listeners stay registered for the next sign-in). */
export function disconnectSocket() {
  if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null; socketUser = null; patientRooms.clear(); }
}

export function joinPatientRoom(patientId: string) {
  patientRooms.add(patientId);
  connectSocket()?.emit('join_patient', patientId);
}

export function leavePatientRoom(patientId: string) {
  patientRooms.delete(patientId);
  socket?.emit('leave_patient', patientId);
}

export function emitVitalsUpdate(v: Vitals) {
  connectSocket()?.emit('vitals_update', v);
}

export function emitChatMessage(patientId: string, message: string) {
  const u = useAuthStore.getState().user;
  const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  // 1) Optimistic — show immediately on the sender's screen (this is what
  //    "worked before"; it no longer depends on the socket round-trip).
  if (u) {
    ingestChatMessage({
      id, patientId, senderId: u.id, senderName: u.name, senderRole: u.role,
      message, time: new Date().toISOString(),
    } as ChatMessage);
  }
  // 2) Persist over REST with the SAME id (guaranteed, like vitals/labs), FIRST
  //    and independent of the socket so nothing can skip it. The poll/history
  //    reload returns this same id → de-duped, never doubled. Surface failures.
  import('./api').then(({ api, isApiEnabled }) => {
    if (!isApiEnabled()) return;
    const body = { id, patientId, message };
    api.post('/chat', body)
      // one retry after a short delay — survives a brief backend restart / cold start
      .catch(() => new Promise(r => setTimeout(r, 1500)).then(() => api.post('/chat', body)))
      .catch((e: unknown) => {
        useAppStore.getState().showToast(`Chat not saved: ${e instanceof Error ? e.message : 'network error'}`, 'error');
      });
  });
  try { connectSocket(); } catch { /* socket is best-effort, never blocks send */ }
}

/** Listen for a live event on the user's connection; returns the unsubscribe. */
export function onRealtime<T>(event: string, fn: (data: T) => void): () => void {
  const h = fn as Handler;
  if (!handlers.has(event)) handlers.set(event, new Set());
  handlers.get(event)!.add(h);
  const s = connectSocket();
  s?.on(event, h);
  return () => { handlers.get(event)?.delete(h); socket?.off(event, h); };
}
