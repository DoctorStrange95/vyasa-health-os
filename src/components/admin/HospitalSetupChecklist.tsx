import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, CheckCircle2, ChevronRight, Circle, IndianRupee, Pill, Stethoscope, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api, isApiEnabled } from '@/lib/api';
import { billingApi } from '@/lib/billing';
import { clinicPartnersApi } from '@/lib/clinicPartners';

/** The first things a new hospital sets up — hidden once all are done. */
export function HospitalSetupChecklist({ doctors, others }: { doctors: number; others: number }) {
  const [state, setState] = useState<{ beds: boolean; prices: boolean; shops: boolean } | null>(null);
  useEffect(() => {
    if (!isApiEnabled()) return;
    let alive = true;
    Promise.all([
      api.get<{ id: string; beds?: unknown[] }[]>('/clinics').catch(() => []),
      billingApi.tariffs().catch(() => []),
      clinicPartnersApi.list().catch(() => ({ partners: [] as unknown[] })),
    ]).then(([clinics, tariffs, shops]) => {
      if (!alive) return;
      setState({
        beds: (Array.isArray(clinics) ? clinics : []).some(c => (c.beds?.length ?? 0) > 0),
        prices: tariffs.some(t => t.items.length > 0),
        shops: (shops.partners?.length ?? 0) > 0,
      });
    });
    return () => { alive = false; };
  }, []);
  if (!state) return null;
  const steps = [
    { done: doctors > 0, Icon: Stethoscope, title: 'Add your doctors', hint: 'Name and registration no. from their certificate; share the temporary password', to: '/app/team' },
    { done: others > 0, Icon: Users, title: 'Add nurses, reception and other staff', hint: 'Each gets their own login and screens', to: '/app/team' },
    { done: state.beds, Icon: BedDouble, title: 'Set up wards and beds', hint: 'So doctors can admit patients to a bed', to: '/app/beds' },
    { done: state.prices, Icon: IndianRupee, title: 'Enter your charges', hint: 'Bed, consultation, procedure and test prices for bills', to: '/app/billing?tab=prices' },
    { done: state.shops, Icon: Pill, title: 'Open your pharmacy and lab', hint: 'Prescriptions and test orders go straight to them', to: '/app/clinic-partners' },
  ];
  const left = steps.filter(s => !s.done).length;
  if (!left) return null;
  return (
    <section className="rounded-2xl bg-white border-2 border-teal-200 p-4 mb-4">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h2 className="font-bold text-slate-900">Get your hospital ready</h2>
        <span className="text-xs font-semibold text-teal-700">{steps.length - left} of {steps.length} done</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {steps.map(s => (
          <li key={s.title}>
            <Link to={s.to} className="flex items-center gap-3 py-2.5 group">
              {s.done ? <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-none" /> : <Circle className="w-5 h-5 text-slate-300 flex-none" />}
              <s.Icon className={cn('w-4 h-4 flex-none', s.done ? 'text-slate-400' : 'text-teal-600')} />
              <span className="flex-1 min-w-0">
                <span className={cn('block text-sm font-semibold', s.done ? 'text-slate-400 line-through' : 'text-slate-900')}>{s.title}</span>
                {!s.done && <span className="block text-xs text-slate-500">{s.hint}</span>}
              </span>
              {!s.done && <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600" />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
