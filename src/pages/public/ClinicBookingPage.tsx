import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Building2, ChevronRight, Clock, FlaskConical, Loader2, MapPin, Phone, Pill, Search, Stethoscope, Video } from 'lucide-react';
import { bareDoctorName } from '@/lib/portal';

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface ClinicDoctor {
  id: number; name: string; specialty: string; qualification: string; experience: number; slug: string; photo: string;
  fee: number | null; teleFee: number | null; inClinic: boolean; phone: boolean; video: boolean;
}
interface ClinicPage {
  id: string; name: string; branch: string; type: string; address: string; phone: string; map: string; fee: number | null;
  schedule: { day: number; open: boolean; sessions?: { start: string; end: string }[] }[];
  /** Every branch of this clinic / hospital (empty when there is just one). */
  branches?: { id: string; name: string; area: string }[];
  doctors: ClinicDoctor[]; shops: { kind: 'pharmacy' | 'lab'; name: string; homeService: boolean; hours: string }[];
}

const t12 = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; };
function hours(schedule: ClinicPage['schedule']): string {
  const open = schedule.filter(d => d.open).sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7));
  if (!open.length) return '';
  const times = (d: ClinicPage['schedule'][number]) => (d.sessions ?? []).map(s => `${t12(s.start)}–${t12(s.end)}`).join(', ');
  const groups: { from: number; to: number; t: string }[] = [];
  for (const d of open) {
    const last = groups[groups.length - 1];
    if (last && last.t === times(d) && (last.to + 1) % 7 === d.day) last.to = d.day; else groups.push({ from: d.day, to: d.day, t: times(d) });
  }
  return groups.map(g => `${DAYS[g.from]}${g.to !== g.from ? `–${DAYS[g.to]}` : ''}${g.t ? ` ${g.t}` : ''}`).join(' · ');
}
const initials = (n: string) => bareDoctorName(n).split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || 'D';

/** A clinic's / hospital's booking page: every doctor there, how to see them, and its pharmacy and lab. */
export default function ClinicBookingPage() {
  const { clinicId = '' } = useParams();
  const [d, setD] = useState<ClinicPage | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    let alive = true;
    fetch(`${API}/public/clinic/${encodeURIComponent(clinicId)}`)
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || 'Not found'); return j as ClinicPage; })
      .then(j => { if (alive) { setD(j); document.title = `${j.name} — book a doctor | Vyasa`; } })
      .catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'Not found'); });
    return () => { alive = false; };
  }, [clinicId]);

  if (err) return <div className="min-h-screen flex items-center justify-center p-6 text-center text-slate-600">{err}</div>;
  if (!d) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>;

  const t = q.trim().toLowerCase();
  const shown = d.doctors.filter(x => !t || [x.name, x.specialty, x.qualification].some(v => v.toLowerCase().includes(t)));
  const h = hours(d.schedule);
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-gradient-to-b from-teal-700 to-teal-600 text-white">
        <div className="max-w-3xl mx-auto px-5 pt-5 pb-8">
          <a href="https://www.vyasaa.com" className="inline-flex items-center gap-2 text-teal-50 text-sm font-semibold"><img src="/logo.svg" alt="" className="w-6 h-6 rounded-md" /> Vyasa</a>
          <div className="mt-6 flex items-start gap-3">
            <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center flex-none"><Building2 className="w-6 h-6" /></span>
            <div className="min-w-0">
              <h1 className="text-2xl font-black leading-tight">{d.name}</h1>
              {d.branch && <div className="text-teal-50 text-sm font-semibold">{d.branch}</div>}
              <div className="mt-2 space-y-1 text-sm text-teal-50">
                {d.address && <div className="flex items-start gap-1.5"><MapPin className="w-4 h-4 mt-0.5 flex-none" /> <span>{d.address}{d.map && <> · <a href={d.map} target="_blank" rel="noreferrer" className="underline font-semibold text-white">Directions</a></>}</span></div>}
                {h && <div className="flex items-start gap-1.5"><Clock className="w-4 h-4 mt-0.5 flex-none" /> {h}</div>}
                {d.phone && <a href={`tel:${d.phone}`} className="flex items-center gap-1.5 font-semibold text-white"><Phone className="w-4 h-4" /> {d.phone}</a>}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 -mt-4 pb-12 space-y-5">
        {/* One link for every branch: patients pick the one near them. */}
        {(d.branches?.length ?? 0) > 1 && (
          <nav aria-label="Choose a branch" className="rounded-3xl bg-white border border-slate-200 p-3">
            <div className="text-xs font-semibold text-slate-500 px-1 pb-2">Choose a branch · {d.branches!.length}</div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {d.branches!.map(b => (
                <Link key={b.id} to={`/book/${encodeURIComponent(b.id)}`} replace aria-current={b.id === d.id ? 'page' : undefined}
                  className={`flex-none rounded-2xl border px-3 py-2 text-left max-w-[16rem] ${b.id === d.id ? 'border-teal-500 bg-teal-50' : 'border-slate-200 hover:border-teal-300'}`}>
                  <div className={`text-sm font-bold truncate ${b.id === d.id ? 'text-teal-800' : 'text-slate-800'}`}>{b.name}</div>
                  {b.area && <div className="text-[11px] text-slate-500 truncate flex items-center gap-1"><MapPin className="w-3 h-3 flex-none" />{b.area}</div>}
                </Link>
              ))}
            </div>
          </nav>
        )}
        <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900">Our doctors · {d.doctors.length}</h2>
            {d.doctors.length > 4 && (
              <label className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input className="input !pl-9 !py-2 text-sm" placeholder="Doctor or specialty" value={q} onChange={e => setQ(e.target.value)} aria-label="Search doctors" />
              </label>
            )}
          </div>
          {shown.length === 0 && <p className="text-sm text-slate-500 py-6 text-center">{d.doctors.length ? 'No doctor matches that.' : 'Doctors will be listed here soon. Call us to book.'}</p>}
          <ul className="divide-y divide-slate-100">
            {shown.map(doc => (
              <li key={doc.id}>
                <Link to={`/dr/${doc.slug}?clinic=${encodeURIComponent(d.id)}`} className="flex items-center gap-3 py-3 group">
                  {doc.photo
                    ? <img src={doc.photo} alt="" className="w-14 h-14 rounded-full object-cover flex-none border border-slate-200" />
                    : <span className="w-14 h-14 rounded-full bg-teal-50 text-teal-800 font-bold flex items-center justify-center flex-none">{initials(doc.name)}</span>}
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-slate-900 truncate">{doc.name}</span>
                    <span className="block text-sm text-slate-600 truncate">{[doc.specialty, doc.qualification].filter(Boolean).join(' · ')}{doc.experience ? ` · ${doc.experience} yrs` : ''}</span>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {doc.inClinic && <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-teal-50 text-teal-800 px-2 py-0.5"><Stethoscope className="w-3 h-3" /> At {d.type === 'hospital' ? 'hospital' : 'clinic'}{doc.fee ? ` · ₹${doc.fee}` : ''}</span>}
                      {doc.phone && <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-sky-50 text-sky-800 px-2 py-0.5"><Phone className="w-3 h-3" /> Phone</span>}
                      {doc.video && <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-violet-50 text-violet-800 px-2 py-0.5"><Video className="w-3 h-3" /> Video{doc.teleFee ? ` · ₹${doc.teleFee}` : ''}</span>}
                      {!doc.inClinic && !doc.phone && !doc.video && <span className="text-[11px] font-semibold text-slate-500">Not taking online bookings</span>}
                    </span>
                  </span>
                  <span className="text-sm font-bold text-teal-700 inline-flex items-center gap-0.5 flex-none">Book <ChevronRight className="w-4 h-4" /></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {d.shops.length > 0 && (
          <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2">
            <h2 className="font-bold text-slate-900">Pharmacy & lab</h2>
            {d.shops.map(s => (
              <div key={s.name} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
                <span className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-teal-700 flex-none">{s.kind === 'lab' ? <FlaskConical className="w-5 h-5" /> : <Pill className="w-5 h-5" />}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-slate-900">{s.name}</span>
                  <span className="block text-xs text-slate-500">{s.kind === 'lab' ? (s.homeService ? 'Tests, with home sample collection' : 'Tests and reports') : (s.homeService ? 'Medicines, with home delivery' : 'Medicines')}{s.hours ? ` · ${s.hours}` : ''}</span>
                </span>
                <Link to={s.kind === 'lab' ? '/patient' : '/patient/orders'} className="btn-secondary btn-sm flex-none">{s.kind === 'lab' ? 'Book tests' : 'Order'}</Link>
              </div>
            ))}
            <p className="text-xs text-slate-500">Sign in or create a free patient account to send a prescription or book tests.</p>
          </section>
        )}

        <p className="text-center text-xs text-slate-500">Booking on <a href="https://www.vyasaa.com" className="font-semibold text-teal-700">Vyasa</a> — your prescriptions and reports stay on your phone.</p>
      </main>
    </div>
  );
}
