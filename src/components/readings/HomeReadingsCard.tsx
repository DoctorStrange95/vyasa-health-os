import { useEffect, useMemo, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { readingsApi, type Reading } from '@/lib/readings';
import { ReadingsBoard } from './ReadingsBoard';
import { useAppStore } from '@/store/useAppStore';
import { cn } from '@/lib/utils';
import type { Vitals } from '@/types';

const NO_VITALS: Vitals[] = [];

/** The clinic's own vitals as readings for the chart (BP, sugar, weight, SpO₂). */
function clinicReadings(vitals: Vitals[]): Reading[] {
  const out: Reading[] = [];
  for (const v of vitals) {
    if (v.id.startsWith('snap-')) continue;
    // The note written with the vitals, then who measured them.
    const note = [String(v.notes ?? '').trim(), v.recordedBy ? `by ${v.recordedBy}` : ''].filter(Boolean).join(' · ');
    const base = { profileId: '', takenAt: v.time, note, source: 'clinic' as const };
    const bp = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(String(v.bp ?? '').trim());
    if (bp) out.push({ ...base, id: `c-bp-${v.id}`, kind: 'bp', systolic: Number(bp[1]), diastolic: Number(bp[2]), pulse: v.pulse ?? null });
    if (v.sugar != null && Number(v.sugar) > 0) out.push({ ...base, id: `c-sg-${v.id}`, kind: 'sugar', value: Number(v.sugar), sugarWhen: v.sugarWhen ?? 'random' });
    if (v.weight != null && Number(v.weight) > 0) out.push({ ...base, id: `c-wt-${v.id}`, kind: 'weight', value: Number(v.weight) });
    if (v.spo2 != null && Number(v.spo2) > 0) out.push({ ...base, id: `c-o2-${v.id}`, kind: 'spo2', value: Number(v.spo2) });
  }
  return out;
}

/**
 * For the clinic: the patient's BP, sugar, weight and oxygen over time — what the
 * clinic measured and, when the patient shares them, the readings they take at
 * home — on one chart. Shows nothing when there is nothing to show.
 */
export function HomeReadingsCard({ patientId, className }: { patientId: string; className?: string }) {
  const [data, setData] = useState<{ shared: boolean; readings: Reading[] } | null>(null);
  const [days, setDays] = useState(30);
  const vitals = useAppStore(s => s.vitals[patientId] ?? NO_VITALS);
  useEffect(() => {
    let alive = true;
    readingsApi.forPatient(patientId).then(r => { if (alive) setData(r); }).catch(() => {});
    return () => { alive = false; };
  }, [patientId]);
  const home = useMemo(() => (data?.shared ? data.readings.map(r => ({ ...r, source: 'home' as const })) : []), [data]);
  const clinic = useMemo(() => clinicReadings(vitals), [vitals]);
  const all = useMemo(() => [...home, ...clinic], [home, clinic]);
  if (!all.length) return null;
  return (
    <section className={cn('rounded-2xl border border-teal-200 bg-teal-50/40 p-4 space-y-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><HeartPulse className="w-4 h-4 text-teal-600" /> Readings over time
          <span className="text-xs font-normal text-slate-500">{home.length && clinic.length ? 'at the clinic and at home' : home.length ? 'shared live by the patient from home' : 'measured at the clinic'}</span>
        </h3>
        <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 text-xs font-semibold" role="tablist" aria-label="Period">
          {/* 0: every reading — clinic visits can be months apart. */}
          {[7, 30, 90, 0].map(d => (
            <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => setDays(d)}
              className={cn('px-2.5 py-1 rounded-md', days === d ? 'bg-slate-800 text-white' : 'text-slate-600')}>{d ? `${d}d` : 'All'}</button>
          ))}
        </div>
      </div>
      <ReadingsBoard readings={all} days={days} compact signs onShowAll={() => setDays(0)} />
    </section>
  );
}
