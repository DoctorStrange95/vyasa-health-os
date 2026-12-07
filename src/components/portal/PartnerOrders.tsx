import { useEffect, useState } from 'react';
import { FileText, Inbox, Loader2, MapPin, Phone, Upload } from 'lucide-react';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { shrinkImage } from '@/lib/image';
import { FULFIL_LABEL, medicineLine, ordersApi, type OrderStatus, type PartnerOrder } from '@/lib/portal';
import { IssuedPrescription } from './PatientActivity';

const TABS = [
  { key: 'new', label: 'New', statuses: ['sent'] },
  { key: 'active', label: 'In progress', statuses: ['quoted', 'confirmed', 'ready', 'out_for_delivery', 'sample_collected'] },
  { key: 'done', label: 'Done', statuses: ['completed', 'declined', 'cancelled'] },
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
};
const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** A pharmacy's or lab's incoming orders and the next step on each. */
export function PartnerOrders({ approved }: { approved: boolean }) {
  const [list, setList] = useState<PartnerOrder[] | null>(null);
  const [tab, setTab] = useState<TabKey>('new');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!approved) return;
    let alive = true;
    const run = () => ordersApi.incoming().then(r => { if (alive) { setList(Array.isArray(r) ? r : []); setError(''); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load orders'); });
    run();
    const t = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 45_000);
    const off = onRealtime('partner_order', run);
    return () => { alive = false; clearInterval(t); off(); };
  }, [approved]);

  const replace = (o: PartnerOrder) => setList(xs => xs?.map(x => (x.id === o.id ? o : x)) ?? null);
  const count = (k: TabKey) => (list ?? []).filter(o => (TABS.find(t => t.key === k)!.statuses as readonly string[]).includes(o.status)).length;
  const shown = (list ?? []).filter(o => (TABS.find(t => t.key === tab)!.statuses as readonly string[]).includes(o.status));

  return (
    <section className="card p-4 sm:p-5 space-y-3">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Inbox className="w-5 h-5 text-teal-600" /> Orders</h2>
      {!approved ? (
        <p className="text-sm text-slate-500">Orders from patients appear here once your account is verified.</p>
      ) : (
        <>
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
            {TABS.map(t => (
              <button key={t.key} type="button" onClick={() => setTab(t.key)} aria-pressed={tab === t.key}
                className={cn('px-3 py-1.5 rounded-lg text-sm font-semibold', tab === t.key ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>
                {t.label}{count(t.key) > 0 && <span className={cn('ml-1.5 text-xs rounded-full px-1.5', t.key === 'new' ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-700')}>{count(t.key)}</span>}
              </button>
            ))}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {list === null && !error && <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
          {list && shown.length === 0 && (
            <p className="text-sm text-slate-500 py-2">{tab === 'new' ? 'No new orders. You get an email and a pop-up when one arrives.' : 'Nothing here.'}</p>
          )}
          {shown.map(o => <OrderCard key={o.id} o={o} onChange={replace} />)}
        </>
      )}
    </section>
  );
}

function OrderCard({ o, onChange }: { o: PartnerOrder; onChange: (o: PartnerOrder) => void }) {
  const lab = o.kind === 'lab';
  const knownTotal = lab ? o.items.reduce((t, i) => t + (i.price ?? 0), 0) : 0;
  const [total, setTotal] = useState(o.quoteTotal != null ? String(o.quoteTotal) : knownTotal ? String(knownTotal) : '');
  const [note, setNote] = useState(o.partnerNote);
  const [slot, setSlot] = useState(o.slot);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [showRx, setShowRx] = useState(false);
  const [label, tone] = PARTNER_STATUS[o.status];
  const atHome = o.fulfilment === 'delivery' || o.fulfilment === 'home_collection';

  async function run(key: string, fn: () => Promise<PartnerOrder>) {
    setBusy(key); setErr('');
    try { onChange(await fn()); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not update'); }
    finally { setBusy(''); }
  }
  function quote() {
    const n = Number(total);
    if (!total.trim() || !Number.isFinite(n) || n < 0) { setErr('Enter the total price in rupees'); return; }
    void run('quote', () => ordersApi.respond(o.id, { action: 'quote', total: Math.round(n), note: note.trim(), slot: slot.trim() }));
  }
  function decline() {
    const reason = window.prompt('Why can\'t you take this order? (the patient will see this)', 'Not in stock');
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
    await run('report', () => ordersApi.uploadReport(o.id, dataUrl, file.name));
  }

  return (
    <div className={cn('rounded-xl border p-3 space-y-2', o.status === 'sent' ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">{o.patient.name}
            <span className="text-xs font-normal text-slate-500"> · {[o.patient.age != null ? `${o.patient.age}y` : '', o.patient.sex].filter(Boolean).join(' ')}</span>
          </div>
          <div className="text-xs text-slate-500">{FULFIL_LABEL[o.fulfilment]} · received {when(o.createdAt)} · Rx by {o.doctorName}</div>
        </div>
        <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full flex-none text-right', tone)}>{label}</span>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {o.phone && <a href={`tel:${o.phone}`} className="font-semibold text-teal-700 inline-flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {o.phone}</a>}
        {atHome && o.address && <span className="text-slate-700 inline-flex items-start gap-1"><MapPin className="w-3.5 h-3.5 mt-0.5 flex-none" /> {o.address}</span>}
      </div>

      <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-sm">
        {lab ? (
          <ul className="space-y-0.5">
            {o.items.map((i, k) => (
              <li key={k} className="flex justify-between gap-2"><span>{i.name}{i.labTest && i.labTest !== i.name ? <span className="text-xs text-slate-500"> ({i.labTest})</span> : null}</span>
                <span className={i.price != null ? 'font-semibold' : 'text-amber-700 text-xs'}>{i.price != null ? `₹${i.price}` : 'not in your list'}</span></li>
            ))}
          </ul>
        ) : (
          <ol className="list-decimal pl-5 space-y-0.5">{o.items.map((i, k) => <li key={k}>{medicineLine(i)}{i.instructions ? <span className="text-xs text-slate-500"> — {i.instructions}</span> : null}</li>)}</ol>
        )}
        {o.note && <p className="text-xs text-slate-600 mt-1.5">Patient's note: “{o.note}”</p>}
        {!lab && o.rx && (
          <button type="button" className="mt-2 text-xs font-semibold text-teal-700 inline-flex items-center gap-1" onClick={() => setShowRx(true)}>
            <FileText className="w-3.5 h-3.5" /> View the doctor's prescription
          </button>
        )}
      </div>

      {(o.status === 'sent' || o.status === 'quoted') && (
        <div className="grid sm:grid-cols-[120px_1fr] gap-2 items-start">
          <div>
            <label className="text-[11px] font-semibold text-slate-500" htmlFor={`t-${o.id}`}>Total ₹</label>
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
              <label className="text-[11px] font-semibold text-slate-500" htmlFor={`n-${o.id}`}>Note to patient (optional)</label>
              <input id={`n-${o.id}`} className="input !py-1.5" placeholder={lab ? 'e.g. Report in 24 hours' : 'e.g. All available; one brand substituted'} value={note} onChange={e => setNote(e.target.value)} />
            </div>
          </div>
        </div>
      )}

      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap gap-2">
        {o.status === 'sent' && (
          <>
            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={quote}>{busy === 'quote' && <Loader2 className="w-4 h-4 animate-spin" />} Send price</button>
            <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={decline}>Can't take it</button>
          </>
        )}
        {o.status === 'quoted' && (
          <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={quote}>{busy === 'quote' && <Loader2 className="w-4 h-4 animate-spin" />} Update price</button>
        )}
        {o.status === 'confirmed' && !lab && (
          <button type="button" className="btn-primary btn-sm" disabled={!!busy}
            onClick={() => run('step', () => ordersApi.setStatus(o.id, o.fulfilment === 'delivery' ? 'out_for_delivery' : 'ready'))}>
            {busy === 'step' && <Loader2 className="w-4 h-4 animate-spin" />} {o.fulfilment === 'delivery' ? 'Out for delivery' : 'Ready for pickup'}
          </button>
        )}
        {(o.status === 'ready' || o.status === 'out_for_delivery') && (
          <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => run('step', () => ordersApi.setStatus(o.id, 'completed'))}>
            {busy === 'step' && <Loader2 className="w-4 h-4 animate-spin" />} {o.status === 'ready' ? 'Picked up' : 'Delivered'}
          </button>
        )}
        {o.status === 'confirmed' && lab && (
          <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => run('step', () => ordersApi.setStatus(o.id, 'sample_collected'))}>
            {busy === 'step' && <Loader2 className="w-4 h-4 animate-spin" />} Sample collected
          </button>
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
