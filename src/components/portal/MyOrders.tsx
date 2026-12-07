import { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Loader2, Package, Phone } from 'lucide-react';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';
import {
  FULFIL_LABEL, ORDERS_CHANGED, ORDER_OPEN, ORDER_STATUS, medicineLine, openDataUrl, ordersApi, type PartnerOrder,
} from '@/lib/portal';

const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * The patient's medicine and test orders: replies, confirmation, progress and reports.
 * "home": only orders still in progress (nothing shown when there are none).
 * "all": one family member's full order history, for the records page.
 */
export function MyOrders({ variant = 'home', profileId = null }: { variant?: 'home' | 'all'; profileId?: string | null }) {
  const [list, setList] = useState<PartnerOrder[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => ordersApi.mine().then(r => setList(Array.isArray(r) ? r : [])).catch(() => {}), []);
  useEffect(() => {
    let alive = true;
    const run = () => ordersApi.mine().then(r => { if (alive) setList(Array.isArray(r) ? r : []); }).catch(() => {});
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
      else { await (what === 'confirm' ? ordersApi.confirm(o.id) : ordersApi.cancel(o.id)); await load(); }
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(null); }
  }

  if (variant === 'all' && !list) return <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>;
  const mine = (list ?? []).filter(o => !profileId || o.profileId === profileId);
  const open = mine.filter(o => ORDER_OPEN.includes(o.status));
  if (variant === 'home' && !open.length) return null;
  if (variant === 'all' && !mine.length) {
    return <p className="text-sm text-slate-500 py-3">No orders yet. Open a prescription under Consultations and tap “Order medicines” or “Book these tests”.</p>;
  }
  // Home: what's in progress. Records page: the person's whole history, newest first.
  const shown = variant === 'home' ? open : mine;
  const body = (
    <>

      {shown.map(o => {
        const [label, tone] = ORDER_STATUS[o.status];
        const lab = o.kind === 'lab';
        return (
          <div key={o.id} className={cn('rounded-xl border p-3 space-y-2', o.status === 'quoted' ? 'border-sky-300 bg-sky-50/40' : 'border-slate-200')}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  {lab ? <FlaskConical className="w-4 h-4 text-violet-600" /> : <Package className="w-4 h-4 text-teal-600" />}
                  {o.partner.name}
                </div>
                <div className="text-xs text-slate-500">{lab ? 'Tests' : 'Medicines'} for {o.patient.name || 'you'} · {FULFIL_LABEL[o.fulfilment]} · sent {when(o.createdAt)}</div>
              </div>
              <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full flex-none', tone)}>{label}</span>
            </div>
            <div className="text-xs text-slate-700">
              {lab ? o.items.map(i => i.name).join(', ') : o.items.map(medicineLine).join(' · ')}
            </div>
            {o.quoteTotal != null && !['declined', 'cancelled'].includes(o.status) && (
              <div className="text-sm text-slate-800">
                Total <b>₹{o.quoteTotal}</b>{o.slot ? <> · {o.slot}</> : null}
                {o.partnerNote && <span className="text-slate-600"> — “{o.partnerNote}”</span>}
              </div>
            )}
            {o.status === 'declined' && (
              <p className="text-sm text-red-700">{o.partner.name} couldn't take it{o.partnerNote ? `: “${o.partnerNote}”` : ''}. Open the prescription in My records to send it elsewhere.</p>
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
      })}
    </>
  );
  if (variant === 'all') return <div className="space-y-3">{body}</div>;
  return (
    <section className="card p-4 sm:p-5 space-y-3">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Package className="w-5 h-5 text-teal-600" /> Orders in progress</h2>
      {body}
    </section>
  );
}
