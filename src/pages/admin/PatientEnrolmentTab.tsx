import { useEffect, useState } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { DayBars } from '@/components/portal/DayBars';

interface Enrolment {
  days: number;
  totals: { accounts: number; today: number; last7: number; last30: number; prev30: number; profiles: number; family: number };
  byDay: { day: string; joined: number }[];
  activity: { booked: number; confirmed: number; prescribed: number; ordered: number };
  cities: { city: string; count: number }[]; noCity: number;
  recent: { id: number; name: string; city: string; joinedAt: string; profiles: number; booked: boolean }[];
}

const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className="text-2xl font-black text-slate-900 mt-0.5 tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
}

/** Super admin: how many patients are signing up in the patient app, and what they go on to do. */
export function PatientEnrolmentTab() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<Enrolment | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api.get<Enrolment>(`/admin/patient-enrolment?days=${days}`)
      .then(r => { if (alive) { setData(r); setError(''); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [days]);

  if (error) return <div className="card p-6 text-sm text-red-600">{error}</div>;
  if (!data) return <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>;

  const t = data.totals, a = data.activity;
  const trend = t.prev30 ? Math.round(((t.last30 - t.prev30) / t.prev30) * 100) : null;
  const pct = (n: number) => (t.accounts ? `${Math.round((n / t.accounts) * 100)}%` : '—');
  const funnel = [
    ['Signed up', t.accounts], ['Booked or asked for a consult', a.booked], ['Had a confirmed appointment', a.confirmed],
    ['Received a prescription', a.prescribed], ['Ordered medicines or tests', a.ordered],
  ] as const;
  const inRange = data.byDay.reduce((n, d) => n + d.joined, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><UserPlus className="w-5 h-5 text-teal-600" /> Patients signing up</h2>
          <p className="text-sm text-slate-500">Patient app accounts (one account can hold a whole family).</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Joined today" value={String(t.today)} />
        <Tile label="Last 7 days" value={String(t.last7)} />
        <Tile label="Last 30 days" value={String(t.last30)} sub={trend == null ? undefined : `${trend >= 0 ? '+' : ''}${trend}% vs the 30 days before`} />
        <Tile label="All patient accounts" value={t.accounts.toLocaleString('en-IN')} sub={`${t.profiles.toLocaleString('en-IN')} people incl. ${t.family.toLocaleString('en-IN')} family members`} />
      </div>

      <section className="card p-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h3 className="font-bold text-slate-900 text-sm">New patient accounts per day <span className="font-normal text-slate-500">· {inRange} in the last {data.days} days</span></h3>
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="tablist" aria-label="Period">
            {([7, 30, 90] as const).map(d => (
              <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => { setDays(d); setData(null); }}
                className={cn('px-2.5 py-1 rounded-lg text-xs font-semibold', days === d ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>{d} days</button>
            ))}
          </div>
        </div>
        <DayBars data={data.byDay.map(d => ({ day: d.day, value: d.joined }))} unit="sign-ups" unitOne="sign-up" />
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="card p-4">
          <h3 className="font-bold text-slate-900 text-sm mb-2">What they went on to do <span className="font-normal text-slate-500">· all time</span></h3>
          <div className="space-y-2">
            {funnel.map(([label, n]) => (
              <div key={label} className="text-sm">
                <div className="flex justify-between gap-2"><span className="text-slate-700">{label}</span><span className="font-semibold text-slate-900 tabular-nums">{n.toLocaleString('en-IN')} <span className="text-xs font-normal text-slate-500">{pct(n)}</span></span></div>
                <div className="h-1.5 rounded-full bg-slate-100 mt-0.5"><div className="h-full rounded-full bg-teal-600" style={{ width: t.accounts ? `${(n / t.accounts) * 100}%` : 0 }} /></div>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-4">
          <h3 className="font-bold text-slate-900 text-sm mb-2">Where they are</h3>
          {data.cities.length === 0 ? <p className="text-sm text-slate-500">No cities yet.</p> : (
            <ol className="space-y-1.5">
              {data.cities.map(c => (
                <li key={c.city} className="text-sm">
                  <div className="flex justify-between gap-2"><span className="text-slate-800">{c.city}</span><span className="font-semibold text-slate-900 tabular-nums">{c.count}</span></div>
                  <div className="h-1.5 rounded-full bg-slate-100 mt-0.5"><div className="h-full rounded-full bg-teal-600" style={{ width: `${(c.count / data.cities[0].count) * 100}%` }} /></div>
                </li>
              ))}
            </ol>
          )}
          {data.noCity > 0 && <p className="text-[11px] text-slate-500 mt-2">{data.noCity} account{data.noCity === 1 ? '' : 's'} without a city.</p>}
        </section>
      </div>

      <section className="card p-4">
        <h3 className="font-bold text-slate-900 text-sm mb-2">Latest sign-ups</h3>
        {data.recent.length === 0 ? <p className="text-sm text-slate-500">No patient accounts yet.</p> : (
          <div className="divide-y divide-slate-100">
            {data.recent.map(r => (
              <div key={r.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                <span className="font-semibold text-slate-900 min-w-[140px]">{r.name || 'Patient'}</span>
                <span className="text-slate-500">{r.city || '—'}</span>
                <span className="text-slate-500">{r.profiles} {r.profiles === 1 ? 'person' : 'people'}</span>
                <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', r.booked ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>{r.booked ? 'Has booked' : 'Not booked yet'}</span>
                <span className="ml-auto text-xs text-slate-500">{when(r.joinedAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
