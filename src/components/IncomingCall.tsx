import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mic, PhoneOff, Video } from 'lucide-react';
import { onRealtime } from '@/lib/socket';
import { startRinging, stopRinging } from '@/lib/ringer';
import { useAuthStore } from '@/store/useAuthStore';
import { inCallHere, type CallSignal } from '@/lib/calls';

/**
 * Anywhere in Vyasa: the other side has joined a phone / video consult — ring,
 * and offer to join (the doctor calling the patient, or the patient waiting for
 * the doctor). Not shown on the call page itself.
 */
export function IncomingCall() {
  const user = useAuthStore(s => s.user);
  const navigate = useNavigate();
  const here = useLocation();
  const [call, setCall] = useState<CallSignal | null>(null);
  const [snoozed] = useState(() => new Map<string, number>());

  useEffect(() => {
    if (!user) return;
    return onRealtime<CallSignal>('call_signal', s => {
      if (s.type === 'bye') {
        setCall(c => { if (c?.room === s.room) { stopRinging(`call:${s.room}`); return null; } return c; });
        return;
      }
      if (s.type !== 'hello') return;
      if (window.location.pathname === `/call/${s.room}` || inCallHere(s.room)) return;
      if ((snoozed.get(s.room) ?? 0) > Date.now()) return;
      setCall(c => {
        if (c?.room !== s.room) startRinging(`call:${s.room}`, s.from === 'doctor' ? 'Doctor calling' : 'Patient waiting', 40);
        return s;
      });
    });
  }, [user, snoozed]);

  // Gone quiet (no new hello for a while): stop ringing.
  useEffect(() => {
    if (!call) return;
    const t = setTimeout(() => { stopRinging(`call:${call.room}`); setCall(null); }, 45_000);
    return () => clearTimeout(t);
  }, [call]);

  // On the call page already.
  useEffect(() => { if (call && here.pathname === `/call/${call.room}`) { stopRinging(`call:${call.room}`); setCall(null); } }, [here.pathname, call]);

  if (!call) return null;
  const video = call.mode === 'video';
  const fromDoctor = call.from === 'doctor';
  const join = () => { stopRinging(`call:${call.room}`); setCall(null); navigate(`/call/${call.room}`); };
  const later = () => { stopRinging(`call:${call.room}`); snoozed.set(call.room, Date.now() + 2 * 60_000); setCall(null); };
  return (
    <div className="fixed inset-x-0 top-0 z-[90] p-3 flex justify-center pointer-events-none" role="alertdialog" aria-label="Incoming call">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-slate-900 text-white shadow-2xl p-4 flex items-center gap-3">
        <div className="w-11 h-11 rounded-full bg-teal-500/20 flex items-center justify-center shrink-0 animate-pulse">
          {video ? <Video className="w-5 h-5 text-teal-300" /> : <Mic className="w-5 h-5 text-teal-300" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-bold truncate">{call.name}</div>
          <div className="text-xs text-slate-300">{fromDoctor ? `is calling you · ${video ? 'video' : 'voice'} call` : `is waiting in the ${video ? 'video' : 'voice'} call`}</div>
        </div>
        <button type="button" onClick={later} aria-label="Not now" className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0"><PhoneOff className="w-4 h-4" /></button>
        <button type="button" onClick={join} className="btn-primary btn-sm shrink-0">{fromDoctor ? 'Answer' : 'Join'}</button>
      </div>
    </div>
  );
}
