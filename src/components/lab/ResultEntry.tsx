import { Plus, X } from 'lucide-react';
import { flagOf } from '@/lib/labs';
import type { LabRow } from '@/lib/labBench';
import { cn } from '@/lib/utils';

/**
 * The lab's result sheet for one test: parameter, result, unit and normal
 * range per row, with H / L shown as values are typed. The parameters and
 * ranges come from the lab's saved format for the test and can be changed here.
 */
export function ResultEntry({ rows, onChange, notes, onNotes, disabled }: {
  rows: LabRow[]; onChange: (rows: LabRow[]) => void; notes: string; onNotes: (v: string) => void; disabled?: boolean;
}) {
  const set = (i: number, patch: Partial<LabRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      <div className="hidden sm:grid grid-cols-[1.5fr_1fr_0.8fr_1.1fr_28px] gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 px-0.5">
        <span>Parameter</span><span>Result</span><span>Unit</span><span>Normal range</span><span />
      </div>
      {rows.map((r, i) => {
        const flag = r.flag || flagOf(r.value, r.ref);
        return (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1.5fr_1fr_0.8fr_1.1fr_28px] gap-1.5 items-center rounded-lg sm:rounded-none bg-slate-50 sm:bg-transparent p-2 sm:p-0">
            <input className="input !py-1.5 text-sm col-span-2 sm:col-span-1" value={r.name} disabled={disabled} placeholder="Parameter"
              onChange={e => set(i, { name: e.target.value })} aria-label="Parameter" />
            <div className="relative">
              <input className={cn('input !py-1.5 text-sm font-semibold', flag && '!border-red-300 !bg-red-50 text-red-800 pr-8')} value={r.value} disabled={disabled}
                inputMode="decimal" placeholder="Result" onChange={e => set(i, { value: e.target.value, flag: '' })} aria-label={`${r.name || 'Parameter'} result`} />
              {flag && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-black text-red-700">{flag}</span>}
            </div>
            <input className="input !py-1.5 text-sm" value={r.unit} disabled={disabled} placeholder="Unit"
              onChange={e => set(i, { unit: e.target.value })} aria-label={`${r.name || 'Parameter'} unit`} />
            <input className="input !py-1.5 text-sm" value={r.ref} disabled={disabled} placeholder="e.g. 12–16"
              onChange={e => set(i, { ref: e.target.value })} aria-label={`${r.name || 'Parameter'} normal range`} />
            <button type="button" disabled={disabled} onClick={() => onChange(rows.filter((_, k) => k !== i))}
              className="justify-self-end p-1 text-slate-400 hover:text-red-600 rounded" aria-label={`Remove ${r.name || 'row'}`}>
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
      {!disabled && (
        <button type="button" className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1"
          onClick={() => onChange([...rows, { name: '', value: '', unit: '', ref: '' }])}>
          <Plus className="w-3.5 h-3.5" /> Add a parameter
        </button>
      )}
      <textarea className="input text-sm" rows={2} value={notes} disabled={disabled} placeholder="Comments on the report (optional)"
        onChange={e => onNotes(e.target.value)} aria-label="Comments" />
    </div>
  );
}
