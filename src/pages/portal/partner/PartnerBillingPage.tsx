import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Minus, Plus, Printer, ReceiptText, ScanBarcode, Search, Settings2, Trash2, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { usePartner } from '@/lib/partnerContext';
import { itemTitle, stockApi, type StockItem } from '@/lib/stock';
import { BarcodeScanner } from '@/components/portal/BarcodeScanner';
import {
  counterApi, GST_RATES, money, PAY_MODES, previewTotals,
  type Bill, type BillSettings, type DraftLine, type PayMode,
} from '@/lib/counterBill';
import { printCounterBill } from '@/lib/printCounterBill';
import { canBluetooth, canSerial, connectBluetooth, connectSerial, savedMethod, saveMethod, type PrintMethod } from '@/lib/directPrinter';

const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const unexpiredQty = (i: StockItem) => i.batches.filter(b => !b.expiry || b.expiry >= today()).reduce((t, b) => t + b.qty, 0);
/** The price the counter starts with: the MRP of the batch that will be sold first. */
function startRate(i: StockItem): number | null {
  const first = [...i.batches].filter(b => b.qty > 0 && (!b.expiry || b.expiry >= today())).sort((a, b) => (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999'))[0];
  return first?.mrp ?? i.mrp ?? null;
}
let seq = 0;
const key = () => `l${++seq}`;

/**
 * Counter billing: scan or search medicines, adjust quantity / discount, take
 * payment, and print a GST invoice. Stock comes out earliest-expiry first.
 */
export default function PartnerBillingPage() {
  const { partner, staff } = usePartner();
  const [tab, setTab] = useState<'new' | 'bills'>('new');
  const [stock, setStock] = useState<StockItem[] | null>(null);
  const [settings, setSettings] = useState<BillSettings | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([stockApi.list(), counterApi.settings()])
      .then(([s, st]) => { if (alive) { setStock(Array.isArray(s) ? s : []); setSettings(st); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load billing'); });
    return () => { alive = false; };
  }, []);
  const reloadStock = () => { void stockApi.list().then(s => setStock(Array.isArray(s) ? s : [])).catch(() => {}); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Billing</h1>
          <p className="text-sm text-slate-500">Counter sales with GST invoices — stock updates by itself.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="tablist" aria-label="Billing">
            {([['new', 'New bill'], ['bills', 'Bills']] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={cn('px-3 py-1.5 rounded-lg text-sm font-semibold', tab === k ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>{l}</button>
            ))}
          </div>
{!staff && (          <button type="button" className="btn-secondary !px-2.5" onClick={() => setShowSettings(true)} aria-label="Bill settings" title="Bill settings" disabled={!settings}>
            <Settings2 className="w-4 h-4" />
          </button>)}
        </div>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {(!stock || !settings) && !error && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {stock && settings && (tab === 'new'
        ? <NewBill stock={stock} settings={settings} onSaved={reloadStock} />
        : <BillsList settings={settings} onChanged={reloadStock} />)}
      {showSettings && settings && (
        <SettingsModal settings={settings} onClose={() => setShowSettings(false)} onSaved={s => { setSettings(s); setShowSettings(false); }}
          onTestPrint={s => printCounterBill(sampleBill(s), partner, s)} />
      )}
    </div>
  );
}

// ─── New bill ────────────────────────────────────────────────────────────────
function NewBill({ stock, settings, onSaved }: { stock: StockItem[]; settings: BillSettings; onSaved: () => void }) {
  const { partner } = usePartner();
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [scan, setScan] = useState(false);
  const [custom, setCustom] = useState<{ name: string; rate: string; gst: number } | null>(null);
  const [customer, setCustomer] = useState({ name: '', phone: '', doctor: '' });
  const [mode, setMode] = useState<PayMode>('cash');
  const [received, setReceived] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState<Bill | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const composition = settings.scheme === 'composition';

  const byId = useMemo(() => new Map(stock.map(i => [i.id, i])), [stock]);
  const t = q.trim().toLowerCase();
  const matches = t.length >= 2
    ? stock.filter(i => [i.name, i.brand, i.salt, i.barcode].some(x => x?.toLowerCase().includes(t))).slice(0, 8) : [];

  function add(i: StockItem) {
    setError(''); setQ(''); setHi(0);
    setLines(ls => {
      const found = ls.find(l => l.itemId === i.id);
      if (found) return ls.map(l => (l === found ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { key: key(), itemId: i.id, name: itemTitle(i), qty: 1, rate: startRate(i), discountPct: 0, gstPct: i.gstPct ?? settings.defaultGst, hsn: i.hsn }];
    });
    search.current?.focus();
  }
  function fromCode(code: string) {
    setScan(false);
    const hit = stock.find(i => i.barcode && i.barcode === code.trim());
    if (hit) add(hit); else setError(`No medicine with barcode ${code} — add it on the Stock page, or bill it by name.`);
  }
  const set = (k: string, patch: Partial<DraftLine>) => setLines(ls => ls.map(l => (l.key === k ? { ...l, ...patch } : l)));

  const priced = lines.map(l => ({ qty: l.qty, rate: l.rate ?? 0, discountPct: l.discountPct, gstPct: l.gstPct ?? settings.defaultGst }));
  const tot = previewTotals(priced, composition);
  const change = mode === 'cash' && Number(received) > tot.total ? Number(received) - tot.total : 0;
  const shortOf = (l: DraftLine) => { const i = l.itemId ? byId.get(l.itemId) : null; return i && l.qty > unexpiredQty(i) ? unexpiredQty(i) : null; };

  async function save(print: boolean) {
    setError('');
    if (!lines.length) { setError('Add a medicine first'); search.current?.focus(); return; }
    const noPrice = lines.find(l => !l.rate || l.rate <= 0);
    if (noPrice) { setError(`Enter the price of ${noPrice.name}`); return; }
    const short = lines.find(l => shortOf(l) != null);
    if (short) { setError(`Only ${shortOf(short)} of ${short.name} in stock`); return; }
    setBusy(true);
    try {
      const bill = await counterApi.create({
        lines: lines.map(l => ({ itemId: l.itemId, name: l.name, qty: l.qty, rate: l.rate, discountPct: l.discountPct, gstPct: l.gstPct, hsn: l.hsn })), customerName: customer.name.trim(), customerPhone: customer.phone, doctorName: customer.doctor.trim(),
        paymentMode: mode, received: received === '' ? null : Number(received),
      });
      setLast(bill);
      if (print) void printCounterBill(bill, partner, settings).then(msg => { if (msg) setError(msg); });
      setLines([]); setCustomer({ name: '', phone: '', doctor: '' }); setReceived(''); setMode('cash');
      onSaved();
      search.current?.focus();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the bill'); }
    finally { setBusy(false); }
  }

  // Ctrl/⌘ + Enter: save & print — the counter rarely needs the mouse.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void save(settings.autoPrint); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-4 items-start">
      <section className="card p-4 space-y-3 min-w-0">
        {last && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-900 flex flex-wrap items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> <b>{last.number}</b> saved · ₹{money(last.total)}
            <button type="button" className="ml-auto btn-secondary btn-sm" onClick={() => { void printCounterBill(last, partner, settings).then(msg => { if (msg) setError(msg); }); }}><Printer className="w-3.5 h-3.5" /> Print again</button>
            <button type="button" className="p-1 text-emerald-700" aria-label="Dismiss" onClick={() => setLast(null)}><X className="w-4 h-4" /></button>
          </div>
        )}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input ref={search} autoFocus className="input !pl-9" placeholder="Scan a barcode, or type a medicine name…" value={q} aria-label="Add medicine"
              onChange={e => { setQ(e.target.value); setHi(0); }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, matches.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
                else if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  const v = q.trim();
                  // A barcode scanner types the code and presses Enter.
                  if (/^\d{6,}$/.test(v)) { fromCode(v); setQ(''); }
                  else if (matches[hi]) add(matches[hi]);
                }
              }} />
            {matches.length > 0 && (
              <div className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                {matches.map((i, k) => {
                  const left = unexpiredQty(i);
                  return (
                    <button key={i.id} type="button" onMouseDown={e => { e.preventDefault(); add(i); }} onMouseEnter={() => setHi(k)}
                      className={cn('w-full text-left px-3 py-2 flex justify-between gap-2', k === hi ? 'bg-teal-50' : 'hover:bg-slate-50')}>
                      <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900 truncate">{itemTitle(i)}</span>
                        <span className="block text-[11px] text-slate-500 truncate">{[i.brand, i.salt, i.unit, i.rack && `Rack ${i.rack}`].filter(Boolean).join(' · ')}</span></span>
                      <span className="text-right flex-none">
                        <span className={cn('block text-xs font-semibold', left ? 'text-slate-700' : 'text-red-600')}>{left ? `${left} in stock` : 'Out of stock'}</span>
                        {startRate(i) != null && <span className="block text-[11px] text-slate-500">MRP ₹{startRate(i)}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button type="button" className="btn-secondary" onClick={() => setScan(true)} aria-label="Scan with camera" title="Scan with camera"><ScanBarcode className="w-4 h-4" /></button>
        </div>
        {t.length >= 2 && !matches.length && !/^\d{6,}$/.test(t) && (
          <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => { setCustom({ name: q.trim(), rate: '', gst: settings.defaultGst }); setQ(''); }}>
            “{q.trim()}” isn't in your stock list — bill it by name
          </button>
        )}

        {lines.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            <ReceiptText className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            Scan or search to add medicines. <span className="hidden sm:inline">A USB or Bluetooth barcode scanner works straight away.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 -mx-1">
            {lines.map(l => {
              const amount = (l.rate ?? 0) * l.qty * (1 - l.discountPct / 100);
              const short = shortOf(l);
              return (
                <div key={l.key} className="px-1 py-2.5 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-slate-900">{l.name}</div>
                      <div className={cn('text-[11px]', short != null ? 'text-red-600 font-semibold' : 'text-slate-500')}>
                        {short != null ? `Only ${short} in stock` : l.itemId ? `GST ${composition ? '—' : `${l.gstPct ?? settings.defaultGst}%`} · from the earliest-expiring batch` : 'Not from stock'}
                      </div>
                    </div>
                    <div className="text-right text-sm font-bold text-slate-900 tabular-nums pt-0.5">₹{money(amount)}</div>
                    <button type="button" className="p-1 rounded-lg hover:bg-red-50 text-red-500" aria-label={`Remove ${l.name}`} onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}><Trash2 className="w-4 h-4" /></button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-lg border border-slate-200">
                      <button type="button" className="p-1.5 text-slate-500" aria-label="One less" onClick={() => set(l.key, { qty: Math.max(1, l.qty - 1) })}><Minus className="w-3.5 h-3.5" /></button>
                      <input className="w-12 text-center text-sm font-semibold outline-none" inputMode="numeric" value={l.qty} aria-label={`Quantity of ${l.name}`}
                        onChange={e => set(l.key, { qty: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} />
                      <button type="button" className="p-1.5 text-slate-500" aria-label="One more" onClick={() => set(l.key, { qty: l.qty + 1 })}><Plus className="w-3.5 h-3.5" /></button>
                    </div>
                    <label className="flex items-center gap-1 text-[11px] text-slate-500">₹/unit
                      <input className="input !py-1 !px-2 !w-20 text-sm" inputMode="decimal" value={l.rate ?? ''} placeholder="MRP" aria-label={`Price of ${l.name}`}
                        onChange={e => set(l.key, { rate: e.target.value === '' ? null : Number(e.target.value.replace(/[^\d.]/g, '')) })} />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-slate-500">Disc %
                      <input className="input !py-1 !px-2 !w-16 text-sm" inputMode="decimal" value={l.discountPct || ''} placeholder="0" aria-label={`Discount on ${l.name}`}
                        onChange={e => set(l.key, { discountPct: Math.min(100, Number(e.target.value.replace(/[^\d.]/g, '')) || 0) })} />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <aside className="card p-4 space-y-3 lg:sticky lg:top-20">
        <div className="grid grid-cols-2 gap-2">
          <input className="input !py-1.5 text-sm col-span-2" placeholder="Customer name (optional)" value={customer.name} onChange={e => setCustomer(c => ({ ...c, name: e.target.value }))} aria-label="Customer name" />
          <input className="input !py-1.5 text-sm" placeholder="Mobile" inputMode="numeric" value={customer.phone} onChange={e => setCustomer(c => ({ ...c, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))} aria-label="Customer mobile" />
          <input className="input !py-1.5 text-sm" placeholder="Doctor (Rx)" value={customer.doctor} onChange={e => setCustomer(c => ({ ...c, doctor: e.target.value }))} aria-label="Prescribing doctor" />
        </div>
        <div className="text-sm space-y-1 border-t border-slate-100 pt-3">
          <div className="flex justify-between text-slate-600"><span>Gross ({lines.reduce((n, l) => n + l.qty, 0)} units)</span><span className="tabular-nums">₹{money(tot.gross)}</span></div>
          {tot.discount > 0 && <div className="flex justify-between text-slate-600"><span>Discount</span><span className="tabular-nums">−₹{money(tot.discount)}</span></div>}
          {composition
            ? <div className="text-[11px] text-slate-500">Bill of supply — composition scheme, no GST collected</div>
            : <>
                <div className="flex justify-between text-slate-500 text-xs"><span>Taxable value</span><span className="tabular-nums">₹{money(tot.taxable)}</span></div>
                <div className="flex justify-between text-slate-500 text-xs"><span>CGST + SGST (included)</span><span className="tabular-nums">₹{money(tot.cgst + tot.sgst)}</span></div>
              </>}
          {tot.roundOff !== 0 && <div className="flex justify-between text-slate-500 text-xs"><span>Round off</span><span className="tabular-nums">{tot.roundOff > 0 ? '+' : '−'}₹{money(Math.abs(tot.roundOff))}</span></div>}
          <div className="flex justify-between items-baseline pt-1"><span className="font-bold text-slate-900">Total</span><span className="text-3xl font-black text-slate-900 tabular-nums">₹{money(tot.total)}</span></div>
        </div>
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Payment">
          {PAY_MODES.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
              className={cn('rounded-lg border py-1.5 text-xs font-semibold', mode === k ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-700')}>{l}</button>
          ))}
        </div>
        {mode === 'cash' && (
          <div className="flex items-center gap-2 text-sm">
            <input className="input !py-1.5 text-sm" inputMode="decimal" placeholder="Cash received" value={received} onChange={e => setReceived(e.target.value.replace(/[^\d.]/g, ''))} aria-label="Cash received" />
            <span className={cn('whitespace-nowrap font-semibold', change ? 'text-emerald-700' : 'text-slate-400')}>Change ₹{money(change)}</span>
          </div>
        )}
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <button type="button" className="btn-primary w-full justify-center !py-3" disabled={busy || !lines.length} onClick={() => { void save(true); }}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Save & print
        </button>
        <button type="button" className="btn-secondary w-full justify-center" disabled={busy || !lines.length} onClick={() => { void save(false); }}>Save without printing</button>
        <p className="text-[11px] text-slate-400 text-center hidden sm:block">Ctrl + Enter saves{settings.autoPrint ? ' and prints' : ''}</p>
      </aside>

      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={fromCode} />}
      {custom && (
        <Modal open onClose={() => setCustom(null)} title="Bill a medicine by name"
          footer={<>
            <button type="button" className="btn-secondary" onClick={() => setCustom(null)}>Cancel</button>
            <button type="button" className="btn-primary" onClick={() => {
              const rate = Number(custom.rate);
              if (custom.name.trim().length < 2 || !(rate > 0)) return;
              setLines(ls => [...ls, { key: key(), itemId: null, name: custom.name.trim(), qty: 1, rate, discountPct: 0, gstPct: custom.gst, hsn: '' }]);
              setCustom(null); search.current?.focus();
            }}>Add to bill</button>
          </>}>
          <div className="space-y-3">
            <p className="text-xs text-slate-500">For something not in your stock list. It's billed, but stock isn't changed — add it on the Stock page to track it.</p>
            <div><label className="label" htmlFor="cu-name">Medicine</label><input id="cu-name" className="input" value={custom.name} onChange={e => setCustom(c => c && { ...c, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label" htmlFor="cu-rate">Price ₹ per unit (MRP)</label><input id="cu-rate" autoFocus className="input" inputMode="decimal" value={custom.rate} onChange={e => setCustom(c => c && { ...c, rate: e.target.value.replace(/[^\d.]/g, '') })} /></div>
              <div><label className="label" htmlFor="cu-gst">GST %</label>
                <select id="cu-gst" className="input" value={custom.gst} onChange={e => setCustom(c => c && { ...c, gst: Number(e.target.value) })}>{GST_RATES.map(g => <option key={g} value={g}>{g}%</option>)}</select></div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─── Bills of a day: reprint, cancel ─────────────────────────────────────────
function BillsList({ settings, onChanged }: { settings: BillSettings; onChanged: () => void }) {
  const { partner, staff } = usePartner();
  const [date, setDate] = useState(today());
  const [q, setQ] = useState('');
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [error, setError] = useState('');
  const [voiding, setVoiding] = useState<Bill | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const tm = setTimeout(() => {
      counterApi.list(q.trim() ? { q: q.trim() } : { date })
        .then(r => { if (alive) { setBills(r); setError(''); } })
        .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load bills'); });
    }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(tm); };
  }, [date, q]);

  const live = (bills ?? []).filter(b => !b.voidedAt);
  const byMode = PAY_MODES.map(([k, l]) => [l, live.filter(b => b.paymentMode === k).reduce((t, b) => t + b.total, 0)] as const).filter(([, v]) => v > 0);

  async function doVoid() {
    if (!voiding) return;
    setBusy(true); setError('');
    try {
      const b = await counterApi.void(voiding.id, reason.trim());
      setBills(xs => xs?.map(x => (x.id === b.id ? b : x)) ?? null);
      setVoiding(null); setReason(''); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel'); }
    finally { setBusy(false); }
  }

  return (
    <section className="card p-4 space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <input type="date" className="input !w-auto !py-1.5" value={date} max={today()} onChange={e => { setDate(e.target.value); setQ(''); }} aria-label="Day" />
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9 !py-1.5" placeholder="Find a bill: number, name or mobile" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a bill" />
        </div>
      </div>
      {!q && bills && (
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm flex flex-wrap gap-x-5 gap-y-1">
          <span><b>{live.length}</b> bill{live.length === 1 ? '' : 's'}</span>
          <span>Total <b>₹{money(live.reduce((t, b) => t + b.total, 0))}</b></span>
          {byMode.map(([l, v]) => <span key={l} className="text-slate-600">{l} ₹{money(v)}</span>)}
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!bills && !error && <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {bills && bills.length === 0 && <p className="text-sm text-slate-500 py-4 text-center">{q ? 'No bill matches.' : 'No bills on this day.'}</p>}
      <div className="divide-y divide-slate-100">
        {(bills ?? []).map(b => (
          <div key={b.id} className={cn('py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1', b.voidedAt && 'opacity-60')}>
            <div className="flex-1 min-w-[180px]">
              <div className="text-sm font-bold text-slate-900">{b.number}
                {b.voidedAt && <span className="ml-2 text-[11px] font-semibold text-red-700 bg-red-50 rounded-full px-2 py-0.5">Cancelled</span>}
              </div>
              <div className="text-xs text-slate-500">
                {new Date(b.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                {b.customerName ? ` · ${b.customerName}` : ''} · {b.lines.length} line{b.lines.length === 1 ? '' : 's'} · {PAY_MODES.find(([k]) => k === b.paymentMode)?.[1]}
                {b.voidedAt ? ` · ${b.voidReason}` : ''}
              </div>
            </div>
            <div className="text-sm font-black text-slate-900 tabular-nums">₹{money(b.total)}</div>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { void printCounterBill(b, partner, settings).then(msg => { if (msg) setError(msg); }); }}><Printer className="w-3.5 h-3.5" /> Print</button>
            {!b.voidedAt && !staff && <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => { setVoiding(b); setReason(''); }}>Cancel</button>}
          </div>
        ))}
      </div>
      {voiding && (
        <Modal open onClose={() => setVoiding(null)} title={`Cancel ${voiding.number}?`}
          footer={<>
            <button type="button" className="btn-secondary" onClick={() => setVoiding(null)}>Keep the bill</button>
            <button type="button" className="btn-primary !bg-red-600 !border-red-600" disabled={busy || reason.trim().length < 3} onClick={() => { void doVoid(); }}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Cancel bill
            </button>
          </>}>
          <div className="space-y-2">
            <p className="text-sm text-slate-600">₹{money(voiding.total)} · {voiding.lines.length} line{voiding.lines.length === 1 ? '' : 's'}. The medicines go back into stock, to the batches they came from. The bill stays on record, marked cancelled.</p>
            <label className="label" htmlFor="void-reason">Reason</label>
            <input id="void-reason" autoFocus className="input" placeholder="e.g. Customer returned the medicines / wrong item" value={reason} onChange={e => setReason(e.target.value)} />
          </div>
        </Modal>
      )}
    </section>
  );
}

// ─── Settings ────────────────────────────────────────────────────────────────
function SettingsModal({ settings, onClose, onSaved, onTestPrint }: {
  settings: BillSettings; onClose: () => void; onSaved: (s: BillSettings) => void; onTestPrint: (s: BillSettings) => Promise<string | null>;
}) {
  const [s, setS] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The printer is chosen per device (this counter PC / this phone).
  const [printer, setPrinter] = useState(savedMethod);
  const [connecting, setConnecting] = useState(false);
  const [note, setNote] = useState('');
  async function choose(m: PrintMethod) {
    setNote('');
    if (m === 'dialog') { saveMethod('dialog'); setPrinter({ method: 'dialog', name: '' }); return; }
    setConnecting(true);
    try {
      const name = m === 'bluetooth' ? await connectBluetooth() : await connectSerial();
      setPrinter({ method: m, name });
      setNote(`Connected to ${name}. Press “Test print”.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setNote(/cancel|chosen|selected/i.test(msg) ? 'No printer chosen.' : msg || 'Could not connect to the printer');
    } finally { setConnecting(false); }
  }
  async function save() {
    setBusy(true); setError('');
    try { onSaved(await counterApi.saveSettings(s)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title="Bill settings"
      footer={<>
        <button type="button" className="btn-secondary mr-auto" onClick={() => { setNote(''); void onTestPrint(s).then(m => setNote(m ?? (printer.method === 'dialog' ? '' : 'Sent to the printer.'))); }}><Printer className="w-4 h-4" /> Test print</button>
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => { void save(); }}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
      </>}>
      <div className="space-y-4">
        <div>
          <span className="label">Printer paper</span>
          <div className="grid grid-cols-3 gap-2">
            {([['80', '80 mm roll', 'Most counter printers'], ['58', '58 mm roll', 'Small / Bluetooth printers'], ['a5', 'A5 sheet', 'Normal printer']] as const).map(([k, l, h]) => (
              <button key={k} type="button" aria-pressed={s.paper === k} onClick={() => setS(x => ({ ...x, paper: k }))}
                className={cn('rounded-xl border p-2.5 text-left', s.paper === k ? 'border-teal-500 bg-teal-50' : 'border-slate-200')}>
                <div className="text-sm font-semibold text-slate-900">{l}</div><div className="text-[11px] text-slate-500">{h}</div>
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="label">Printer on this device</span>
          <div className="space-y-1.5">
            {([
              ['dialog', 'Print dialog — any printer', 'USB / Wi-Fi printers and printers installed on this computer. Choose it once in the dialog.', true],
              ['bluetooth', 'Bluetooth receipt printer — direct', 'One tap, no dialog. Chrome on Android or a computer; the printer must support Bluetooth LE.', canBluetooth()],
              ['serial', 'Receipt printer on this computer — direct', 'USB-serial printers, or a Bluetooth printer already paired in the computer’s settings. Chrome on a computer.', canSerial()],
            ] as const).filter(([, , , ok]) => ok).map(([k, l, h]) => (
              <button key={k} type="button" aria-pressed={printer.method === k} disabled={connecting} onClick={() => { void choose(k); }}
                className={cn('w-full rounded-xl border p-2.5 text-left', printer.method === k ? 'border-teal-500 bg-teal-50' : 'border-slate-200')}>
                <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  {l}
                  {printer.method === k && k !== 'dialog' && printer.name && <span className="text-[11px] font-semibold text-teal-700 bg-white rounded-full px-2 py-0.5 border border-teal-200">{printer.name}</span>}
                </div>
                <div className="text-[11px] text-slate-500">{h}</div>
              </button>
            ))}
          </div>
          {connecting && <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Choose the printer in the window that opened…</p>}
          {note && <p className="text-xs text-slate-700 bg-slate-50 rounded-lg px-2.5 py-1.5 mt-1.5">{note}</p>}
          {printer.method !== 'dialog' && <p className="text-[11px] text-slate-500 mt-1">Paper: set 58 mm or 80 mm above to match the roll. If the printer can't be reached, the print dialog opens instead.</p>}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">Print automatically after saving
          <input type="checkbox" className="w-4 h-4" checked={s.autoPrint} onChange={e => setS(x => ({ ...x, autoPrint: e.target.checked }))} /></label>
        <div>
          <span className="label">GST registration</span>
          <div className="grid grid-cols-2 gap-2">
            {([['regular', 'Regular', 'Tax invoice with CGST + SGST'], ['composition', 'Composition scheme', 'Bill of supply, no GST shown']] as const).map(([k, l, h]) => (
              <button key={k} type="button" aria-pressed={s.scheme === k} onClick={() => setS(x => ({ ...x, scheme: k }))}
                className={cn('rounded-xl border p-2.5 text-left', s.scheme === k ? 'border-teal-500 bg-teal-50' : 'border-slate-200')}>
                <div className="text-sm font-semibold text-slate-900">{l}</div><div className="text-[11px] text-slate-500">{h}</div>
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="bs-gst">GST % when a medicine has none saved</label>
            <select id="bs-gst" className="input" value={s.defaultGst} onChange={e => setS(x => ({ ...x, defaultGst: Number(e.target.value) }))}>{GST_RATES.map(g => <option key={g} value={g}>{g}%</option>)}</select></div>
          <div><label className="label" htmlFor="bs-prefix">Bill number starts with</label>
            <input id="bs-prefix" className="input uppercase" maxLength={8} value={s.prefix} onChange={e => setS(x => ({ ...x, prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))} />
            <p className="text-[11px] text-slate-500 mt-0.5">e.g. {s.prefix || 'INV'}/26-27/00001</p></div>
        </div>
        <div><label className="label" htmlFor="bs-foot">Message at the bottom</label>
          <input id="bs-foot" className="input" maxLength={160} value={s.footer} onChange={e => setS(x => ({ ...x, footer: e.target.value }))} /></div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

/** A made-up bill to check the printer and paper size. */
function sampleBill(s: BillSettings): Bill {
  const line = (name: string, qty: number, rate: number, gst: number) => {
    const amount = qty * rate, taxable = s.scheme === 'composition' ? amount : Math.round((amount / (1 + gst / 100)) * 100) / 100;
    return { itemId: null, batchId: null, name, hsn: '3004', batchNo: 'TEST1', expiry: '2027-06', qty, rate, discountPct: 0, gstPct: s.scheme === 'composition' ? 0 : gst, amount, taxable, tax: Math.round((amount - taxable) * 100) / 100 };
  };
  const lines = [line('Tab Paracetamol 650 mg', 10, 2.1, 5), line('Syrup Cough relief 100 ml', 1, 98, 12)];
  const t = previewTotals(lines.map(l => ({ qty: l.qty, rate: l.rate, discountPct: 0, gstPct: l.gstPct })), s.scheme === 'composition');
  return { id: 'test', number: `${s.prefix || 'INV'}/TEST`, scheme: s.scheme, createdAt: new Date().toISOString(), customerName: 'Test print', customerPhone: '', doctorName: '',
    lines, ...t, paymentMode: 'cash', received: null, voidedAt: null, voidReason: '' };
}
