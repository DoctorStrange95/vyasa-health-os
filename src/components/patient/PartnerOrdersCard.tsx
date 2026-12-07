import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { api, isApiEnabled } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ORDER_STATUS, type OrderKind, type OrderStatus } from '@/lib/portal';

interface ClinicOrder {
  id: string; kind: OrderKind; status: OrderStatus; itemCount: number; items: string[]; total: number | null; hasReport: boolean;
  partnerName: string; partnerPhone: string; createdAt: string; completedAt: string | null;
}

/** Medicines and tests the patient ordered from this clinic's prescriptions, through Vyasa. */
export function PartnerOrdersCard({ patientId }: { patientId: string }) {
  const [list, setList] = useState<ClinicOrder[]>([]);
  useEffect(() => {
    if (!isApiEnabled() || !patientId) return;
    let alive = true;
    api.get<ClinicOrder[]>(`/partner-orders?patientId=${encodeURIComponent(patientId)}`)
      .then(r => { if (alive) setList(Array.isArray(r) ? r : []); }).catch(() => {});
    return () => { alive = false; };
  }, [patientId]);

  if (!list.length) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-slate-100">
        <Package className="w-4 h-4 text-teal-600" /><h3 className="text-sm font-bold text-slate-800">Pharmacy & lab orders</h3>
      </header>
      <div className="p-4 space-y-2.5">
        {list.slice(0, 6).map(o => {
          // The doctor's wording: "Delivered" rather than the patient's "Completed".
          const label = o.status === 'completed' ? (o.kind === 'lab' ? 'Report uploaded' : 'Delivered / picked up') : ORDER_STATUS[o.status][0].replace(' — confirm', '');
          return (
            <div key={o.id} className="text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 truncate">{o.kind === 'lab' ? '🧪' : '💊'} {o.partnerName}</span>
                <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-full flex-none', ORDER_STATUS[o.status][1])}>{label}</span>
              </div>
              <div className="text-xs text-slate-500 truncate">
                {new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {o.items.join(', ')}
                {o.kind === 'lab' && o.hasReport ? ' · report in Labs' : ''}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
