import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ReadingsChart, type ChartPoint } from './ReadingsChart';
import { KIND_TITLE, LEVEL_STYLE, readingText, SUGAR_LABEL, verdict, whenText, type Reading, type SugarWhen } from '@/lib/readings';

const BLUE = '#257de0', ORANGE = '#f47230'; // validated pair (series 1, 2)

export function VerdictChip({ r, small }: { r: Reading; small?: boolean }) {
  const v = verdict(r);
  if (!v) return null;
  const st = LEVEL_STYLE[v.level];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border font-semibold', st.chip, small ? 'text-[11px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5')}>
      <span aria-hidden className="inline-block w-2 h-2 rounded-full" style={{ background: st.dot }} />
      <span aria-hidden>{st.icon}</span> {v.words}
    </span>
  );
}

/**
 * A person's readings: for each measure, the latest value in words, a chart over the
 * chosen days, and the list (the table view). Used by the patient, the doctor and
 * the shared summary.
 */
export function ReadingsBoard({ readings, days, onDelete, compact }: {
  readings: Reading[]; days: number; onDelete?: (r: Reading) => void; compact?: boolean;
}) {
  const [sugarWhen, setSugarWhen] = useState<SugarWhen | 'all'>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [now] = useState(() => Date.now()); // the chart's right edge: when the screen opened
  const to = now, from = to - days * 86_400_000;
  const inRange = readings.filter(r => new Date(r.takenAt).getTime() >= from);
  const kinds = (['bp', 'sugar', 'weight', 'spo2'] as const).filter(k => inRange.some(r => r.kind === k));
  if (!kinds.length) return <p className="text-sm text-slate-500 py-4 text-center">No readings in the last {days} days.</p>;

  return (
    <div className="space-y-4">
      {kinds.map(kind => {
        let list = inRange.filter(r => r.kind === kind);
        const sugarKinds = kind === 'sugar' ? [...new Set(list.map(r => r.sugarWhen ?? 'random'))] : [];
        const chosen: SugarWhen | 'all' = kind === 'sugar' && sugarKinds.length > 1 ? sugarWhen : 'all';
        const chartList = kind === 'sugar' && sugarKinds.length > 1
          ? list.filter(r => (r.sugarWhen ?? 'random') === (chosen === 'all' ? sugarKinds[0] : chosen))
          : list;
        if (kind === 'sugar' && sugarKinds.length > 1) list = list.filter(r => (r.sugarWhen ?? 'random') === (chosen === 'all' ? sugarKinds[0] : chosen));
        const latest = list[0];
        const points: ChartPoint[] = chartList.map(r => ({
          t: new Date(r.takenAt).getTime(),
          values: kind === 'bp' ? [r.systolic!, r.diastolic!] : [r.value!],
          label: kind === 'bp' ? `${r.systolic}/${r.diastolic}` : String(r.value),
          sub: kind === 'bp' ? (r.pulse ? `pulse ${r.pulse}` : undefined) : kind === 'sugar' ? SUGAR_LABEL[r.sugarWhen ?? 'random'] : undefined,
        }));
        const shownSugar = (chosen === 'all' ? sugarKinds[0] : chosen) as SugarWhen | undefined;
        const guides = kind === 'bp' ? [{ v: 140, label: '140' }, { v: 90, label: '90' }]
          : kind === 'sugar' ? [{ v: shownSugar === 'fasting' ? 100 : 140, label: shownSugar === 'fasting' ? '100 (fasting)' : '140' }]
            : kind === 'spo2' ? [{ v: 95, label: '95%' }] : [];
        return (
          <section key={kind} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">{KIND_TITLE[kind]}{kind === 'bp' && <span className="ml-1 text-xs font-normal text-slate-500">top (systolic) / bottom (diastolic)</span>}</h3>
                {latest && <p className="text-sm text-slate-600">Latest: <b className="text-slate-900">{readingText(latest)}</b> · {whenText(latest.takenAt)}</p>}
              </div>
              {latest && <VerdictChip r={latest} />}
            </div>
            {kind === 'sugar' && sugarKinds.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Which sugar reading">
                {sugarKinds.map(w => (
                  <button key={w} type="button" role="tab" aria-selected={(chosen === 'all' ? sugarKinds[0] : chosen) === w}
                    onClick={() => setSugarWhen(w)}
                    className={cn('rounded-full border px-3 py-1 text-xs font-semibold', (chosen === 'all' ? sugarKinds[0] : chosen) === w ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 text-slate-600')}>
                    {SUGAR_LABEL[w]}
                  </button>
                ))}
              </div>
            )}
            {points.length > 0 && (
              <ReadingsChart points={points} from={from} to={to}
                series={kind === 'bp' ? [{ name: 'Top', color: BLUE }, { name: 'Bottom', color: ORANGE }] : [{ name: KIND_TITLE[kind], color: BLUE }]}
                unit={kind === 'bp' ? 'mmHg' : kind === 'sugar' ? 'mg/dL' : kind === 'weight' ? 'kg' : '%'} guides={guides} height={compact ? 150 : 180} />
            )}
            <ul className="divide-y divide-slate-100">
              {list.slice(0, expanded[kind] ? 200 : compact ? 5 : 7).map(r => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-900">{readingText(r)}</span>
                    <span className="block text-xs text-slate-500">{whenText(r.takenAt)}{r.note ? ` · ${r.note}` : ''}</span>
                  </span>
                  <span className="flex items-center gap-1.5 flex-none">
                    <VerdictChip r={r} small />
                    {onDelete && (
                      <button type="button" aria-label={`Delete reading ${readingText(r)}`} onClick={() => onDelete(r)}
                        className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {list.length > (compact ? 5 : 7) && (
              <button type="button" className="text-sm font-semibold text-teal-700" onClick={() => setExpanded(x => ({ ...x, [kind]: !x[kind] }))}>
                {expanded[kind] ? 'Show fewer' : `Show all ${list.length}`}
              </button>
            )}
          </section>
        );
      })}
      <p className="text-xs text-slate-500">Ranges are general guides for adults. Your doctor may set different targets for you.</p>
    </div>
  );
}
