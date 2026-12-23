import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { callApi, markInCall, type CallInfo, type CallSignal, type CallSignalType } from '@/lib/calls';
import { onRealtime } from '@/lib/socket';
import { CallDock } from './CallDock';

// ─── The phone / video consult, kept alive across the whole app ──────────────
// The call lives here, not on the call page, so the doctor can shrink it to a
// small window and write the prescription while still talking to the patient.
// The call goes straight between the two devices (WebRTC); the server only
// passes the "how to reach me" messages (routes/calls.ts).

export type CallStage = 'idle' | 'waiting' | 'connecting' | 'connected' | 'left' | 'ended';

interface CallCtx {
  room: string | null; info: CallInfo | null; stage: CallStage; secs: number;
  muted: boolean; camOff: boolean; weak: boolean;
  local: MediaStream | null; remote: MediaStream | null;
  /** Start the call (asks for the microphone / camera). Returns a message if that was refused. */
  join(room: string, info: CallInfo): Promise<string | null>;
  hangUp(): void; toggleMute(): void; toggleCam(): void;
  /** "Connecting…" for a while: the two devices can't reach each other on these networks (yet). */
  stuck: boolean;
  /** Start connecting again from this side (after switching Wi-Fi / mobile data). */
  retry(): void;
  /** Float the other person's video over other tabs and apps (browser picture-in-picture). */
  popOut(): Promise<void>; canPopOut: boolean;
  /** The last Vyasa page open before the call page (where "Minimize" goes back to), if any. */
  lastPage(): string | null;
}
const Ctx = createContext<CallCtx | null>(null);
export function useCall(): CallCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCall outside CallProvider');
  return c;
}
export const callLive = (s: CallStage) => s === 'waiting' || s === 'connecting' || s === 'connected' || s === 'left';

export function CallProvider({ children }: { children: ReactNode }) {
  const here = useLocation();
  const [room, setRoom] = useState<string | null>(null);
  const [info, setInfo] = useState<CallInfo | null>(null);
  const [stage, setStageState] = useState<CallStage>('idle');
  const [secs, setSecs] = useState(0);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [weak, setWeak] = useState(false);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);

  const sid = useRef(Math.random().toString(36).slice(2, 12));
  const roomRef = useRef<string | null>(null);
  const infoRef = useRef<CallInfo | null>(null);
  const stageRef = useRef<CallStage>('idle');
  const peer = useRef<string | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  // The other device's network addresses, kept by sender until its offer / answer is in place.
  // Over real networks they can arrive before the offer itself; dropping them leaves the call on "Connecting…".
  const pendingIce = useRef(new Map<string, RTCIceCandidateInit[]>());
  const startedAt = useRef<number | null>(null);
  /** The server has been told a call is going on (doctor's side). */
  const liveReported = useRef(false);
  const audioEl = useRef<HTMLAudioElement>(null);
  const pipEl = useRef<HTMLVideoElement>(null);
  const connectingSince = useRef(0);
  const setStage = (s: CallStage) => {
    if (s === 'connecting' && stageRef.current !== 'connecting') connectingSince.current = Date.now();
    stageRef.current = s; setStageState(s);
  };
  const [stuck, setStuck] = useState(false);
  /** Connecting for over 10 s: a fresh "hello" from the same device means it started over — answer it. */
  const stale = () => stageRef.current === 'connecting' && Date.now() - connectingSince.current > 10_000;
  // Where "Minimize" returns to — an in-app move, never the browser's back (that could reload and end the call).
  const lastPageRef = useRef<string | null>(null);
  useEffect(() => {
    if (!here.pathname.startsWith('/call/') && here.pathname !== '/login') lastPageRef.current = here.pathname + here.search;
  }, [here.pathname, here.search]);
  const lastPage = useCallback(() => lastPageRef.current, []);

  const send = useCallback((type: CallSignalType, data?: unknown, to?: string | null) => {
    const r = roomRef.current; if (!r) return;
    void callApi.signal(r, { type, sid: sid.current, to: to ?? null, data }).catch(() => { /* the next hello retries */ });
  }, []);

  const closePc = () => {
    if (pc.current) { pc.current.ontrack = null; pc.current.onicecandidate = null; pc.current.onconnectionstatechange = null; pc.current.close(); }
    pc.current = null;
  };

  const offerTo = useCallback(async (to: string, restart = false) => {
    const i = infoRef.current; if (!i) return;
    peer.current = to;
    const p = restart && pc.current ? pc.current : makePc(i);
    await p.setLocalDescription(await p.createOffer({ iceRestart: restart }));
    send('offer', p.localDescription, to);
    if (stageRef.current !== 'connected') setStage('connecting');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [send]);

  function makePc(i: CallInfo) {
    closePc();
    const p = new RTCPeerConnection({ iceServers: i.iceServers });
    localRef.current?.getTracks().forEach(t => p.addTrack(t, localRef.current!));
    p.ontrack = ev => { const [s] = ev.streams; if (s) setRemote(s); };
    p.onicecandidate = ev => { if (ev.candidate && peer.current) send('ice', ev.candidate.toJSON(), peer.current); };
    p.onconnectionstatechange = () => {
      const st = p.connectionState;
      if (st === 'connected') {
        setWeak(false); setStuck(false);
        void report('connected', p);
        if (!startedAt.current) startedAt.current = Date.now();
        // Tell the server a call is going on (again, after a rejoin): it keeps the call open meanwhile,
        // even if the prescription is saved during it.
        if (i.role === 'doctor' && roomRef.current && !liveReported.current) {
          liveReported.current = true;
          void callApi.state(roomRef.current, 'connected').catch(() => {});
        }
        setStage('connected');
      }
      else if (st === 'disconnected') setWeak(true);
      else if (st === 'failed') {
        setWeak(true);
        void report('failed', p);
        if (i.role === 'doctor' && peer.current) void offerTo(peer.current, true);
      }
    };
    pc.current = p;
    return p;
  }

  /** Tell the server how this side connected, or that it couldn't (once per state per connection). */
  const reported = useRef(new Set<string>());
  async function report(state: 'connected' | 'failed' | 'stuck', p: RTCPeerConnection | null) {
    const r = roomRef.current, i = infoRef.current;
    if (!r || !i || !p) return;
    const k = `${state}:${peer.current}`;
    if (reported.current.has(k)) return;
    reported.current.add(k);
    const local = new Set<string>(), remote = new Set<string>();
    let route: 'direct' | 'relay' | 'unknown' = 'unknown';
    try {
      const stats = await p.getStats();
      const byId = new Map<string, Record<string, unknown>>();
      stats.forEach(s => { byId.set(s.id, s as Record<string, unknown>); });
      let pairId: string | undefined;
      stats.forEach(s => {
        const x = s as Record<string, unknown>;
        if (x.type === 'local-candidate' && x.candidateType) local.add(String(x.candidateType));
        if (x.type === 'remote-candidate' && x.candidateType) remote.add(String(x.candidateType));
        if (x.type === 'transport' && x.selectedCandidatePairId) pairId = String(x.selectedCandidatePairId);
        if (!pairId && x.type === 'candidate-pair' && x.nominated && x.state === 'succeeded') pairId = String(x.id);
      });
      const pair = pairId ? byId.get(pairId) : undefined;
      if (pair) {
        const lc = byId.get(String(pair.localCandidateId)), rc = byId.get(String(pair.remoteCandidateId));
        route = lc?.candidateType === 'relay' || rc?.candidateType === 'relay' ? 'relay' : 'direct';
      }
    } catch { /* stats not available: report what we know */ }
    const relayOffered = i.iceServers.some(s => [s.urls].flat().some(u => String(u).startsWith('turn')));
    const ua = navigator.userAgent;
    const device = `${/iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Other'} · ${/Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'Browser'}`;
    void callApi.diag(r, { state, route, local: [...local], remote: [...remote], relayOffered, device }).catch(() => {});
  }

  const flushIce = async (from: string | null) => {
    const p = pc.current; if (!p || !from) return;
    const list = pendingIce.current.get(from) ?? [];
    pendingIce.current.delete(from);
    for (const c of list) await p.addIceCandidate(c).catch(() => {});
  };
  const keepIce = (from: string, c: RTCIceCandidateInit) => {
    if (!pendingIce.current.has(from) && pendingIce.current.size >= 8) pendingIce.current.clear();
    const list = pendingIce.current.get(from) ?? [];
    if (list.length < 60) list.push(c);
    pendingIce.current.set(from, list);
  };

  // Messages from the other side.
  useEffect(() => {
    if (!room) return;
    return onRealtime<CallSignal>('call_signal', async s => {
      const i = infoRef.current;
      if (!i || s.room !== roomRef.current || s.from === i.role || (s.to && s.to !== sid.current)) return;
      if (!callLive(stageRef.current)) return;
      const busy = stageRef.current === 'connecting' || stageRef.current === 'connected';
      try {
        if (s.type === 'hello') {
          if (busy && s.sid === peer.current && !stale()) return;
          if (i.role === 'doctor') await offerTo(s.sid);
          else { peer.current = s.sid; send('hello-back', null, s.sid); }
        } else if (s.type === 'hello-back' && i.role === 'doctor') {
          if (busy && s.sid === peer.current && !stale()) return;
          await offerTo(s.sid);
        } else if (s.type === 'offer' && i.role === 'patient') {
          const restart = !!pc.current && s.sid === peer.current && stageRef.current === 'connected';
          peer.current = s.sid;
          const p = restart ? pc.current! : makePc(i);
          await p.setRemoteDescription(s.data as RTCSessionDescriptionInit);
          await flushIce(s.sid);
          await p.setLocalDescription(await p.createAnswer());
          send('answer', p.localDescription, s.sid);
          if (stageRef.current !== 'connected') setStage('connecting');
        } else if (s.type === 'answer' && i.role === 'doctor') {
          if (s.sid !== peer.current || pc.current?.signalingState !== 'have-local-offer') return;
          await pc.current.setRemoteDescription(s.data as RTCSessionDescriptionInit);
          await flushIce(s.sid);
        } else if (s.type === 'ice') {
          // From the device we're connecting with, and its offer / answer is in: use it now. Otherwise keep it
          // for when that offer / answer arrives (messages can overtake each other on the way).
          if (s.sid === peer.current && pc.current?.remoteDescription) await pc.current.addIceCandidate(s.data as RTCIceCandidateInit).catch(() => {});
          else if (s.data) keepIce(s.sid, s.data as RTCIceCandidateInit);
        } else if (s.type === 'bye') {
          if (s.sid !== peer.current) return;
          closePc(); peer.current = null; setRemote(null);
          if (i.role === 'doctor') { reportEnded(); setStage('left'); }   // the doctor can wait for the patient to rejoin, or write the prescription
          else if (startedAt.current) endHere();                         // the doctor ended the consultation
          else setStage('left');
        }
      } catch (e) { console.warn('[call]', s.type, e); }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, send, offerTo]);

  // While waiting, say hello again now and then (the other side may have just opened Vyasa).
  useEffect(() => {
    if (stage !== 'waiting' && stage !== 'left') return;
    const t = setInterval(() => send('hello'), 8000);
    return () => clearInterval(t);
  }, [stage, send]);

  // "Connecting…" for 20 s: say so (with Try again), and tell the team why.
  useEffect(() => {
    if (stage !== 'connecting') { setStuck(false); return; }
    const t = setTimeout(() => { setStuck(true); void report('stuck', pc.current); }, 20_000);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  /** Start over from this side: a fresh connection, and a hello the other side answers. */
  const retry = useCallback(() => {
    closePc(); pendingIce.current.clear(); peer.current = null; setRemote(null); setStuck(false);
    setStage('waiting');
    send('hello');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [send]);

  // Timer.
  useEffect(() => {
    if (stage !== 'connected') return;
    const t = setInterval(() => setSecs(Math.round((Date.now() - (startedAt.current ?? Date.now())) / 1000)), 1000);
    return () => clearInterval(t);
  }, [stage]);

  // Other tabs on this device stay quiet for this call; a reload asks first.
  const live = callLive(stage);
  useEffect(() => {
    if (!live || !room) return;
    markInCall(room);
    const t = setInterval(() => markInCall(room), 5000);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => { clearInterval(t); markInCall(null); window.removeEventListener('beforeunload', warn); };
  }, [live, room]);

  // The other person's voice plays from one place, whatever page is open.
  useEffect(() => {
    if (audioEl.current) audioEl.current.srcObject = remote;
    if (pipEl.current) pipEl.current.srcObject = remote;
  }, [remote]);

  const canPopOut = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && !!document.pictureInPictureEnabled;
  const popOut = useCallback(async () => {
    const v = pipEl.current; if (!v || !remote) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else { await v.play().catch(() => {}); await v.requestPictureInPicture(); }
    } catch (e) { console.warn('[call] picture-in-picture', e); }
  }, [remote]);

  // Chrome: switching away from Vyasa during a video call floats the video by itself.
  useEffect(() => {
    if (stage !== 'connected' || info?.mode !== 'video' || !('mediaSession' in navigator)) return;
    try { navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => { void popOut(); }); } catch { /* not supported */ }
    return () => { try { navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, null); } catch { /* not supported */ } };
  }, [stage, info?.mode, popOut]);

  const join = useCallback(async (r: string, i: CallInfo): Promise<string | null> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: i.mode === 'video' ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false,
      });
    } catch {
      return i.mode === 'video'
        ? 'Allow the camera and microphone for Vyasa, then tap Join again. (Tap the lock or camera icon next to the address.)'
        : 'Allow the microphone for Vyasa, then tap Join again. (Tap the lock icon next to the address.)';
    }
    // A different call still open on this device ends first (and is reported as ended).
    if (pc.current && peer.current) send('bye', null, peer.current);
    reportEnded();
    liveReported.current = false;
    localRef.current?.getTracks().forEach(t => t.stop());
    closePc(); peer.current = null; pendingIce.current.clear();
    roomRef.current = r; infoRef.current = i;
    localRef.current = stream;
    setRoom(r); setInfo(i); setLocal(stream); setRemote(null);
    setMuted(false); setCamOff(false); setWeak(false); setSecs(0); startedAt.current = null;
    setStage('waiting');
    // After the state is set, so the listener for this room is in place.
    setTimeout(() => send('hello'), 50);
    return null;
  }, [send]);

  /** The doctor's side: how long the consultation was (for "Consulted on call"). */
  function reportEnded() {
    const r = roomRef.current;
    if (infoRef.current?.role !== 'doctor' || !r || !startedAt.current || !liveReported.current) return;
    liveReported.current = false;
    void callApi.state(r, 'ended', Math.round((Date.now() - startedAt.current) / 1000)).catch(() => {});
  }
  /** Stop this device's side of the call. */
  function endHere() {
    localRef.current?.getTracks().forEach(t => t.stop());
    localRef.current = null;
    closePc(); peer.current = null; pendingIce.current.clear();
    if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
    setLocal(null); setRemote(null);
    setStage('ended');
  }
  const hangUp = useCallback(() => {
    if (peer.current) send('bye', null, peer.current);
    reportEnded();
    endHere();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [send]);

  const toggleMute = useCallback(() => setMuted(m => { localRef.current?.getAudioTracks().forEach(t => { t.enabled = m; }); return !m; }), []);
  const toggleCam = useCallback(() => setCamOff(c => { localRef.current?.getVideoTracks().forEach(t => { t.enabled = c; }); return !c; }), []);

  const value = useMemo<CallCtx>(() => ({ room, info, stage, secs, muted, camOff, weak, local, remote, join, hangUp, toggleMute, toggleCam, popOut, canPopOut, lastPage, stuck, retry }),
    [room, info, stage, secs, muted, camOff, weak, local, remote, join, hangUp, toggleMute, toggleCam, popOut, canPopOut, lastPage, stuck, retry]);
  const onCallPage = !!room && here.pathname === `/call/${room}`;

  return (
    <Ctx.Provider value={value}>
      {children}
      <audio ref={audioEl} autoPlay />
      {/* For "Pop out": the browser floats this video over other tabs and apps. */}
      <video ref={pipEl} autoPlay playsInline muted aria-hidden="true" style={{ position: 'fixed', width: 1, height: 1, opacity: 0, pointerEvents: 'none', left: 0, bottom: 0 }} />
      {live && !onCallPage && <CallDock />}
    </Ctx.Provider>
  );
}
