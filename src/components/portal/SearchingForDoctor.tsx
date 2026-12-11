import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, MapPin, Navigation, Phone, Stethoscope, Video, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { bareDoctorName, careApi, time12, type CareRequest } from '@/lib/portal';

const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * After a patient asks nearby doctors: a live "searching" screen (like waiting
 * for a ride) until a doctor accepts, then that doctor's card with the clinic,
 * time, call and directions.
 */
const WIDEN_EVERY = 120_000;

/**
 * `onAskAgain`: back to the request form (details kept). A plain link to
 * /patient/ask did nothing here — it's the page the patient is already on.
 */
export function SearchingForDoctor({ initial, onAskAgain }: { initial: CareRequest; onAskAgain?: () => void }) {
  const [req, setReq] = useState(initial);
  const [secs, setSecs] = useState(0);
  const [nextIn, setNextIn] = useState(WIDEN_EVERY / 1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [widening, setWidening] = useState(false);
  const [maxed, setMaxed] = useState(false);
  const [widenNote, setWidenNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  // Few doctors nearby: also ask video doctors (a linked request).
  const [pair, setPair] = useState<CareRequest | null>(null);
  const [pairConsent, setPairConsent] = useState(false);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairError, setPairError] = useState('');
  const open = req.status === 'open';
  // Asked one doctor by name: no automatic widening — the patient chooses to ask others.
  const [direct, setDirect] = useState(!!initial.directDoctor);
  const drName = initial.directDoctor ? `Dr. ${bareDoctorName(initial.directDoctor)}` : '';
  // Latest values for the timers below.
  // closed: the patient pressed Cancel — late replies from a check already on the way must not undo it.
  const live = useRef({ req: initial, next: 0, maxed: false, busy: false, declineWidenAt: -1, closed: false, direct: !!initial.directDoctor });
  useEffect(() => { live.current.req = req; }, [req]);

  const refresh = useCallback(() => {
    careApi.mine().then(list => {
      const r = list.find(x => x.id === initial.id);
      if (r && !(live.current.closed && r.status === 'open')) setReq(r);
    }).catch(() => {});
  }, [initial.id]);

  const widen = useCallback(async () => {
    const st = live.current;
    if (st.busy || st.maxed || st.closed) return;
    st.busy = true; setWidening(true);
    try {
      const w = await careApi.widen(initial.id);
      st.maxed = w.maxed; setMaxed(w.maxed);
      setWidenNote(w.added > 0
        ? `Searched wider${w.wide ? ' (all of India)' : live.current.req.byDistance ? ` (up to ${w.radiusKm} km)` : ''} — sent to ${w.added} more doctor${w.added === 1 ? '' : 's'}`
        : `No more doctors found${w.wide ? ' yet' : live.current.req.byDistance ? ` within ${w.radiusKm} km` : ' in your area yet'}`);
      refresh();
    } catch { /* try again next round */ }
    finally { st.busy = false; st.next = Date.now() + WIDEN_EVERY; setWidening(false); }
  }, [initial.id, refresh]);

  // Every second: the clock, and widening when it's time (or when every doctor said "not now").
  // Every 4 s: the latest replies.
  useEffect(() => {
    if (!open) return;
    const started = new Date(initial.createdAt).getTime();
    live.current.next = Math.max(Date.now(), started) + WIDEN_EVERY;
    const t = setInterval(() => {
      const st = live.current, r = st.req;
      setSecs(Math.max(0, Math.floor((Date.now() - started) / 1000)));
      setNextIn(Math.max(0, Math.round((st.next - Date.now()) / 1000)));
      const allSaidNo = r.sentTo > 0 && (r.declinedBy ?? 0) >= r.sentTo && st.declineWidenAt !== r.sentTo;
      if (!st.direct && !st.maxed && !st.busy && (Date.now() >= st.next || allSaidNo)) {
        if (allSaidNo) st.declineWidenAt = r.sentTo;
        void widen();
      }
    }, 1000);
    const p = setInterval(refresh, 4000);
    return () => { clearInterval(t); clearInterval(p); };
  }, [open, initial.createdAt, refresh, widen]);

  async function alsoRemote(mode: 'phone' | 'video') {
    if (!pairConsent) { setPairError('Tick the box to agree to a phone / video consultation'); return; }
    setPairBusy(true); setPairError('');
    try { const p = await careApi.alsoRemote(req.id, mode); setPair(p); setReq(r => ({ ...r, pairId: p.id })); }
    catch (e) { setPairError(e instanceof Error ? e.message : 'Could not ask other doctors'); }
    finally { setPairBusy(false); }
  }

  // Two taps (Cancel request → Yes, cancel) instead of a browser pop-up, which
  // some phone browsers block silently.
  // "Ask other doctors too": from now on it searches like any request.
  function askOthers() {
    live.current.direct = false; setDirect(false);
    void widen();
  }

  async function cancel() {
    setBusy(true); setError('');
    live.current.closed = true;
    try { await careApi.cancel(req.id); setReq(r => ({ ...r, status: 'cancelled' })); }
    catch (e) {
      live.current.closed = false;
      setError(e instanceof Error ? e.message : 'Could not withdraw');
      // Most likely a doctor accepted a moment ago — show that.
      careApi.mine().then(list => { const r = list.find(x => x.id === req.id); if (r) setReq(r); }).catch(() => {});
    } finally { setBusy(false); setConfirming(false); }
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
            <div><b>{req.window === 'now' ? 'Today' : dayLabel(req.date)}</b> at <b>{time12(a.time)}</b> · for {req.patientName}</div>
            {req.mode === 'phone' && <div className="text-slate-700 flex items-start gap-1"><Phone className="w-4 h-4 flex-none mt-0.5" />The doctor will call you on your registered mobile number. Keep your phone with you.</div>}
            {req.mode === 'video' && <div className="text-slate-700 flex items-start gap-1"><Video className="w-4 h-4 flex-none mt-0.5" />Video call — open the link at the time above. No app needed.</div>}
            {(req.mode ?? 'clinic') === 'clinic' && <div className="text-slate-600 flex items-start gap-1"><MapPin className="w-4 h-4 flex-none mt-0.5" />{a.clinicName}{a.clinicAddress ? `, ${a.clinicAddress}` : ''}</div>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {req.mode === 'video' ? (
              <>
                <a href={req.meetingLink || '#'} target="_blank" rel="noreferrer" className="btn-primary justify-center col-span-2"><Video className="w-4 h-4" /> Join video call</a>
                <p className="col-span-2 text-[11px] text-slate-500 text-center">If it says the meeting hasn't started, keep that page open — it starts as soon as the doctor joins.</p>
              </>
            ) : req.mode === 'phone' ? (
              a.clinicPhone ? <a href={`tel:${a.clinicPhone}`} className="btn-secondary justify-center col-span-2"><Phone className="w-4 h-4" /> Call the clinic if you miss the call</a> : null
            ) : <>
              {a.clinicPhone ? <a href={`tel:${a.clinicPhone}`} className="btn-secondary justify-center"><Phone className="w-4 h-4" /> Call clinic</a> : <span />}
              <a href={maps} target="_blank" rel="noreferrer" className="btn-primary justify-center"><Navigation className="w-4 h-4" /> Directions</a>
            </>}
          </div>
          <p className="text-xs text-slate-500 text-center">It's in My appointments too. The prescription will appear in My records after the visit.</p>
          <Link to="/patient" className="btn-secondary w-full justify-center">Done</Link>
        </div>
      </div>
    );
  }

  if (!open && req.pairAccepted && req.pairId) {
    return (
      <div className="card p-6 text-center space-y-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
        <h2 className="text-lg font-extrabold text-slate-900">{req.mode === 'phone' || req.mode === 'video' ? 'A doctor near you accepted' : 'A doctor accepted your phone / video request'}</h2>
        <p className="text-sm text-slate-600">So this request was closed — you only need one doctor.</p>
        <Link to={`/patient/ask?watch=${req.pairId}`} className="btn-primary inline-flex">See the doctor and time</Link>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="card p-6 text-center space-y-3">
        <XCircle className="w-12 h-12 text-slate-400 mx-auto" />
        <h2 className="text-lg font-extrabold text-slate-900">{req.status === 'cancelled' ? 'Request withdrawn' : 'No doctor accepted in time'}</h2>
        {req.status === 'expired' && <p className="text-sm text-slate-600">Try a larger distance or another time — or choose a doctor yourself.</p>}
        <div className="flex flex-wrap gap-2 justify-center">
          {onAskAgain
            ? <button type="button" onClick={onAskAgain} className="btn-primary">Ask again</button>
            : <Link to="/patient/ask" className="btn-primary">Ask again</Link>}
          <Link to="/patient/book" className="btn-secondary">Choose a doctor</Link>
        </div>
        <Link to="/patient" className="inline-block text-sm font-semibold text-slate-600 hover:text-slate-900">Back to home</Link>
      </div>
    );
  }

  const mm = Math.floor(secs / 60), ss = String(secs % 60).padStart(2, '0');
  const seen = req.seenBy ?? 0, declined = req.declinedBy ?? 0;
  const remote = req.mode === 'phone' || req.mode === 'video';
  const reach = remote ? `who take ${req.mode === 'phone' ? 'phone' : 'video'} consults` : req.byDistance && req.radiusKm ? `within ${req.radiusKm} km` : req.area ? `in ${req.area}` : 'near you';
  const directSaidNo = direct && declined > 0;
  // Clinic visit with few doctors on Vyasa nearby: offer video doctors as well.
  const few = !remote && !direct && req.sentTo < 3;
  const pairId = pair?.id ?? req.pairId ?? null;
  return (
    <div className="card p-6 text-center space-y-5">
      <div className="relative mx-auto h-44 w-44 flex items-center justify-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-teal-400/20 animate-ping" style={{ animationDuration: '2.4s' }} />
        <span className="absolute inset-6 rounded-full bg-teal-400/25 animate-ping" style={{ animationDuration: '2.4s', animationDelay: '0.8s' }} />
        <span className="absolute inset-12 rounded-full bg-teal-400/30 animate-ping" style={{ animationDuration: '2.4s', animationDelay: '1.6s' }} />
        <span className="relative h-20 w-20 rounded-full bg-teal-600 text-white flex items-center justify-center shadow-lg"><Stethoscope className="w-9 h-9" /></span>
      </div>
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">
          {direct ? `Waiting for ${drName} to accept…` : remote ? `Finding a doctor for a ${req.mode === 'phone' ? 'phone' : 'video'} call…` : 'Finding a doctor near you…'}
        </h1>
        <p className="text-xs text-slate-400 mt-1 tabular-nums">Searching for {mm}:{ss} · for {dayLabel(req.date)}</p>
      </div>
      <ul className="text-left text-sm space-y-1.5 rounded-xl bg-slate-50 p-3">
        {direct
          ? <li className="flex gap-2"><span className="text-teal-600">●</span><span>Sent to <b>{drName}</b> for a {req.mode === 'phone' ? 'phone' : 'video'} call</span></li>
          : <li className="flex gap-2"><span className="text-teal-600">●</span><span>Sent to <b>{req.sentTo}</b> {req.specialty || ''} doctor{req.sentTo === 1 ? '' : 's'} {reach}</span></li>}
        <li className="flex gap-2"><span className={seen ? 'text-teal-600' : 'text-slate-300'}>●</span><span>{seen ? <><b>{seen}</b> {seen === 1 ? 'has' : 'have'} seen your request</> : (direct ? 'Not seen yet — the doctor gets a pop-up and an email' : 'Not seen yet — doctors get a pop-up and an email')}</span></li>
        {declined > 0 && <li className="flex gap-2"><span className="text-amber-500">●</span><span>{direct ? `${drName} can't take it right now` : `${declined} said not now`}</span></li>}
        {widenNote && <li className="flex gap-2"><span className="text-teal-600">●</span><span>{widenNote}</span></li>}
        {!direct && <li className="flex gap-2 text-slate-500"><span className="text-slate-300">●</span>
          <span>{widening ? 'Searching wider…' : maxed ? 'Searched as far as we can — waiting for replies' : `Searching wider in ${Math.floor(nextIn / 60)}:${String(nextIn % 60).padStart(2, '0')}`}</span></li>}
      </ul>
      {pairId ? (
        <div className="text-left rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-sm flex items-center gap-3">
          <Video className="w-5 h-5 text-teal-700 flex-none" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-slate-900">Also asking {pair?.mode === 'phone' ? 'phone' : pair ? 'video' : 'phone / video'} doctors{pair ? ` · sent to ${pair.sentTo}` : ''}</div>
            <div className="text-xs text-slate-600">Whoever accepts first — nearby or online — gets it; the other request closes by itself.</div>
          </div>
          <Link to={`/patient/ask?watch=${pairId}`} className="text-xs font-semibold text-teal-700 whitespace-nowrap">Live status</Link>
        </div>
      ) : few && (
        <div className="text-left rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm space-y-2">
          <div className="font-semibold text-amber-900">
            Only {req.sentTo} doctor{req.sentTo === 1 ? '' : 's'} near you {req.sentTo === 1 ? 'is' : 'are'} on Vyasa so far.
          </div>
          <p className="text-xs text-amber-900">Ask doctors across India by phone or video too — whoever accepts first, nearby or online, gets it, and the other request closes by itself.</p>
          <label className="flex gap-2 items-start text-xs text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={pairConsent} onChange={e => { setPairConsent(e.target.checked); setPairError(''); }} />
            <span>I agree to consult by phone or video if such a doctor accepts. The doctor may ask me to visit in person if needed.</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary justify-center" disabled={pairBusy} onClick={() => { void alsoRemote('phone'); }}>
              {pairBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Phone className="w-4 h-4" />} Phone call
            </button>
            <button type="button" className="btn-primary justify-center" disabled={pairBusy} onClick={() => { void alsoRemote('video'); }}>
              {pairBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />} Video call
            </button>
          </div>
          {pairError && <p className="text-xs text-red-600">{pairError}</p>}
        </div>
      )}
      <div className="text-left rounded-xl border border-slate-200 p-3 text-sm">
        <div className="text-xs text-slate-500">Your request</div>
        <div className="font-semibold text-slate-900">{req.complaint}</div>
        <div className="text-xs text-slate-500">for {req.patientName}</div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {direct ? (
        <div className="space-y-1">
          <button type="button" className={cn('w-full justify-center', directSaidNo ? 'btn-primary' : 'btn-secondary')} disabled={widening} onClick={askOthers}>
            {widening && <Loader2 className="w-4 h-4 animate-spin" />} Ask other doctors too
          </button>
          <p className="text-[11px] text-slate-500">{directSaidNo ? 'Other doctors who take these consults get your request; the first to accept calls you.' : `Whoever accepts first takes the consult — ${drName} can still accept.`}</p>
        </div>
      ) : !maxed && (
        <button type="button" className="btn-secondary w-full justify-center" disabled={widening} onClick={() => { void widen(); }}>
          {widening && <Loader2 className="w-4 h-4 animate-spin" />} Search wider now
        </button>
      )}
      {maxed && <Link to="/patient/book" className="btn-secondary w-full justify-center">Choose a doctor yourself</Link>}
      {confirming ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2">
          <p className="text-sm font-semibold text-red-800">Stop searching and withdraw this request{pairId ? ' — and the linked phone / video one' : ''}?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary justify-center" disabled={busy} onClick={() => setConfirming(false)}>Keep searching</button>
            <button type="button" className="btn-primary justify-center !bg-red-600 hover:!bg-red-700 !border-red-600" disabled={busy} onClick={() => { void cancel(); }}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Yes, cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-secondary w-full justify-center !text-red-600 !border-red-200" onClick={() => setConfirming(true)}>
          Cancel request
        </button>
      )}
      <Link to="/patient" className="block text-sm font-semibold text-slate-500 hover:text-slate-800">Go home — keep searching in the background</Link>
    </div>
  );
}

/** Shown the moment the patient presses Send, while the request reaches the server. */
export function SendingRequest() {
  return (
    <div className="card p-6 text-center space-y-5" role="status" aria-live="polite">
      <div className="relative mx-auto h-44 w-44 flex items-center justify-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full bg-teal-400/20 animate-ping" style={{ animationDuration: '2.4s' }} />
        <span className="absolute inset-6 rounded-full bg-teal-400/25 animate-ping" style={{ animationDuration: '2.4s', animationDelay: '0.8s' }} />
        <span className="relative h-20 w-20 rounded-full bg-teal-600 text-white flex items-center justify-center shadow-lg"><Stethoscope className="w-9 h-9" /></span>
      </div>
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Finding doctors near you…</h1>
        <p className="text-sm text-slate-500 mt-1 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Sending your request</p>
      </div>
    </div>
  );
}
