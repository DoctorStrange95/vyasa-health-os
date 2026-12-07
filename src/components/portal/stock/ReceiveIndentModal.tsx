import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { indentApi, type Indent } from '@/lib/stock';

interface Row { batchNo: string; expiry: string; qty: string; purchasePrice: string; mrp: string }
const thisMonth = () => new Date().toISOString().slice(0, 7);

/**
 * Goods arrived against an indent. Each line starts with what is still due;
 * enter the batch, expiry and prices from the supplier's bill. Lines left at
 * 0 stay open for the next delivery.
 */
export function ReceiveIndentModal({ indent, onClose, onSaved }: { indent: Indent; onClose: () => void; onSaved: (i: Indent) => void }) {
  const open = indent.lines.filter(l => l.qtyReceived < l.qtyOrdered);
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(open.map(l => [l.id, { batchNo: '', expiry: '', qty: String(l.qtyOrdered - l.qtyReceived), purchasePrice: '', mrp: '' }])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (id: string, k: keyof Row, v: string) => setRows(r => ({ ...r, [id]: { ...r[id], [k]: k === 'batchNo' ? v.toUpperCase() : v } }));

  async function save() {
    const lines = open.map(l => ({ l, r: rows[l.id] })).filter(({ r }) => Number(r.qty) > 0);
    if (!lines.length) { setError('Enter the quantity received for at least one medicine'); return; }
    for (const { l, r } of lines) {
      if (!r.batchNo.trim()) { setError(`Enter the batch number for ${l.name}`); return; }
      if (!/^\d{4}-\d{2}$/.test(r.expiry)) { setError(`Enter the expiry month for ${l.name}`); return; }
    }
    setBusy(true); setError('');
    try {
      onSaved(await indentApi.receive(indent.id, lines.map(({ l, r }) => ({
        lineId: l.id, batchNo: r.batchNo.trim(), expiry: r.expiry, qty: Math.round(Number(r.qty)),
        purchasePrice: r.purchasePrice === '' ? null : Number(r.purchasePrice), mrp: r.mrp === '' ? null : Number(r.mrp),
      }))));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} size="xl" title={`Receive ${indent.number}${indent.supplier ? ` · ${indent.supplier.name}` : ''}`}
      footer={<>
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" onClick={save} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Add to stock</button>
      </>}>
      <div className="space-y-3">
        {open.length === 0 && <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Everything on this indent has been received.</p>}
        {open.map(l => {
          const r = rows[l.id];
          return (
            <div key={l.id} className="rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="font-semibold text-slate-900">{l.name}{l.unit && <span className="text-xs font-normal text-slate-500"> · {l.unit}</span>}</div>
                <div className="text-xs text-slate-500">ordered {l.qtyOrdered}{l.qtyReceived ? ` · received ${l.qtyReceived}` : ''} · <b className="text-slate-700">due {l.qtyOrdered - l.qtyReceived}</b></div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <input className="input !py-1.5" placeholder="Batch no.*" value={r.batchNo} onChange={e => set(l.id, 'batchNo', e.target.value)} aria-label={`Batch of ${l.name}`} />
                <input className="input !py-1.5" type="month" min={thisMonth()} value={r.expiry} onChange={e => set(l.id, 'expiry', e.target.value)} aria-label={`Expiry of ${l.name}`} />
                <input className="input !py-1.5" type="number" min={0} placeholder="Qty" value={r.qty} onChange={e => set(l.id, 'qty', e.target.value)} aria-label={`Quantity of ${l.name}`} />
                <input className="input !py-1.5" type="number" placeholder="Cost ₹/unit" value={r.purchasePrice} onChange={e => set(l.id, 'purchasePrice', e.target.value)} aria-label={`Cost of ${l.name}`} />
                <input className="input !py-1.5" type="number" placeholder="MRP ₹/unit" value={r.mrp} onChange={e => set(l.id, 'mrp', e.target.value)} aria-label={`MRP of ${l.name}`} />
              </div>
            </div>
          );
        })}
        <p className="text-xs text-slate-500">Set the quantity to 0 for anything that didn't come — it stays open on this indent for the next delivery.</p>
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </div>
    </Modal>
  );
}
