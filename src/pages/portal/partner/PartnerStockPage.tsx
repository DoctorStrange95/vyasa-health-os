import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClipboardList, Loader2, PackagePlus, Plus, ScanBarcode, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { daysLeft, expiringSoon, expiryLabel, expiryTone, isLow, itemTitle, stockApi, type StockItem } from '@/lib/stock';
import { BarcodeScanner } from '@/components/portal/BarcodeScanner';
import { ItemModal } from '@/components/portal/stock/ItemModal';
import { ReceiveModal } from '@/components/portal/stock/ReceiveModal';
import { ItemDetail } from '@/components/portal/stock/ItemDetail';

type Filter = 'all' | 'low' | 'expiring' | 'out';
const FILTERS: [Filter, string][] = [['all', 'All'], ['low', 'Low stock'], ['expiring', 'Expiring ≤ 90 days'], ['out', 'Out of stock']];

/**
 * The pharmacy's stock. One box finds medicines by name, salt, rack or
 * barcode — a USB/Bluetooth scanner types into it, and the camera button
 * scans with the phone. Unknown barcodes go straight to "Add a medicine".
 */
export default function PartnerStockPage() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const filter = (FILTERS.some(([k]) => k === params.get('filter')) ? params.get('filter') : 'all') as Filter;
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<StockItem | 'new' | null>(null);
  const [preset, setPreset] = useState<{ name?: string; barcode?: string }>({});
  const [receiving, setReceiving] = useState<StockItem | 'any' | null>(null);
  const [scan, setScan] = useState(false);

  const load = useCallback(() => stockApi.list()
    .then(r => { setItems(Array.isArray(r) ? r : []); setError(''); })
    .catch(e => setError(e instanceof Error ? e.message : 'Could not load stock')), []);
  useEffect(() => {
    let alive = true;
    stockApi.list().then(r => { if (alive) setItems(Array.isArray(r) ? r : []); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load stock'); });
    return () => { alive = false; };
  }, []);

  const list = items ?? [];
  const counts = { all: list.length, low: list.filter(isLow).length, expiring: list.filter(i => i.stock > 0 && expiringSoon(i)).length, out: list.filter(i => i.stock === 0).length };
  const t = q.trim().toLowerCase();
  const shown = list
    .filter(i => filter === 'all' || (filter === 'low' && isLow(i)) || (filter === 'expiring' && i.stock > 0 && expiringSoon(i)) || (filter === 'out' && i.stock === 0))
    .filter(i => !t || [i.name, i.salt, i.brand, i.rack, i.barcode, i.strength].some(x => x?.toLowerCase().includes(t)));
  const detail = list.find(i => i.id === open) ?? null;

  /** A barcode (scanner, camera or typed): open that medicine, or start adding it. */
  function byCode(code: string) {
    setScan(false);
    const hit = list.find(i => i.barcode && i.barcode === code);
    if (hit) { setOpen(hit.id); setQ(''); }
    else { setPreset({ barcode: code }); setEditing('new'); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Stock</h1>
          <p className="text-sm text-slate-500">{items ? `${list.length} medicine${list.length === 1 ? '' : 's'} · ${list.reduce((s, i) => s + i.stock, 0).toLocaleString('en-IN')} units in stock` : 'Loading…'}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => { setPreset({}); setEditing('new'); }}><Plus className="w-4 h-4" /> <span className="hidden sm:inline">Add medicine</span></button>
          <button type="button" className="btn-primary" onClick={() => setReceiving('any')}><PackagePlus className="w-4 h-4" /> Receive stock</button>
        </div>
      </div>

      <div className="card p-3 space-y-3">
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); const v = q.trim(); if (/^\d{6,}$/.test(v)) byCode(v); else if (shown.length === 1) setOpen(shown[0].id); }}>
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !pl-9" autoFocus placeholder="Search name, salt, rack — or scan a barcode" value={q} onChange={e => setQ(e.target.value)} aria-label="Search or scan" />
          </div>
          <button type="button" className="btn-secondary" onClick={() => setScan(true)} aria-label="Scan with camera"><ScanBarcode className="w-4 h-4" /> <span className="hidden sm:inline">Scan</span></button>
        </form>
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1" role="tablist" aria-label="Filter">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k}
              onClick={() => { const p = new URLSearchParams(params); if (k === 'all') p.delete('filter'); else p.set('filter', k); setParams(p, { replace: true }); }}
              className={cn('flex-none rounded-full px-3 py-1 text-xs font-semibold border',
                filter === k ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-600',
                k !== 'all' && counts[k] > 0 && filter !== k && (k === 'out' || k === 'low' ? 'border-red-200 text-red-700' : 'border-amber-200 text-amber-800'))}>
              {label} {counts[k] > 0 && <span className="opacity-80">({counts[k]})</span>}
            </button>
          ))}
        </div>
      </div>

      {filter === 'low' && counts.low + counts.out > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900">
          <span>Running low? Put these on an indent to your supplier.</span>
          <Link to="/partner/indents?new=low" className="btn-primary btn-sm"><ClipboardList className="w-4 h-4" /> Create indent</Link>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!items && !error && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {items && list.length === 0 && (
        <div className="card p-6 text-center space-y-2">
          <PackagePlus className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="font-semibold text-slate-800">Start your stock list</p>
          <p className="text-sm text-slate-500">Tap <b>Receive stock</b> and scan the boxes from your next supplier bill — each new barcode becomes a medicine in the list.</p>
        </div>
      )}
      {items && list.length > 0 && shown.length === 0 && <p className="text-sm text-slate-500 px-1">Nothing matches. {/^\d{6,}$/.test(q.trim()) && 'Press Enter to add this barcode as a new medicine.'}</p>}

      {shown.length > 0 && (
        <div className="card divide-y divide-slate-100 overflow-hidden">
          {shown.map(i => {
            const d = daysLeft(i.nearestExpiry);
            return (
              <button key={i.id} type="button" onClick={() => setOpen(i.id)} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{itemTitle(i)}</div>
                  <div className="text-xs text-slate-500 truncate">{[i.salt, i.brand, i.rack && `Rack ${i.rack}`].filter(Boolean).join(' · ') || '—'}</div>
                </div>
                <div className="text-right hidden sm:block w-24">
                  <div className={cn('text-xs', expiryTone(i.nearestExpiry))}>{i.stock > 0 ? expiryLabel(i.nearestExpiry) : ''}</div>
                  {i.stock > 0 && d != null && d <= 90 && <div className="text-[10px] text-slate-500">{d < 0 ? 'expired' : `in ${d} days`}</div>}
                </div>
                <div className="text-right w-16">
                  <div className={cn('text-lg font-black', i.stock === 0 ? 'text-red-600' : isLow(i) ? 'text-amber-700' : 'text-slate-900')}>{i.stock}</div>
                  <div className="text-[10px] text-slate-500">{i.stock === 0 ? 'out' : isLow(i) ? 'low' : 'in stock'}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {detail && (
        <ItemDetail item={detail} onClose={() => setOpen(null)} onChanged={load}
          onEdit={() => { setEditing(detail); }} onReceive={() => { setReceiving(detail); }} />
      )}
      {editing && (
        <ItemModal item={editing === 'new' ? null : editing} preset={preset} onClose={() => setEditing(null)}
          onSaved={i => { setEditing(null); void load().then(() => setOpen(i.id)); }} />
      )}
      {receiving && <ReceiveModal items={list} initialItem={receiving === 'any' ? null : receiving} onClose={() => setReceiving(null)} onSaved={load} />}
      {scan && <BarcodeScanner onClose={() => setScan(false)} onCode={byCode} />}
    </div>
  );
}
