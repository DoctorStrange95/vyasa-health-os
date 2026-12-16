import { useState } from 'react';
import { Boxes, FileText, Loader2, MapPin, MessageCircle, Navigation, Phone, Upload } from 'lucide-react';
import { matchStock, stockApi, type StockItem } from '@/lib/stock';
import { cn } from '@/lib/utils';
import { shrinkImage } from '@/lib/image';
import { FULFIL_LABEL, medicineLine, ordersApi, type OrderStatus, type PartnerOrder } from '@/lib/portal';
import { IssuedPrescription } from './PatientActivity';
import { mapsLink } from '@/lib/maps';
import { templateFor } from '@/lib/labs';
import type { LabParam } from '@/types';
import { LabValuesEntry } from './LabValuesEntry';

/** What a delivery person / sample collector needs — and nothing more from the patient's records. */
function deliveryMessage(o: PartnerOrder): string {
  const lab = o.kind === 'lab';
  const first = (o.patient.name || 'Patient').split(' ')[0];
  return [
    lab ? '🧪 Home sample collection' : '📦 Home delivery',
    `Name: ${first}`,
    o.phone && `Phone: ${o.phone}`,
    o.address && `Address: ${o.address}`,
    o.pin ? `Location: ${mapsLink(o.pin)}` : o.address ? `Map: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}` : '',
    lab ? `Tests: ${o.items.map(i => i.name).filter(Boolean).join(', ')}` : `${o.items.length || 1} item${o.items.length === 1 ? '' : 's'} — packed by the pharmacy`,
    o.slot && `Time: ${o.slot}`,
    o.quoteTotal != null && `Amount: ₹${o.quoteTotal}`,
    o.note && `Note: ${o.note}`,
  ].filter(Boolean).join('\n');
}

const TABS = [
  { key: 'new', label: 'New', statuses: ['sent'] },
  { key: 'active', label: 'In progress', statuses: ['quoted', 'confirmed', 'ready', 'out_for_delivery', 'sample_collected'] },
  { key: 'done', label: 'Done', statuses: ['completed', 'declined', 'cancelled', 'not_chosen'] },
] as const;
type TabKey = (typeof TABS)[number]['key'];

/** What the pharmacy/lab sees for each status. */
const PARTNER_STATUS: Record<OrderStatus, [string, string]> = {
  sent: ['New — reply with a price', 'bg-amber-100 text-amber-900'],
  quoted: ['Waiting for the patient to confirm', 'bg-sky-100 text-sky-800'],
  confirmed: ['Confirmed — go ahead', 'bg-teal-100 text-teal-900'],
  ready: ['Ready for pickup', 'bg-emerald-50 text-emerald-700'],
  out_for_delivery: ['Out for delivery', 'bg-emerald-50 text-emerald-700'],
  sample_collected: ['Sample collected — upload the report', 'bg-violet-100 text-violet-800'],
  completed: ['Completed', 'bg-slate-100 text-slate-600'],
  declined: ['You declined', 'bg-slate-100 text-slate-500'],
  cancelled: ['Cancelled by the patient', 'bg-slate-100 text-slate-500'],
  not_chosen: ['Patient chose another quote', 'bg-slate-100 text-slate-500'],
};
const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** A pharmacy's or lab's orders and the next step on each (data comes from the app's shared state). */
export function PartnerOrders({ orders, error, onChange, focusId, tab: tabParam, onTab, stock = null, onStockChanged }: {
  orders: PartnerOrder[] | null; error: string; onChange: (o: PartnerOrder) => void; focusId?: string | null;
  /** The tab to show (from the address, e.g. a dashboard tile), and where tab clicks go. */
  tab?: string | null; onTab?: (k: TabKey) => void;
  /** Pharmacies: their stock, to show availability and take an order's medicines from it. */
  stock?: StockItem[] | null; onStockChanged?: () => void;
}) {
  const [ownTab, setOwnTab] = useState<TabKey>('new');
  const inTab = (o: PartnerOrder, k: TabKey) => (TABS.find(t => t.key === k)!.statuses as readonly string[]).includes(o.status);
  const count = (k: TabKey) => (orders ?? []).filter(o => inTab(o, k)).length;
  // A tab asked for in the address wins; else, opened on one order (pop-up / dashboard), the tab that order is in.
  const asked = TABS.find(t => t.key === tabParam)?.key;
  const focused = focusId ? (orders ?? []).find(o => o.id === focusId) : undefined;
  const focusedTab = focused ? TABS.find(t => inTab(focused, t.key))?.key : undefined;
  const activeTab: TabKey = asked ?? focusedTab ?? ownTab;
  const pick = (k: TabKey) => (onTab ? onTab(k) : setOwnTab(k));
  // A pharmacy / lab may work with many doctors: filter by who sent it.
  const [from, setFrom] = useState('all');
  const doctors = [...new Set((orders ?? []).filter(o => o.source === 'doctor').map(o => o.doctorName || 'Doctor'))].sort();
  const fromMatch = (o: PartnerOrder) => from === 'all' || (from === 'patients' ? o.source !== 'doctor' : o.source === 'doctor' && (o.doctorName || 'Doctor') === from);
  const shown = (orders ?? []).filter(o => inTab(o, activeTab) && fromMatch(o));

  return (
    <section className="card p-4 sm:p-5 space-y-3">
      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit" role="tablist" aria-label="Orders">
        {TABS.map(t => (
          <button key={t.key} type="button" role="tab" onClick={() => pick(t.key)} aria-selected={activeTab === t.key}
            className={cn('px-3 py-1.5 rounded-lg text-sm font-semibold', activeTab === t.key ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>
            {t.label}{count(t.key) > 0 && <span className={cn('ml-1.5 text-xs rounded-full px-1.5', t.key === 'new' ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-700')}>{count(t.key)}</span>}
          </button>
        ))}
      </div>
      {doctors.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-slate-600">
          From
          <select className="input !w-auto !py-1.5 text-sm" value={from} onChange={e => setFrom(e.target.value)}>
            <option value="all">Everyone</option>
            {doctors.map(d => <option key={d} value={d}>{d}</option>)}
            <option value="patients">Patients' own orders</option>
          </select>
        </label>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {orders === null && !error && <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {orders && shown.length === 0 && (
        <p className="text-sm text-slate-500 py-2">{activeTab === 'new' ? 'No new orders. You get a pop-up and an email when one arrives.' : 'Nothing here.'}</p>
      )}
      {shown.map(o => <OrderCard key={o.id} o={o} onChange={onChange} highlight={o.id === focusId} stock={stock} onStockChanged={onStockChanged} />)}
    </section>
  );
}

function OrderCard({ o, onChange, highlight, stock, onStockChanged }: {
  o: PartnerOrder; onChange: (o: PartnerOrder) => void; highlight?: boolean; stock: StockItem[] | null; onStockChanged?: () => void;
}) {
  const lab = o.kind === 'lab';
  const knownTotal = lab ? o.items.reduce((t, i) => t + (i.price ?? 0), 0) : 0;
  const [total, setTotal] = useState(o.quoteTotal != null ? String(o.quoteTotal) : knownTotal ? String(knownTotal) : '');
  const [note, setNote] = useState(o.partnerNote);
  const [slot, setSlot] = useState(o.slot);
  // What we have, line by line (all by default; untick what's missing).
  const [have, setHave] = useState<boolean[]>(() => o.items.map((_, k) => o.quoteItems?.[k] ?? true));
  // Sent by the doctor (patient agreed in the clinic): accept and go — no quote for the patient to confirm.
  const fromDoctor = o.source === 'doctor';
  const quoting = !fromDoctor && (o.status === 'sent' || o.status === 'quoted');
  const comparing = (o.groupSize ?? 1) > 1;
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  // A lab's typed values (optional), one row per test — or per parameter for panels like CBC.
  const [values, setValues] = useState<LabParam[]>(() => (lab ? o.items.flatMap(i => templateFor(i.name ?? '') ?? [{ name: i.name ?? '', value: '', unit: '', ref: '' }]).filter(v => v.name) : []));
  const [showRx, setShowRx] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pick, setPick] = useState<Record<number, { itemId: string; qty: string }>>({});
  const hasStock = !lab && !!stock && stock.length > 0;
  const canPick = hasStock && ['confirmed', 'ready', 'out_for_delivery'].includes(o.status) && !o.picked;

  function openPick() {
    // Start each line with the best match from stock.
    const init: Record<number, { itemId: string; qty: string }> = {};
    o.items.forEach((i, k) => { const m = matchStock(i.drug ?? '', stock ?? [])[0]; init[k] = { itemId: m?.id ?? '', qty: '' }; });
    setPick(init); setPicking(true); setErr('');
  }
  async function takeFromStock() {
    const lines = Object.values(pick).filter(l => l.itemId && Number(l.qty) > 0).map(l => ({ itemId: l.itemId, qty: Math.round(Number(l.qty)) }));
    if (!lines.length) { setErr('Enter how many of each medicine you are giving'); return; }
    setBusy('pick'); setErr('');
    try {
      const r = await stockApi.pick(o.id, lines);
      onChange({ ...o, picked: r.picked });
      setPicking(false);
      onStockChanged?.();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not take from stock'); }
    finally { setBusy(''); }
  }
  const [baseLabel, tone] = PARTNER_STATUS[o.status];
  const label = fromDoctor
    ? ({ sent: 'New from the doctor — accept to start', confirmed: 'Accepted — go ahead', completed: lab ? 'Report sent' : 'Dispensed', cancelled: 'Withdrawn' } as Partial<Record<OrderStatus, string>>)[o.status] ?? baseLabel
    : baseLabel;
  const atHome = o.fulfilment === 'delivery' || o.fulfilment === 'home_collection';

  async function run(key: string, fn: () => Promise<PartnerOrder>) {
    setBusy(key); setErr('');
    try { onChange(await fn()); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not update'); }
    finally { setBusy(''); }
  }
  function quote() {
    const n = Number(total);
    if (!total.trim() || !Number.isFinite(n) || n < 0) { setErr('Enter the total price in rupees'); return; }
    if (have.length > 0 && !have.some(Boolean)) { setErr('Nothing available? Use “Can’t take it” instead'); return; }
    void run('quote', () => ordersApi.respond(o.id, { action: 'quote', total: Math.round(n), note: note.trim(), slot: slot.trim(), available: have }));
  }
  function accept() {
    const n = total.trim() ? Number(total) : null;
    if (n !== null && (!Number.isFinite(n) || n < 0)) { setErr('Enter the price in rupees, or leave it empty'); return; }
    void run('quote', () => ordersApi.respond(o.id, { action: 'accept', ...(n !== null ? { total: Math.round(n) } : {}), note: note.trim(), slot: slot.trim() }));
  }
  function decline() {
    const reason = window.prompt(`Why can't you take this order? (${fromDoctor ? 'the doctor' : 'the patient'} will see this)`, 'Not in stock');
    if (reason === null) return;
    void run('decline', () => ordersApi.respond(o.id, { action: 'decline', note: reason.trim() }));
  }
  async function upload(file: File) {
    const okType = file.type === 'application/pdf' || /^image\/(png|jpe?g|webp)$/.test(file.type);
    if (!okType) { setErr('Upload the report as a PDF or a photo (JPG/PNG)'); return; }
    let dataUrl: string;
    if (file.type.startsWith('image/') && file.size > 1.5 * 1024 * 1024) {
      dataUrl = await shrinkImage(file, 2200, 0.88); // keep it readable, but not huge
    } else {
      if (file.size > 6 * 1024 * 1024) { setErr('The report is too large — keep it under 6 MB'); return; }
      dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error('Could not read the file')); r.readAsDataURL(file);
      });
    }
    const typed = values.filter(v => v.name.trim() && v.value.trim());
    await run('report', () => ordersApi.uploadReport(o.id, dataUrl, file.name, typed));
  }

  return (
    <div id={`order-${o.id}`} className={cn('rounded-xl border p-3 space-y-2 scroll-mt-24', o.status === 'sent' ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200', highlight && 'ring-2 ring-teal-400')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">{o.patient.name}
            <span className="text-xs font-normal text-slate-500"> · {[o.patient.age != null ? `${o.patient.age}y` : '', o.patient.sex].filter(Boolean).join(' ')}</span>
          </div>
          <div className="text-xs text-slate-500">{FULFIL_LABEL[o.fulfilment]} · received {when(o.createdAt)} · {o.source === 'upload' ? 'Photo of their prescription' : o.source === 'self' ? 'Chosen by the patient from your list' : o.source === 'written' ? 'Tests the patient asked for (no prescription)' : `Rx by ${o.doctorName || 'a doctor'}`}</div>
          {fromDoctor && <div className="mt-1 inline-flex text-[11px] font-semibold rounded-full bg-indigo-50 text-indigo-800 px-2 py-0.5">
            From {o.doctorName || 'the doctor'} — the patient agreed {o.consent?.how === 'phone_call' ? 'on a phone call' : o.consent?.how === 'video_call' ? 'on a video call' : 'in the clinic'}{o.consent?.at ? `, ${when(o.consent.at)}` : ''}
          </div>}
        </div>
        <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full flex-none text-right', tone)}>{label}</span>
      </div>

      {comparing && quoting && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
          The patient is comparing quotes from <b>{o.groupSize} {lab ? 'labs' : 'pharmacies'}</b> — a quick, complete quote has the best chance.
        </div>
      )}
      {o.status === 'quoted' && o.quoteItems && o.quoteItems.some(x => !x) && (
        <div className="text-xs text-slate-600">Your quote: {o.quoteItems.filter(Boolean).length} of {o.items.length} available.</div>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {o.phone && <a href={`tel:${o.phone}`} className="font-semibold text-teal-700 inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {o.phone}</a>}
        {atHome && o.address && <span className="text-slate-700 inline-flex items-start gap-1"><MapPin className="w-3.5 h-3.5 mt-0.5 flex-none" /> {o.address}</span>}
      </div>
      {atHome && (o.pin || o.address) && (
        <div className="flex flex-wrap gap-2">
          <a className="btn-secondary btn-sm" target="_blank" rel="noreferrer"
            href={o.pin ? mapsLink(o.pin) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`}>
            <Navigation className="w-3.5 h-3.5" /> {o.pin ? 'Open the pinned location' : 'Find the address on Maps'}
          </a>
          {/* Once confirmed: hand it to whoever delivers / collects, on WhatsApp. */}
          {['confirmed', 'ready', 'out_for_delivery', 'sample_collected'].includes(o.status) && (
            <a className="btn-secondary btn-sm !text-emerald-700" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(deliveryMessage(o))}`}>
              <MessageCircle className="w-3.5 h-3.5" /> Send to {lab ? 'sample collector' : 'delivery person'}
            </a>
          )}
          {o.pin && <span className="text-[11px] font-semibold text-emerald-700 self-center">📍 Patient pinned the exact spot</span>}
        </div>
      )}

      <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-sm">
        {quoting && o.items.length > 0 && <div className="text-[11px] font-semibold text-slate-500 mb-1">Untick anything you can't supply — the patient sees what you have.</div>}
        {lab ? (
          <ul className="space-y-0.5">
            {o.items.map((i, k) => (
              <li key={k} className={cn('flex justify-between gap-2', quoting && !have[k] && 'line-through text-slate-400')}>
                <span className="flex items-center gap-2">
                  {quoting && <input type="checkbox" className="w-4 h-4" checked={have[k]} aria-label={`Can do ${i.name}`} onChange={e => setHave(h => h.map((x, j) => (j === k ? e.target.checked : x)))} />}
                  <span>{i.name}{i.labTest && i.labTest !== i.name ? <span className="text-xs text-slate-500"> ({i.labTest})</span> : null}</span>
                </span>
                <span className={i.price != null ? 'font-semibold' : 'text-amber-700 text-xs'}>{i.price != null ? `₹${i.price}` : 'not in your list'}</span></li>
            ))}
          </ul>
        ) : quoting ? (
          <ul className="space-y-1">{o.items.map((i, k) => {
            const m = hasStock ? matchStock(i.drug ?? '', stock ?? [])[0] : undefined;
            return (
              <li key={k} className="flex items-start gap-2">
                <input type="checkbox" className="w-4 h-4 mt-0.5 flex-none" checked={have[k]} aria-label={`Have ${i.drug}`} onChange={e => setHave(h => h.map((x, j) => (j === k ? e.target.checked : x)))} />
                <span className={cn(!have[k] && 'line-through text-slate-400')}>{k + 1}. {medicineLine(i)}{i.instructions ? <span className="text-xs text-slate-500"> — {i.instructions}</span> : null}
                  {hasStock && (m && m.stock > 0
                    ? <span className="ml-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5">In stock {m.stock}{m.rack ? ` · Rack ${m.rack}` : ''}{m.mrp != null ? ` · ₹${m.mrp}` : ''}</span>
                    : <span className="ml-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 rounded px-1.5 py-0.5">{m ? `${m.name}: out of stock` : 'not in your stock list'}</span>)}
                </span>
              </li>
            );
          })}</ul>
        ) : (
          <ol className="list-decimal pl-5 space-y-0.5">{o.items.map((i, k) => {
            const m = hasStock ? matchStock(i.drug ?? '', stock ?? [])[0] : undefined;
            return (
              <li key={k}>{medicineLine(i)}{i.instructions ? <span className="text-xs text-slate-500"> — {i.instructions}</span> : null}
                {hasStock && (m && m.stock > 0
                  ? <span className="ml-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded px-1.5 py-0.5">In stock {m.stock}{m.rack ? ` · Rack ${m.rack}` : ''}{m.mrp != null ? ` · ₹${m.mrp}` : ''}</span>
                  : <span className="ml-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 rounded px-1.5 py-0.5">{m ? `${m.name}: out of stock` : 'not in your stock list'}</span>)}
              </li>
            );
          })}</ol>
        )}
        {o.note && <p className="text-xs text-slate-600 mt-1.5">{fromDoctor ? "Doctor's" : "Patient's"} note: “{o.note}”</p>}
        {!lab && o.rx && (
          <button type="button" className="mt-2 text-xs font-semibold text-teal-700 inline-flex items-center gap-1" onClick={() => setShowRx(true)}>
            <FileText className="w-3.5 h-3.5" /> View the doctor's prescription
          </button>
        )}
        {o.hasUpload && (
          <button type="button" className="mt-2 btn-primary btn-sm" onClick={() => {
            const w = window.open('', '_blank');
            ordersApi.partnerUploadLink(o.id).then(r => { if (w) w.location.href = r.url; else window.location.href = r.url; }).catch(e => { w?.close(); setErr(e instanceof Error ? e.message : 'Could not open it'); });
          }}>
            <FileText className="w-3.5 h-3.5" /> View the prescription photo
          </button>
        )}
        {o.hasUpload && quoting && <p className="text-[11px] text-slate-500 mt-1">The patient uploaded their prescription — read it, then enter your total price below.</p>}
      </div>

      {(o.status === 'sent' || (o.status === 'quoted' && !fromDoctor)) && (
        <div className="grid sm:grid-cols-[120px_1fr] gap-2 items-start">
          <div>
            <label className="text-[11px] font-semibold text-slate-500" htmlFor={`t-${o.id}`}>{fromDoctor ? 'Price ₹ (optional)' : 'Total ₹'}</label>
            <input id={`t-${o.id}`} className="input !py-1.5" inputMode="numeric" value={total} onChange={e => setTotal(e.target.value.replace(/[^\d]/g, ''))} />
          </div>
          <div className="grid gap-2">
            {lab && (
              <div>
                <label className="text-[11px] font-semibold text-slate-500" htmlFor={`s-${o.id}`}>{o.fulfilment === 'home_collection' ? 'Collection time' : 'When to come'}</label>
                <input id={`s-${o.id}`} className="input !py-1.5" placeholder="e.g. Tomorrow 7–9 am, fasting" value={slot} onChange={e => setSlot(e.target.value)} />
              </div>
            )}
            <div>
              <label className="text-[11px] font-semibold text-slate-500" htmlFor={`n-${o.id}`}>{fromDoctor ? 'Note to the doctor (optional)' : 'Note to patient (optional)'}</label>
              <input id={`n-${o.id}`} className="input !py-1.5" placeholder={lab ? 'e.g. Report in 24 hours' : 'e.g. All available; one brand substituted'} value={note} onChange={e => setNote(e.target.value)} />
            </div>
          </div>
        </div>
      )}

      {o.picked && o.picked.length > 0 && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
          <b>Taken from stock:</b> {o.picked.map(p => `${p.name} × ${p.qty} (${p.batches.map(b => `${b.batchNo}${p.batches.length > 1 ? ` ×${b.qty}` : ''}`).join(', ')})`).join(' · ')}
        </div>
      )}
      {picking && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-2">
          <div className="text-sm font-semibold text-slate-800">Take from stock — earliest expiry first</div>
          {o.items.map((i, k) => {
            const options = matchStock(i.drug ?? '', stock ?? []);
            return (
              <div key={k} className="grid sm:grid-cols-[1fr_1.2fr_90px] gap-2 items-center text-sm">
                <span className="text-slate-700 truncate">{medicineLine(i)}</span>
                <select className="input !py-1.5 text-sm" value={pick[k]?.itemId ?? ''} aria-label={`Stock item for ${i.drug}`}
                  onChange={e => setPick(p => ({ ...p, [k]: { itemId: e.target.value, qty: p[k]?.qty ?? '' } }))}>
                  <option value="">— not from stock —</option>
                  {options.map(s => <option key={s.id} value={s.id}>{s.name}{s.strength ? ` ${s.strength}` : ''} · {s.stock} left</option>)}
                </select>
                <input className="input !py-1.5" type="number" min={1} placeholder="units" value={pick[k]?.qty ?? ''} disabled={!pick[k]?.itemId} aria-label={`Quantity of ${i.drug}`}
                  onChange={e => setPick(p => ({ ...p, [k]: { itemId: p[k]?.itemId ?? '', qty: e.target.value } }))} />
              </div>
            );
          })}
          <div className="flex gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={takeFromStock}>{busy === 'pick' && <Loader2 className="w-4 h-4 animate-spin" />} Take from stock</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setPicking(false)}>Cancel</button>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        {o.status === 'sent' && fromDoctor && (
          <>
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={accept}>{busy === 'quote' && <Loader2 className="w-4 h-4 animate-spin" />} Accept</button>
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={decline}>Can't take it</button>
          </>
        )}
        {o.status === 'sent' && !fromDoctor && (
          <>
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={quote}>{busy === 'quote' && <Loader2 className="w-4 h-4 animate-spin" />} Send price</button>
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={decline}>Can't take it</button>
          </>
        )}
        {o.status === 'quoted' && (
          <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={quote}>{busy === 'quote' && <Loader2 className="w-4 h-4 animate-spin" />} Update price</button>
        )}
        {canPick && !picking && (
          <button type="button" className="btn-secondary btn-sm" onClick={openPick}><Boxes className="w-4 h-4" /> Take from stock</button>
        )}
        {o.status === 'confirmed' && !lab && (
          <button type="button" className="btn-primary btn-sm" disabled={!!busy}
            onClick={() => run('step', () => ordersApi.setStatus(o.id, o.fulfilment === 'delivery' ? 'out_for_delivery' : 'ready'))}>
            {busy === 'step' && <Loader2 className="w-4 h-4 animate-spin" />} {o.fulfilment === 'delivery' ? 'Out for delivery' : 'Ready for pickup'}
          </button>
        )}
        {(o.status === 'ready' || o.status === 'out_for_delivery') && (
          <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => run('step', () => ordersApi.setStatus(o.id, 'completed'))}>
            {busy === 'step' && <Loader2 className="w-4 h-4 animate-spin" />} {o.status === 'ready' ? 'Dispensed (picked up)' : 'Delivered'}
          </button>
        )}
        {o.status === 'confirmed' && lab && (
          <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => run('step', () => ordersApi.setStatus(o.id, 'sample_collected'))}>
            {busy === 'step' && <Loader2 className="w-4 h-4 animate-spin" />} Sample collected
          </button>
        )}
        {lab && (o.status === 'confirmed' || o.status === 'sample_collected') && (
          <div className="basis-full"><LabValuesEntry values={values} onChange={setValues} /></div>
        )}
        {lab && (o.status === 'confirmed' || o.status === 'sample_collected') && (
          <label className={cn('btn-primary btn-sm cursor-pointer', busy && 'opacity-60 pointer-events-none')}>
            {busy === 'report' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload report
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden"
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
          </label>
        )}
        {o.hasReport && <span className="text-xs font-semibold text-emerald-700 self-center">✓ Report sent to the patient and their doctor</span>}
      </div>

      {showRx && o.rx && (
        <IssuedPrescription visit={o.rx.visit} issuer={o.rx.issuer ?? undefined} onClose={() => setShowRx(false)}
          fallbackPatient={{ name: o.patient.name, age: o.patient.age, gender: o.patient.sex, mrn: '', allergies: [] }} />
      )}
    </div>
  );
}
