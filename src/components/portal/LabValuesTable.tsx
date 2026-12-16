import { useMemo, useState } from 'react';
import { flagOf } from '@/lib/labs';
import { cn } from '@/lib/utils';
import type { RecordLab } from '@/lib/portal';

const dayOf = (l: RecordLab) => String(l.resultTime || l.orderedAt).slice(0, 10);
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });

/**
 * For the patient: their test values over time — a row per test, a column per date —
 * so a change is easy to see. Read-only; values come from the clinic and from labs.
 */
export function LabValuesTable({ labs }: { labs: RecordLab[] }) {
  const [all, setAll] = useState(false);
  const { rows, dates } = useMemo(() => {
    const cells = new Map<string, { name: string; unit?: string; ref?: string; byDay: Map<string, string> }>();
    const put = (name: string, day: string, value: string, unit?: string, ref?: string) => {
      if (!value.trim()) return;
      const k = name.trim().toLowerCase();
      const row = cells.get(k) ?? { name: name.trim(), unit, ref, byDay: new Map() };
      row.unit ||= unit; row.ref ||= ref;
      row.byDay.set(day, value.trim());
      cells.set(k, row);
    };
    for (const l of [...labs].sort((a, b) => dayOf(a).localeCompare(dayOf(b)))) {
      const day = dayOf(l);
      if (l.params?.length) l.params.forEach(p => put(p.name, day, p.value ?? '', p.unit, p.ref));
      else if (l.result && l.result.length <= 40) put(l.testName, day, l.result, l.unit, l.refRange);
    }
    const ds = [...new Set([...cells.values()].flatMap(r => [...r.byDay.keys()]))].sort();
    return { rows: [...cells.values()], dates: ds };
  }, [labs]);
  if (!rows.length) return null;
  const shown = all ? dates : dates.slice(-6);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900 text-sm">Test values over time</h3>
        {dates.length > 6 && (
          <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setAll(a => !a)}>{all ? 'Recent only' : `All ${dates.length} dates`}</button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="text-[11px] text-slate-500">
            <tr>
              <th className="text-left px-2 py-1.5 sticky left-0 bg-white min-w-[120px]">Test</th>
              {shown.map(d => <th key={d} className="px-2 py-1.5 text-center whitespace-nowrap">{fmtDay(d)}</th>)}
              <th className="text-left px-2 py-1.5">Normal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(r => (
              <tr key={r.name}>
                <td className="px-2 py-1.5 sticky left-0 bg-white font-semibold text-slate-800">{r.name}{r.unit ? <span className="font-normal text-[11px] text-slate-500"> ({r.unit})</span> : null}</td>
                {shown.map(d => {
                  const v = r.byDay.get(d) ?? '';
                  const f = flagOf(v, r.ref);
                  return (
                    <td key={d} className={cn('px-2 py-1.5 text-center whitespace-nowrap', f && 'bg-red-50 text-red-700 font-bold')}>
                      {v || <span className="text-slate-300">—</span>}{f ? <span className="text-[10px] ml-0.5">{f === 'H' ? '↑ High' : '↓ Low'}</span> : null}
                    </td>
                  );
                })}
                <td className="px-2 py-1.5 text-xs text-slate-500 whitespace-nowrap">{r.ref ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">Red means outside the usual range. Your doctor may set different targets for you.</p>
    </section>
  );
}
