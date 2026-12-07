import { useState } from 'react';
import { Loader2, PackageSearch, Plus, ScanBarcode, Search, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { indentApi, isLow, itemTitle, suggestQty, type Indent, type StockItem, type Supplier } from '@/lib/stock';
import { BarcodeScanner } from '@/components/portal/BarcodeScanner';
import { SupplierForm } from './SuppliersModal';

interface Line { itemId: string; qty: string }

/**
 * A new indent (or a draft being edited). "Add low-stock items" fills in what
 * is running out with a suggested quantity; anything else is found by name or
 * scanned. Save as a draft, or save and go straight to sending it.
 */
export function IndentEditor({ indent, stock, suppliers, startWithLow, onSuppliers, onClose, onSaved }: {
  indent: Indent | null; stock: StockItem[]; suppliers: Supplier[]; startWithLow?: boolean;
  onSuppliers: (s: Supplier[]) => void; onClose: () => void; onSaved: (i: Indent, send: boolean) => void;
}) {
  const lowItems = stock.filter(i => i.stock === 0 || isLow(i));
  const [supplierId, setSupplierId] = useState(indent?.supplier?.id ?? (suppliers.length === 1 ? suppliers[0].id : ''));
  const [note, setNote] = useState(indent?.note ?? '');
  const [lines, setLines] = useState<Line[]>(() => indent
    ? indent.lines.map(l => ({ itemId: l.itemId, qty: String(l.qtyOrdered) }))
    : startWithLow ? lowItems.map(i => ({ itemId: i.id, qty: String(suggestQty(i)) })) : []);
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'send'>('');
  const [error, setError] = useState('');

  const byId = new Map(stock.map(i => [i.id, i]));
  const add = (i: StockItem, qty?: number) => setLines(ls => (ls.some(l => l.itemId === i.id) ? ls : [...ls, { itemId: i.id, qty: String(qty ?? suggestQty(i)) }]));
  const addLow = () => lowItems.forEach(i => add(i, suggestQty(i)));
  const missingLow = lowItems.filter(i => !lines.some(l => l.itemId === i.id)).length;
  const matches = q.trim().length >= 2
    ? stock.filter(i => [i.name, i.salt, i.brand, i.barcode].some(x => x?.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 6) : [];

  function fromCode(code: string) {
    setScan(false);
    const hit = stock.find(i => i.barcode && i.barcode === code);
    if (hit) add(hit); else setError(`No medicine with barcode ${code} in your stock list — add it on the Stock page first.`);
  }

  async function save(send: boolean) {
    const clean = lines.map(l => ({ itemId: l.itemId, qty: Math.round(Number(l.qty)) })).filter(l => l.qty > 0);
    if (!clean.length) { setError('Add at least one medicine with a quantity'); return; }
    if (send && !supplierId) { setError('Choose the supplier to send this indent to'); return; }
    setBusy(send ? 'send' : 'save'); setError('');
    try {
      const body = { supplierId, note: note.trim(), lines: clean };
      onSaved(indent ? await indentApi.update(indent.id, body) : await indentApi.create(body), send);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(''); }
  }

  return (
    <>
      <Modal open onClose={onClose} size="xl" title={indent ? `Edit ${indent.number}` : 'New indent'}
        footer={<>
          <button type="button" className="btn-secondary" onClick={() => save(false)} disabled={!!busy}>{busy === 'save' && <Loader2 className="w-4 h-4 animate-spin" />} Save draft</button>
          <button type="button" className="btn-primary" onClick={() => save(true)} disabled={!!busy}>{busy === 'send' && <Loader2 className="w-4 h-4 animate-spin" />} Save & send</button>
        </>}>
        <div className="space-y-4">
          {/* Supplier */}
          <div>
            <label className="label" htmlFor="ind-supplier">Supplier</label>
            {addingSupplier ? (
              <SupplierForm supplier={null} onCancel={() => setAddingSupplier(false)}
                onSaved={s => { onSuppliers([...suppliers, s]); setSupplierId(s.id); setAddingSupplier(false); }} />
            ) : (
              <div className="flex gap-2">
                <select id="ind-supplier" className="input" value={supplierId} onChange={e => setSupplierId(e.target.value)}>
                  <option value="">Choose…</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}{s.phone ? ` · ${s.phone}` : ''}</option>)}
                </select>
                <button type="button" className="btn-secondary flex-none" onClick={() => setAddingSupplier(true)}><Plus className="w-4 h-4" /> New</button>
              </div>
            )}
          </div>

          {/* Lines */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="label !mb-0">Medicines ({lines.length})</span>
              {missingLow > 0 && (
                <button type="button" className="btn-secondary btn-sm" onClick={addLow}><PackageSearch className="w-4 h-4" /> Add low-stock items ({missingLow})</button>
              )}
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input className="input !pl-9" placeholder="Add a medicine — search or scan" value={q} onChange={e => setQ(e.target.value)} aria-label="Add medicine"
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const t = q.trim(); if (/^\d{6,}$/.test(t)) { fromCode(t); setQ(''); } else if (matches[0]) { add(matches[0]); setQ(''); } } }} />
              </div>
              <button type="button" className="btn-secondary" onClick={() => setScan(true)} aria-label="Scan with camera"><ScanBarcode className="w-4 h-4" /></button>
            </div>
            {matches.length > 0 && (
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                {matches.map(i => (
                  <button key={i.id} type="button" className="w-full text-left px-3 py-2 hover:bg-slate-50 flex justify-between gap-2" onClick={() => { add(i); setQ(''); }}>
                    <span className="text-sm font-semibold text-slate-900">{itemTitle(i)}</span>
                    <span className="text-xs text-slate-500">in stock {i.stock}</span>
                  </button>
                ))}
              </div>
            )}
            {lines.length === 0 ? (
              <p className="text-sm text-slate-500 py-2">{lowItems.length ? 'Tap “Add low-stock items”, or search above.' : 'Search or scan medicines to add them.'}</p>
            ) : (
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                {lines.map((l, k) => {
                  const it = byId.get(l.itemId);
                  return (
                    <div key={l.itemId} className="flex items-center gap-3 px-3 py-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">{it ? itemTitle(it) : 'Medicine'}</div>
                        <div className={cn('text-xs', it && (it.stock === 0 || isLow(it)) ? 'text-red-600' : 'text-slate-500')}>
                          {it ? `In stock ${it.stock}${it.reorderLevel ? ` · re-order below ${it.reorderLevel}` : ''}${it.unit ? ` · ${it.unit}` : ''}` : ''}
                        </div>
                      </div>
                      <input className="input !w-24 !py-1.5 text-right" type="number" min={1} value={l.qty} aria-label={`Quantity of ${it?.name ?? 'medicine'}`}
                        onChange={e => setLines(ls => ls.map((x, j) => (j === k ? { ...x, qty: e.target.value } : x)))} />
                      <button type="button" className="p-1.5 rounded-lg hover:bg-red-50 text-red-500" aria-label="Remove line" onClick={() => setLines(ls => ls.filter((_, j) => j !== k))}><Trash2 className="w-4 h-4" /></button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="label" htmlFor="ind-note">Note to supplier</label>
            <input id="ind-note" className="input" placeholder="e.g. Deliver by Friday · Short-expiry not accepted" value={note} onChange={e => setNote(e.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        </div>
      </Modal>
      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={fromCode} />}
    </>
  );
}
