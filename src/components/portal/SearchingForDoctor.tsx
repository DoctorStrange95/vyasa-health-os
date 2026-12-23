import { JoinLink, isVyasaCall } from '@/components/JoinLink';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, CheckCircle2, FileText, Loader2, MapPin, Navigation, Phone, Send, Stethoscope, Video, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { bareDoctorName, careApi, time12, type CareOption, type CareRequest } from '@/lib/portal';
import { PushPrompt } from '@/components/PushPrompt';

const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * After a patient asks nearby doctors: a live "searching" screen (like waiting
 * for a ride) until a doctor accepts, then that doctor's card with the clinic,
 * time, call and directions.
 */
/** After this, a request for later (not "Now") shows a calm "sent" screen instead of a live search. */
const CALM_AFTER_S = 10 * 60;
/** A clinic visit with no doctor yet: offer a phone / video doctor after this long. */
const offerCallAfterS = (window: string) => (window === 'now' ? 10 : 15) * 60;
/** And clinics nearby to call or book. */
const clinicsAfterS = (_window: string) => 15 * 60;

/** 4:05 under an hour, then "1 h 5 min", then "16 h". */
function took(secs: number): string {
  if (secs < 3600) return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
  return h >= 10 || m === 0 ? `${h} h` : `${h} h ${m} min`;
}
/** How long ago, in words: "41 min", "1 h 5 min", "16 h". */
const ago = (secs: number) => (secs < 3600 ? `${Math.max(1, Math.floor(secs / 60))} min` : took(secs));
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/**
 * `onAskAgain`: back to the request form (details kept). A plain link to
 * /patient/ask did nothing here — it's the page the patient is already on.
 */
export function SearchingForDoctor({ initial, onAskAgain }: { initial: CareRequest; onAskAgain?: () => void }) {
  const [req, setReq] = useState(initial);
  const [secs, setSecs] = useState(0);
  const [options, setOptions] = useState<CareOption[] | null>(null);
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
  const live = useRef({ req: initial, maxed: false, busy: false, closed: false, direct: !!initial.directDoctor });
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
    } catch { /* the server keeps searching anyway */ }
    finally { st.busy = false; setWidening(false); }
  }, [initial.id, refresh]);

  // The server searches wider, reminds doctors and adds call doctors by itself (it goes on when this
  // screen is closed). Here: the clock every second, the latest replies every few seconds.
  const started = new Date(initial.createdAt).getTime();
  const calm = req.window !== 'now' && secs >= CALM_AFTER_S;
  useEffect(() => {
    if (!open) return;
    const tick = () => setSecs(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    const p = setInterval(refresh, calm ? 20_000 : 4000);
    return () => { clearInterval(t); clearInterval(p); };
  }, [open, started, calm, refresh]);
  useEffect(() => { if (req.widenDone) { live.current.maxed = true; setMaxed(true); } }, [req.widenDone]);

  // No doctor yet after a while: clinics nearby the patient can call or book themselves.
  const remoteMode = req.mode === 'phone' || req.mode === 'video';
  const wantClinics = open && !remoteMode && !direct && secs >= clinicsAfterS(req.window);
  useEffect(() => {
    if (!wantClinics || options) return;
    careApi.options(req.id).then(r => setOptions(r.clinics)).catch(() => setOptions([]));
  }, [wantClinics, options, req.id]);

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
        <div className="bg-emerald-600 text-white px-5 py-4 flex items-center gap-2"><CheckCircle2 className="w-6 h-6" /><span className="font-extrabold text-lg">{req.done ? 'Consulted' : req.callEnded ? 'Call ended' : 'A doctor accepted'}</span></div>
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
            {req.done && req.mode !== 'clinic' && <div className="text-slate-700 flex items-start gap-1">{req.mode === 'video' ? <Video className="w-4 h-4 flex-none mt-0.5" /> : <Phone className="w-4 h-4 flex-none mt-0.5" />}{req.mode === 'video' ? 'Video' : 'Phone'} consultation done.</div>}
            {!req.done && req.mode === 'phone' && <div className="text-slate-700 flex items-start gap-1"><Phone className="w-4 h-4 flex-none mt-0.5" />{req.callLink ? 'The doctor will call you here in Vyasa at the time above — keep Vyasa open, it rings. Your phone number is not shared.' : 'The doctor will call you on your registered mobile number. Keep your phone with you.'}</div>}
            {!req.done && req.mode === 'video' && <div className="text-slate-700 flex items-start gap-1"><Video className="w-4 h-4 flex-none mt-0.5" />Video call — join at the time above. No app needed.</div>}
            {(req.mode ?? 'clinic') === 'clinic' && <div className="text-slate-600 flex items-start gap-1"><MapPin className="w-4 h-4 flex-none mt-0.5" />{a.clinicName}{a.clinicAddress ? `, ${a.clinicAddress}` : ''}</div>}
          </div>
          {/* Consulted: the prescription is written — get it (it opens once paid, if the doctor asked for a fee). */}
          {req.done && (
            <Link to="/patient/records" className="btn-primary w-full justify-center"><FileText className="w-4 h-4" /> Get prescription</Link>
          )}
          {!req.done && req.callEnded && <p className="text-sm text-slate-600">Call ended. {a.doctorName} will send your prescription here — you'll be told. Need to talk again? Join the call.</p>}
          {!req.done && <div className="grid grid-cols-2 gap-2">
            {req.mode === 'video' ? (
              (req.meetingLink || req.callLink) ? <>
                <JoinLink href={req.meetingLink || req.callLink || '#'} className="btn-primary justify-center col-span-2"><Video className="w-4 h-4" /> {req.callEnded ? 'Join again' : 'Join video call'}</JoinLink>
                {!isVyasaCall(req.meetingLink) && <p className="col-span-2 text-[11px] text-slate-500 text-center">If it says the meeting hasn't started, keep that page open — it starts as soon as the doctor joins.</p>}
              </> : null
            ) : req.mode === 'phone' ? (
              <>
                {req.callLink && <JoinLink href={req.callLink} className="btn-primary justify-center col-span-2"><Phone className="w-4 h-4" /> {req.callEnded ? 'Join again' : 'Join the call'}</JoinLink>}
                {a.clinicPhone ? <a href={`tel:${a.clinicPhone}`} className="btn-secondary justify-center col-span-2"><Phone className="w-4 h-4" /> Call the clinic if you miss the call</a> : null}
              </>
            ) : <>
              {a.clinicPhone ? <a href={`tel:${a.clinicPhone}`} className="btn-secondary justify-center"><Phone className="w-4 h-4" /> Call clinic</a> : <span />}
              <a href={maps} target="_blank" rel="noreferrer" className="btn-primary justify-center"><Navigation className="w-4 h-4" /> Directions</a>
            </>}
          </div>}
          {!req.done && <p className="text-xs text-slate-500 text-center">It's in My appointments too. The prescription will appear in My records after the visit.</p>}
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

  if (!open) return <RequestEnded req={req} onAskAgain={onAskAgain} />;

  const seen = req.seenBy ?? 0, declined = req.declinedBy ?? 0;
  const remote = remoteMode;
  const reach = remote ? `who take ${req.mode === 'phone' ? 'phone' : 'video'} consults` : req.byDistance && req.radiusKm ? `within ${req.radiusKm} km` : req.area ? `in ${req.area}` : 'near you';
  const directSaidNo = direct && declined > 0;
  const pairId = pair?.id ?? req.pairId ?? null;
  // Clinic visit, no doctor yet: offer phone / video doctors as well — at once when few doctors are
  // on Vyasa nearby, otherwise after a while. Not when the patient already agreed (it happens by itself).
  const few = !remote && !direct && req.sentTo < 3;
  // A call offered as soon as no more clinic doctors can be found nearby (they still get 2 minutes), or after a while.
  const offerCall = !remote && !direct && !pairId && !req.fallbackMode && (few || (maxed && secs >= 120) || secs >= offerCallAfterS(req.window));
  const nextIn = req.nextWidenAt ? Math.max(0, Math.round((new Date(req.nextWidenAt).getTime() - Date.now()) / 1000)) : null;
  const fallbackLate = !!req.fallbackAt && Date.now() > new Date(req.fallbackAt).getTime() + 90_000;
  return (
    <div className="card p-6 text-center space-y-5">
      {calm ? (
        <div className="space-y-2">
          <span className="mx-auto h-16 w-16 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center"><Send className="w-7 h-7" /></span>
          <h1 className="text-xl font-extrabold text-slate-900">{direct ? `Request sent to ${drName}` : 'Request sent'}</h1>
          <p className="text-sm text-slate-600">We'll tell you the moment a doctor accepts — on this phone and by email. You can close Vyasa; we keep asking doctors for you.</p>
          <p className="text-xs text-slate-400">Sent {ago(secs)} ago · for {dayLabel(req.date)} · asking doctors until {clock(req.expiresAt)}</p>
        </div>
      ) : (<>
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
          <p className="text-xs text-slate-400 mt-1 tabular-nums">Searching for {took(secs)} · for {dayLabel(req.date)} · until {clock(req.expiresAt)}</p>
        </div>
      </>)}
      <ul className="text-left text-sm space-y-1.5 rounded-xl bg-slate-50 p-3">
        {direct
          ? <li className="flex gap-2"><span className="text-teal-600">●</span><span>Sent to <b>{drName}</b> for a {req.mode === 'phone' ? 'phone' : 'video'} call</span></li>
          : <li className="flex gap-2"><span className="text-teal-600">●</span><span>Sent to <b>{req.sentTo}</b> {req.specialty || ''} doctor{req.sentTo === 1 ? '' : 's'} {reach}</span></li>}
        <li className="flex gap-2"><span className={seen ? 'text-teal-600' : 'text-slate-300'}>●</span><span>{seen ? <><b>{seen}</b> {seen === 1 ? 'has' : 'have'} seen your request</> : (direct ? 'Not seen yet — the doctor gets a pop-up, a notification and an email' : 'Not seen yet — doctors and their clinic desk get a pop-up and an email, and a reminder later')}</span></li>
        {declined > 0 && <li className="flex gap-2"><span className="text-amber-500">●</span><span>{direct ? `${drName} can't take it right now` : `${declined} said not now`}</span></li>}
        {widenNote && <li className="flex gap-2"><span className="text-teal-600">●</span><span>{widenNote}</span></li>}
        {!direct && <li className="flex gap-2 text-slate-500"><span className="text-slate-300">●</span>
          <span>{widening ? 'Searching wider…' : maxed || nextIn == null ? 'Searched as far as we can — waiting for replies' : nextIn > 0 ? `Searching wider in ${Math.floor(nextIn / 60)}:${String(nextIn % 60).padStart(2, '0')}` : 'Searching wider…'}</span></li>}
        {req.fallbackMode && !pairId && (
          <li className="flex gap-2 text-slate-700"><span className="text-teal-600">●</span>
            <span>{fallbackLate
              ? `No ${req.fallbackMode} doctor free yet — we keep looking every few minutes`
              : <>If no clinic doctor accepts by <b>{req.fallbackAt ? clock(req.fallbackAt) : 'soon'}</b>, we'll also ask {req.fallbackMode === 'phone' ? 'phone' : 'video'} doctors (you agreed)</>}</span></li>
        )}
      </ul>
      {calm && <PushPrompt audience="patient" className="text-left" />}
      {pairId ? (
        <div className="text-left rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-sm flex items-center gap-3">
          <Video className="w-5 h-5 text-teal-700 flex-none" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-slate-900">Also asking {(pair?.mode ?? req.fallbackMode) === 'phone' ? 'phone' : (pair?.mode ?? req.fallbackMode) === 'video' ? 'video' : 'phone / video'} doctors{pair ? ` · sent to ${pair.sentTo}` : ''}</div>
            <div className="text-xs text-slate-600">Whoever accepts first — nearby or online — gets it; the other request closes by itself.</div>
          </div>
          <Link to={`/patient/ask?watch=${pairId}`} className="text-xs font-semibold text-teal-700 whitespace-nowrap">Live status</Link>
        </div>
      ) : offerCall && (
        <div className="text-left rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm space-y-2">
          <div className="font-semibold text-amber-900">
            {few
              ? `Only ${req.sentTo} doctor${req.sentTo === 1 ? '' : 's'} near you ${req.sentTo === 1 ? 'is' : 'are'} on Vyasa so far.`
              : 'No clinic doctor has accepted yet. Talk to a doctor on a call instead?'}
          </div>
          <p className="text-xs text-amber-900">Doctors across India take phone and video consults. Whoever accepts first, nearby or on a call, gets it, and the other request closes by itself.</p>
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
      {wantClinics && options && options.length > 0 && <ClinicsNearby clinics={options} />}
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
      {maxed && !(wantClinics && options && options.length) && <Link to="/patient/book" className="btn-secondary w-full justify-center">Choose a doctor yourself</Link>}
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

/** No doctor has accepted yet: clinics near the patient — call them, or book a time yourself. */
function ClinicsNearby({ clinics }: { clinics: CareOption[] }) {
  return (
    <div className="text-left rounded-xl border border-slate-200 p-3 space-y-2">
      <div>
        <div className="font-semibold text-slate-900 text-sm">Don't want to wait? Clinics near you</div>
        <p className="text-xs text-slate-500">Call the clinic, or book a time with the doctor yourself. Your request stays open meanwhile.</p>
      </div>
      <ul className="divide-y divide-slate-100">
        {clinics.map(c => {
          const maps = c.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}` : `https://www.google.com/maps/search/${encodeURIComponent(`${c.clinicName} ${c.address}`)}`;
          return (
            <li key={`${c.slug}-${c.clinicName}`} className="py-2 space-y-1.5">
              <div className="text-sm">
                <span className="font-semibold text-slate-900">Dr. {bareDoctorName(c.doctorName)}</span>
                {c.specialty && <span className="text-slate-500"> · {c.specialty}</span>}
                <div className="text-xs text-slate-500">{c.clinicName}{c.km != null ? ` · ${c.km < 1 ? '<1' : Math.round(c.km)} km` : ''}{c.fee != null ? ` · ₹${c.fee}` : ''}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {c.phone && <a href={`tel:${c.phone}`} className="btn-primary btn-sm"><Phone className="w-3.5 h-3.5" /> Call clinic</a>}
                {c.canBook && <Link to={`/patient/book?doctor=${encodeURIComponent(c.slug)}`} className="btn-secondary btn-sm"><CalendarClock className="w-3.5 h-3.5" /> Book a time</Link>}
                <a href={maps} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><Navigation className="w-3.5 h-3.5" /> Directions</a>
              </div>
            </li>
          );
        })}
      </ul>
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

/**
 * Out of time (or withdrawn): search again with the same details in one tap —
 * nothing to fill in when someone may need a doctor urgently — or change them.
 */
/** " now", or " for Tue, 24 Dec, morning" when the chosen time is still ahead (careApi.again keeps it). */
function searchAgainWhen(r: CareRequest): string {
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const end = r.window === 'morning' ? '12:00' : r.window === 'afternoon' ? '17:00' : '21:00';
  const keep = r.window !== 'now' && r.date >= today && new Date(`${r.date}T${end}:00+05:30`).getTime() > Date.now() + 30 * 60_000;
  if (!keep) return ' now';
  const part = r.window === 'any' ? 'any time' : r.window;
  return ` for ${r.date === today ? 'today' : dayLabel(r.date)}, ${part}`;
}

function RequestEnded({ req, onAskAgain }: { req: CareRequest; onAskAgain?: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expired = req.status === 'expired';
  const how = req.mode === 'phone' ? 'Phone call' : req.mode === 'video' ? 'Video call' : 'Clinic visit';
  async function again() {
    setBusy(true); setError('');
    try {
      const r = await careApi.again(req);
      navigate(`/patient/ask?watch=${r.id}`, { replace: true });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not search again'); }
    finally { setBusy(false); }
  }
  return (
    <div className="card p-6 space-y-4">
      <div className="text-center space-y-2">
        <XCircle className="w-12 h-12 text-slate-400 mx-auto" />
        <h2 className="text-lg font-extrabold text-slate-900">{expired ? 'No doctor could take your request this time' : req.stoppedByTeam ? 'This search was stopped' : 'Request withdrawn'}</h2>
        {expired && <p className="text-sm text-slate-600">We're sorry. Search again with the same details — nothing to fill in.</p>}
        {req.stoppedByTeam && <p className="text-sm text-slate-600">The Vyasa team closed this search. Search again with the same details — nothing to fill in — or choose a doctor yourself.</p>}
      </div>
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <div className="font-semibold text-slate-900">{req.complaint}</div>
        <div className="text-slate-500">{how}{req.specialty ? ` · ${req.specialty}` : ''} · for {req.patientName}{req.area && (req.mode ?? 'clinic') === 'clinic' ? ` · ${req.area}` : ''}</div>
      </div>
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || !req.profileId} onClick={again}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Search again{searchAgainWhen(req)}
      </button>
      <div className="grid grid-cols-2 gap-2">
        {onAskAgain
          ? <button type="button" onClick={onAskAgain} className="btn-secondary justify-center">Change details or time</button>
          : <Link to={`/patient/ask?from=${req.id}`} className="btn-secondary justify-center">Change details or time</Link>}
        <Link to="/patient/book" className="btn-secondary justify-center">Choose a doctor</Link>
      </div>
      {expired && (req.mode ?? 'clinic') === 'clinic' && (
        <Link to={`/patient/ask?from=${req.id}&mode=phone`} className="flex items-center justify-center gap-1.5 text-sm font-semibold text-teal-700"><Phone className="w-4 h-4" /> Talk to a doctor on a call instead</Link>
      )}
      <p className="text-[11px] text-slate-500 text-center">If it's an emergency, call 112 or go to the nearest hospital.</p>
      <Link to="/patient" className="block text-center text-sm font-semibold text-slate-600 hover:text-slate-900">Back to home</Link>
    </div>
  );
}
