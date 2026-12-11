import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2, MapPin, Search, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { opsApi, type OpsPlace } from '@/lib/crm';

/** Each place: patient demand against doctors, pharmacies and labs — and what's missing. */
export default function PlacesView() {
  const [data, setData] = useState<{ places: OpsPlace[]; needHelp: number } | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  useEffect(() => {
    let alive = true;
    opsApi.places().then(r => { if (alive) setData(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.places ?? []).filter(p => (all || p.score > 0) && (!t || p.city.toLowerCase().includes(t)));
  }, [data, all, q]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!data) return <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Places</h1>
        <p className="text-sm text-slate-500">Where patients are looking for care, and whether there's a doctor, pharmacy and lab on Vyasa to give it. Last 30 days.</p>
      </div>

      <div className="rounded-3xl bg-white border border-slate-200 p-3 flex flex-wrap items-center gap-2">
        <div className="flex rounded-2xl bg-slate-100 p-1">
          <button type="button" onClick={() => setAll(false)} className={cn('rounded-xl px-3.5 py-1.5 text-sm font-semibold', !all ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>Need attention <span className="text-amber-600">{data.needHelp}</span></button>
          <button type="button" onClick={() => setAll(true)} className={cn('rounded-xl px-3.5 py-1.5 text-sm font-semibold', all ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>All places <span className="text-slate-400">{data.places.length}</span></button>
        </div>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9" placeholder="Find a city or town" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a place" />
        </div>
      </div>

      {shown.length === 0 && <div className="rounded-3xl bg-white border border-slate-200 py-12 text-center text-sm text-slate-500">{all ? 'No places yet.' : 'No place needs attention right now.'}</div>}

      <div className="space-y-3">
        {shown.map(p => (
          <article key={p.city} className={cn('rounded-3xl bg-white border p-4', p.score > 0 ? 'border-amber-200' : 'border-slate-200')}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[220px]">
                <h2 className="font-bold text-slate-900 flex items-center gap-1.5"><MapPin className="w-4 h-4 text-teal-600" /> {p.city}</h2>
                {p.reasons.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {p.reasons.map(r => <span key={r} className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5"><AlertTriangle className="w-3 h-3" />{r}</span>)}
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <Link to={`/crm/people?q=${encodeURIComponent(p.city)}`} className="btn-secondary btn-sm"><Users className="w-3.5 h-3.5" /> People here</Link>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {[
                ['Doctor requests', `${p.requests}`, p.unanswered ? `${p.unanswered} unanswered` : p.requests ? `${p.answered} answered` : ''],
                ['Searching now', `${p.searching}`, ''],
                ['Doctors', `${p.doctors}`, p.remoteDoctors ? `${p.remoteDoctors} do phone/video` : ''],
                ['Pharmacies', `${p.pharmacies}`, p.waitingPharmacy ? `${p.waitingPharmacy} waiting for one` : ''],
                ['Labs', `${p.labs}`, p.waitingLab ? `${p.waitingLab} waiting for one` : ''],
                ['Patients', `${p.patients}`, ''],
              ].map(([label, value, sub]) => {
                const bad = (label === 'Doctors' && p.requests > 0 && !p.doctors) || (label === 'Pharmacies' && p.waitingPharmacy > 0 && !p.pharmacies) || (label === 'Labs' && p.waitingLab > 0 && !p.labs);
                return (
                  <div key={label} className={cn('rounded-2xl p-2.5', bad ? 'bg-red-50' : 'bg-slate-50')}>
                    <div className={cn('text-xl font-black tabular-nums', bad ? 'text-red-600' : 'text-slate-900')}>{value}</div>
                    <div className="text-[11px] font-semibold text-slate-500">{label}</div>
                    {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
                  </div>
                );
              })}
            </div>
          </article>
        ))}
      </div>
      <p className="text-[11px] text-slate-400">Places come from the city patients and partners entered; spelling differences show as separate places.</p>
    </div>
  );
}
