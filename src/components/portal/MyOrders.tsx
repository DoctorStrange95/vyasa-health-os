import { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Loader2, Package, Phone, UserRound } from 'lucide-react';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';
import {
  FULFIL_LABEL, ORDERS_CHANGED, ORDER_OPEN, ORDER_STATUS, medicineLine, openDataUrl, ordersApi, type PartnerOrder,
} from '@/lib/portal';

const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * Every medicine and test order on the account — the whole family, whichever
 * profile is open — each marked with who it was ordered for. In progress first
 * (replies to confirm, delivery, reports), then past orders.
 */
export function MyOrders() {
  const [list, setList] = useState<PartnerOrder[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => ordersApi.mine().then(r => setList(Array.isArray(r) ? r : [])).catch(() => {}), []);
  useEffect(() => {
    let alive = true;
    const run = () => ordersApi.mine().then(r => { if (alive) setList(Array.isArray(r) ? r : []); }).catch(() => { if (alive) setList(l => l ?? []); });
    run();
    const t = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 60_000);
    const off = onRealtime('order_update', run);
    window.addEventListener(ORDERS_CHANGED, run);
    return () => { alive = false; clearInterval(t); off(); window.removeEventListener(ORDERS_CHANGED, run); };
  }, []);

  async function act(o: PartnerOrder, what: 'confirm' | 'cancel' | 'report') {
    if (what === 'cancel' && !window.confirm(`Cancel this order with ${o.partner.name}?`)) return;
    setBusy(o.id + what);
    try {
      if (what === 'report') { const r = await ordersApi.report(o.id); await openDataUrl(r.reportDataUrl); }
      else {
        await (what === 'confirm' ? ordersApi.confirm(o.id) : ordersApi.cancel(o.id));
        await load();
        window.dispatchEvent(new Event(ORDERS_CHANGED)); // header badge
      }
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(null); }
  }

  if (!list) return <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>;
  if (!list.length) {
    return (
      <div className="card p-6 text-center space-y-1">
        <Package className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="font-semibold text-slate-800">No orders yet</p>
        <p className="text-sm text-slate-500">Open a prescription in Health records and tap “Order medicines” or “Book these tests”.</p>
      </div>
    );
  }
  // Waiting for the patient first, then the rest in progress, then past orders.
  const open = list.filter(o => ORDER_OPEN.includes(o.status)).sort((a, b) => Number(b.status === 'quoted') - Number(a.status === 'quoted'));
  const past = list.filter(o => !ORDER_OPEN.includes(o.status));

  const card = (o: PartnerOrder) => {
    const [label, tone] = ORDER_STATUS[o.status];
    const lab = o.kind === 'lab';
    return (
      <div key={o.id} className={cn('card p-4 space-y-2', o.status === 'quoted' && 'border-sky-300 bg-sky-50/40')}>
        <div className="flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 rounded-full px-2 py-0.5">
            <UserRound className="w-3 h-3" /> Ordered for {o.patient.name || 'you'}
          </span>
          <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full flex-none', tone)}>{label}</span>
        </div>
        <div>
          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
            {lab ? <FlaskConical className="w-4 h-4 text-violet-600" /> : <Package className="w-4 h-4 text-teal-600" />}
            {lab ? 'Tests' : 'Medicines'} · {o.partner.name}
          </div>
          <div className="text-xs text-slate-500">{FULFIL_LABEL[o.fulfilment]} · sent {when(o.createdAt)} · from {o.doctorName}'s prescription</div>
        </div>
        <div className="text-sm text-slate-700">
          {lab ? o.items.map(i => i.name).join(', ') : o.items.map(medicineLine).join(' · ')}
        </div>
        {o.quoteTotal != null && !['declined', 'cancelled'].includes(o.status) && (
          <div className="text-sm text-slate-800">
            Total <b>₹{o.quoteTotal}</b>{o.slot ? <> · {o.slot}</> : null}
            {o.partnerNote && <span className="text-slate-600"> — “{o.partnerNote}”</span>}
          </div>
        )}
        {o.status === 'declined' && (
          <p className="text-sm text-red-700">{o.partner.name} couldn't take it{o.partnerNote ? `: “${o.partnerNote}”` : ''}. Open the prescription in Health records to send it elsewhere.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {o.status === 'quoted' && (
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => act(o, 'confirm')}>
              {busy === o.id + 'confirm' && <Loader2 className="w-4 h-4 animate-spin" />} Confirm ₹{o.quoteTotal}
            </button>
          )}
          {o.hasReport && (
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => act(o, 'report')}>
              {busy === o.id + 'report' && <Loader2 className="w-4 h-4 animate-spin" />} Open report
            </button>
          )}
          {['sent', 'quoted', 'confirmed'].includes(o.status) && (
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => act(o, 'cancel')}>Cancel</button>
          )}
          {o.partner.phone && ORDER_OPEN.includes(o.status) && (
            <a href={`tel:${o.partner.phone}`} className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1"><Phone className="w-3 h-3" /> Call {o.partner.name}</a>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {open.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">In progress ({open.length})</h2>
          {open.map(card)}
        </section>
      )}
      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">Past orders</h2>
          {past.map(card)}
        </section>
      )}
    </div>
  );
}
