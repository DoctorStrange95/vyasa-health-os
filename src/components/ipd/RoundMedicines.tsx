import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Medication } from '@/types';
import { firstStarted, type RoundAct } from '@/lib/rxCourse';
import { FREQS, ROUTES } from '@/components/ipd/MedicationChart';

/** The orders a ward round works through: running first, then held, newest first. */
export function roundOrders(rx: Medication[]): Medication[] {
  return rx.filter(r => r.status === 'active' || r.status === 'held')
    .sort((a, b) => (a.status === b.status ? (b.time ?? '').localeCompare(a.time ?? '') : a.status === 'active' ? -1 : 1));
}

/** "Stop: Inj. X" lines for the round note, from what the doctor chose. */
export function roundChangeLines(rx: Medication[], acts: Record<string, RoundAct>): string[] {
  const out: string[] = [];
  for (const r of roundOrders(rx)) {
    const a = acts[r.id];
    if (!a) continue;
    if (a.act === 'change') out.push(`Change: ${r.drug} → ${[a.dose, a.route !== r.route ? a.route : '', a.frequency].filter(Boolean).join(' ')}`);
    else if (a.act === 'hold') out.push(`Hold: ${r.drug}${a.note ? ` (${a.note})` : ''}`);
    else if (a.act === 'resume') out.push(`Resume: ${r.drug}`);
    else out.push(`Stop: ${r.drug}${a.note ? ` (${a.note})` : ''}`);
  }
  return out;
}

const dayOf = (iso: string) => {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const ist = (ms: number) => Math.floor((ms + 5.5 * 3600_000) / 86400_000);
  return `Day ${ist(Date.now()) - ist(t) + 1}`;
};

/**
 * The ward medicine chart as a round sees it. Every running order continues
 * unless the doctor changes, holds or stops it; held ones stay held unless
 * resumed. Nothing is saved here: the round's Save applies it all at once.
 */
export function RoundMedicines({ rx, acts, onChange }: {
  rx: Medication[];
  acts: Record<string, RoundAct>;
  onChange: (next: Record<string, RoundAct>) => void;
}) {
  const orders = roundOrders(rx);
  const set = (id: string, a: RoundAct | null) => {
    const next = { ...acts };
    if (a) next[id] = a; else delete next[id];
    onChange(next);
  };
  const changed = Object.keys(acts).filter(id => orders.some(r => r.id === id)).length;

  if (orders.length === 0) {
    return <div className="rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-500">No medicines running on the ward chart yet. Add today's medicines below.</div>;
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-100">
        <div className="text-xs font-semibold text-slate-700">
          On the ward chart · {orders.filter(r => r.status === 'active').length} running
          {orders.some(r => r.status === 'held') && ` · ${orders.filter(r => r.status === 'held').length} held`}
        </div>
        <button type="button" onClick={() => onChange({})} disabled={changed === 0}
          className={cn('ml-auto inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold',
            changed === 0 ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-300 bg-white text-emerald-700 hover:bg-emerald-50')}>
          <Check className="w-3.5 h-3.5" /> {changed === 0 ? 'All continue' : 'Continue all'}
        </button>
      </div>
      <div className="divide-y divide-slate-100">
        {orders.map(r => {
          const a = acts[r.id];
          const held = r.status === 'held';
          const choice: string = a?.act ?? 'keep';
          const opts: [string, string, string][] = held
            ? [['keep', 'Keep held', 'bg-amber-100 text-amber-800'], ['resume', 'Resume', 'bg-emerald-100 text-emerald-800'], ['change', 'Change', 'bg-sky-100 text-sky-800'], ['stop', 'Stop', 'bg-red-100 text-red-700']]
            : [['keep', 'Continue', 'bg-emerald-100 text-emerald-800'], ['change', 'Change', 'bg-sky-100 text-sky-800'], ['hold', 'Hold', 'bg-amber-100 text-amber-800'], ['stop', 'Stop', 'bg-red-100 text-red-700']];
          const pick = (k: string) => {
            if (k === 'keep') return set(r.id, null);
            if (k === 'change') return set(r.id, { act: 'change', dose: r.dose ?? '', route: r.route || 'Oral', frequency: r.frequency || 'OD', duration: r.duration ?? '', instructions: r.instructions ?? '' });
            set(r.id, { act: k as 'hold' | 'stop' | 'resume' });
          };
          return (
            <div key={r.id} className={cn('px-3 py-2.5', choice === 'stop' && 'bg-red-50/60', choice === 'hold' && 'bg-amber-50/60', choice === 'change' && 'bg-sky-50/60', held && choice === 'keep' && 'bg-amber-50/30')}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <div className={cn('text-sm font-semibold text-slate-900', choice === 'stop' && 'line-through text-slate-400')}>
                    {r.drug} <span className="font-normal">{[r.dose, r.route, r.frequency].filter(Boolean).join(' · ')}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {[dayOf(firstStarted(r, rx)), r.duration, r.instructions, held && `Held${r.statusNote ? `: ${r.statusNote}` : ''}`].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <div className="grid grid-cols-4 w-full sm:w-auto sm:inline-flex flex-shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 text-xs" role="group" aria-label={`${r.drug}: what to do`}>
                  {opts.map(([k, l, tone]) => (
                    <button key={k} type="button" onClick={() => pick(k)} aria-pressed={choice === k}
                      className={cn('rounded-md px-2 py-1.5 sm:py-1 font-semibold whitespace-nowrap', choice === k ? tone : 'text-slate-500 hover:text-slate-800')}>{l}</button>
                  ))}
                </div>
              </div>
              {a?.act === 'change' && (
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input className="input !py-1.5 text-sm" value={a.dose} onChange={e => set(r.id, { ...a, dose: e.target.value })} placeholder="Dose" aria-label={`${r.drug} new dose`} autoFocus />
                  <select className="input !py-1.5 text-sm" value={a.route} onChange={e => set(r.id, { ...a, route: e.target.value })} aria-label="Route">
                    {[...new Set([a.route, ...ROUTES])].filter(Boolean).map(x => <option key={x}>{x}</option>)}
                  </select>
                  <select className="input !py-1.5 text-sm" value={a.frequency} onChange={e => set(r.id, { ...a, frequency: e.target.value })} aria-label="Frequency">
                    {[...new Set([a.frequency, ...FREQS])].filter(Boolean).map(x => <option key={x}>{x}</option>)}
                  </select>
                  <input className="input !py-1.5 text-sm" value={a.duration} onChange={e => set(r.id, { ...a, duration: e.target.value })} placeholder="Duration" aria-label="Duration" />
                  <input className="input !py-1.5 text-sm col-span-2 sm:col-span-1" value={a.instructions} onChange={e => set(r.id, { ...a, instructions: e.target.value })} placeholder="Instructions" aria-label="Instructions" />
                </div>
              )}
              {(a?.act === 'hold' || a?.act === 'stop') && (
                <input className="input !py-1.5 text-sm mt-2" value={a.note ?? ''} onChange={e => set(r.id, { ...a, note: e.target.value })}
                  placeholder={a.act === 'hold' ? 'Why hold? (optional) — e.g. NPO for procedure, BP low' : 'Why stop? (optional) — e.g. course complete, culture sensitive to another'} aria-label="Reason" />
              )}
            </div>
          );
        })}
      </div>
      <div className="px-3 py-1.5 border-t border-slate-100 text-[11px] text-slate-500">
        {changed === 0 ? 'No change today — every order continues as it is.' : `${changed} change${changed === 1 ? '' : 's'} on saving; the rest continue.`}
      </div>
    </div>
  );
}
