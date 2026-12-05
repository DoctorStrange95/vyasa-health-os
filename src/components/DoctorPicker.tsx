import { Stethoscope } from 'lucide-react';
import type { ClinicDoctor } from '@/store/usePadStore';
import { cn } from '@/lib/utils';

export function DoctorPicker({ value, onChange, doctors, error }: {
  value: number | null; onChange: (id: number) => void; doctors: ClinicDoctor[]; error?: string;
}) {
  if (doctors.length === 0) {
    return <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">No doctors in this clinic yet — add one in Staff first.</p>;
  }
  return (
    <div>
      <label className="label flex items-center gap-1.5"><Stethoscope className="w-3.5 h-3.5 text-teal-600" /> Doctor *</label>
      <div className="flex flex-wrap gap-2">
        {doctors.map(d => (
          <button key={d.id} type="button" aria-pressed={value === d.id} onClick={() => onChange(d.id)}
            className={cn('min-h-[40px] px-3 py-1.5 rounded-xl border text-left text-sm',
              value === d.id ? 'border-teal-600 bg-teal-50 text-teal-800 font-semibold' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300')}>
            {d.name}
            {(d.specialty || d.department) && <span className="block text-[11px] font-normal text-slate-500">{[d.specialty, d.department].filter(Boolean).join(' · ')}</span>}
          </button>
        ))}
      </div>
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
