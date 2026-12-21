import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, MapPin, Search, Stethoscope } from 'lucide-react';
import {
  bookingApi, portalApi, RELATION_LABEL, time12,
  type DirectoryDoctor, type DoctorProfile, type PatientProfile, type PortalBooking, type SlotDay,
} from '@/lib/portal';
import { pickActiveProfile } from '@/lib/activeProfile';
import { PROBLEM_REQUIRED, useProblemBox, useRequestComplaint } from '@/lib/requestComplaint';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';
import { ComingSoon } from '@/components/portal/ComingSoon';
import { SearchSelect } from '@/components/ui/SearchSelect';

const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** Patient books a doctor from their account: doctor → clinic → day & time → who → confirm. */
export default function BookDoctorPage() {
  const [params, setParams] = useSearchParams();
  const slug = params.get('doctor') ?? '';
  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        <Link to="/patient" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600"><ArrowLeft className="w-4 h-4" /> Home</Link>
        {slug
          ? <BookingForm slug={slug} onChangeDoctor={() => setParams({})} />
          : <FindDoctor onPick={s => setParams({ doctor: s })} />}
      </main>
    </div>
  );
}

function FindDoctor({ onPick }: { onPick: (slug: string) => void }) {
  const [q, setQ] = useState('');
  const [city, setCity] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [data, setData] = useState<{ doctors: DirectoryDoctor[]; filters: { cities: string[]; specialties: string[] } } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      bookingApi.doctors({ search: q.trim() || undefined, city: city || undefined, specialty: specialty || undefined })
        .then(d => { if (alive) { setData(d); setError(''); } })
        .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load doctors'); });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [q, city, specialty]);

  return (
    <>
      <h1 className="text-xl font-extrabold text-slate-900">Book a doctor</h1>
      <div className="card p-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9" placeholder="Doctor, speciality or clinic" value={q} onChange={e => setQ(e.target.value)} aria-label="Search doctors" />
        </div>
        <SearchSelect className="sm:w-56" value={specialty} onChange={setSpecialty} options={data?.filters.specialties ?? []} ariaLabel="Speciality"
          anyLabel="All specialities" placeholder="e.g. heart, skin, child…" />
        <SearchSelect className="sm:w-44" value={city} onChange={setCity} options={data?.filters.cities ?? []} ariaLabel="City"
          anyLabel="All cities" placeholder="Type a city…" />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data && !error && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {data && data.doctors.length === 0 && (
        <ComingSoon what={`${specialty ? `${specialty} ` : ''}doctors${q.trim() ? ` matching “${q.trim()}”` : ''}`} place={city} inviteUrl="https://app.vyasaa.com/register">
          <p className="font-semibold text-slate-800">Meanwhile, you can:</p>
          <Link to="/patient/ask?mode=video" className="btn-primary w-full justify-center">Consult by video — doctors across India</Link>
          {(q || city || specialty) && <button type="button" className="btn-secondary w-full justify-center" onClick={() => { setQ(''); setCity(''); setSpecialty(''); }}>Show all doctors</button>}
        </ComingSoon>
      )}
      <div className="space-y-2">
        {data?.doctors.map(d => (
          <button key={d.id} type="button" onClick={() => onPick(d.profileSlug)} disabled={!d.bookingOpen}
            className="card w-full p-3 flex items-center gap-3 text-left hover:border-teal-300 disabled:opacity-60 disabled:hover:border-slate-200">
            {d.profilePhotoUrl
              ? <img src={d.profilePhotoUrl} alt="" className="w-12 h-12 rounded-full object-cover flex-none" />
              : <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Stethoscope className="w-5 h-5" /></div>}
            <div className="flex-1 min-w-0">
              <div className="font-bold text-slate-900 truncate">{d.name}</div>
              <div className="text-xs text-slate-600 truncate">{[d.specialty, d.qualification].filter(Boolean).join(' · ')}</div>
              <div className="text-xs text-slate-500 truncate flex items-center gap-1"><MapPin className="w-3 h-3 flex-none" />{[d.clinicName, d.city].filter(Boolean).join(', ') || '—'}</div>
            </div>
            <div className="text-right flex-none">
              {d.consultationFee ? <div className="text-sm font-bold text-slate-900">₹{d.consultationFee}</div> : null}
              <div className={cn('text-[11px] font-semibold', d.bookingOpen ? 'text-teal-700' : 'text-slate-400')}>{d.bookingOpen ? 'Book →' : 'Not taking bookings'}</div>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

function BookingForm({ slug, onChangeDoctor }: { slug: string; onChangeDoctor: () => void }) {
  const navigate = useNavigate();
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [days, setDays] = useState<SlotDay[] | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [profileId, setProfileId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<PortalBooking | null>(null);
  // Asked "Consult a doctor" first? The booking starts with that problem.
  const problem = useProblemBox(useRequestComplaint(profileId), reason, setReason);

  useEffect(() => {
    let alive = true;
    Promise.all([bookingApi.doctor(slug), portalApi.me()]).then(([d, me]) => {
      if (!alive) return;
      setDoctor(d);
      setClinicId(d.clinics[0]?.id ?? '');
      const ps = me.profiles ?? [];
      setProfiles(ps);
      setProfileId(pickActiveProfile(ps)?.id ?? '');
    }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load this doctor'); });
    return () => { alive = false; };
  }, [slug]);

  // Days and free times for the chosen clinic. Resetting the picked time
  // happens where the clinic changes, not here.
  useEffect(() => {
    if (!doctor) return;
    let alive = true;
    bookingApi.slots(slug, clinicId || undefined)
      .then(r => { if (alive) setDays(r.days); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load times'); });
    return () => { alive = false; };
  }, [doctor, slug, clinicId]);

  const openDays = useMemo(() => (days ?? []).filter(d => d.slots.length > 0), [days]);
  const pickedDate = date && openDays.some(d => d.date === date) ? date : openDays[0]?.date ?? '';
  const times = openDays.find(d => d.date === pickedDate)?.slots ?? [];
  const clinic = doctor?.clinics.find(c => c.id === clinicId);
  const fee = clinic?.fee ?? doctor?.consultationFee ?? null;

  async function book() {
    if (!time) {
      setError('Tap a time above (e.g. 10:00 am) — then press Request booking.');
      document.getElementById('pick-time')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!profileId) { setError('Choose who the visit is for'); return; }
    if (!reason.trim()) {
      setError(PROBLEM_REQUIRED);
      document.getElementById('visit-problem')?.focus();
      return;
    }
    setError(''); setBusy(true);
    try {
      setDone(await bookingApi.book({ doctorSlug: slug, clinicId: clinicId || undefined, profileId, date: pickedDate, time, reason: reason.trim() }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not book');
      // The time may have just been taken — refresh the list.
      bookingApi.slots(slug, clinicId || undefined).then(r => { setDays(r.days); setTime(''); }).catch(() => {});
    } finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="card p-6 text-center space-y-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
        <h1 className="text-xl font-extrabold text-slate-900">Request sent</h1>
        <p className="text-sm text-slate-600">
          {done.patientName} with <b>{done.doctorName}</b> on <b>{dayLabel(done.date)}</b> at <b>{time12(done.time)}</b>.
          The clinic will confirm it — you'll get an email, and it shows under My appointments.
        </p>
        <button type="button" className="btn-primary" onClick={() => navigate('/patient')}>Go to My appointments</button>
      </div>
    );
  }

  if (!doctor) {
    return error
      ? <div className="card p-6 text-center space-y-3"><p className="text-sm text-red-600">{error}</p><button type="button" className="btn-secondary" onClick={onChangeDoctor}>Choose another doctor</button></div>
      : <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 flex items-center gap-3">
        {doctor.profilePhotoUrl
          ? <img src={doctor.profilePhotoUrl} alt="" className="w-14 h-14 rounded-full object-cover flex-none" />
          : <div className="w-14 h-14 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Stethoscope className="w-6 h-6" /></div>}
        <div className="flex-1 min-w-0">
          <div className="font-extrabold text-slate-900">{doctor.name}</div>
          <div className="text-sm text-slate-600">{[doctor.specialty, doctor.qualification].filter(Boolean).join(' · ')}</div>
        </div>
        <button type="button" className="text-sm font-semibold text-teal-700" onClick={onChangeDoctor}>Change</button>
      </div>

      {!doctor.acceptingPatients && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">This doctor is not taking bookings right now.</p>}

      {doctor.clinics.length > 1 && (
        <section className="card p-4 space-y-2">
          <h2 className="font-bold text-slate-900">Clinic</h2>
          {doctor.clinics.map(c => (
            <label key={c.id} className={cn('flex gap-3 items-start rounded-xl border p-3 cursor-pointer', clinicId === c.id ? 'border-teal-500 bg-teal-50' : 'border-slate-200')}>
              <input type="radio" name="clinic" className="mt-1" checked={clinicId === c.id} onChange={() => { setClinicId(c.id); setDays(null); setTime(''); setDate(''); }} />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">{c.name}{c.fee ? <span className="text-slate-500 font-normal"> · ₹{c.fee}</span> : null}</div>
                <div className="text-xs text-slate-500">{c.address}</div>
              </div>
            </label>
          ))}
        </section>
      )}

      <section id="pick-time" className={cn('card p-4 space-y-3', error.startsWith('Tap a time') && !time && 'ring-2 ring-amber-400')}>
        <h2 className="font-bold text-slate-900">Day & time{clinic && doctor.clinics.length === 1 ? <span className="font-normal text-sm text-slate-500"> · {clinic.name}</span> : null}</h2>
        {!days && <div className="py-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
        {days && openDays.length === 0 && <p className="text-sm text-slate-500">No free times in the next two weeks at this clinic.</p>}
        {openDays.length > 0 && (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1" role="radiogroup" aria-label="Day">
              {openDays.map(d => (
                <button key={d.date} type="button" role="radio" aria-checked={pickedDate === d.date} onClick={() => { setDate(d.date); setTime(''); }}
                  className={cn('flex-none rounded-xl border px-3 py-2 text-sm font-semibold', pickedDate === d.date ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>
                  {dayLabel(d.date)}<div className={cn('text-[10px] font-normal', pickedDate === d.date ? 'text-teal-100' : 'text-slate-500')}>{d.slots.length} free</div>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Time">
              {times.map(t => (
                <button key={t} type="button" role="radio" aria-checked={time === t} onClick={() => { setTime(t); setError(''); }}
                  className={cn('rounded-lg border px-2.5 py-1.5 text-sm', time === t ? 'bg-teal-600 border-teal-600 text-white font-semibold' : 'border-slate-300 text-slate-700')}>{time12(t)}</button>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-bold text-slate-900">Who is it for?</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Patient">
          {profiles.map(p => (
            <button key={p.id} type="button" role="radio" aria-checked={profileId === p.id} onClick={() => setProfileId(p.id)}
              className={cn('rounded-xl border px-3 py-2 text-sm text-left', profileId === p.id ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>
              <div className="font-semibold">{p.name}</div>
              <div className={cn('text-[11px]', profileId === p.id ? 'text-teal-100' : 'text-slate-500')}>{RELATION_LABEL[p.relation]} · {p.age ?? '—'}y</div>
            </button>
          ))}
          <Link to="/patient" className="rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500 flex items-center">+ Add family member</Link>
        </div>
        <div>
          <label className="label" htmlFor="visit-problem">What's the problem?</label>
          <input id="visit-problem" className="input" maxLength={300} placeholder="e.g. Fever for 3 days" value={reason} onChange={e => problem.onType(e.target.value)} />
          {problem.fromRequest && <p className="text-[11px] text-slate-500 mt-1">From your request to doctors — change it if you like.</p>}
        </div>
      </section>

      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-600">
          {time ? <><b>{dayLabel(pickedDate)}</b> at <b>{time12(time)}</b></> : <span className="text-amber-700 font-semibold">Tap a time above</span>}
          {fee ? <> · Fee <b>₹{fee}</b>, paid at the clinic</> : null}
        </div>
        <button type="button" className={cn('btn-primary', !time && 'opacity-80')} disabled={busy || !doctor.acceptingPatients} onClick={book}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Request booking
        </button>
      </div>
    </div>
  );
}
