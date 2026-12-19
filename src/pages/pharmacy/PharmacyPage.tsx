import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Pill, Search, Store } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { cn, formatDateTime } from '@/lib/utils';
import { showMrn } from '@/lib/mrn';
import { ClinicShopOrders } from '@/components/partners/ClinicShopOrders';
import { WardSupplyQueue } from '@/components/ipd/WardSupplies';
import { healthIdMatches } from '@/components/patient/HealthIdConnect';
import { ScanCardButton } from '@/components/patient/ScanHealthCard';

type Rx = { id: string; drug: string; dose?: string; route?: string; frequency?: string; duration?: string; instructions?: string; prescribedBy?: string; time: string; status: string };

/**
 * The clinic pharmacist's view of what the doctors prescribed: one row per
 * patient with their medicines — find a patient by name, MRN, phone or medicine.
 */
export default function PharmacyPage() {
  const { patients, prescriptions, showToast } = useAppStore();
  const [q, setQ] = useState('');
  const [when, setWhen] = useState<'today' | 'week' | 'all'>('today');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // "Now" for the day / week filter, taken once when the page opens (not on every render).
  const [now] = useState(() => Date.now());

  const rows = useMemo(() => {
    const since = when === 'all' ? 0 : now - (when === 'today' ? 1 : 7) * 86_400_000;
    const t = q.trim().toLowerCase();
    return patients.map(p => {
      const meds = ((prescriptions[p.id] || []) as Rx[])
        .filter(rx => rx.status === 'active' && (!since || new Date(rx.time).getTime() >= since))
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
      return { p, meds, latest: meds[0]?.time ?? '' };
    })
      .filter(r => r.meds.length > 0)
      .filter(r => !t || [r.p.name, r.p.mrn, r.p.phone, ...r.meds.map(m => m.drug)].some(x => String(x ?? '').toLowerCase().includes(t)) || healthIdMatches(r.p.healthId, t))
      .sort((a, b) => b.latest.localeCompare(a.latest));
  }, [patients, prescriptions, q, when, now]);
  const total = rows.reduce((n, r) => n + r.meds.length, 0);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Pill className="w-6 h-6 text-teal-600" /> Prescriptions to dispense</h1>
          <p className="page-subtitle">{rows.length} patient{rows.length === 1 ? '' : 's'} · {total} medicine{total === 1 ? '' : 's'}</p>
        </div>
        <Link to="/app/clinic-partners" className="btn-secondary"><Store className="w-4 h-4" /> Clinic pharmacy workspace</Link>
      </div>

      {/* Orders from patients and doctors waiting at the clinic's pharmacy — one tap to open and reply. */}
      <ClinicShopOrders kind="pharmacy" />

      {/* Nurses asking for gloves, strips, cannulas… — issue with prices; it goes on the bill. */}
      <WardSupplyQueue />

      <div className="rounded-2xl bg-white border border-slate-200 p-3 flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9 !pr-10 !py-2 text-sm" placeholder="Patient name, MRN, Vyasa ID, phone or medicine" value={q} onChange={e => setQ(e.target.value)} />
          <ScanCardButton label="" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-teal-600 hover:bg-teal-50"
            onHealthId={setQ} onError={m => showToast(m, 'error')} />
        </label>
        <div className="flex rounded-xl bg-slate-100 p-1">
          {([['today', 'Today'], ['week', '7 days'], ['all', 'All']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setWhen(k)} className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold', when === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>{l}</button>
          ))}
        </div>
      </div>

      {!rows.length && (
        <div className="rounded-2xl bg-white border border-slate-200 text-center py-12 text-slate-400">
          <Pill className="w-10 h-10 mx-auto mb-2 text-slate-200" />
          {q ? 'No patient matches.' : when === 'today' ? 'No prescriptions today yet — try 7 days or All.' : 'No active prescriptions.'}
        </div>
      )}

      <div className="space-y-2">
        {rows.map(({ p, meds, latest }) => {
          const isOpen = open[p.id] ?? rows.length <= 5;
          return (
            <div key={p.id} className="rounded-2xl bg-white border border-slate-200">
              <button type="button" onClick={() => setOpen(o => ({ ...o, [p.id]: !isOpen }))} className="w-full flex items-center gap-3 p-3 text-left">
                {isOpen ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900">{p.name}
                    <span className="text-xs font-normal text-slate-500"> · {[p.age ? `${p.age}y` : '', p.gender].filter(Boolean).join(' ')}{p.mrn ? ` · ${showMrn(p.mrn)}` : ''}{p.healthId ? ` · Vyasa ID ${p.healthId}` : ''}</span>
                  </div>
                  <div className="text-xs text-slate-500 truncate">{meds.length} medicine{meds.length === 1 ? '' : 's'}{meds[0]?.prescribedBy ? ` · ${meds[0].prescribedBy}` : ''}{latest ? ` · ${formatDateTime(latest)}` : ''}</div>
                </div>
                {!isOpen && <span className="hidden sm:block text-xs text-slate-500 truncate max-w-[40%]">{meds.map(m => m.drug).join(', ')}</span>}
              </button>
              {isOpen && (
                <ol className="border-t border-slate-100 px-4 py-2 space-y-1.5 list-decimal list-inside text-sm">
                  {meds.map(m => (
                    <li key={m.id} className="text-slate-800">
                      <span className="font-semibold">{m.drug}</span>
                      <span className="text-slate-600">{[m.dose, m.frequency, m.duration && `× ${m.duration}`, m.route].filter(Boolean).map(x => ` ${x}`).join(' ·')}</span>
                      {m.instructions && <span className="text-xs text-slate-500"> — {m.instructions}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
