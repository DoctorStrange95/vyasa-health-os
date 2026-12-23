import { JoinLink } from '@/components/JoinLink';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Loader2, MapPin, Phone, Stethoscope, Video, X } from 'lucide-react';
import { api } from '@/lib/api';
import { time12 } from '@/lib/portal';
import { onRealtime } from '@/lib/socket';
import { JitsiHostHint } from '@/components/JitsiHostHint';
import { cn } from '@/lib/utils';
import { startRinging, stopRinging } from '@/lib/ringer';

interface NearbyRequest {
  id: number; mode?: 'clinic' | 'phone' | 'video'; age: number | null; sex: string; specialty: string; complaint: string; date: string; window: string; windowLabel: string;
  distanceKm: number | null; area: string; clinicId: string | null; clinicName: string; expiresAt: string; createdAt: string;
  /** The front desk's view: the clinic's doctors it went to (the desk accepts for one of them). */
  doctors?: { id: number; name: string }[];
}
interface Accepted { patientName: string; patientPhone: string; date: string; time: string; mode?: 'clinic' | 'phone' | 'video'; meetingLink?: string | null; callLink?: string | null }

const SEX = (s: string) => (s === 'F' ? 'Female' : s === 'M' ? 'Male' : s ? 'Other' : '');
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const LATER_KEY = 'vyasa_care_later';

/** A sensible time to offer: the part of the day asked for, or the next half hour if that is already past today. */
function suggestTime(r: NearbyRequest): string {
  if (r.window === 'now') {
    // "Now": the next 5 minutes, India time.
    const t = new Date(Date.now() + 5.5 * 3_600_000 + 10 * 60_000);
    const m = Math.ceil(t.getUTCMinutes() / 5) * 5;
    const h = t.getUTCHours() + Math.floor(m / 60);
    if (h >= 24 || t.getUTCDate() !== new Date(Date.now() + 5.5 * 3_600_000).getUTCDate()) return '23:55'; // stay on today
    return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  const base = ({ morning: '10:00', afternoon: '14:00', evening: '18:00', any: '18:00' } as Record<string, string>)[r.window] ?? '18:00';
  const now = new Date(Date.now() + 5.5 * 3_600_000);
  if (r.date !== now.toISOString().slice(0, 10)) return base;
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes() + 30;
  const next = Math.ceil(mins / 30) * 30;
  const [bh, bm] = base.split(':').map(Number);
  if (next <= bh * 60 + bm) return base;
  return `${String(Math.min(23, Math.floor(next / 60))).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

const minutesLeft = (iso: string) => Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60_000));

/** Two short tones — like a ride request — so a doctor notices it. */
const readLater = (): number[] => { try { return JSON.parse(sessionStorage.getItem(LATER_KEY) ?? '[]'); } catch { return []; } };

/**
 * A patient nearby asks for a doctor → it pops up on the doctor's screen
 * wherever they are in the app, and they can accept in two taps. The first
 * doctor to accept gets the visit; it closes on everyone else's screen.
 */
export function IncomingCareRequest() {
  const [list, setList] = useState<NearbyRequest[]>([]);
  const [clinics, setClinics] = useState<{ id: string; name: string }[]>([]);
  const [desk, setDesk] = useState(false);
  const [tick, setTick] = useState(0);
  const [later, setLater] = useState<number[]>(readLater);
  const [result, setResult] = useState<{ ok: true; data: Accepted } | { ok: false; msg: string } | null>(null);
  const known = useRef<Set<number> | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<{ requests: NearbyRequest[]; clinics: { id: string; name: string }[]; desk?: boolean }>('/care-requests')
      .then(r => {
        if (!alive) return;
        // Sound only for requests that arrived after the app was opened.
        // Ring (Zomato-style) only for requests that arrived after the app was opened.
        if (known.current && r.requests.some(x => !known.current!.has(x.id))) startRinging('care', 'A patient needs a doctor');
        known.current = new Set(r.requests.map(x => x.id));
        setList(r.requests); setClinics(r.clinics); setDesk(!!r.desk);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [tick]);

  useEffect(() => {
    const poll = setInterval(() => { if (document.visibilityState === 'visible') setTick(n => n + 1); }, 20_000);
    const offNew = onRealtime('care_request', () => setTick(n => n + 1));
    const offClosed = onRealtime<{ id: number }>('care_request_closed', d => setList(xs => xs.filter(x => x.id !== d?.id)));
    return () => { clearInterval(poll); offNew(); offClosed(); };
  }, []);

  const current = list.find(r => !later.includes(r.id));
  // Stop ringing once nothing is waiting for an answer (accepted, declined, later, or taken by another doctor).
  const waiting = !!current && !result;
  useEffect(() => { if (!waiting) stopRinging('care'); }, [waiting]);
  useEffect(() => () => stopRinging('care'), []);
  if (!current && !result) return null;

  function remindLater(id: number) {
    const next = [...later, id];
    setLater(next);
    try { sessionStorage.setItem(LATER_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="New patient request">
      {result ? (
        <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-5 space-y-3 text-center">
          {result.ok ? <>
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h2 className="text-lg font-extrabold text-slate-900">{result.data.patientName} is booked{desk ? '' : ' with you'}</h2>
            <p className="text-sm text-slate-600">
              {result.data.mode === 'phone' ? 'Phone consultation' : result.data.mode === 'video' ? 'Video consultation' : 'Clinic visit'} · {dayLabel(result.data.date)} at {time12(result.data.time)}.
              {' '}It's in Today's OPD on that day{result.data.mode === 'video' ? ' and the patient has the video link' : result.data.mode === 'phone' ? (desk ? ' — the doctor calls the patient at that time' : ' — call the patient at that time, in Vyasa (your number stays private) or by phone') : " and the patient has been emailed the clinic's address"}.{desk ? ' The doctor has been told.' : ''}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {result.data.mode === 'video' && result.data.meetingLink && <JoinLink href={result.data.meetingLink} className="btn-primary inline-flex"><Video className="w-4 h-4" /> Join video call</JoinLink>}
              <JitsiHostHint link={result.data.meetingLink} className="w-full" />
              {result.data.mode === 'phone' && result.data.callLink && !desk && <JoinLink href={result.data.callLink} className="btn-primary inline-flex"><Phone className="w-4 h-4" /> Call in Vyasa</JoinLink>}
              {result.data.patientPhone && <a href={`tel:${result.data.patientPhone}`} className={result.data.mode === 'phone' && !result.data.callLink ? 'btn-primary inline-flex' : 'btn-secondary inline-flex'}><Phone className="w-4 h-4" /> {result.data.mode === 'phone' ? (result.data.callLink ? 'Phone call' : 'Call patient') : result.data.patientPhone}</a>}
            </div>
          </> : <>
            <X className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-700">{result.msg}</p>
          </>}
          <div className="flex gap-2 justify-center">
            {result.ok && !desk && <Link to="/app/bookings" onClick={() => setResult(null)} className="btn-secondary">Open bookings</Link>}
            <button type="button" className="btn-primary" onClick={() => setResult(null)}>Done</button>
          </div>
        </div>
      ) : current && (
        <RequestCard key={current.id} r={current} clinics={clinics} desk={desk} more={list.filter(r => !later.includes(r.id)).length - 1}
          onLater={() => remindLater(current.id)}
          // The desk can't say no for a doctor: "Not now" only hides it here.
          onDecline={() => { if (desk) { remindLater(current.id); return; } setList(xs => xs.filter(x => x.id !== current.id)); void api.post(`/care-requests/${current.id}/decline`, {}).catch(() => {}); }}
          onResult={res => { setList(xs => xs.filter(x => x.id !== current.id)); setResult(res); }} />
      )}
    </div>
  );
}

function RequestCard({ r, clinics, desk, more, onLater, onDecline, onResult }: {
  r: NearbyRequest; clinics: { id: string; name: string }[]; desk: boolean; more: number;
  onLater: () => void; onDecline: () => void; onResult: (r: { ok: true; data: Accepted } | { ok: false; msg: string }) => void;
}) {
  const [clinicId, setClinicId] = useState(r.clinicId && clinics.some(c => c.id === r.clinicId) ? r.clinicId : clinics[0]?.id ?? '');
  const [time, setTime] = useState(() => suggestTime(r));
  const [doctorId, setDoctorId] = useState<number>(r.doctors?.[0]?.id ?? 0);
  const [left] = useState(() => minutesLeft(r.expiresAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    if (!clinicId) { setError('Choose the clinic'); return; }
    setBusy(true); setError('');
    try {
      onResult({ ok: true, data: await api.post<Accepted>(`/care-requests/${r.id}/accept`, desk ? { doctorId, time } : { clinicId, time }) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not accept';
      if (/already accepted|withdrawn|not sent/i.test(msg)) onResult({ ok: false, msg }); else setError(msg);
    } finally { setBusy(false); }
  }

  const remote = r.mode === 'phone' || r.mode === 'video';
  const where = r.distanceKm != null ? `about ${r.distanceKm < 1 ? '<1' : Math.round(r.distanceKm)} km from ${r.clinicName}` : `in ${r.area || 'your area'}`;
  return (
    <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden">
      <div className="bg-gradient-to-br from-teal-600 to-teal-700 text-white px-5 py-4 flex items-center gap-3">
        <span className="relative flex h-11 w-11 flex-none">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white/40" />
          <span className="relative inline-flex rounded-full h-11 w-11 bg-white/20 items-center justify-center"><Stethoscope className="w-5 h-5" /></span>
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-extrabold text-lg leading-tight">{r.mode === 'phone' ? 'Phone consult request' : r.mode === 'video' ? 'Video consult request' : 'New patient near you'}</div>
          <div className="text-xs text-teal-100">{desk ? 'Give them a time with your doctor' : 'First doctor to accept gets the appointment'}{more > 0 ? ` · ${more} more waiting` : ''}</div>
        </div>
        <button type="button" onClick={onLater} aria-label="Later" className="p-1.5 rounded-lg hover:bg-white/10"><X className="w-5 h-5" /></button>
      </div>
      <div className="p-5 space-y-3">
        <div>
          <div className="text-lg font-bold text-slate-900">{r.complaint}</div>
          <div className="text-sm text-slate-600">{[r.age != null ? `${r.age} yrs` : '', SEX(r.sex), r.specialty].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> Wants</div><b>{r.window === 'now' ? 'Now' : dayLabel(r.date)}</b>{r.window === 'now' ? ' (within 30 min)' : `, ${r.windowLabel.toLowerCase()}`}</div>
          <div className="rounded-xl bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500 flex items-center gap-1">{r.mode === 'phone' ? <Phone className="w-3 h-3" /> : r.mode === 'video' ? <Video className="w-3 h-3" /> : <MapPin className="w-3 h-3" />} How</div>{r.mode === 'phone' ? 'Phone call — you call the patient' : r.mode === 'video' ? 'Video call — link sent to the patient' : where}</div>
        </div>
        <div className={cn('grid gap-2', clinics.length > 1 && !remote && !desk ? 'grid-cols-2' : desk && (r.doctors?.length ?? 0) > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
          {desk && (r.doctors?.length ?? 0) > 1 && (
            <div>
              <label className="label">Doctor</label>
              <select className="input" value={doctorId} onChange={e => setDoctorId(Number(e.target.value))}>
                {r.doctors!.map(d => <option key={d.id} value={d.id}>Dr. {d.name.replace(/^\s*dr\.?\s*/i, '')}</option>)}
              </select>
            </div>
          )}
          {desk && r.doctors?.length === 1 && (
            <p className="text-sm text-slate-700">For <b>Dr. {r.doctors[0].name.replace(/^\s*dr\.?\s*/i, '')}</b></p>
          )}
          {clinics.length > 1 && !remote && !desk && (
            <div>
              <label className="label">Clinic</label>
              <select className="input" value={clinicId} onChange={e => setClinicId(e.target.value)}>
                {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">{desk ? 'Time' : 'Your time'} on {dayLabel(r.date)}</label>
            <input className="input" type="time" value={time} onChange={e => setTime(e.target.value)} />
          </div>
        </div>
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1 justify-center" onClick={onDecline}>Not now</button>
          <button type="button" className="btn-primary flex-[2] justify-center text-base" disabled={busy} onClick={accept}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Accept
          </button>
        </div>
        <p className="text-[11px] text-slate-400 text-center">Closes in about {left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} min`} · name and phone are shown once you accept</p>
      </div>
    </div>
  );
}
