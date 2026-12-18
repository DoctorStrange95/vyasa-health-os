import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { bmiOf, type VitalsDraft } from '@/lib/vitals';

function Field({ label, unit, value, onChange, placeholder, wide }: { label: string; unit?: string; value: string; onChange: (v: string) => void; placeholder?: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : undefined}>
      <label className="label">{label}{unit ? <span className="normal-case font-normal text-slate-400"> ({unit})</span> : null}</label>
      <input className="input" inputMode={label === 'Blood pressure' ? 'text' : 'decimal'} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

/**
 * The boxes of "Record vitals": vitals, weight & height (with BMI), and intake & output.
 * Intake/output is open for admitted patients, one tap away for everyone else.
 */
export function VitalsFields({ draft, setDraft, admitted }: { draft: VitalsDraft; setDraft: (f: (d: VitalsDraft) => VitalsDraft) => void; admitted?: boolean }) {
  const [ioOpen, setIoOpen] = useState(!!admitted);
  const set = (k: keyof VitalsDraft) => (v: string) => setDraft(d => ({ ...d, [k]: v }));
  const bmi = bmiOf(Number(draft.weight) || null, Number(draft.height) || null);
  const ml = (k: keyof VitalsDraft) => Number(draft[k]) || 0;
  const intake = ml('intakeOral') + ml('intakeIv'), output = ml('urineOutput') + ml('drainOutput');
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Blood pressure" unit="mmHg" placeholder="120/80" value={draft.bp} onChange={set('bp')} />
        <Field label="Pulse" unit="bpm" placeholder="72" value={draft.pulse} onChange={set('pulse')} />
        <Field label="Temperature" unit="°F" placeholder="98.6" value={draft.temp} onChange={set('temp')} />
        <Field label="SpO₂" unit="%" placeholder="98" value={draft.spo2} onChange={set('spo2')} />
        <Field label="Resp. rate" unit="/min" placeholder="16" value={draft.rr} onChange={set('rr')} />
        <div>
          <Field label="Blood sugar" unit="mg/dL" placeholder="100" value={draft.sugar} onChange={set('sugar')} />
          <div className="mt-1.5 inline-flex rounded-lg border border-slate-200 p-0.5 text-xs" role="group" aria-label="When the sugar was taken">
            {([['random', 'Random'], ['fasting', 'Fasting'], ['pp', 'PP']] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={draft.sugarWhen === k} onClick={() => setDraft(d => ({ ...d, sugarWhen: k }))}
                className={draft.sugarWhen === k ? 'rounded-md px-2 py-0.5 font-semibold bg-teal-600 text-white' : 'rounded-md px-2 py-0.5 font-semibold text-slate-500'}>{l}</button>
            ))}
          </div>
        </div>
        <Field label="Weight" unit="kg" placeholder="65" value={draft.weight} onChange={set('weight')} />
        <Field label="Height" unit="cm" placeholder="165" value={draft.height} onChange={set('height')} />
      </div>
      {bmi != null && <p className="text-xs text-slate-600 -mt-2">BMI <b>{bmi}</b></p>}

      <div className="rounded-xl border border-slate-200">
        <button type="button" onClick={() => setIoOpen(o => !o)} aria-expanded={ioOpen}
          className="w-full flex items-center justify-between px-3 py-2.5 text-sm font-semibold text-slate-700">
          <span>{ioOpen ? 'Intake & output' : '+ Add intake & output'} <span className="font-normal text-slate-400">(ml)</span></span>
          {ioOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {ioOpen && (
          <div className="px-3 pb-3 space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Oral intake" unit="ml" placeholder="0" value={draft.intakeOral} onChange={set('intakeOral')} />
              <Field label="IV fluids" unit="ml" placeholder="0" value={draft.intakeIv} onChange={set('intakeIv')} />
              <Field label="Urine output" unit="ml" placeholder="0" value={draft.urineOutput} onChange={set('urineOutput')} />
              <Field label="Drain output" unit="ml" placeholder="0" value={draft.drainOutput} onChange={set('drainOutput')} />
            </div>
            {(intake > 0 || output > 0) && (
              <p className="text-xs text-slate-600">In {intake} ml · Out {output} ml · Balance <b className={intake - output < 0 ? 'text-amber-700' : 'text-slate-800'}>{intake - output > 0 ? '+' : ''}{intake - output} ml</b></p>
            )}
          </div>
        )}
      </div>

      <div>
        <label className="label">Notes</label>
        <textarea className="input resize-none h-16" placeholder="Optional notes…" value={draft.notes} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} />
      </div>
    </div>
  );
}
