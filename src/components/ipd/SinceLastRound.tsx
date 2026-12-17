import { cn } from '@/lib/utils';
import type { Vitals } from '@/types';

const at = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Readings outside the usual range, so the eye goes to them first. */
function off(k: string, v: Vitals): boolean {
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  switch (k) {
    case 'bp': { const sys = Number(String(v.bp ?? '').split('/')[0]); return sys > 0 && (sys < 90 || sys > 180); }
    case 'pulse': { const x = n(v.pulse); return x !== null && (x > 110 || x < 50); }
    case 'temp': { const x = n(v.temp); return x !== null && (x < 45 ? x >= 37.8 : x >= 100); }
    case 'spo2': { const x = n(v.spo2); return x !== null && x < 94; }
    case 'rr': { const x = n(v.rr); return x !== null && (x > 24 || x < 10); }
    case 'sugar': { const x = n(v.sugar); return x !== null && (x > 250 || x < 70); }
    default: return false;
  }
}

const COLS: [keyof Vitals, string][] = [['bp', 'BP'], ['pulse', 'Pulse'], ['temp', 'Temp'], ['spo2', 'SpO₂'], ['rr', 'RR'], ['sugar', 'Sugar'], ['urineOutput', 'Urine ml']];

/**
 * A ward round starts with how the patient has been: the readings the nurses
 * recorded since the last round (or the last day), newest first.
 */
export function SinceLastRound({ vitals, since }: { vitals: Vitals[]; since?: string }) {
  const from = since ? new Date(since).getTime() : Date.now() - 24 * 3600_000;
  const rows = vitals.filter(v => new Date(v.time).getTime() > from).sort((a, b) => b.time.localeCompare(a.time)).slice(0, 8);
  if (rows.length === 0) return null;
  const cols = COLS.filter(([k]) => rows.some(r => r[k] !== undefined && r[k] !== null && r[k] !== ''));
  return (
    <div className="pt-4">
      <div className="text-xs font-semibold text-slate-600 mb-1.5">Since the last round <span className="font-normal text-slate-400">· {rows.length} reading{rows.length === 1 ? '' : 's'} by the nurses</span></div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-500"><tr><th className="text-left px-2 py-1.5">Time</th>{cols.map(([k, l]) => <th key={k} className="text-left px-2 py-1.5">{l}</th>)}<th className="text-left px-2 py-1.5">By</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(r => (
              <tr key={r.id}>
                <td className="px-2 py-1.5 text-slate-500 whitespace-nowrap">{at(r.time)}</td>
                {cols.map(([k]) => <td key={k} className={cn('px-2 py-1.5 font-semibold', off(k, r) ? 'text-red-600' : 'text-slate-800')}>{r[k] === undefined || r[k] === null ? '—' : String(r[k])}</td>)}
                <td className="px-2 py-1.5 text-slate-400 whitespace-nowrap">{r.recordedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
