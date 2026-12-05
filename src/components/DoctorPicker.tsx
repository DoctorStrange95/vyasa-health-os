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
      <label className="label flex items-center gap-1.5" htmlFor="doctor-picker"><Stethoscope className="w-3.5 h-3.5 text-teal-600" /> Doctor *</label>
      <select id="doctor-picker" className={cn('input', error && 'border-red-400')} value={value ?? ''}
        onChange={e => onChange(Number(e.target.value))}>
        {value == null && <option value="" disabled>Choose the doctor…</option>}
        {doctors.map(d => (
          <option key={d.id} value={d.id}>{d.name}{d.specialty || d.department ? ` — ${[d.specialty, d.department].filter(Boolean).join(', ')}` : ''}</option>
        ))}
      </select>
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
