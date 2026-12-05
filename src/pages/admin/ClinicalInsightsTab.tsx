import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';

interface Insights {
  days: number;
  totals: { consultations: number; doctors: number; withDiagnosisPct: number; withPrescriptionPct: number; avgMedicines: number; antibioticPct: number; polypharmacyPct: number };
  topDiagnoses: { name: string; count: number; pct: number; topDrugs: { name: string; pct: number }[] }[];
  topDrugs: { name: string; count: number; pct: number; antibiotic: boolean; forDiagnoses: string[] }[];
  trend: { buckets: string[]; unit: 'week' | 'month'; series: { name: string; values: number[] }[] };
  byAge: { band: string; diagnoses: number; top: { name: string; pct: number }[] }[];
  byGender: { name: string; count: number; pct: number }[];
  byState: { state: string; consultations: number; topDiagnosis: string }[];
  antibioticByDiagnosis: { name: string; cases: number; pct: number }[];
}

const PERIODS: [number, string][] = [[30, '30 days'], [90, '90 days'], [365, '1 year']];
// One hue throughout: every chart here is a single series, so colour carries magnitude only.
const BAR = '#0d9488';

function Card({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-slate-200 bg-white p-4', className)}>
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      {note && <p className="text-xs text-slate-500 mt-0.5">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Ranked horizontal bars; the label and value sit in text, the bar only shows size. */
function RankedBars({ rows, max }: { rows: { key: string; label: React.ReactNode; value: number; valueText: string; hint: string }[]; max: number }) {
  return (
    <ol className="space-y-1">
      {rows.map((r, i) => (
        <li key={r.key} title={r.hint} className="group rounded-lg px-1.5 py-1 hover:bg-slate-50">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate text-slate-800"><span className="text-slate-400 tabular-nums mr-1.5">{i + 1}</span>{r.label}</span>
            <span className="flex-none tabular-nums text-slate-600 text-xs">{r.valueText}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full" style={{ width: r.value > 0 ? `${Math.max(2, (r.value / (max || 1)) * 100)}%` : 0, background: BAR }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One small line chart per diagnosis — same scale, so they compare. */
function TrendMultiples({ trend }: { trend: Insights['trend'] }) {
  const max = Math.max(1, ...trend.series.flatMap(s => s.values));
  const W = 220, H = 64, pad = 4;
  const n = trend.buckets.length;
  const x = (i: number) => pad + (n <= 1 ? 0 : (i / (n - 1)) * (W - pad * 2));
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const label = (b: string) => (trend.unit === 'week' ? `Week of ${formatDate(b)}` : new Date(b + '-01').toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }));
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {trend.series.map(s => (
        <figure key={s.name} className="rounded-xl border border-slate-100 p-2.5">
          <figcaption className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 truncate">{s.name}</span>
            <span className="text-slate-500 tabular-nums flex-none">{s.values.reduce((a, b) => a + b, 0)} total</span>
          </figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-16 mt-1" role="img" aria-label={`${s.name} per ${trend.unit}`}>
            <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="#e2e8f0" strokeWidth="1" />
            <polyline fill="none" stroke={BAR} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
              points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            {s.values.map((v, i) => (
              <g key={i}>
                {/* Wide invisible target so hovering anywhere near a point shows its value. */}
                <rect x={x(i) - (W / Math.max(n, 1)) / 2} y={0} width={W / Math.max(n, 1)} height={H} fill="transparent">
                  <title>{`${label(trend.buckets[i])}: ${v}`}</title>
                </rect>
                {i === s.values.length - 1 && <circle cx={x(i)} cy={y(v)} r="3" fill={BAR} stroke="#fff" strokeWidth="2" />}
              </g>
            ))}
          </svg>
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>{trend.buckets[0] ? label(trend.buckets[0]) : ''}</span><span>{trend.buckets[n - 1] ? label(trend.buckets[n - 1]) : ''}</span>
          </div>
        </figure>
      ))}
    </div>
  );
}

export function ClinicalInsightsTab() {
  const [days, setDays] = useState(90);
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api.get<Insights>(`/admin/clinical-insights?days=${days}`)
      .then(d => { if (alive) { setData(d); setError(''); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [days]);

  const t = data?.totals;
  const tiles = t ? [
    { l: 'Consultations', v: t.consultations.toLocaleString('en-IN') },
    { l: 'Doctors consulting', v: t.doctors },
    { l: 'With a diagnosis', v: `${t.withDiagnosisPct}%` },
    { l: 'Medicines per prescription', v: t.avgMedicines },
    { l: 'Prescriptions with an antibiotic', v: `${t.antibioticPct}%` },
    { l: 'Prescriptions with 5+ medicines', v: `${t.polypharmacyPct}%` },
  ] : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-800">Clinical insights</h2>
          <p className="text-xs text-slate-500">What Vyasa doctors diagnose and prescribe. Counts only — no patient is identifiable. Test accounts excluded.</p>
        </div>
        <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Period">
          {PERIODS.map(([d, l]) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => { setLoading(true); setDays(d); }}
              className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold', days === d ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500')}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && !data && <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Analysing consultations…</p>}

      {data && data.totals.consultations === 0 && (
        <p className="text-sm text-slate-500">No consultations in this period.</p>
      )}

      {data && data.totals.consultations > 0 && (
        <div className={cn('space-y-4 transition-opacity', loading && 'opacity-60')}>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {tiles.map(x => (
              <div key={x.l} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[11px] font-semibold text-slate-500 leading-tight">{x.l}</div>
                <div className="text-2xl font-black text-slate-900 tabular-nums mt-1">{x.v}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Most common diagnoses" note="Share of consultations that had a diagnosis. Shorthand is merged (URTI, U.R.T.I. → one).">
              <RankedBars max={data.topDiagnoses[0]?.count ?? 1} rows={data.topDiagnoses.slice(0, 15).map(d => ({
                key: d.name, label: d.name, value: d.count, valueText: `${d.count} · ${d.pct}%`,
                hint: d.topDrugs.length ? `Usually prescribed: ${d.topDrugs.map(x => `${x.name} (${x.pct}%)`).join(', ')}` : d.name,
              }))} />
            </Card>
            <Card title="Most prescribed medicines" note="Share of prescriptions containing the medicine. Strength and form are merged.">
              <RankedBars max={data.topDrugs[0]?.count ?? 1} rows={data.topDrugs.slice(0, 15).map(d => ({
                key: d.name,
                label: <>{d.name}{d.antibiotic && <span className="ml-1.5 text-[10px] font-bold uppercase text-slate-500 border border-slate-300 rounded px-1">Antibiotic</span>}</>,
                value: d.count, valueText: `${d.count} · ${d.pct}%`,
                hint: d.forDiagnoses.length ? `Mostly for: ${d.forDiagnoses.join(', ')}` : d.name,
              }))} />
            </Card>
          </div>

          <Card title="What is prescribed for each diagnosis" note="The medicines most often given for the top diagnoses, as a share of those consultations.">
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {data.topDiagnoses.slice(0, 10).map(d => (
                <div key={d.name} className="text-sm">
                  <div className="font-semibold text-slate-800">{d.name} <span className="font-normal text-slate-500">· {d.count}</span></div>
                  <div className="text-slate-600">{d.topDrugs.length ? d.topDrugs.map(x => `${x.name} ${x.pct}%`).join(' · ') : 'No medicines recorded'}</div>
                </div>
              ))}
            </div>
          </Card>

          {data.trend.series.length > 0 && data.trend.buckets.length > 1 && (
            <Card title={`Top diagnoses per ${data.trend.unit}`} note={`Same scale in every panel. Hover for values. The latest ${data.trend.unit} is still in progress.`}>
              <TrendMultiples trend={data.trend} />
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Antibiotic use by diagnosis" note="Share of consultations for each diagnosis where an antibiotic was prescribed (5+ cases). High rates in usually-viral illness — colds, viral fever, gastroenteritis — are worth a look.">
              {data.antibioticByDiagnosis.length ? (
                <RankedBars max={100} rows={data.antibioticByDiagnosis.map(a => ({
                  key: a.name, label: a.name, value: a.pct, valueText: `${a.pct}% of ${a.cases}`, hint: `${a.pct}% of ${a.cases} consultations`,
                }))} />
              ) : <p className="text-sm text-slate-500">Not enough cases yet.</p>}
            </Card>
            <Card title="By age group" note="Top diagnoses in each age band.">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2">Age</th><th className="py-1 pr-2">Diagnoses</th><th className="py-1">Most common</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {data.byAge.map(a => (
                    <tr key={a.band}>
                      <td className="py-1.5 pr-2 font-semibold text-slate-700 whitespace-nowrap">{a.band}</td>
                      <td className="py-1.5 pr-2 tabular-nums text-slate-600">{a.diagnoses}</td>
                      <td className="py-1.5 text-slate-700">{a.top.length ? a.top.map(x => `${x.name} (${x.pct}%)`).join(', ') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-slate-500 mt-2">{data.byGender.map(g => `${g.name} ${g.pct}%`).join(' · ')}</p>
            </Card>
          </div>

          <Card title="By state" note="Consultations and the most common diagnosis, by the clinic's state.">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2">State</th><th className="py-1 pr-2">Consultations</th><th className="py-1">Most common diagnosis</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.byState.map(s => (
                  <tr key={s.state}>
                    <td className="py-1.5 pr-2 text-slate-800">{s.state}</td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-600">{s.consultations}</td>
                    <td className="py-1.5 text-slate-700">{s.topDiagnosis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
