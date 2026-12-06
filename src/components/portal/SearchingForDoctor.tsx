import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, MapPin, Navigation, Phone, Stethoscope, XCircle } from 'lucide-react';
import { careApi, time12, type CareRequest } from '@/lib/portal';

const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const HINTS = [
  'Your request has reached doctors near you',
  'Most doctors reply within a few minutes',
  'You will get an email as soon as a doctor accepts',
  'Keep this screen open, or come back to it from your home page',
];

/**
 * After a patient asks nearby doctors: a live "searching" screen (like waiting
 * for a ride) until a doctor accepts, then that doctor's card with the clinic,
 * time, call and directions.
 */
export function SearchingForDoctor({ initial }: { initial: CareRequest }) {
  const [req, setReq] = useState(initial);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = req.status === 'open';

  // Check every 4 s while searching.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const started = new Date(initial.createdAt).getTime();
    const t = setInterval(() => {
      setSecs(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    }, 1000);
    const p = setInterval(() => {
      careApi.mine().then(list => { const r = list.find(x => x.id === initial.id); if (alive && r) setReq(r); }).catch(() => {});
    }, 4000);
    return () => { alive = false; clearInterval(t); clearInterval(p); };
  }, [open, initial.id, initial.createdAt]);

  async function cancel() {
    if (!window.confirm('Stop searching and withdraw this request?')) return;
    setBusy(true); setError('');
    try { await careApi.cancel(req.id); setReq(r => ({ ...r, status: 'cancelled' })); }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Could not withdraw');
      careApi.mine().then(list => { const r = list.find(x => x.id === req.id); if (r) setReq(r); }).catch(() => {});
    } finally { setBusy(false); }
  }

  if (req.status === 'accepted' && req.accepted) {
    const a = req.accepted;
    const maps = a.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}` : `https://www.google.com/maps/search/${encodeURIComponent(`${a.clinicName} ${a.clinicAddress}`)}`;
    return (
      <div className="card overflow-hidden">
        <div className="bg-emerald-600 text-white px-5 py-4 flex items-center gap-2"><CheckCircle2 className="w-6 h-6" /><span className="font-extrabold text-lg">A doctor accepted</span></div>
        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            {a.photoUrl
              ? <img src={a.photoUrl} alt="" className="w-16 h-16 rounded-full object-cover flex-none" />
              : <div className="w-16 h-16 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Stethoscope className="w-7 h-7" /></div>}
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 text-lg">{a.doctorName}</div>
              <div className="text-sm text-slate-600">{[a.specialty, a.degrees].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-1">
            <div><b>{dayLabel(req.date)}</b> at <b>{time12(a.time)}</b> · for {req.patientName}</div>
            <div className="text-slate-600 flex items-start gap-1"><MapPin className="w-4 h-4 flex-none mt-0.5" />{a.clinicName}{a.clinicAddress ? `, ${a.clinicAddress}` : ''}</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {a.clinicPhone ? <a href={`tel:${a.clinicPhone}`} className="btn-secondary justify-center"><Phone className="w-4 h-4" /> Call clinic</a> : <span />}
            <a href={maps} target="_blank" rel="noreferrer" className="btn-primary justify-center"><Navigation className="w-4 h-4" /> Directions</a>
          </div>
          <p className="text-xs text-slate-500 text-center">It's in My appointments too. The prescription will appear in My records after the visit.</p>
          <Link to="/patient" className="btn-secondary w-full justify-center">Done</Link>
        </div>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="card p-6 text-center space-y-3">
        <XCircle className="w-12 h-12 text-slate-400 mx-auto" />
        <h2 className="text-lg font-extrabold text-slate-900">{req.status === 'cancelled' ? 'Request withdrawn' : 'No doctor accepted in time'}</h2>
        {req.status === 'expired' && <p className="text-sm text-slate-600">Try a larger distance or another time — or choose a doctor yourself.</p>}
        <div className="flex gap-2 justify-center">
          <Link to="/patient/ask" className="btn-primary">Ask again</Link>
          <Link to="/patient/book" className="btn-secondary">Choose a doctor</Link>
        </div>
      </div>
    );
  }

  const mm = Math.floor(secs / 60), ss = String(secs % 60).padStart(2, '0');
  return (
    <div className="card p-6 text-center space-y-5">
      <div className="relative mx-auto h-44 w-44 flex items-center justify-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-teal-400/20 animate-ping" style={{ animationDuration: '2.4s' }} />
        <span className="absolute inset-6 rounded-full bg-teal-400/25 animate-ping" style={{ animationDuration: '2.4s', animationDelay: '0.8s' }} />
        <span className="absolute inset-12 rounded-full bg-teal-400/30 animate-ping" style={{ animationDuration: '2.4s', animationDelay: '1.6s' }} />
        <span className="relative h-20 w-20 rounded-full bg-teal-600 text-white flex items-center justify-center shadow-lg"><Stethoscope className="w-9 h-9" /></span>
      </div>
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Finding a doctor near you…</h1>
        <p className="text-sm text-slate-600 mt-1">
          Sent to <b>{req.sentTo}</b> {req.specialty || ''} doctor{req.sentTo === 1 ? '' : 's'} · {dayLabel(req.date)}
        </p>
        <p className="text-xs text-slate-400 mt-1 tabular-nums">Searching for {mm}:{ss}</p>
      </div>
      <p className="text-sm text-teal-800 bg-teal-50 rounded-xl px-3 py-2 min-h-[2.5rem]">{HINTS[Math.floor(secs / 6) % HINTS.length]}</p>
      <div className="text-left rounded-xl border border-slate-200 p-3 text-sm">
        <div className="text-xs text-slate-500">Your request</div>
        <div className="font-semibold text-slate-900">{req.complaint}</div>
        <div className="text-xs text-slate-500">for {req.patientName}</div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="button" className="btn-secondary w-full justify-center text-red-600" disabled={busy} onClick={cancel}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} Cancel request
      </button>
    </div>
  );
}
