import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, FlaskConical, Loader2, Package, Phone, Printer, Scale, UserRound } from 'lucide-react';
import { benchApi, printReportFrom } from '@/lib/labBench';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';
import {
  FULFIL_LABEL, ORDERS_CHANGED, ORDER_CHOSEN, ORDER_OPEN, ORDER_STATUS, groupOrders, medicineLine, openDataUrl, ordersApi, quoteCoverage,
  type PartnerOrder,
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
  // Two taps instead of a browser pop-up: "Choose ₹450" → "Yes, confirm".
  const [arming, setArming] = useState<string | null>(null);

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
  // Quotes being compared stay together as one order. Waiting for the patient
  // first, then the rest in progress, then past orders.
  const units = groupOrders(list);
  const needsMe = (u: PartnerOrder[]) => u.some(o => o.status === 'quoted') && !u.some(o => ORDER_CHOSEN.includes(o.status));
  const open = units.filter(u => u.some(o => ORDER_OPEN.includes(o.status))).sort((a, b) => Number(needsMe(b)) - Number(needsMe(a)));
  const past = units.filter(u => !u.some(o => ORDER_OPEN.includes(o.status)));

  async function cancelAll(u: PartnerOrder[]) {
    setBusy(u[0].id + 'all'); setArming(null);
    try {
      for (const o of u.filter(x => ['sent', 'quoted'].includes(x.status))) await ordersApi.cancel(o.id);
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not cancel'); }
    finally { await load(); window.dispatchEvent(new Event(ORDERS_CHANGED)); setBusy(null); }
  }

  /** A prescription sent to several pharmacies / labs: their quotes side by side. */
  const compare = (u: PartnerOrder[]) => {
    const first = u[0];
    const lab = first.kind === 'lab';
    const quotes = u.filter(o => o.status === 'quoted');
    const complete = quotes.filter(o => quoteCoverage(o).missing.length === 0);
    const best = quotes.length > 1 && complete.length ? complete.reduce((m, o) => ((o.quoteTotal ?? 1e9) < (m.quoteTotal ?? 1e9) ? o : m)) : null;
    const rank = (o: PartnerOrder) => (o.status === 'quoted' ? 0 : o.status === 'sent' ? 1 : 2);
    const rows = [...u].sort((a, b) => rank(a) - rank(b)
      || quoteCoverage(a).missing.length - quoteCoverage(b).missing.length
      || (a.quoteTotal ?? 1e9) - (b.quoteTotal ?? 1e9));
    const replied = u.filter(o => o.status !== 'sent').length;
    const stillOpen = u.some(o => ['sent', 'quoted'].includes(o.status));
    const many = lab ? 'labs' : 'pharmacies';
    return (
      <div key={first.groupId ?? first.id} className={cn('card p-4 space-y-3', quotes.length && 'border-sky-300 bg-sky-50/40')}>
        <div className="flex items-start justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 rounded-full px-2 py-0.5">
            <UserRound className="w-3 h-3" /> Ordered for {first.patient.name || 'you'}
          </span>
          <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full flex-none', stillOpen ? (quotes.length ? 'bg-sky-100 text-sky-800' : 'bg-amber-50 text-amber-800') : 'bg-slate-100 text-slate-500')}>
            {stillOpen ? `${quotes.length ? 'Compare & choose' : 'Waiting for quotes'} · ${replied} of ${u.length} replied` : 'Closed'}
          </span>
        </div>
        <div>
          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-sky-700" /> {lab ? 'Tests' : 'Medicines'} · quotes from {u.length} {many}
          </div>
          <div className="text-xs text-slate-500">{FULFIL_LABEL[first.fulfilment]} · sent {when(first.createdAt)} · {first.source === 'upload' ? 'your prescription photo' : first.source === 'self' || first.source === 'written' ? 'tests you chose' : `from ${first.doctorName || 'your doctor'}'s prescription`}</div>
        </div>
        <div className="text-sm text-slate-700">{lab ? first.items.map(i => i.name).join(', ') : first.items.map(medicineLine).join(' · ')}</div>

        <div className="space-y-2">
          {rows.map(o => {
            const cov = quoteCoverage(o);
            const isBest = best?.id === o.id;
            return (
              <div key={o.id} className={cn('rounded-xl border bg-white p-3', isBest ? 'border-emerald-400 ring-1 ring-emerald-300' : 'border-slate-200', o.status !== 'quoted' && o.status !== 'sent' && 'opacity-70')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                      {o.partner.name}
                      {isBest && <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-800 bg-emerald-100 rounded-full px-2 py-0.5"><BadgeCheck className="w-3 h-3" /> Best price</span>}
                    </div>
                    {o.status === 'quoted' && (
                      cov.missing.length
                        ? <div className="text-xs font-semibold text-amber-800">{cov.have} of {cov.of} available · missing {cov.missing.join(', ')}</div>
                        : <div className="text-xs font-semibold text-emerald-700">All {cov.of} {lab ? 'tests' : 'medicines'} available</div>
                    )}
                    {o.status === 'sent' && <div className="text-xs text-slate-500">Waiting for their reply…</div>}
                    {o.status === 'declined' && <div className="text-xs text-red-700">Couldn't take it{o.partnerNote ? `: “${o.partnerNote}”` : ''}</div>}
                    {o.status === 'cancelled' && <div className="text-xs text-slate-500">Cancelled</div>}
                    {o.status === 'not_chosen' && <div className="text-xs text-slate-500">Not chosen</div>}
                    {o.status === 'quoted' && (o.slot || o.partnerNote) && (
                      <div className="text-xs text-slate-600">{[o.slot, o.partnerNote && `“${o.partnerNote}”`].filter(Boolean).join(' · ')}</div>
                    )}
                    {o.partner.phone && o.status === 'quoted' && (
                      <a href={`tel:${o.partner.phone}`} className="text-[11px] font-semibold text-teal-700 inline-flex items-center gap-1 mt-0.5"><Phone className="w-3 h-3" /> {o.partner.phone}</a>
                    )}
                  </div>
                  {o.status === 'quoted' && (
                    <div className="text-right flex-none space-y-1">
                      <div className="text-lg font-black text-slate-900">₹{o.quoteTotal}</div>
                      {arming === o.id ? (
                        <div className="flex gap-1 justify-end">
                          <button type="button" className="btn-secondary btn-sm" onClick={() => setArming(null)}>No</button>
                          <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => { setArming(null); void act(o, 'confirm'); }}>
                            {busy === o.id + 'confirm' && <Loader2 className="w-4 h-4 animate-spin" />} Yes, confirm
                          </button>
                        </div>
                      ) : (
                        <button type="button" className={cn('btn-sm', isBest || quotes.length === 1 ? 'btn-primary' : 'btn-secondary')} disabled={!!busy} onClick={() => setArming(o.id)}>
                          Choose
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {stillOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500">Choose one — the other {many} are told automatically. You pay the one you choose.</p>
            {arming === first.id + 'all' ? (
              <span className="flex gap-1">
                <button type="button" className="btn-secondary btn-sm" onClick={() => setArming(null)}>Keep</button>
                <button type="button" className="btn-sm btn-secondary !text-red-600 !border-red-200" disabled={!!busy} onClick={() => { void cancelAll(u); }}>
                  {busy === first.id + 'all' && <Loader2 className="w-4 h-4 animate-spin" />} Yes, cancel all
                </button>
              </span>
            ) : (
              <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setArming(first.id + 'all')}>Cancel request</button>
            )}
          </div>
        )}
      </div>
    );
  };

  /** One order, or the chosen one of a comparison. */
  const unit = (u: PartnerOrder[]) => {
    const chosen = u.find(o => ORDER_CHOSEN.includes(o.status));
    if (u.length > 1 && !chosen) return compare(u);
    return card(chosen ?? u[0], u.length > 1 ? u.length : 0);
  };

  const card = (o: PartnerOrder, fromQuotes = 0) => {
    const [label, tone] = ORDER_STATUS[o.status];
    const lab = o.kind === 'lab';
    const cov = quoteCoverage(o);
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
          <div className="text-xs text-slate-500">{FULFIL_LABEL[o.fulfilment]} · sent {when(o.createdAt)} · {o.source === 'upload' ? 'your prescription photo' : o.source === 'self' || o.source === 'written' ? 'tests you chose' : `from ${o.doctorName || 'your doctor'}'s prescription`}{fromQuotes ? ` · chosen from ${fromQuotes} quotes` : ''}</div>
        </div>
        <div className="text-sm text-slate-700">
          {lab ? o.items.map(i => i.name).join(', ') : o.items.map(medicineLine).join(' · ')}
        </div>
        {o.quoteTotal != null && !['declined', 'cancelled'].includes(o.status) && (
          <div className="text-sm text-slate-800">
            Total <b>₹{o.quoteTotal}</b>{o.slot ? <> · {o.slot}</> : null}
            {o.partnerNote && <span className="text-slate-600"> — “{o.partnerNote}”</span>}
            {cov.missing.length > 0 && <div className="text-xs font-semibold text-amber-800">{cov.have} of {cov.of} available · not available: {cov.missing.join(', ')}</div>}
          </div>
        )}
        {o.status === 'declined' && (
          <p className="text-sm text-red-700">{o.partner.name} couldn't take it{o.partnerNote ? `: “${o.partnerNote}”` : ''}. {o.hasUpload ? 'Upload it again to send it elsewhere.' : 'Open the prescription in Health records to send it elsewhere.'}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {o.status === 'quoted' && (
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => act(o, 'confirm')}>
              {busy === o.id + 'confirm' && <Loader2 className="w-4 h-4 animate-spin" />} Confirm ₹{o.quoteTotal}
            </button>
          )}
          {o.kind === 'lab' && o.releasedAt && (
            <button type="button" className="btn-primary btn-sm" onClick={() => {
              void printReportFrom(() => benchApi.report({ order: o.id }), 'vyasa').then(e => { if (e) window.alert(e); });
            }}><Printer className="w-4 h-4" /> Lab report</button>
          )}
          {o.hasReport && !o.releasedAt && (
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => act(o, 'report')}>
              {busy === o.id + 'report' && <Loader2 className="w-4 h-4 animate-spin" />} Open report
            </button>
          )}
          {o.hasUpload && (
            <button type="button" className="btn-secondary btn-sm" onClick={() => {
              const w = window.open('', '_blank');
              ordersApi.uploadLink(o.id).then(r => { if (w) w.location.href = r.url; else window.location.href = r.url; }).catch(() => w?.close());
            }}>Your prescription</button>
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
          {open.map(unit)}
        </section>
      )}
      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">Past orders</h2>
          {past.map(unit)}
        </section>
      )}
    </div>
  );
}
