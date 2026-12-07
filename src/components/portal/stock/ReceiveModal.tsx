import { useState } from 'react';
import { CheckCircle2, Loader2, Plus, ScanBarcode, Search } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { itemTitle, stockApi, type StockItem } from '@/lib/stock';
import { BarcodeScanner } from '@/components/portal/BarcodeScanner';
import { ItemModal } from './ItemModal';

const thisMonth = () => new Date().toISOString().slice(0, 7);

/**
 * Stock received — one line of a supplier's bill at a time. "Save & next"
 * keeps the supplier, so a whole bill goes in quickly; scan each box's barcode
 * to pick the medicine.
 */
export function ReceiveModal({ items, initialItem, onClose, onSaved }: {
  items: StockItem[]; initialItem?: StockItem | null; onClose: () => void; onSaved: () => void;
}) {
  const [item, setItem] = useState<StockItem | null>(initialItem ?? null);
  const [q, setQ] = useState('');
  const [f, setF] = useState({ batchNo: '', expiry: '', qty: '', purchasePrice: '', mrp: initialItem?.mrp != null ? String(initialItem.mrp) : '', supplier: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const [scan, setScan] = useState(false);
  const [creating, setCreating] = useState<{ name?: string; barcode?: string } | null>(null);
  const [known, setKnown] = useState(items);
  const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));

  const matches = q.trim().length >= 2
    ? known.filter(i => [i.name, i.salt, i.brand, i.barcode].some(x => x?.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 6)
    : [];
  function choose(i: StockItem) {
    setItem(i); setQ('');
    setF(x => ({ ...x, mrp: i.mrp != null ? String(i.mrp) : x.mrp }));
  }
  function fromCode(code: string) {
    setScan(false);
    const hit = known.find(i => i.barcode && i.barcode === code);
    if (hit) choose(hit);
    else setCreating({ barcode: code });
  }

  async function save(next: boolean) {
    if (!item) { setError('Choose the medicine (scan it or search)'); return; }
    if (!f.batchNo.trim()) { setError('Enter the batch number'); return; }
    if (!/^\d{4}-\d{2}$/.test(f.expiry)) { setError('Enter the expiry month'); return; }
    if (!(Number(f.qty) > 0)) { setError('Enter the quantity received'); return; }
    setBusy(true); setError('');
    try {
      await stockApi.receive({
        itemId: item.id, batchNo: f.batchNo.trim(), expiry: f.expiry, qty: Math.round(Number(f.qty)),
        purchasePrice: f.purchasePrice === '' ? null : Number(f.purchasePrice), mrp: f.mrp === '' ? null : Number(f.mrp), supplier: f.supplier.trim(),
      });
      setSaved(s => [`${itemTitle(item)} · ${f.batchNo.trim().toUpperCase()} · ${f.qty}`, ...s]);
      onSaved();
      if (next) {
        setItem(null);
        setF(x => ({ batchNo: '', expiry: '', qty: '', purchasePrice: '', mrp: '', supplier: x.supplier }));
      } else onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  const input = (k: keyof typeof f, label: string, opts: { type?: string; placeholder?: string; required?: boolean; min?: string } = {}) => (
    <div>
      <label className="label" htmlFor={`rc-${k}`}>{label}{opts.required && <span className="text-red-500 ml-0.5">*</span>}</label>
      <input id={`rc-${k}`} className="input" type={opts.type ?? 'text'} placeholder={opts.placeholder} min={opts.min} value={f[k]}
        onChange={e => set(k, k === 'batchNo' ? e.target.value.toUpperCase() : e.target.value)} />
    </div>
  );

  return (
    <>
      <Modal open onClose={onClose} size="lg" title="Receive stock"
        footer={<>
          <button type="button" className="btn-secondary" onClick={() => save(false)} disabled={busy}>Save & close</button>
          <button type="button" className="btn-primary" onClick={() => save(true)} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save & next</button>
        </>}>
        <div className="space-y-4">
          {saved.length > 0 && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 space-y-0.5">
              {saved.slice(0, 4).map((s, i) => <div key={i} className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> {s}</div>)}
              {saved.length > 4 && <div>…and {saved.length - 4} more</div>}
            </div>
          )}

          {/* Which medicine */}
          {item ? (
            <div className="rounded-xl border border-teal-300 bg-teal-50/60 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 truncate">{itemTitle(item)}</div>
                <div className="text-xs text-slate-500 truncate">{[item.salt, item.brand, item.unit, `in stock ${item.stock}`].filter(Boolean).join(' · ')}</div>
              </div>
              <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setItem(null)}>Change</button>
            </div>
          ) : (
            <div>
              <span className="label">Medicine<span className="text-red-500 ml-0.5">*</span></span>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input className="input !pl-9" autoFocus placeholder="Search, or scan with a barcode scanner" value={q} onChange={e => setQ(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const t = q.trim(); if (/^\d{6,}$/.test(t)) fromCode(t); else if (matches[0]) choose(matches[0]); } }}
                    aria-label="Search medicine" />
                </div>
                <button type="button" className="btn-secondary" onClick={() => setScan(true)}><ScanBarcode className="w-4 h-4" /> <span className="hidden sm:inline">Scan</span></button>
              </div>
              {q.trim().length >= 2 && (
                <div className="mt-1 rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {matches.map(i => (
                    <button key={i.id} type="button" onClick={() => choose(i)} className="w-full text-left px-3 py-2 hover:bg-slate-50">
                      <div className="text-sm font-semibold text-slate-900">{itemTitle(i)}</div>
                      <div className="text-xs text-slate-500">{[i.salt, i.brand, `in stock ${i.stock}`].filter(Boolean).join(' · ')}</div>
                    </button>
                  ))}
                  <button type="button" onClick={() => setCreating({ name: q.trim() })} className="w-full text-left px-3 py-2 hover:bg-slate-50 text-sm font-semibold text-teal-700 flex items-center gap-1.5">
                    <Plus className="w-4 h-4" /> Add “{q.trim()}” as a new medicine
                  </button>
                </div>
              )}
            </div>
          )}

          <div className={cn('grid sm:grid-cols-3 gap-3', !item && 'opacity-60')}>
            {input('batchNo', 'Batch no.', { placeholder: 'e.g. GLY2311', required: true })}
            {input('expiry', 'Expiry month', { type: 'month', required: true, min: thisMonth() })}
            {input('qty', 'Quantity', { type: 'number', placeholder: 'units received', required: true, min: '1' })}
            {input('purchasePrice', 'Purchase price / unit (₹)', { type: 'number', placeholder: 'from the bill' })}
            {input('mrp', 'MRP / unit (₹)', { type: 'number', placeholder: 'printed on the pack' })}
            {input('supplier', 'Supplier', { placeholder: 'kept for the next line' })}
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        </div>
      </Modal>
      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={fromCode} title="Scan the box" />}
      {creating && (
        <ItemModal item={null} preset={creating} onClose={() => setCreating(null)}
          onSaved={i => { setKnown(k => [...k, i]); setCreating(null); choose(i); onSaved(); }} />
      )}
    </>
  );
}
