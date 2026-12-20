import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ReadingsChart, type ChartPoint } from './ReadingsChart';
import { KIND_TITLE, LEVEL_STYLE, readingText, SUGAR_LABEL, verdict, whenText, type Reading, type SugarWhen } from '@/lib/readings';

const BLUE = '#257de0', ORANGE = '#f47230'; // validated pair (series 1, 2)
const DAY = 86_400_000;
const KINDS = ['bp', 'sugar', 'weight', 'spo2'] as const;
type Kind = (typeof KINDS)[number];

/** The sign for a verdict: ↑ high, ↓ low (doubled when very), ✓ normal. */
const signOf = (dir: 'up' | 'down' | undefined, level: string) =>
  !dir ? '✓' : (dir === 'up' ? '↑' : '↓').repeat(level === 'critical' ? 2 : 1);

/**
 * How a reading compares with the usual range. In words (for patients), or with
 * `signs` just an arrow in the level's colour, the words kept for hover and screen readers.
 */
export function VerdictChip({ r, small, signs }: { r: Reading; small?: boolean; signs?: boolean }) {
  const v = verdict(r);
  if (!v) return null;
  const st = LEVEL_STYLE[v.level];
  if (signs) return (
    <span title={v.words} aria-label={v.words} role="img"
      className={cn('inline-flex items-center justify-center rounded-full border font-bold leading-none', st.chip, small ? 'text-xs min-w-[1.75rem] h-6 px-1.5' : 'text-sm min-w-[2rem] h-7 px-2')}>
      {signOf(v.dir, v.level)}
    </span>
  );
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border font-semibold', st.chip, small ? 'text-[11px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5')}>
      <span aria-hidden className="inline-block w-2 h-2 rounded-full" style={{ background: st.dot }} />
      <span aria-hidden>{st.icon}</span> {v.words}
    </span>
  );
}

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/**
 * The time axis for a period of `days` (0: all the readings): it starts on the day
 * of the first reading and runs forward, so the coming days are visible. Once the
 * readings go back further than the period, it shows the last `days` up to today.
 */
function windowFor(first: number, now: number, days: number): { from: number; to: number } {
  const start = startOfDay(first);
  const span = days > 0 ? days * DAY : Math.max(now - start, 7 * DAY);
  if (now - start > span) return { from: now - span, to: now + DAY / 2 };
  if (days <= 0 && now - start >= 7 * DAY) return { from: start, to: now + DAY / 2 };
  // A few days of readings: those days and about as many ahead (at least a week),
  // not a whole empty period that squeezes the readings into one corner.
  const used = Math.max(now - start, DAY);
  return { from: start, to: start + Math.min(span, Math.max(7 * DAY, used * 2)) };
}

/**
 * A person's readings, one measure at a time (tabs: blood pressure, sugar, weight,
 * oxygen — those that have readings): the latest value in words, a chart, and the
 * list. Used by the patient, the doctor (with the clinic's own readings too) and
 * the shared summary.
 */
export function ReadingsBoard({ readings, days, onDelete, compact, signs, onShowAll }: {
  readings: Reading[]; days: number; onDelete?: (r: Reading) => void; compact?: boolean;
  /** Arrows (↑ ↓ ✓) beside the readings instead of words — for the clinic. */
  signs?: boolean;
  /** Offered when older readings lie outside the period: show them all. */
  onShowAll?: () => void;
}) {
  const [sugarWhen, setSugarWhen] = useState<SugarWhen | null>(null);
  const [picked, setPicked] = useState<Kind | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [now] = useState(() => Date.now()); // when the screen opened

  const kinds = KINDS.filter(k => readings.some(r => r.kind === k));
  if (!kinds.length) return <p className="text-sm text-slate-500 py-4 text-center">No readings yet.</p>;
  const kind: Kind = picked && kinds.includes(picked) ? picked : kinds[0];

  let list = readings.filter(r => r.kind === kind).sort((a, b) => b.takenAt.localeCompare(a.takenAt));
  const sugarKinds = kind === 'sugar' ? [...new Set(list.map(r => r.sugarWhen ?? 'random'))] : [];
  const shownSugar = kind === 'sugar' ? (sugarWhen && sugarKinds.includes(sugarWhen) ? sugarWhen : sugarKinds[0]) : undefined;
  if (kind === 'sugar' && sugarKinds.length > 1) list = list.filter(r => (r.sugarWhen ?? 'random') === shownSugar);

  const first = Math.min(...list.map(r => new Date(r.takenAt).getTime()));
  const { from, to } = windowFor(first, now, days);
  // The list below shows the same readings as the chart.
  const inWindow = list.filter(r => new Date(r.takenAt).getTime() >= from);
  const older = list.length - inWindow.length;
  const latest = list[0];
  const mixed = new Set(list.map(r => r.source ?? 'home')).size > 1;
  const points: ChartPoint[] = inWindow.map(r => ({
    t: new Date(r.takenAt).getTime(),
    values: kind === 'bp' ? [r.systolic!, r.diastolic!] : [r.value!],
    label: kind === 'bp' ? `${r.systolic}/${r.diastolic}` : String(r.value),
    sub: kind === 'bp' ? (r.pulse ? `pulse ${r.pulse}` : undefined) : kind === 'sugar' ? SUGAR_LABEL[r.sugarWhen ?? 'random'] : undefined,
    src: r.source ?? 'home',
  }));
  const guides = kind === 'bp' ? [{ v: 140, label: 'limit 140' }, { v: 90, label: 'limit 90' }]
    : kind === 'sugar' ? [{ v: shownSugar === 'fasting' ? 100 : 140, label: `limit ${shownSugar === 'fasting' ? 100 : 140}` }]
      : kind === 'spo2' ? [{ v: 95, label: 'low below 95%' }] : [];
  const series = kind === 'bp' ? [{ name: 'Top (systolic)', color: BLUE }, { name: 'Bottom (diastolic)', color: ORANGE }] : [{ name: KIND_TITLE[kind], color: BLUE }];
  const max = compact ? 5 : 7;

  return (
    <div className="space-y-3">
      {kinds.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Which reading">
          {kinds.map(k => (
            <button key={k} type="button" role="tab" aria-selected={k === kind} onClick={() => { setPicked(k); setExpanded(false); }}
              className={cn('rounded-full border px-3 py-1.5 text-sm font-semibold', k === kind ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-teal-400')}>
              {KIND_TITLE[k]}
            </button>
          ))}
        </div>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">{KIND_TITLE[kind]}</h3>
            {latest && <p className="text-sm text-slate-600">Latest: <b className="text-slate-900">{readingText(latest)}</b> · {whenText(latest.takenAt)}{mixed ? ` · ${latest.source === 'clinic' ? 'clinic' : 'home'}` : ''}</p>}
          </div>
          {latest && <VerdictChip r={latest} signs={signs} />}
        </div>
        {kind === 'sugar' && sugarKinds.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Which sugar reading">
            {sugarKinds.map(w => (
              <button key={w} type="button" role="tab" aria-selected={shownSugar === w} onClick={() => setSugarWhen(w)}
                className={cn('rounded-full border px-3 py-1 text-xs font-semibold', shownSugar === w ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 text-slate-600')}>
                {SUGAR_LABEL[w]}
              </button>
            ))}
          </div>
        )}
        {/* Key: the lines, and the marks for home / clinic readings. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          {series.length > 1 && series.map(s => (
            <span key={s.name} className="inline-flex items-center gap-1.5"><span className="inline-block w-4 h-0.5 rounded" style={{ background: s.color }} />{s.name}</span>
          ))}
          {mixed && <>
            <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-500" /> Home</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm border-2 border-slate-500 bg-white" /> Clinic</span>
          </>}
        </div>
        {points.length > 0 ? (
          <ReadingsChart points={points} from={from} to={to} series={series}
            unit={kind === 'bp' ? 'mmHg' : kind === 'sugar' ? 'mg/dL' : kind === 'weight' ? 'kg' : '%'} guides={guides} height={compact ? 160 : 190} />
        ) : (
          <p className="text-sm text-slate-500 py-3 text-center">No {KIND_TITLE[kind].toLowerCase()} readings in this period.</p>
        )}
        {points.length === 1 && <p className="text-xs text-slate-500">The line starts with the next reading.</p>}
        <ul className="divide-y divide-slate-100">
          {inWindow.slice(0, expanded ? 200 : max).map(r => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-semibold text-slate-900">{readingText(r)}</span>
                <span className="block text-xs text-slate-500">{whenText(r.takenAt)}{mixed ? ` · ${r.source === 'clinic' ? 'Clinic' : 'Home'}` : ''}{r.note ? ` · ${r.note}` : ''}</span>
              </span>
              <span className="flex items-center gap-1.5 flex-none">
                <VerdictChip r={r} small signs={signs} />
                {onDelete && r.source !== 'clinic' && (
                  <button type="button" aria-label={`Delete reading ${readingText(r)}`} onClick={() => onDelete(r)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {inWindow.length > max && (
          <button type="button" className="text-sm font-semibold text-teal-700" onClick={() => setExpanded(x => !x)}>
            {expanded ? 'Show fewer' : `Show all ${inWindow.length}`}
          </button>
        )}
        {older > 0 && onShowAll && (
          <button type="button" className="block text-sm font-semibold text-teal-700" onClick={onShowAll}>
            {older} older reading{older > 1 ? 's' : ''} — show all
          </button>
        )}
      </section>
      <p className="text-xs text-slate-500">Ranges are general guides for adults. Your doctor may set different targets for you.</p>
    </div>
  );
}
