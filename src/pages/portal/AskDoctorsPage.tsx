import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Crosshair, Loader2, Send } from 'lucide-react';
import {
  bookingApi, careApi, portalApi, CARE_WINDOWS, RELATION_LABEL,
  type CareRequest, type CareWindow, type PatientProfile,
} from '@/lib/portal';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';

const istDay = (offset: number) => new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** Patient asks doctors of a speciality nearby to see them in person; the first to accept gets the visit. */
export default function AskDoctorsPage() {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [f, setF] = useState({ profileId: '', specialty: '', complaint: '', date: istDay(0), window: 'any' as CareWindow, city: '', pincode: '', radiusKm: 10, maxFee: '' });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<CareRequest | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  useEffect(() => {
    let alive = true;
    portalApi.me().then(me => {
      if (!alive) return;
      const ps = me.profiles ?? [];
      setProfiles(ps);
      setF(x => ({ ...x, profileId: ps.find(p => p.relation === 'self')?.id ?? ps[0]?.id ?? '' }));
    }).catch(() => {});
    bookingApi.doctors({}).then(d => { if (alive) setSpecialties(d.filters.specialties); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  function shareLocation() {
    if (!navigator.geolocation) { setLocating('This device cannot share its location — enter your city or pincode'); return; }
    setLocating('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      p => { setPin({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocating(''); },
      () => setLocating('Location was not shared — enter your city or pincode instead'),
      { timeout: 10000, maximumAge: 300000 },
    );
  }

  async function send() {
    if (!f.profileId) { setError('Choose who needs to see the doctor'); return; }
    if (f.complaint.trim().length < 3) { setError('Write the problem in a few words'); return; }
    if (!pin && !f.city.trim() && f.pincode.replace(/\D/g, '').length !== 6) { setError('Use your location, or enter your city or 6-digit pincode'); return; }
    setError(''); setBusy(true);
    try {
      setSent(await careApi.create({
        profileId: f.profileId, specialty: f.specialty, complaint: f.complaint.trim(), date: f.date, window: f.window,
        lat: pin?.lat ?? null, lng: pin?.lng ?? null, city: f.city.trim(), pincode: f.pincode.replace(/\D/g, ''),
        radiusKm: f.radiusKm, maxFee: f.maxFee === '' ? null : Number(f.maxFee),
      }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send the request'); }
    finally { setBusy(false); }
  }

  if (sent) {
    return (
      <div className="min-h-screen bg-slate-50">
        <PortalHeader subtitle="Patient account" />
        <main className="max-w-xl mx-auto px-4 py-8">
          <div className="card p-6 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h1 className="text-xl font-extrabold text-slate-900">Sent to {sent.sentTo} doctor{sent.sentTo === 1 ? '' : 's'} near you</h1>
            <p className="text-sm text-slate-600">
              The first doctor to accept gives you a time at their clinic. You'll get an email, and it shows on your home page under
              <b> Requests to nearby doctors</b> and <b>My appointments</b>. If no one accepts by the end of {dayLabel(sent.date)}
              {sent.window !== 'any' ? ` ${sent.window}` : ''}, the request closes by itself.
            </p>
            <button type="button" className="btn-primary" onClick={() => navigate('/patient')}>Go to home</button>
          </div>
        </main>
      </div>
    );
  }

  const days = [0, 1, 2, 3, 4, 5, 6].map(istDay);
  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        <Link to="/patient" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600"><ArrowLeft className="w-4 h-4" /> Home</Link>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Ask nearby doctors</h1>
          <p className="text-sm text-slate-500">Your request goes to doctors near you. The first to accept gives you a time at their clinic. Doctors see the age, sex and problem — your name and phone only after one accepts.</p>
        </div>

        <section className="card p-4 space-y-3">
          <h2 className="font-bold text-slate-900">Who and what</h2>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Patient">
            {profiles.map(p => (
              <button key={p.id} type="button" role="radio" aria-checked={f.profileId === p.id} onClick={() => set('profileId', p.id)}
                className={cn('rounded-xl border px-3 py-2 text-sm text-left', f.profileId === p.id ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>
                <div className="font-semibold">{p.name}</div>
                <div className={cn('text-[11px]', f.profileId === p.id ? 'text-teal-100' : 'text-slate-500')}>{RELATION_LABEL[p.relation]} · {p.age ?? '—'}y</div>
              </button>
            ))}
          </div>
          <div>
            <label className="label">Kind of doctor</label>
            <select className="input" value={f.specialty} onChange={e => set('specialty', e.target.value)}>
              <option value="">Any doctor (general physician is fine)</option>
              {specialties.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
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
            {CARE_WINDOWS.map(([w, l]) => (
              <button key={w} type="button" role="radio" aria-checked={f.window === w} onClick={() => set('window', w)}
                className={cn('rounded-lg border px-3 py-2 text-sm', f.window === w ? 'bg-teal-600 border-teal-600 text-white font-semibold' : 'border-slate-300 text-slate-700')}>{l}</button>
            ))}
          </div>
        </section>

        <section className="card p-4 space-y-3">
          <h2 className="font-bold text-slate-900">Where</h2>
          <button type="button" className="btn-secondary w-full justify-center" onClick={shareLocation}>
            <Crosshair className="w-4 h-4" /> {pin ? 'Location shared ✓ — update' : 'Use my current location'}
          </button>
          {locating && <p className="text-xs text-slate-500">{locating}</p>}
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
                {[3, 5, 10, 20, 50].map(k => <option key={k} value={k}>{k} km</option>)}
              </select>
            </div>
            <div>
              <label className="label">Max fee (optional)</label>
              <input className="input" type="number" min={0} placeholder="₹ any" value={f.maxFee} onChange={e => set('maxFee', e.target.value)} />
            </div>
          </div>
          <p className="text-[11px] text-slate-500">Distance is used for clinics that have pinned their location; others are matched by city or pincode.</p>
        </section>

        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <button type="button" className="btn-primary w-full justify-center" disabled={busy} onClick={send}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send to nearby doctors
        </button>
      </main>
    </div>
  );
}
