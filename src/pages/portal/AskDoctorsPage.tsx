import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, ChevronRight, Crosshair, Loader2, MapPin, Phone, Send, Stethoscope, Video } from 'lucide-react';
import {
  bareDoctorName, bookingApi, careApi, portalApi, CARE_MODES, CARE_WINDOWS, RELATION_LABEL,
  type CareMode, type CareRequest, type CareWindow, type DoctorProfile, type PatientProfile, type Relation,
} from '@/lib/portal';
import { pickActiveProfile } from '@/lib/activeProfile';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';
import { GuestFinish } from '@/components/portal/GuestFinish';
import { useAuthStore } from '@/store/useAuthStore';
import { SearchingForDoctor, SendingRequest } from '@/components/portal/SearchingForDoctor';
import { ComingSoon } from '@/components/portal/ComingSoon';
import { SearchSelect } from '@/components/ui/SearchSelect';
import { ApiError } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';

const istDay = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
/** As the server decides (careMatch windowEnd): a part of the day with under 30 minutes left can't be asked for. */
const windowOver = (date: string, w: CareWindow) =>
  w !== 'now' && new Date(`${date}T${w === 'morning' ? '12:00' : w === 'afternoon' ? '17:00' : '21:00'}:00+05:30`).getTime() < Date.now() + 30 * 60_000;
/** Where the form starts: a call "now"; a clinic visit today, or tomorrow once today is over. */
function startWhen(): { date: string; window: CareWindow } {
  const m = new URLSearchParams(location.search).get('mode');
  if (m === 'phone' || m === 'video') return { date: istDay(0), window: 'now' };
  return windowOver(istDay(0), 'any') ? { date: istDay(1), window: 'any' } : { date: istDay(0), window: 'any' };
}
/** A signed-out visitor's form, kept on this device while they sign in with a password elsewhere. */
const DRAFT = 'vyasa.consultDraft';
/** The same form saved on the server (for the reminder email): its key, while this tab is open. */
const DRAFT_TOKEN = 'vyasa.consultDraftToken';
const draftToken = () => { try { return sessionStorage.getItem(DRAFT_TOKEN); } catch { return null; } };
const setDraftToken = (t: string | null) => { try { if (t) sessionStorage.setItem(DRAFT_TOKEN, t); else sessionStorage.removeItem(DRAFT_TOKEN); } catch { /* private mode */ } };
type SavedForm = NonNullable<ReturnType<typeof readDraft>>;
/** Saves go one after another, so the first save's key is used by the next (never two copies of one form). */
let draftSaving: Promise<unknown> = Promise.resolve();
type GuestWho = { forWhom: 'me' | 'other'; yourName: string; phone: string; age: string; sex: string; theirName: string; relation: Relation; theirAge: string; theirSex: string };
const NO_GUEST: GuestWho = { forWhom: 'me', yourName: '', phone: '', age: '', sex: '', theirName: '', relation: 'parent', theirAge: '', theirSex: '' };
const validAge = (a: string) => a !== '' && Number.isInteger(Number(a)) && Number(a) >= 0 && Number(a) <= 120;
const SEX_CHOICES = [['M', 'Male'], ['F', 'Female'], ['Other', 'Other']] as const;
const ACCEPT_ALL_MSG = 'Please tick "Accept all" to continue';

const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** Patient asks doctors of a speciality nearby to see them in person; the first to accept gets the visit. */
export default function AskDoctorsPage() {
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  // ?problem=… (e.g. a "Fever" tile on the website) starts the form with the problem written in.
  const [f, setF] = useState(() => ({ profileId: '', specialty: '', complaint: (new URLSearchParams(location.search).get('problem') ?? '').trim().slice(0, 300), ...startWhen(), city: '', pincode: '', radiusKm: 10, maxFee: '' }));
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState('');
  const [finding, setFinding] = useState(false);
  const [place, setPlace] = useState<{ label: string; at: string; accuracy: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // No doctor on Vyasa matched: "coming soon" with other ways to get care.
  const [none, setNone] = useState(false);
  const [sent, setSent] = useState<CareRequest | null>(null);
  const [chosenMode, setMode] = useState<CareMode>(() => (['phone', 'video'].includes(new URLSearchParams(location.search).get('mode') ?? '') ? new URLSearchParams(location.search).get('mode') as CareMode : 'clinic'));
  const [consent, setConsent] = useState(false);
  // Not signed in (CRM → Settings → "Patients fill the consult form before signing in"): who it's for is typed here,
  // and the account comes at the last step (GuestFinish), just before the request goes to doctors.
  const user = useAuthStore(st => st.user);
  const guest = !user;
  const [g, setG] = useState<GuestWho>(NO_GUEST);
  const setGuest = <K extends keyof GuestWho>(k: K, v: GuestWho[K]) => setG(x => ({ ...x, [k]: v }));
  const [agree, setAgree] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [welcomeBack, setWelcomeBack] = useState(false);
  // A clinic visit: "if no clinic doctor accepts in time, ask phone / video doctors too" (ticking it is the consent).
  const [fallbackOn, setFallbackOn] = useState(false);
  const [fallbackMode, setFallbackMode] = useState<'phone' | 'video'>('phone');
  // "Is this right?" before anything goes to doctors.
  const [confirming, setConfirming] = useState(false);
  // ?doctor=<slug>: from a doctor's page — a phone / video request to that doctor only.
  const doctorSlug = new URLSearchParams(location.search).get('doctor') ?? '';
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [doctorError, setDoctorError] = useState('');
  useEffect(() => {
    if (!doctorSlug) return;
    let alive = true;
    bookingApi.doctor(doctorSlug).then(d => { if (alive) setDoctor(d); })
      .catch(() => { if (alive) setDoctorError('This doctor could not be found.'); });
    return () => { alive = false; };
  }, [doctorSlug]);
  const drName = doctor ? `Dr. ${bareDoctorName(doctor.name)}` : 'the doctor';
  const modes = doctorSlug
    ? CARE_MODES.filter(([m]) => (m === 'phone' ? doctor?.remotePhone : m === 'video' ? doctor?.remoteVideo : false))
    : CARE_MODES;
  const mode: CareMode = doctorSlug && !modes.some(([m]) => m === chosenMode) ? (modes[0]?.[0] ?? chosenMode) : chosenMode;
  const directUnavailable = !!doctorSlug && (!!doctorError || (!!doctor && modes.length === 0));
  const remote = mode !== 'clinic';
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  const [params] = useSearchParams();
  const navigate = useNavigate();
  const watch = Number(params.get('watch')) || 0;
  const from = Number(params.get('from')) || 0;

  /** The form filled from an earlier request: only what changed needs touching. */
  function prefill(r: CareRequest) {
    const today = istDay(0);
    setF(x => ({
      ...x, profileId: r.profileId ?? x.profileId, specialty: r.specialty ?? '', complaint: r.complaint ?? '',
      date: r.date >= today ? r.date : today, window: r.date >= today ? r.window : 'any',
      city: r.city ?? x.city, pincode: r.pincode ?? x.pincode, radiusKm: r.radiusKm ?? x.radiusKm, maxFee: r.maxFee == null ? '' : String(r.maxFee),
    }));
    if (r.lat != null && r.lng != null) { setPin({ lat: r.lat, lng: r.lng }); setPlace({ label: r.area || '', at: 'your last request', accuracy: 0 }); }
    if (!new URLSearchParams(location.search).get('mode')) setMode(r.mode ?? 'clinic');
    if (r.fallbackMode) { setFallbackOn(true); setFallbackMode(r.fallbackMode); }
  }
  useEffect(() => {
    if (!from) return;
    let alive = true;
    careApi.mine().then(list => { const r = list.find(x => x.id === from); if (alive && r) prefill(r); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  /** This page's address with some parameters set or removed (doctor, mode and the rest kept). */
  function withParams(change: Record<string, string | null>): string {
    const q = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(change)) { if (v == null) q.delete(k); else q.set(k, v); }
    return q.toString();
  }
  const formNow = () => ({ f, mode: chosenMode, consent, fallbackOn, fallbackMode, g, pin, place });
  function saveDraft() {
    try { sessionStorage.setItem(DRAFT, JSON.stringify(formNow())); } catch { /* private mode */ }
  }
  /** On the server too, so the team can email "continue your request" if they don't finish (never blocks them). */
  function saveServerDraft(email?: string) {
    const form = formNow();
    draftSaving = draftSaving.then(() => portalApi.saveConsultDraft({ token: draftToken(), form, ...(email ? { email } : {}) })
      .then(r => setDraftToken(r.token)).catch(() => {}));
  }
  /** A saved form back on screen. Times already past move to the next possible one; the ticks are given again. */
  function applySaved(d: SavedForm, ticks: boolean) {
    const sf = d.f as Partial<typeof f>;
    const remoteMode = d.mode === 'phone' || d.mode === 'video';
    const when = !sf.date || sf.date < istDay(0) || !sf.window || windowOver(sf.date, sf.window) || (sf.window === 'now' && sf.date !== istDay(0))
      ? (remoteMode ? { date: istDay(0), window: 'now' as CareWindow } : windowOver(istDay(0), 'any') ? { date: istDay(1), window: 'any' as CareWindow } : { date: istDay(0), window: 'any' as CareWindow })
      : { date: sf.date, window: sf.window };
    setF(x => ({ ...x, ...sf, ...when, profileId: x.profileId })); setMode(d.mode);
    setFallbackOn(!!d.fallbackOn); setFallbackMode(d.fallbackMode ?? 'video'); if (d.g) setG({ ...NO_GUEST, ...d.g });
    if (d.pin) { setPin(d.pin); setPlace(d.place); }
    setConsent(ticks ? !!d.consent : false); setAgree(ticks);
  }
  /**
   * Signed in at the last step: the person the request is for. Their own profile gets what it lacks (never
   * overwriting what's there; a brand-new account takes the name typed on the form), or the family member is
   * found by name or added once.
   */
  async function whoFor(gv: GuestWho, isNew: boolean): Promise<string> {
    let ps = (await portalApi.me()).profiles ?? [];
    const self = ps.find(p => p.relation === 'self');
    const phone = gv.phone.replace(/\D/g, '').slice(-10);
    if (self) {
      const patch: Partial<PatientProfile> = {};
      if (isNew && gv.yourName.trim().length >= 2 && self.name !== gv.yourName.trim()) patch.name = gv.yourName.trim();
      if (!self.phone && phone.length === 10) patch.phone = phone;
      if (gv.forWhom === 'me') {
        if (self.age == null && validAge(gv.age)) patch.age = Number(gv.age);
        if (!self.sex && gv.sex) patch.sex = gv.sex as PatientProfile['sex'];
      }
      if (Object.keys(patch).length) {
        const up = await portalApi.updateProfile(self.id, patch);
        ps = ps.map(p => (p.id === up.id ? up : p));
      }
    }
    let id = '';
    if (gv.forWhom === 'me') id = self?.id ?? '';
    else {
      const name = gv.theirName.trim();
      const same = ps.find(p => p.relation !== 'self' && p.name.trim().toLowerCase() === name.toLowerCase());
      // The doctor calls the number on the patient's record: the one typed here, unless one is saved already.
      if (same) {
        id = same.id;
        if (!same.phone && phone.length === 10) {
          const up = await portalApi.updateProfile(same.id, { phone });
          ps = ps.map(p => (p.id === up.id ? up : p));
        }
      } else {
        const added = await portalApi.addProfile({ relation: gv.relation, name, age: Number(gv.theirAge), sex: gv.theirSex as PatientProfile['sex'], ...(phone.length === 10 ? { phone } : {}) });
        ps = [...ps, added]; id = added.id;
      }
    }
    setProfiles(ps); setF(x => ({ ...x, profileId: id }));
    return id;
  }
  /** GuestFinish signed them in: file it under the right person, then send it straight away. */
  async function afterSignIn(isNew: boolean) {
    setFinishing(false); setError(''); setBusy(true); window.scrollTo({ top: 0 });
    let id = '';
    try { id = await whoFor(g, isNew); }
    catch (e) { setBusy(false); setError(e instanceof Error ? e.message : 'Could not save who this is for — choose below and send again'); return; }
    if (!id) { setBusy(false); setError('Choose who needs to see the doctor, then send again'); return; }
    clearDraft();
    await submit(id);
  }
  function signInInstead() {
    saveDraft();
    const back = `/patient/ask?${new URLSearchParams([...new URLSearchParams(location.search)].filter(([k]) => k !== 'resume')).toString()}`.replace(/\?$/, '');
    navigate(`/login?as=patient&next=${encodeURIComponent(`${back}${back.includes('?') ? '&' : '?'}resume=1`)}`);
  }

  useEffect(() => {
    if (!watch) return;
    let alive = true;
    careApi.mine().then(list => { const r = list.find(x => x.id === watch); if (alive && r) setSent(r); }).catch(() => {});
    return () => { alive = false; };
  }, [watch]);

  useEffect(() => {
    let alive = true;
    const resume = params.get('resume') ? readDraft() : null;
    // From the "continue your request" email: the form they saved, from the server.
    const link = params.get('draft');
    const fromLink: Promise<SavedForm | null> = link
      ? portalApi.consultDraft(link).then(r => {
          const d = r.form as SavedForm | null;
          if (!d || !d.g || !d.f) return null;
          setDraftToken(link); return d;
        }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'This link has expired'); return null; })
      : Promise.resolve(null);
    if (useAuthStore.getState().user) Promise.all([portalApi.me(), fromLink]).then(([me, saved]) => {
      if (!alive) return;
      const ps = me.profiles ?? [];
      setProfiles(ps);
      setF(x => ({ ...x, profileId: pickActiveProfile(ps)?.id ?? '' }));
      // Back from signing in with a password: their form as it was, the person resolved, one look before sending.
      if (resume) {
        clearDraft();
        applySaved(resume, true);
        whoFor(resume.g, false).then(id => { if (alive && id) setConfirming(true); })
          .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not add this person — choose who it is for below'); });
      } else if (saved) {
        applySaved(saved, false); setWelcomeBack(true);
        whoFor(saved.g, false).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not add this person — choose who it is for below'); });
      }
    }).catch(() => {});
    else void fromLink.then(saved => { if (alive && saved) { applySaved(saved, false); setWelcomeBack(true); } });
    bookingApi.doctors({}).then(d => {
      if (!alive) return;
      setSpecialties(d.filters.specialties);
      // ?specialty=… picks the kind of doctor, but only one that doctors on Vyasa actually list.
      const want = (new URLSearchParams(location.search).get('specialty') ?? '').trim().toLowerCase();
      const match = want && d.filters.specialties.find(sp => sp.trim().toLowerCase() === want);
      if (match) setF(x => (x.specialty ? x : { ...x, specialty: match }));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // A fresh reading every time (no cached position), then the area, city and
  // pincode it corresponds to, so it's clear what was shared.
  function shareLocation() {
    if (!navigator.geolocation) { setLocating('This device cannot share its location — enter your city or pincode'); return; }
    setLocating('Finding your location…'); setFinding(true);
    navigator.geolocation.getCurrentPosition(
      async p => {
        const lat = p.coords.latitude, lng = p.coords.longitude;
        const at = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
        setPin({ lat, lng });
        setPlace({ label: '', at, accuracy: Math.round(p.coords.accuracy) });
        setLocating('');
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&zoom=16`, { headers: { 'Accept-Language': 'en' } });
          const a = ((await r.json()) as { address?: Record<string, string> }).address ?? {};
          const city = a.city ?? a.town ?? a.village ?? a.county ?? '';
          const label = [a.road ?? a.neighbourhood ?? a.suburb, a.suburb && a.road ? a.suburb : '', city].filter(Boolean).join(', ');
          setPlace({ label, at, accuracy: Math.round(p.coords.accuracy) });
          setF(x => ({ ...x, city: city || x.city, pincode: (a.postcode ?? '').replace(/\D/g, '').slice(0, 6) || x.pincode }));
        } catch { /* the pin itself is what matters */ }
        finally { setFinding(false); }
      },
      err => {
        setFinding(false);
        setLocating(err.code === err.PERMISSION_DENIED
          ? "Location is blocked for this site — allow it from the 📍 icon in the address bar, or type your city/pincode"
          : "Couldn't get your location just now — try again, or type your city/pincode");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  function problem(): string {
    if (guest) {
      if (g.yourName.trim().length < 2) return 'Enter your full name';
      if (g.phone.replace(/\D/g, '').length !== 10) return 'Enter your 10-digit mobile number';
      if (g.forWhom === 'me' && !validAge(g.age)) return 'Enter your age';
      if (g.forWhom === 'me' && !g.sex) return 'Choose your sex';
      if (g.forWhom === 'other' && g.theirName.trim().length < 2) return "Enter the patient's full name";
      if (g.forWhom === 'other' && !validAge(g.theirAge)) return "Enter the patient's age";
      if (g.forWhom === 'other' && !g.theirSex) return "Choose the patient's sex";
    } else if (!f.profileId) return 'Choose who needs to see the doctor';
    if (f.complaint.trim().length < 3) return 'Write the problem in a few words';
    if (!remote && !pin && !f.city.trim() && f.pincode.replace(/\D/g, '').length !== 6) return 'Use your location, or enter your city or 6-digit pincode';
    if (remote && !consent) return guest ? ACCEPT_ALL_MSG : 'Please tick the consent for a phone / video consultation';
    if (f.window === 'now' && f.date !== istDay(0)) return '"Now" is for today — choose Today, or another time';
    if (windowOver(f.date, f.window)) return 'That part of the day is nearly over — choose Now, a later time or tomorrow';
    if (guest && !agree) return ACCEPT_ALL_MSG;
    return '';
  }

  /** The Send button: check the form, then show the patient what will be sent. */
  function review() {
    const p = problem();
    if (p) { setError(p); setTimeout(() => document.getElementById('ask-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); return; }
    setError(''); setConfirming(true);
  }

  async function send() {
    const p = problem();
    if (p) { setConfirming(false); setError(p); return; }
    // Not signed in: the account first (one tap with Google, or an emailed code), then it goes.
    if (guest) { setConfirming(false); setError(''); saveDraft(); saveServerDraft(); setFinishing(true); return; }
    await submit(f.profileId);
  }

  async function submit(profileId: string) {
    // Straight to the searching screen; back to the form only if it fails.
    setConfirming(false); setError(''); setNone(false); setBusy(true); window.scrollTo({ top: 0 });
    try {
      const made = await careApi.create({
        mode, teleConsent: remote ? consent : fallbackOn ? true : undefined, doctorSlug: doctorSlug || undefined,
        fallbackMode: !remote && fallbackOn ? fallbackMode : null,
        profileId, specialty: f.specialty, complaint: f.complaint.trim(), date: f.date, window: f.window,
        lat: pin?.lat ?? null, lng: pin?.lng ?? null, city: f.city.trim(), pincode: f.pincode.replace(/\D/g, ''),
        radiusKm: f.radiusKm, maxFee: f.maxFee === '' ? null : Number(f.maxFee),
      });
      setSent(made);
      const t = draftToken();
      if (t) { setDraftToken(null); portalApi.consultDraftDone(t).catch(() => {}); }
      // The address now names this request: a refresh or Back shows the search, never an empty form to send twice.
      navigate(`/patient/ask?${withParams({ watch: String(made.id), resume: null })}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404 && !doctorSlug) setNone(true);
      else setError(e instanceof Error ? e.message : 'Could not send the request');
      setTimeout(() => document.getElementById('ask-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } finally { setBusy(false); }
  }

  if (busy && !sent) {
    return (
      <div className="min-h-screen bg-slate-50">
        <PortalHeader subtitle={guest ? 'Consult a doctor' : 'Patient account'} />
        <main className="max-w-md mx-auto px-4 py-6"><SendingRequest /></main>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="min-h-screen bg-slate-50">
        <PortalHeader subtitle="Patient account" />
        <main className="max-w-md mx-auto px-4 py-6">
          <SearchingForDoctor key={sent.id} initial={sent} onAskAgain={() => {
            // Back to the form with their details kept — they can widen the distance or change the time.
            prefill(sent);
            setSent(null); setNone(false); setError('');
            if (watch) navigate(`/patient/ask?${withParams({ watch: null })}`.replace(/\?$/, ''), { replace: true });
            window.scrollTo({ top: 0 });
          }} />
        </main>
      </div>
    );
  }

  const days = [0, 1, 2, 3, 4, 5, 6].map(istDay);
  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle={guest ? 'Consult a doctor' : 'Patient account'} />
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        {guest
          ? <a href="https://www.vyasaa.com" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600"><ArrowLeft className="w-4 h-4" /> Vyasa home</a>
          : <Link to="/patient" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600"><ArrowLeft className="w-4 h-4" /> Home</Link>}
        {welcomeBack && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
            <b>Welcome back.</b> Your details are filled in — check them, tick to agree, and send.
          </div>
        )}
        {doctorSlug ? (
          <div className="card p-4 flex items-center gap-3">
            {doctor?.profilePhotoUrl
              ? <img src={doctor.profilePhotoUrl} alt="" className="w-14 h-14 rounded-full object-cover flex-none" />
              : <div className="w-14 h-14 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Stethoscope className="w-6 h-6" /></div>}
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold text-slate-900">{doctor ? `Consult ${drName}` : doctorError ? 'Consult a doctor' : 'Loading…'}</h1>
              {doctor && <div className="text-sm text-slate-600">{[doctor.specialty, doctor.qualification].filter(Boolean).join(' · ')}</div>}
              <p className="text-xs text-slate-500 mt-0.5">By phone or video. Your request goes to {drName} only. If they can't take it, you can ask other doctors too.</p>
            </div>
          </div>
        ) : (
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Consult a doctor</h1>
            <p className="text-sm text-slate-500">Your request goes to doctors who can help. The first to accept gives you a time. Doctors see the age, sex and problem — your name and phone only after one accepts.</p>
          </div>
        )}

        {directUnavailable && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {doctorError || `${drName} isn't taking phone or video consults right now.`}{' '}
            <Link to="/patient/ask?mode=video" className="font-semibold underline">Ask other doctors</Link> or <Link to="/patient/book" className="font-semibold underline">book a clinic visit</Link>.
          </div>
        )}

        {/* How to see a doctor: one list — a clinic visit, a call, or choosing the doctor yourself. */}
        <section className="card p-3 sm:p-4" aria-label="How do you want to see a doctor?">
          <h2 className="font-bold text-slate-900 px-1 mb-2.5">{doctorSlug ? 'How do you want to consult?' : 'How would you like to see a doctor?'}</h2>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How do you want to consult?">
            {modes.map(([m, label]) => {
              const Icon = m === 'clinic' ? MapPin : m === 'phone' ? Phone : Video;
              const on = mode === m;
              const hint = doctorSlug
                ? (m === 'phone' ? `${drName} calls you` : `${drName} sends a video link`)
                : m === 'clinic' ? 'Doctors near you reply with a time' : m === 'phone' ? 'A doctor calls you — doctors across India, online first' : 'Talk face to face online — no app needed';
              return (
                <button key={m} type="button" role="radio" aria-checked={on}
                  onClick={() => {
                    setMode(m);
                    if (m !== 'clinic' && f.window === 'any' && f.date === istDay(0)) set('window', 'now');
                    if (m === 'clinic' && f.window === 'now') setF(x => (windowOver(x.date, 'any') ? { ...x, date: istDay(1), window: 'any' } : { ...x, window: 'any' }));
                  }}
                  className={cn('flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition-colors', on ? 'border-teal-600 bg-teal-50' : 'border-slate-200 bg-white hover:border-slate-300')}>
                  <span className={cn('flex-none w-10 h-10 rounded-xl flex items-center justify-center', on ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-500')}><Icon className="w-5 h-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-slate-900 text-sm">{m === 'clinic' ? 'Visit a clinic near you' : label}</span>
                    <span className="block text-xs text-slate-500 leading-snug">{hint}</span>
                  </span>
                  <span className={cn('flex-none w-5 h-5 rounded-full border-2 flex items-center justify-center', on ? 'border-teal-600' : 'border-slate-300')} aria-hidden="true">
                    {on && <span className="w-2.5 h-2.5 rounded-full bg-teal-600" />}
                  </span>
                </button>
              );
            })}
            {!doctorSlug && (
              <Link to={guest ? '/doctors' : '/patient/book'} className="flex items-center gap-3 rounded-xl border-2 border-slate-200 bg-white hover:border-slate-300 px-3 py-2.5 transition-colors">
                <span className="flex-none w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center"><CalendarPlus className="w-5 h-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-slate-900 text-sm">Choose a doctor yourself</span>
                  <span className="block text-xs text-slate-500 leading-snug">By name, speciality or city — book a time</span>
                </span>
                <ChevronRight className="w-5 h-5 text-slate-400 flex-none" />
              </Link>
            )}
          </div>
        </section>

        <section className="card p-4 space-y-3">
          <h2 className="font-bold text-slate-900">Who and what</h2>
          {guest && <GuestWhoFields g={g} set={setGuest} />}
          {!guest && <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Patient">
            {profiles.map(p => (
              <button key={p.id} type="button" role="radio" aria-checked={f.profileId === p.id} onClick={() => set('profileId', p.id)}
                className={cn('rounded-xl border px-3 py-2 text-sm text-left', f.profileId === p.id ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>
                <div className="font-semibold">{p.name}</div>
                <div className={cn('text-[11px]', f.profileId === p.id ? 'text-teal-100' : 'text-slate-500')}>{RELATION_LABEL[p.relation]} · {p.age ?? '—'}y</div>
              </button>
            ))}
          </div>}
          {!doctorSlug && <div>
            <label className="label">Kind of doctor</label>
            <SearchSelect value={f.specialty} onChange={v => set('specialty', v)} options={specialties} ariaLabel="Kind of doctor"
              anyLabel="Any doctor (general physician is fine)" placeholder="Type e.g. heart, skin, child, Cardiology…" />
          </div>}
          <div>
            <label className="label">Problem</label>
            <input className="input" maxLength={300} placeholder="e.g. Fever and body ache for 2 days" value={f.complaint} onChange={e => set('complaint', e.target.value)} />
          </div>
        </section>

        <section className="card p-4 space-y-3">
          <h2 className="font-bold text-slate-900">When</h2>
          <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Day">
            {days.map((d, i) => (
              <button key={d} type="button" role="radio" aria-checked={f.date === d} onClick={() => set('date', d)}
                className={cn('flex-none rounded-xl border px-3 py-2 text-sm font-semibold', f.date === d ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>
                {i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabel(d)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Time of day">
            {CARE_WINDOWS.filter(([w]) => w !== 'now' || f.date === istDay(0)).map(([w, l]) => {
              const over = windowOver(f.date, w);
              return (
                <button key={w} type="button" role="radio" aria-checked={f.window === w} disabled={over} title={over ? 'Over for today' : undefined} onClick={() => set('window', w)}
                  className={cn('rounded-lg border px-3 py-2 text-sm', f.window === w ? (over ? 'border-red-300 bg-red-50 text-red-700 font-semibold' : 'bg-teal-600 border-teal-600 text-white font-semibold') : over ? 'border-slate-200 text-slate-300 line-through' : 'border-slate-300 text-slate-700')}>{l}</button>
              );
            })}
          </div>
        </section>

        {remote ? (
          <section className="card p-4 space-y-3">
            <h2 className="font-bold text-slate-900">{mode === 'phone' ? 'Phone consultation' : 'Video consultation'}</h2>
            <p className="text-sm text-slate-600">
              {mode === 'phone'
                ? `The doctor who accepts calls you on ${guest ? 'the mobile number above (already on Vyasa? the number saved in your account)' : 'your registered mobile number'}.`
                : 'The doctor who accepts sends a video link. It opens in your browser or phone — no app or account needed.'}
              {' '}{doctorSlug ? `It goes to ${drName}.` : `It goes to doctors across India who take ${mode === 'phone' ? 'phone' : 'video'} consults — those online now first, then more every 30 seconds.`}
            </p>
            {/* A new visitor gives this with the one "Accept all" tick at the bottom. */}
            {!guest && <label className="flex gap-2 items-start text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={consent} onChange={e => setConsent(e.target.checked)} />
              <span>I agree to consult by {mode === 'phone' ? 'phone' : 'video'}. I understand the doctor may ask me to visit in person if needed, and some medicines can only be prescribed after an in-person visit.</span>
            </label>}
          </section>
        ) : (<>
          <section className="card p-4 space-y-3">
          <h2 className="font-bold text-slate-900">Where</h2>
          <button type="button" className="btn-secondary w-full justify-center" onClick={shareLocation} disabled={finding}>
            {finding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            {finding ? 'Getting your location…' : pin ? 'Update my location' : 'Use my current location'}
          </button>
          {pin && place && !finding && (
            <p className="text-xs text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">
              📍 {place.label || `${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}`} · updated {place.at}{place.accuracy ? ` (±${place.accuracy} m)` : ''}
            </p>
          )}
          {locating && <p className="text-xs text-amber-700">{locating}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">City / town</label>
              <input className="input" value={f.city} onChange={e => set('city', e.target.value)} placeholder="e.g. Rishikesh" />
            </div>
            <div>
              <label className="label">Pincode</label>
              <input className="input" inputMode="numeric" maxLength={6} value={f.pincode} onChange={e => set('pincode', e.target.value.replace(/\D/g, ''))} />
            </div>
            <div>
              <label className="label">Within</label>
              <select className="input" value={f.radiusKm} onChange={e => set('radiusKm', Number(e.target.value))}>
                {[3, 5, 10, 15, 20].map(k => <option key={k} value={k}>{k} km</option>)}
              </select>
            </div>
            <div>
              <label className="label">Max fee (optional)</label>
              <input className="input" type="number" min={0} placeholder="₹ any" value={f.maxFee} onChange={e => set('maxFee', e.target.value)} />
            </div>
          </div>
          <p className="text-[11px] text-slate-500">Distance is used for clinics that have pinned their location; others are matched by city or pincode.</p>
        </section>
        <section className="card p-4 space-y-3">
          <h2 className="font-bold text-slate-900">If no clinic doctor accepts</h2>
          <label className="flex gap-2 items-start text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={fallbackOn} onChange={e => setFallbackOn(e.target.checked)} />
            <span>
              <b className="text-slate-900">Also ask doctors by phone or video</b> once no more clinic doctors can be found near you (within a few minutes) — doctors across India, those online now first. Whoever accepts first, at a clinic or on a call, gets it.
              <span className="block text-xs text-slate-500 mt-0.5">I agree to consult by phone or video if such a doctor accepts. The doctor may ask me to visit in person if needed.</span>
            </span>
          </label>
          {fallbackOn && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Call type">
              {([['phone', 'Phone call', Phone], ['video', 'Video call', Video]] as const).map(([m, label, Icon]) => (
                <button key={m} type="button" role="radio" aria-checked={fallbackMode === m} onClick={() => setFallbackMode(m)}
                  className={cn('rounded-lg border px-3 py-2 text-sm flex items-center justify-center gap-1.5', fallbackMode === m ? 'bg-teal-600 border-teal-600 text-white font-semibold' : 'border-slate-300 text-slate-700')}>
                  <Icon className="w-4 h-4" /> {label}
                </button>
              ))}
            </div>
          )}
        </section>
        </>)}

        {error && <p id="ask-error" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        {none && (
          <div id="ask-error">
            <ComingSoon what={`${f.specialty ? `${f.specialty} ` : ''}doctors${remote ? ` taking ${mode} consults` : ''}`}
              place={remote ? '' : f.city.trim() || f.pincode || place?.label || ''}
              inviteUrl="https://app.vyasaa.com/register">
              <p className="font-semibold text-slate-800">Meanwhile, you can:</p>
              {!remote && (
                <button type="button" className="btn-primary w-full justify-center" onClick={() => { setMode('video'); setNone(false); if (f.window === 'any' && f.date === istDay(0)) set('window', 'now'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  <Video className="w-4 h-4" /> Consult by video — doctors across India
                </button>
              )}
              {f.specialty && (
                <button type="button" className="btn-secondary w-full justify-center" onClick={() => { set('specialty', ''); setNone(false); }}>
                  Ask any doctor instead of a {f.specialty}
                </button>
              )}
              {!remote && <p>Or try a larger distance under “Within”.</p>}
            </ComingSoon>
          </div>
        )}
        {guest && <AcceptAll remote={remote ? mode as 'phone' | 'video' : null} checked={agree && (!remote || consent)} onChange={v => { setAgree(v); setConsent(v); if (v && error === ACCEPT_ALL_MSG) setError(''); }} />}
        <button type="button" className="btn-primary w-full justify-center" disabled={busy || directUnavailable || (!!doctorSlug && !doctor)} onClick={review}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {doctorSlug ? `Send to ${drName} — ${mode === 'phone' ? 'phone' : 'video'} call` : remote ? `Find a doctor for a ${mode === 'phone' ? 'phone' : 'video'} call` : 'Send to nearby doctors'}
        </button>
      </main>
      {confirming && (
        <ConfirmRequest
          who={guest ? guestWho(g) : profiles.find(p => p.id === f.profileId)} complaint={f.complaint.trim()} specialty={doctorSlug ? '' : f.specialty}
          mode={mode} doctor={doctorSlug ? drName : ''} when={f.window === 'now' ? 'Now — within 30 minutes' : `${f.date === istDay(0) ? 'Today' : f.date === istDay(1) ? 'Tomorrow' : dayLabel(f.date)}, ${(CARE_WINDOWS.find(([w]) => w === f.window)?.[1] ?? 'any time').toLowerCase()}`}
          where={remote ? '' : [place?.label || f.city.trim(), f.pincode].filter(Boolean).join(' · ') || 'Your location'}
          withinKm={f.radiusKm} maxFee={f.maxFee}
          fallbackOn={fallbackOn} setFallbackOn={setFallbackOn} fallbackMode={fallbackMode} setFallbackMode={setFallbackMode}
          waitMin={5}
          onChange={() => setConfirming(false)} onSend={send} />
      )}
      {finishing && (
        <GuestFinish
          details={{ name: g.yourName.trim(), phone: g.phone.replace(/\D/g, '').slice(-10),
            ...(g.forWhom === 'me' ? { age: Number(g.age), sex: g.sex } : {}) }}
          onDone={isNew => { void afterSignIn(isNew); }}
          onClose={() => setFinishing(false)}
          onSignInInstead={signInInstead}
          onEmail={em => saveServerDraft(em)} />
      )}
    </div>
  );
}

/** One last look before the request reaches doctors: who, what, how, when, where — and the call choice. */
function ConfirmRequest(p: {
  who?: PatientProfile; complaint: string; specialty: string; mode: CareMode; doctor: string; when: string; where: string;
  withinKm: number; maxFee: string; fallbackOn: boolean; setFallbackOn: (v: boolean) => void;
  fallbackMode: 'phone' | 'video'; setFallbackMode: (m: 'phone' | 'video') => void; waitMin: number;
  onChange: () => void; onSend: () => void;
}) {
  const remote = p.mode !== 'clinic';
  type Row = [string, React.ReactNode];
  const rows: Row[] = [
    ['For', p.who ? <>{p.who.name} <span className="text-slate-500 font-normal">· {RELATION_LABEL[p.who.relation]} · {p.who.age ?? '—'}y</span></> : '—'],
    ['Problem', p.complaint],
    ['Doctor', p.doctor || p.specialty || 'Any doctor (general physician is fine)'],
    ['How', remote ? (p.mode === 'phone' ? 'Phone call — the doctor calls your registered number' : 'Video call — the doctor sends a link') : 'Visit the clinic'],
    ['When', p.when],
  ];
  if (!remote) rows.push(['Where', <>{p.where} <span className="text-slate-500 font-normal">· within {p.withinKm} km{p.maxFee ? ` · fee up to ₹${p.maxFee}` : ''}</span></>]);
  return (
    <Modal open onClose={p.onChange} size="sm" title="Is this right?"
      footer={<div className="grid grid-cols-2 gap-2 w-full">
        <button type="button" className="btn-secondary justify-center" onClick={p.onChange}>Change</button>
        <button type="button" className="btn-primary justify-center" onClick={p.onSend}><Send className="w-4 h-4" /> Yes, send</button>
      </div>}>
      <dl className="space-y-2.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[72px_1fr] gap-2">
            <dt className="text-slate-500">{k}</dt><dd className="font-semibold text-slate-900 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {!remote && !p.doctor && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
          <div className="text-sm font-bold text-slate-900">If no clinic doctor accepts</div>
          <label className="flex gap-2 items-start text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={p.fallbackOn} onChange={e => p.setFallbackOn(e.target.checked)} />
            <span>
              Also ask doctors by phone or video if no clinic doctor nearby accepts within {p.waitMin} minutes — doctors across India, those online now first.
              <span className="block text-xs text-slate-500 mt-0.5">I agree to consult by phone or video if such a doctor accepts. The doctor may ask me to visit in person if needed.</span>
            </span>
          </label>
          {p.fallbackOn && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Call type">
              {([['phone', 'Phone call', Phone], ['video', 'Video call', Video]] as const).map(([m, label, Icon]) => (
                <button key={m} type="button" role="radio" aria-checked={p.fallbackMode === m} onClick={() => p.setFallbackMode(m)}
                  className={cn('rounded-lg border px-3 py-2 text-sm flex items-center justify-center gap-1.5', p.fallbackMode === m ? 'bg-teal-600 border-teal-600 text-white font-semibold' : 'border-slate-300 text-slate-700 bg-white')}>
                  <Icon className="w-4 h-4" /> {label}
                </button>
              ))}
            </div>
          )}
          {!p.fallbackOn && <p className="text-xs text-slate-500">Not ticked: only clinic doctors are asked.</p>}
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">Doctors see the age, sex and problem. Your name and phone only after one accepts.</p>
    </Modal>
  );
}

function readDraft(): { f: Record<string, unknown>; mode: CareMode; consent: boolean; fallbackOn: boolean; fallbackMode: 'phone' | 'video';
  g: GuestWho; pin: { lat: number; lng: number } | null; place: { label: string; at: string; accuracy: number } | null } | null {
  try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); return d && d.g && d.f ? d : null; } catch { return null; }
}
function clearDraft() { try { sessionStorage.removeItem(DRAFT); } catch { /* private mode */ } }

/** "Is this right?" for someone not signed in yet: the person as typed. */
function guestWho(g: GuestWho): PatientProfile {
  const me = g.forWhom === 'me';
  return { id: 'guest', relation: me ? 'self' : g.relation, name: (me ? g.yourName : g.theirName).trim(), dob: null,
    age: validAge(me ? g.age : g.theirAge) ? Number(me ? g.age : g.theirAge) : null, sex: ((me ? g.sex : g.theirSex) || 'Other') as PatientProfile['sex'],
    bloodGroup: '', allergies: [], phone: g.phone };
}

/** Who needs the doctor, typed by someone not signed in: themselves, or a family member (with their own name, age and sex). */
function GuestWhoFields({ g, set }: { g: GuestWho; set: <K extends keyof GuestWho>(k: K, v: GuestWho[K]) => void }) {
  const me = g.forWhom === 'me';
  const sexButtons = (value: string, onPick: (v: string) => void, label: string) => (
    <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label={label}>
      {SEX_CHOICES.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)}
          className={cn('rounded-lg border py-2 text-xs font-semibold', value === v ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-600')}>{l}</button>
      ))}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Who needs the doctor?">
        {([['me', 'Me'], ['other', 'Someone in my family']] as const).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={g.forWhom === v} onClick={() => set('forWhom', v)}
            className={cn('rounded-xl border px-3 py-2.5 text-sm font-semibold', g.forWhom === v ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>{l}</button>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="g-name">Your full name</label>
          <input id="g-name" className="input" autoComplete="name" value={g.yourName} onChange={e => set('yourName', e.target.value)} placeholder="As on your ID" />
        </div>
        <div>
          <label className="label" htmlFor="g-phone">Your mobile number</label>
          <input id="g-phone" className="input" type="tel" inputMode="numeric" autoComplete="tel" value={g.phone}
            onChange={e => set('phone', e.target.value.replace(/[^\d+\s]/g, ''))} placeholder="10-digit mobile" />
        </div>
      </div>
      {me ? (
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="g-age">Your age (years)</label>
            <input id="g-age" className="input" type="number" min={0} max={120} inputMode="numeric" value={g.age} onChange={e => set('age', e.target.value)} />
          </div>
          <div>
            <span className="label">Sex</span>
            {sexButtons(g.sex, v => set('sex', v), 'Your sex')}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="g-their-name">Patient's full name</label>
              <input id="g-their-name" className="input" value={g.theirName} onChange={e => set('theirName', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="g-rel">They are your</label>
              <select id="g-rel" className="input" value={g.relation} onChange={e => set('relation', e.target.value as Relation)}>
                {(['parent', 'spouse', 'child', 'sibling', 'other'] as const).map(r => <option key={r} value={r}>{RELATION_LABEL[r]}</option>)}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="g-their-age">Patient's age (years)</label>
              <input id="g-their-age" className="input" type="number" min={0} max={120} inputMode="numeric" value={g.theirAge} onChange={e => set('theirAge', e.target.value)} />
            </div>
            <div>
              <span className="label">Patient's sex</span>
              {sexButtons(g.theirSex, v => set('theirSex', v), "Patient's sex")}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** A new visitor's one tick: the Terms and Privacy Policy, and (for a call) the phone / video consent — same words as before. */
function AcceptAll({ remote, checked, onChange }: { remote: 'phone' | 'video' | null; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="card p-4 flex gap-3 items-start cursor-pointer">
      <input type="checkbox" className="mt-1 w-5 h-5 flex-none accent-teal-600" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="text-sm text-slate-700">
        <b className="text-slate-900">Accept all</b>
        <span className="block text-xs text-slate-600 mt-0.5 leading-relaxed">
          I agree to Vyasa's <a href="https://vyasaa.com/terms" target="_blank" rel="noreferrer" className="text-teal-700 font-semibold" onClick={e => e.stopPropagation()}>Terms</a> and{' '}
          <a href="https://vyasaa.com/privacy" target="_blank" rel="noreferrer" className="text-teal-700 font-semibold" onClick={e => e.stopPropagation()}>Privacy Policy</a>, and to my details being stored to provide this service.
          {remote && <> I agree to consult by {remote}. I understand the doctor may ask me to visit in person if needed, and some medicines can only be prescribed after an in-person visit.</>}
        </span>
      </span>
    </label>
  );
}
