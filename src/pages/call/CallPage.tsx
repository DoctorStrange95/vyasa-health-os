import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ChevronDown, FileText, Loader2, Mic, MicOff, PhoneOff, PictureInPicture2, ShieldCheck, User, Video, VideoOff } from 'lucide-react';
import { callApi, type CallInfo, type CallSignal } from '@/lib/calls';
import { onRealtime } from '@/lib/socket';
import { stopRinging } from '@/lib/ringer';
import { callLive, useCall } from '@/components/call/CallProvider';
import { cn } from '@/lib/utils';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * A phone / video consult inside Vyasa, full screen. Doctor and patient each
 * open it (from the booking, the alert or the email); the doctor's side starts
 * the connection. "Minimize" keeps the call going in a small window on every
 * page (components/call). No app, no other sign-in, no phone numbers shared.
 */
export default function CallPage() {
  const { room = '' } = useParams();
  const navigate = useNavigate();
  const c = useCall();
  const mine = c.room === room;
  const live = mine && callLive(c.stage);
  const [info, setInfo] = useState<CallInfo | null>(mine ? c.info : null);
  const [error, setError] = useState('');
  const [mediaError, setMediaError] = useState('');
  const [otherHere, setOtherHere] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    stopRinging(`call:${room}`);
    if (mine && c.info) return;
    let alive = true;
    callApi.info(room).then(i => { if (alive) setInfo(i); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not open the call'); });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  // Before joining: show when the other person is already in the call.
  useEffect(() => {
    if (live) return;
    return onRealtime<CallSignal>('call_signal', s => {
      if (s.room !== room) return;
      if (s.type === 'hello' || s.type === 'hello-back') setOtherHere(true);
      if (s.type === 'bye') setOtherHere(false);
    });
  }, [room, live]);

  async function join() {
    if (!info) return;
    setJoining(true); setMediaError('');
    const err = await c.join(room, info);
    setJoining(false);
    if (err) setMediaError(err);
  }
  const home = info?.role === 'doctor' ? '/app/bookings' : '/patient';
  // Minimize: back to where they were (the doctor to the prescription), the call carries on in a small window.
  const minimize = () => navigate(c.lastPage() ?? home);

  if (error) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="card p-6 max-w-sm text-center space-y-3">
        <p className="text-slate-800 font-semibold">{error}</p>
        <button type="button" className="btn-secondary" onClick={() => navigate(home)}>Go back</button>
      </div>
    </div>
  );
  if (!info) return <div className="min-h-screen flex items-center justify-center bg-slate-950"><Loader2 className="w-8 h-8 animate-spin text-teal-400" /></div>;

  const video = info.mode === 'video';
  // After a consultation that connected: the doctor writes the prescription; the patient gets it (once paid, if asked).
  if (mine && c.stage === 'ended' && c.secs > 0) return <AfterCall room={room} info={c.info ?? info} secs={c.secs} onAgain={() => void join()} />;
  if (!live) {
    const ended = mine && c.stage === 'ended';
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-5">
        <div className="w-full max-w-sm space-y-5 text-center">
          <div className="mx-auto w-20 h-20 rounded-full bg-teal-500/15 border border-teal-400/30 flex items-center justify-center">
            {video ? <Video className="w-9 h-9 text-teal-300" /> : <Mic className="w-9 h-9 text-teal-300" />}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-teal-300 font-semibold">{video ? 'Video consultation' : 'Voice consultation'}</p>
            <h1 className="text-2xl font-extrabold mt-1">{info.otherName}</h1>
            {info.role === 'doctor' && <p className="text-sm text-slate-400 mt-1">Patient: {info.patientName}</p>}
          </div>
          {ended && <p className="text-slate-300">Call ended{c.secs ? ` · ${mmss(c.secs)}` : ''}</p>}
          {!ended && otherHere && <p className="text-sm text-emerald-300 font-semibold">{info.otherName} is waiting in the call</p>}
          <button type="button" className="btn-primary w-full justify-center !py-3 text-base" disabled={joining} onClick={() => void join()}>
            {joining ? <Loader2 className="w-5 h-5 animate-spin" /> : video ? <Video className="w-5 h-5" /> : <Mic className="w-5 h-5" />} {ended ? 'Join again' : 'Join the call'}
          </button>
          {mediaError && <p className="text-sm text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-3 py-2 text-left">{mediaError}</p>}
          {!ended && <p className="text-xs text-slate-400 flex items-center justify-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-teal-300" /> Private call inside Vyasa — phone numbers are not shared.</p>}
          {info.role === 'doctor' && !ended && <p className="text-xs text-slate-500">During the call, tap <b className="text-slate-300">Write prescription</b> — the call keeps going in a small window.</p>}
          <button type="button" className="text-sm text-slate-400 underline" onClick={() => navigate(home)}>{ended ? 'Done' : 'Not now'}</button>
        </div>
      </div>
    );
  }
  return <LiveCall onMinimize={minimize} />;
}

/**
 * After a call both joined. Two states, decided by the prescription:
 *  - Consulted: the doctor has written it (during the call or after). The call is closed; the patient gets it
 *    in My records (after paying, if the doctor asked for a fee).
 *  - Call ended: not written yet. The call stays open — either side can join again — until it is.
 */
function AfterCall({ room, info, secs, onAgain }: { room: string; info: CallInfo; secs: number; onAgain: () => void }) {
  const navigate = useNavigate();
  const doctor = info.role === 'doctor';
  const [consulted, setConsulted] = useState<boolean | null>(null);
  const [patientId, setPatientId] = useState(info.patientId ?? null);
  // The other side joined again while this screen is open (the doctor calling back, or the patient back in).
  const [otherBack, setOtherBack] = useState(false);
  useEffect(() => onRealtime<CallSignal>('call_signal', s => {
    if (s.room !== room) return;
    if (s.type === 'hello') setOtherBack(true);
    if (s.type === 'bye') setOtherBack(false);
  }), [room]);
  useEffect(() => {
    let alive = true;
    const check = () => callApi.status(room).then(s => { if (!alive) return; setConsulted(s.consulted); if (s.patientId) setPatientId(s.patientId); }).catch(() => { if (alive) setConsulted(c => c ?? false); });
    void check();
    const t = window.setInterval(check, 15_000);   // the prescription may be written while this screen is open
    return () => { alive = false; window.clearInterval(t); };
  }, [room]);
  const who = doctor ? info.patientName : info.otherName;
  if (consulted === null) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /></div>;
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-5">
      <div className="card w-full max-w-sm p-6 space-y-4 text-center">
        {consulted ? <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" /> : <PhoneOff className="w-11 h-11 text-slate-400 mx-auto" />}
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">{consulted ? 'Consulted' : 'Call ended'}</h1>
          <p className="text-sm text-slate-500 mt-1">{who} · {info.mode === 'video' ? 'video' : 'voice'} call · {mmss(secs)}</p>
        </div>
        {otherBack && !consulted && (
          <button type="button" className="btn-primary w-full justify-center animate-pulse" onClick={onAgain}>
            {info.mode === 'video' ? <Video className="w-4 h-4" /> : <Mic className="w-4 h-4" />} {doctor ? `${info.patientName || 'The patient'} is back — join` : `${info.otherName} is calling — join`}
          </button>
        )}
        {doctor ? (consulted ? <>
          <p className="text-sm text-slate-600">The prescription has been sent to the patient's Vyasa app.</p>
          <button type="button" className="btn-primary w-full justify-center" onClick={() => navigate('/app/bookings')}>Done</button>
        </> : <>
          <p className="text-sm text-slate-600">Write the prescription — the patient gets it in their Vyasa app (after paying, if you ask for a fee). Until then they can join the call again.</p>
          <button type="button" className="btn-primary w-full justify-center" onClick={() => navigate(patientId ? `/app/consult/${patientId}` : '/app/bookings')}><FileText className="w-4 h-4" /> Write prescription</button>
          <button type="button" className="btn-secondary w-full justify-center" onClick={onAgain}>Call again</button>
          <button type="button" className="text-sm text-slate-500 underline" onClick={() => navigate('/app/bookings')}>Later</button>
        </>) : (consulted ? <>
          <p className="text-sm text-slate-600">{info.otherName} has sent your prescription. It's in <b>My records</b> — if the doctor asked for the consultation fee, pay it and the prescription opens.</p>
          <button type="button" className="btn-primary w-full justify-center" onClick={() => navigate('/patient/records')}><FileText className="w-4 h-4" /> Get prescription</button>
          <button type="button" className="text-sm text-slate-500 underline" onClick={() => navigate('/patient')}>Done</button>
        </> : <>
          <p className="text-sm text-slate-600">{info.otherName} will send your prescription to Vyasa — we'll let you know. Need to talk again? Join the call.</p>
          <button type="button" className="btn-secondary w-full justify-center" onClick={onAgain}>Join again</button>
          <button type="button" className="text-sm text-slate-500 underline" onClick={() => navigate('/patient')}>Done</button>
        </>)}
      </div>
    </div>
  );
}

function LiveCall({ onMinimize }: { onMinimize: () => void }) {
  const navigate = useNavigate();
  const c = useCall();
  const info = c.info!;
  const video = info.mode === 'video';
  const remoteV = useRef<HTMLVideoElement>(null);
  const localV = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (remoteV.current) remoteV.current.srcObject = c.remote; }, [c.remote]);
  useEffect(() => { if (localV.current) localV.current.srcObject = c.local; }, [c.local]);
  const connected = c.stage === 'connected';
  // The doctor can write (and send) the prescription any time — the call carries on in a small window meanwhile.
  const writeRx = info.role === 'doctor' && info.patientId ? () => navigate(`/app/consult/${info.patientId}`) : null;
  const status = c.stage === 'waiting' ? `Waiting for ${info.otherName} to join…`
    : c.stage === 'connecting' ? 'Connecting…'
    : c.stage === 'left' ? `${info.otherName} left the call. Keep Vyasa open — they can join again.`
    : c.weak ? 'Weak connection — reconnecting…' : mmss(c.secs);

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950 text-white flex flex-col">
      <div className="relative flex-1 overflow-hidden">
        {video && <video ref={remoteV} autoPlay playsInline muted className={cn('absolute inset-0 w-full h-full object-cover', (!connected || !c.remote) && 'opacity-0')} />}
        {(!video || !connected) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            <div className={cn('w-28 h-28 rounded-full bg-teal-500/15 border border-teal-400/30 flex items-center justify-center', !connected && 'animate-pulse')}>
              <User className="w-12 h-12 text-teal-300" />
            </div>
            <div className="text-xl font-bold">{info.otherName}</div>
            <div className="text-sm text-slate-300 max-w-xs tabular-nums">{c.stuck ? "Can't connect on this network yet" : status}</div>
            {/* Stuck on "Connecting…": usually a network that blocks calls (office Wi-Fi, some mobile data). */}
            {c.stuck && (
              <div className="max-w-xs space-y-3">
                <p className="text-xs text-slate-400">Try switching between Wi-Fi and mobile data on either phone, then tap Try again. {info.otherName} doesn't need to do anything else.</p>
                <button type="button" className="btn-secondary !bg-white/10 !text-white !border-white/20" onClick={c.retry}>Try again</button>
              </div>
            )}
            {/* The patient left after talking: the doctor can wait here, or write the prescription meanwhile. */}
            {c.stage === 'left' && writeRx && (
              <button type="button" className="btn-primary" onClick={writeRx}><FileText className="w-4 h-4" /> Write prescription</button>
            )}
          </div>
        )}
        <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/60 to-transparent flex items-center justify-between gap-3">
          <button type="button" onClick={onMinimize} className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1.5 text-sm font-semibold">
            <ChevronDown className="w-4 h-4" /> Minimize
          </button>
          {video && connected && <span className="text-sm font-semibold truncate hidden sm:inline">{info.otherName}</span>}
          {writeRx && c.stage !== 'left' && (
            <button type="button" onClick={writeRx} className="inline-flex items-center gap-1.5 rounded-full bg-teal-600 hover:bg-teal-500 px-3 py-1.5 text-sm font-semibold">
              <FileText className="w-4 h-4" /> Write prescription
            </button>
          )}
          {video && connected ? <span className="text-sm tabular-nums">{c.weak ? 'Reconnecting…' : mmss(c.secs)}</span> : <span />}
        </div>
        {video && (
          <video ref={localV} autoPlay playsInline muted
            className={cn('absolute bottom-3 right-3 w-28 sm:w-44 aspect-[3/4] sm:aspect-video object-cover rounded-xl border border-white/20 shadow-lg -scale-x-100 bg-slate-800', c.camOff && 'opacity-30')} />
        )}
      </div>
      <div className="flex items-center justify-center gap-4 py-5 bg-slate-900/90" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        <button type="button" onClick={c.toggleMute} aria-label={c.muted ? 'Unmute' : 'Mute'}
          className={cn('w-14 h-14 rounded-full flex items-center justify-center', c.muted ? 'bg-white text-slate-900' : 'bg-white/15 text-white')}>
          {c.muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>
        {video && (
          <button type="button" onClick={c.toggleCam} aria-label={c.camOff ? 'Turn camera on' : 'Turn camera off'}
            className={cn('w-14 h-14 rounded-full flex items-center justify-center', c.camOff ? 'bg-white text-slate-900' : 'bg-white/15 text-white')}>
            {c.camOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
          </button>
        )}
        {video && c.canPopOut && (
          <button type="button" onClick={() => void c.popOut()} disabled={!c.remote} aria-label="Pop out over other apps" title="Pop out over other apps"
            className="w-14 h-14 rounded-full flex items-center justify-center bg-white/15 text-white disabled:opacity-40">
            <PictureInPicture2 className="w-6 h-6" />
          </button>
        )}
        <button type="button" onClick={c.hangUp} aria-label="End call" className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-500 flex items-center justify-center">
          <PhoneOff className="w-7 h-7" />
        </button>
      </div>
    </div>
  );
}
