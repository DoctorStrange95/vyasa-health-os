import { useEffect, useState } from 'react';
import { ArrowRight, BellRing, FlaskConical, Loader2, Pill } from 'lucide-react';
import { cn } from '@/lib/utils';
import { clinicPartnersApi, switchIntoPartner, type ClinicPartner, type PartnerKind } from '@/lib/clinicPartners';

/**
 * On a pharmacist's / lab tech's own home: the clinic's pharmacy or lab, how many
 * orders wait for a reply, and one tap to open it and answer them.
 */
export function ClinicShopOrders({ kind, className }: { kind: PartnerKind; className?: string }) {
  const [shops, setShops] = useState<ClinicPartner[]>([]);
  const [opening, setOpening] = useState<number | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () => clinicPartnersApi.list()
      .then(r => { if (alive) setShops(r.partners.filter(p => p.kind === kind && p.status !== 'rejected' && p.status !== 'suspended')); })
      .catch(() => {});
    void load();
    // Light polling, only while the page is on screen.
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 120_000);
    return () => { alive = false; clearInterval(t); };
  }, [kind]);
  if (!shops.length) return null;
  const Icon = kind === 'lab' ? FlaskConical : Pill;
  return (
    <div className={cn('space-y-2', className)}>
      {shops.map(p => (
        <div key={p.id} className={cn('rounded-2xl border p-3 flex flex-wrap items-center gap-3', p.waiting ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white')}>
          <span className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-none', p.waiting ? 'bg-amber-500 text-white' : 'bg-teal-50 text-teal-700')}>
            {p.waiting ? <BellRing className="w-5 h-5" /> : <Icon className="w-5 h-5" />}
          </span>
          <div className="flex-1 min-w-[180px]">
            <div className="font-bold text-slate-900">{p.name}</div>
            <div className="text-xs text-slate-600">{p.waiting
              ? `${p.waiting} new order${p.waiting === 1 ? '' : 's'} waiting for a reply`
              : `Your clinic's ${kind === 'lab' ? 'lab' : 'pharmacy'} — orders from patients and doctors`}</div>
          </div>
          <button type="button" className={p.waiting ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={opening === p.id}
            onClick={() => { setOpening(p.id); setErr(''); switchIntoPartner(p).catch(e => { setErr(e instanceof Error ? e.message : 'Could not open it'); setOpening(null); }); }}>
            {opening === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {p.waiting ? 'Open and reply' : 'Open'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
