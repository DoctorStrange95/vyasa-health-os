import type { LabParam } from '@/types';

/**
 * For a lab on Vyasa: type the values with the report (optional). They go into the
 * doctor's lab table and the patient's "Test values over time", next to the PDF.
 */
export function LabValuesEntry({ values, onChange }: { values: LabParam[]; onChange: (v: LabParam[]) => void }) {
  const set = (i: number, patch: Partial<LabParam>) => onChange(values.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  return (
    <details className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2">
      <summary className="cursor-pointer text-xs font-semibold text-slate-700">
        + Type the values too <span className="font-normal text-slate-500">(optional — they go straight into the doctor's lab table)</span>
      </summary>
      <div className="mt-2 space-y-1.5">
        <div className="grid grid-cols-[1.4fr_1fr_0.8fr_1fr] gap-1.5 text-[10px] font-bold uppercase text-slate-500">
          <span>Test</span><span>Value</span><span>Unit</span><span>Normal range</span>
        </div>
        {values.map((v, i) => (
          <div key={i} className="grid grid-cols-[1.4fr_1fr_0.8fr_1fr] gap-1.5">
            <input className="input !py-1 text-xs" value={v.name} onChange={e => set(i, { name: e.target.value })} aria-label="Test" />
            <input className="input !py-1 text-xs" inputMode="decimal" value={v.value} onChange={e => set(i, { value: e.target.value })} aria-label={`${v.name || 'Test'} value`} />
            <input className="input !py-1 text-xs" value={v.unit ?? ''} onChange={e => set(i, { unit: e.target.value })} aria-label={`${v.name || 'Test'} unit`} />
            <input className="input !py-1 text-xs" value={v.ref ?? ''} onChange={e => set(i, { ref: e.target.value })} aria-label={`${v.name || 'Test'} normal range`} placeholder="e.g. 12–16" />
          </div>
        ))}
        <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => onChange([...values, { name: '', value: '', unit: '', ref: '' }])}>+ Add a row</button>
        <p className="text-[11px] text-slate-500">Fill in the values, then upload the report — both are sent together.</p>
      </div>
    </details>
  );
}
