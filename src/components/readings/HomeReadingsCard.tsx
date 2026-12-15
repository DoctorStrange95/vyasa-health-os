import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { readingsApi, type Reading } from '@/lib/readings';
import { ReadingsBoard } from './ReadingsBoard';
import { cn } from '@/lib/utils';

/**
 * For the clinic: the readings the patient records at home (BP, sugar…), when they
 * share them live with this clinic. Shows nothing when there is nothing to show.
 */
export function HomeReadingsCard({ patientId, className }: { patientId: string; className?: string }) {
  const [data, setData] = useState<{ shared: boolean; readings: Reading[] } | null>(null);
  const [days, setDays] = useState(30);
  useEffect(() => {
    let alive = true;
    readingsApi.forPatient(patientId).then(r => { if (alive) setData(r); }).catch(() => {});
    return () => { alive = false; };
  }, [patientId]);
  if (!data?.shared || !data.readings.length) return null;
  return (
    <section className={cn('rounded-2xl border border-teal-200 bg-teal-50/40 p-4 space-y-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><HeartPulse className="w-4 h-4 text-teal-600" /> Home readings <span className="text-xs font-normal text-slate-500">shared live by the patient</span></h3>
        <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 text-xs font-semibold" role="tablist" aria-label="Period">
          {[7, 30, 90].map(d => (
            <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => setDays(d)}
              className={cn('px-2.5 py-1 rounded-md', days === d ? 'bg-slate-800 text-white' : 'text-slate-600')}>{d}d</button>
          ))}
        </div>
      </div>
      <ReadingsBoard readings={data.readings} days={days} compact />
    </section>
  );
}
