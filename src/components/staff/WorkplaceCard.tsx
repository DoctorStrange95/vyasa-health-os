import { useEffect, useState } from 'react';
import { Building2, MapPin, Phone, Stethoscope } from 'lucide-react';
import { api } from '@/lib/api';
import { usePadStore } from '@/store/usePadStore';

interface Workplace { clinicId: string; name: string; address: string; phone: string; timings: string; runBy: { name: string; role: string; specialty: string; phone: string } | null }

/** For clinic staff (nurse, reception, pharmacist, lab technician…): the clinic they work at and who runs it. */
export function WorkplaceCard() {
  const org = usePadStore(s => s.org);
  const [w, setW] = useState<Workplace | null>(null);
  useEffect(() => {
    let alive = true;
    api.get<Workplace | null>('/auth/me/workplace').then(r => { if (alive) setW(r); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (org || !w) return null; // a hospital / organisation shows its own card
  return (
    <div className="card p-6 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center"><Building2 className="w-6 h-6" /></div>
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Where you work</div>
          <h2 className="text-lg font-bold text-slate-900 truncate">{w.name}</h2>
        </div>
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm text-slate-700">
        {w.address && <div className="flex items-start gap-2"><MapPin className="w-4 h-4 text-slate-400 mt-0.5 flex-none" />{w.address}</div>}
        {w.phone && <div className="flex items-start gap-2"><Phone className="w-4 h-4 text-slate-400 mt-0.5 flex-none" /><a href={`tel:${w.phone}`} className="hover:text-teal-700">{w.phone}</a>{w.timings ? <span className="text-slate-500"> · {w.timings}</span> : null}</div>}
        {w.runBy && <div className="flex items-start gap-2"><Stethoscope className="w-4 h-4 text-slate-400 mt-0.5 flex-none" />Run by {w.runBy.name}{w.runBy.specialty ? `, ${w.runBy.specialty}` : ''}</div>}
      </dl>
    </div>
  );
}
