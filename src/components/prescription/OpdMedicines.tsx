import { useState } from 'react';
import { History, Pill, Plus, Repeat, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { drugKey, formAndDrug, medLabel } from '@/lib/rxCourse';
import type { Medication, VisitRecord } from '@/types';

/** A medicine brought into today's prescription (the page turns it into a row). */
export type PickedDrug = VisitRecord['drugs'][number];

const short = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
const withDrugs = (v: VisitRecord) => (v.drugs ?? []).filter(d => d.drug?.trim());

/** A running medicine as a prescription line, with the form and strength it was last written with. */
export function fromRunning(r: Medication, visits: VisitRecord[]): PickedDrug {
  const k = drugKey(r.drug);
  const written = visits.flatMap(withDrugs).find(d => drugKey(d.drug) === k);
  return {
    form: written?.form, strength: written?.strength, puffs: written?.puffs,
    drug: r.drug, dose: r.dose, route: r.route || written?.route || 'Oral', frequency: r.frequency, duration: r.duration,
    instructions: r.instructions ?? '',
  };
}

/**
 * Where today's prescription starts from: the last one, what the patient takes
 * now, or any earlier one (ticking only the medicines wanted). Everything
 * brought in can still be changed or removed in the rows below.
 */
export function RxStartFrom({ visits, running, onAdd }: {
  /** Earlier consultations, newest first, without the one being written. */
  visits: VisitRecord[];
  running: Medication[];
  onAdd: (drugs: PickedDrug[], from: 'last' | 'taking' | 'earlier') => void;
}) {
  const [picking, setPicking] = useState(false);
  const past = visits.filter(v => withDrugs(v).length);
  const last = past[0];
  if (!last && !running.length) return null;
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 transition-colors';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold text-slate-500 mr-0.5">Start from</span>
      {last && (
        <button type="button" className={btn} onClick={() => onAdd(withDrugs(last), 'last')}>
          <Repeat className="w-3.5 h-3.5" /> Last Rx · {short(last.date)} <span className="font-normal text-slate-400">{withDrugs(last).length}</span>
        </button>
      )}
      {running.length > 0 && (
        <button type="button" className={btn} onClick={() => onAdd(running.map(r => fromRunning(r, past)), 'taking')}>
          <Pill className="w-3.5 h-3.5" /> Taking now <span className="font-normal text-slate-400">{running.length}</span>
        </button>
      )}
      {past.length > 1 && (
        <button type="button" className={btn} onClick={() => setPicking(true)}>
          <History className="w-3.5 h-3.5" /> Earlier Rx…
        </button>
      )}
      {picking && <RxPicker visits={past} onClose={() => setPicking(false)} onUse={d => { onAdd(d, 'earlier'); setPicking(false); }} />}
    </div>
  );
}

export function RxPicker({ visits, onClose, onUse, startAt }: { visits: VisitRecord[]; onClose: () => void; onUse: (d: PickedDrug[]) => void; startAt?: string }) {
  const first = visits.find(v => v.id === startAt) ?? visits[0];
  const [open, setOpen] = useState(first.id);
  const [ticked, setTicked] = useState<Set<number>>(() => new Set(withDrugs(first).map((_, i) => i)));
  const cur = visits.find(v => v.id === open) ?? visits[0];
  const drugs = withDrugs(cur);
  const choose = (v: VisitRecord) => { setOpen(v.id); setTicked(new Set(withDrugs(v).map((_, i) => i))); };
  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-label="Start from an earlier prescription" className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl max-h-[88vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-4 py-3 flex items-center">
          <h3 className="font-bold text-slate-900">Start from an earlier prescription</h3>
          <button type="button" onClick={onClose} className="ml-auto p-1 text-slate-400 hover:text-slate-700" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid sm:grid-cols-[13rem_1fr]">
          <div className="border-b sm:border-b-0 sm:border-r border-slate-100 p-2 flex sm:flex-col gap-1 overflow-x-auto">
            {visits.map(v => (
              <button key={v.id} type="button" onClick={() => choose(v)}
                className={cn('text-left rounded-lg px-3 py-2 min-w-[11rem] border', open === v.id ? 'bg-teal-50 border-teal-300' : 'border-transparent hover:bg-slate-50')}>
                <div className="text-sm font-semibold text-slate-900">{new Date(v.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                <div className="text-[11px] text-slate-500 truncate">{v.diagnosis || '—'}</div>
                <div className="text-[10px] text-slate-400 truncate">{v.doctorName} · {withDrugs(v).length} medicines</div>
              </button>
            ))}
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500 mb-2">Tick what to bring in — doses can still be changed after.</div>
            {drugs.map((d, i) => (
              <label key={i} className="flex items-start gap-2 py-1.5 border-b border-slate-50 text-sm cursor-pointer">
                <input type="checkbox" className="mt-0.5" checked={ticked.has(i)} onChange={() => setTicked(t => { const n = new Set(t); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                <span><span className="font-semibold">{formAndDrug(d.form, d.drug)}</span> <span className="text-slate-500">{[d.dose || d.strength, d.frequency, d.duration].filter(Boolean).join(' · ')}</span></span>
              </label>
            ))}
            <button type="button" className="btn-primary w-full mt-4" disabled={!ticked.size} onClick={() => onUse(drugs.filter((_, i) => ticked.has(i)))}>
              Bring in {ticked.size} medicine{ticked.size === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Medicines the patient takes that are not in today's prescription: each one
 * keeps running (printed under "Ongoing Medication") unless the doctor taps
 * Stop. Below, medicines from elsewhere (other doctors, bought by themselves).
 */
export function RxAlsoTaking({ running, inRx, stopped, onStop, onAddToRx, outside, onOutside, notedOn }: {
  running: Medication[];
  inRx: Set<string>;
  stopped: Set<string>;
  onStop: (id: string, stop: boolean) => void;
  onAddToRx: (r: Medication) => void;
  outside: string;
  onOutside: (v: string) => void;
  /** When the box was filled from the last consultation's note: that consultation's date. */
  notedOn?: string;
}) {
  const rest = running.filter(r => !inRx.has(drugKey(r.drug)));
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 space-y-2">
      {rest.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-600 mb-1">Taking now, not in today's prescription</div>
          {rest.map(r => {
            const stop = stopped.has(r.id);
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1 text-xs">
                <span className={cn('flex-1 min-w-[10rem]', stop && 'line-through text-slate-400')}>
                  <span className="font-semibold text-slate-800">{medLabel(r)}</span>
                  {r.prescribedBy && <span className="text-slate-400"> · {r.prescribedBy}</span>}
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label={`${r.drug}: keep or stop`}>
                  <button type="button" onClick={() => onStop(r.id, false)} className={cn('rounded-md px-2 py-0.5 font-semibold', !stop ? 'bg-emerald-100 text-emerald-800' : 'text-slate-500')}>Keep taking</button>
                  <button type="button" onClick={() => onStop(r.id, true)} className={cn('rounded-md px-2 py-0.5 font-semibold', stop ? 'bg-red-100 text-red-700' : 'text-slate-500')}>Stop</button>
                </div>
                <button type="button" onClick={() => onAddToRx(r)} className="font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center"><Plus className="w-3 h-3" />Rx</button>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex items-center gap-2">
        <input value={outside} onChange={e => onOutside(e.target.value)} className="input !py-1.5 text-sm flex-1 bg-white"
          aria-label="Also taking from elsewhere"
          placeholder={rest.length ? 'Also from elsewhere — other doctors, self (optional)' : 'Medicines already taking — other doctors, self…'} />
        {!rest.length && (
          <button type="button" onClick={() => onOutside('None')}
            className="text-[10px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded px-1.5 py-1">None</button>
        )}
      </div>
      {notedOn && outside.trim() && !/^none$/i.test(outside.trim()) && (
        <div className="text-[11px] text-slate-500">From elsewhere, as noted on {short(notedOn)} — remove any the patient has stopped.</div>
      )}
    </div>
  );
}
