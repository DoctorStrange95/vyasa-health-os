import { useState } from 'react';
import { History, Loader2, PackagePlus, Pencil, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { daysLeft, expiryLabel, expiryTone, itemTitle, stockApi, type StockBatch, type StockItem, type StockMove } from '@/lib/stock';
import { usePartner } from '@/lib/partnerContext';

const REASONS: [string, string][] = [['adjust', 'Counted — correct the number'], ['expired', 'Expired — remove'], ['damaged', 'Damaged / broken'], ['return', 'Returned to supplier']];
const MOVE_LABEL: Record<string, string> = { receive: 'Received', adjust: 'Count corrected', order: 'Given for an order', expired: 'Expired', damaged: 'Damaged', return: 'Returned', sale: 'Sold at the counter', sale_cancel: 'Bill cancelled — back in stock' };


/** One medicine: its batches (adjust each), details, and what happened to its stock. */
export function ItemDetail({ item, onClose, onEdit, onReceive, onChanged }: {
  item: StockItem; onClose: () => void; onEdit: () => void; onReceive: () => void; onChanged: () => void;
}) {
  const { staff } = usePartner(); // clinic staff: no price edits, removals or stock corrections
  const [adjusting, setAdjusting] = useState<StockBatch | null>(null);
  const [change, setChange] = useState('');
  const [reason, setReason] = useState('adjust');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [moves, setMoves] = useState<StockMove[] | null>(null);

  async function saveAdjust() {
    if (!adjusting) return;
    let n = Math.round(Number(change));
    if (!n) { setError('Enter how many to add (+) or remove (−)'); return; }
    if (reason !== 'adjust' && n > 0) n = -n; // expired / damaged / returned always remove
    if (adjusting.qty + n < 0) { setError(`This batch only has ${adjusting.qty}`); return; }
    setBusy(true); setError('');
    try { await stockApi.adjust({ batchId: adjusting.id, change: n, reason, note: '' }); setAdjusting(null); setChange(''); setMoves(null); onChanged(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm(`Remove ${item.name} from your stock list?${item.stock ? ` It still shows ${item.stock} in stock.` : ''}`)) return;
    try { await stockApi.archive(item.id); onChanged(); onClose(); } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not remove'); }
  }
  async function showHistory() {
    try { setMoves(await stockApi.moves(item.id)); } catch { setMoves([]); }
  }

  const batches = [...item.batches].sort((a, b) => (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999'));
  return (
    <Modal open onClose={onClose} size="lg" title={itemTitle(item)}
      footer={<>
        {!staff && <button type="button" className="btn-ghost text-red-600 mr-auto" onClick={remove}><Trash2 className="w-4 h-4" /> Remove</button>}
        {!staff && <button type="button" className="btn-secondary" onClick={onEdit}><Pencil className="w-4 h-4" /> Edit</button>}
        <button type="button" className="btn-primary" onClick={onReceive}><PackagePlus className="w-4 h-4" /> Receive stock</button>
      </>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">In stock</div><div className="text-xl font-black text-slate-900">{item.stock}</div><div className="text-[11px] text-slate-500">{item.unit}</div></div>
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">MRP / unit</div><div className="text-xl font-black text-slate-900">{item.mrp != null ? `₹${item.mrp}` : '—'}</div></div>
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">Nearest expiry</div><div className={cn('text-base font-bold mt-1', expiryTone(item.nearestExpiry))}>{expiryLabel(item.nearestExpiry)}</div></div>
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-xs text-slate-500">Rack</div><div className="text-base font-bold mt-1 text-slate-900">{item.rack || '—'}</div></div>
        </div>
        <div className="text-xs text-slate-500">{[item.salt && `Salt: ${item.salt}`, item.brand && `Company: ${item.brand}`, item.barcode && `Barcode: ${item.barcode}`, item.gstPct != null && `GST ${item.gstPct}%`, item.hsn && `HSN ${item.hsn}`, item.reorderLevel ? `Re-order below ${item.reorderLevel}` : ''].filter(Boolean).join(' · ')}</div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Batches</h3>
          {batches.length === 0 ? <p className="text-sm text-slate-500">No stock received yet.</p> : (
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              {batches.map(b => (
                <div key={b.id} className={cn('px-3 py-2', b.qty === 0 && 'opacity-50')}>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-mono font-semibold text-slate-800 w-24 truncate">{b.batchNo}</span>
                    <span className={cn('w-20', expiryTone(b.expiry))}>{expiryLabel(b.expiry)}{(daysLeft(b.expiry) ?? 1) < 0 && ' (expired)'}</span>
                    <span className="flex-1 text-slate-500 text-xs truncate">{[b.mrp != null && `MRP ₹${b.mrp}`, b.purchasePrice != null && `cost ₹${b.purchasePrice}`, b.supplier].filter(Boolean).join(' · ')}</span>
                    <span className="font-bold text-slate-900 w-12 text-right">{b.qty}</span>
                    {!staff && <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => { setAdjusting(adjusting?.id === b.id ? null : b); setChange(''); setReason('adjust'); setError(''); }}>Adjust</button>}
                  </div>
                  {adjusting?.id === b.id && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <select className="input !w-auto !py-1.5 text-sm" value={reason} onChange={e => setReason(e.target.value)} aria-label="Reason">
                        {REASONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                      <input className="input !w-28 !py-1.5" type="number" placeholder={reason === 'adjust' ? '+5 or −3' : 'how many'} value={change} onChange={e => setChange(e.target.value)} aria-label="Change" />
                      <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={saveAdjust}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
                      {error && <span className="text-xs text-red-600">{error}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {moves === null ? (
          <button type="button" className="text-sm font-semibold text-teal-700 inline-flex items-center gap-1.5" onClick={showHistory}><History className="w-4 h-4" /> Stock history</button>
        ) : (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Stock history</h3>
            {moves.length === 0 ? <p className="text-sm text-slate-500">Nothing yet.</p> : (
              <div className="text-sm divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {moves.map(m => (
                  <div key={m.id} className="flex items-center gap-3 py-1.5">
                    <span className={cn('w-12 text-right font-bold', m.change > 0 ? 'text-emerald-700' : 'text-red-600')}>{m.change > 0 ? `+${m.change}` : m.change}</span>
                    <span className="flex-1 text-slate-700">{MOVE_LABEL[m.reason] ?? m.reason}{m.batchNo ? ` · ${m.batchNo}` : ''}{m.note ? ` · ${m.note}` : ''}</span>
                    <span className="text-xs text-slate-500">{new Date(m.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
