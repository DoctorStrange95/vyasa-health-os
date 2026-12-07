import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, Loader2, MessageCircle, PackageCheck, Pencil, Plus, Printer, Send, Truck, Users, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { usePartner } from '@/lib/partnerContext';
import { INDENT_STATUS, indentApi, isLow, stockApi, supplierApi, type Indent, type StockItem, type Supplier } from '@/lib/stock';
import { indentWhatsApp, printIndent } from '@/lib/indentShare';
import { IndentEditor } from '@/components/portal/stock/IndentEditor';
import { ReceiveIndentModal } from '@/components/portal/stock/ReceiveIndentModal';
import { SuppliersModal } from '@/components/portal/stock/SuppliersModal';

type Tab = 'open' | 'received' | 'all';
const OPEN = ['draft', 'sent', 'partial'];
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');

/**
 * Purchasing: indents to suppliers. Start from what's low in stock, send on
 * WhatsApp or print, and receive against the indent — stock goes up batch by batch.
 */
export default function PartnerIndentsPage() {
  const { partner } = usePartner();
  const [params, setParams] = useSearchParams();
  const [indents, setIndents] = useState<Indent[] | null>(null);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('open');
  const [editing, setEditing] = useState<{ indent: Indent | null; low: boolean } | null>(null);
  const [sending, setSending] = useState<Indent | null>(null);
  const [receiving, setReceiving] = useState<Indent | null>(null);
  const [showSuppliers, setShowSuppliers] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([indentApi.list(), stockApi.list(), supplierApi.list()])
      .then(([i, s, sp]) => {
        if (!alive) return;
        setIndents(Array.isArray(i) ? i : []); setStock(Array.isArray(s) ? s : []); setSuppliers(Array.isArray(sp) ? sp : []);
        // Opened from Stock → "Create indent for low stock".
        if (params.get('new') === 'low') { setEditing({ indent: null, low: true }); setParams({}, { replace: true }); }
      })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load indents'); });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const upsert = (i: Indent) => setIndents(xs => (xs ?? []).some(x => x.id === i.id) ? (xs ?? []).map(x => (x.id === i.id ? i : x)) : [i, ...(xs ?? [])]);
  const refreshStock = () => { void stockApi.list().then(s => setStock(Array.isArray(s) ? s : [])).catch(() => {}); };
  const lowCount = stock.filter(i => i.stock === 0 || isLow(i)).length;
  const list = (indents ?? []).filter(i => tab === 'all' || (tab === 'open' ? OPEN.includes(i.status) : i.status === 'received'));

  async function markSent(i: Indent) {
    try { upsert(await indentApi.send(i.id)); } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not update'); }
  }
  async function cancel(i: Indent) {
    if (!window.confirm(`Cancel ${i.number}?`)) return;
    try { upsert(await indentApi.cancel(i.id)); } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not cancel'); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Indent</h1>
          <p className="text-sm text-slate-500">Order from your suppliers, then receive the goods into stock.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setShowSuppliers(true)}><Users className="w-4 h-4" /> <span className="hidden sm:inline">Suppliers ({suppliers.length})</span></button>
          <button type="button" className="btn-primary" onClick={() => setEditing({ indent: null, low: false })} disabled={!indents}><Plus className="w-4 h-4" /> New indent</button>
        </div>
      </div>

      {lowCount > 0 && indents && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900">
          <span><b>{lowCount} medicine{lowCount === 1 ? ' is' : 's are'} low or out of stock.</b> Create an indent with suggested quantities.</span>
          <button type="button" className="btn-primary btn-sm" onClick={() => setEditing({ indent: null, low: true })}><ClipboardList className="w-4 h-4" /> Create indent</button>
        </div>
      )}

      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit" role="tablist" aria-label="Indents">
        {([['open', 'Open'], ['received', 'Received'], ['all', 'All']] as [Tab, string][]).map(([k, label]) => {
          const n = (indents ?? []).filter(i => k === 'all' || (k === 'open' ? OPEN.includes(i.status) : i.status === 'received')).length;
          return (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('px-3 py-1.5 rounded-lg text-sm font-semibold', tab === k ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>
              {label}{n > 0 && <span className="ml-1.5 text-xs text-slate-500">{n}</span>}
            </button>
          );
        })}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!indents && !error && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {indents && list.length === 0 && (
        <div className="card p-6 text-center text-sm text-slate-500">
          {tab === 'open' ? 'No open indents. Start one from what is running low.' : 'Nothing here yet.'}
        </div>
      )}

      <div className="space-y-3">
        {list.map(i => {
          const [label, tone] = INDENT_STATUS[i.status];
          const ordered = i.lines.reduce((t, l) => t + l.qtyOrdered, 0);
          const due = i.lines.reduce((t, l) => t + Math.max(0, l.qtyOrdered - l.qtyReceived), 0);
          return (
            <div key={i.id} className="card p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{i.number} <span className="font-semibold text-slate-600">· {i.supplier?.name ?? 'No supplier chosen'}</span></div>
                  <div className="text-xs text-slate-500">
                    {i.lines.length} medicine{i.lines.length === 1 ? '' : 's'} · {ordered} units · created {day(i.createdAt)}{i.sentAt ? ` · sent ${day(i.sentAt)}` : ''}{i.receivedAt ? ` · received ${day(i.receivedAt)}` : ''}
                  </div>
                </div>
                <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full', tone)}>{label}{i.status === 'partial' ? ` · ${due} due` : ''}</span>
              </div>
              <div className="text-sm text-slate-700 line-clamp-2">
                {i.lines.map(l => `${l.name} × ${l.qtyOrdered}${l.qtyReceived ? ` (recd ${l.qtyReceived})` : ''}`).join(' · ')}
              </div>
              {i.note && <div className="text-xs text-slate-500">Note: {i.note}</div>}
              <div className="flex flex-wrap gap-2 pt-1">
                {i.status === 'draft' && <>
                  <button type="button" className="btn-primary btn-sm" onClick={() => setSending(i)}><Send className="w-4 h-4" /> Send</button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing({ indent: i, low: false })}><Pencil className="w-4 h-4" /> Edit</button>
                </>}
                {(i.status === 'sent' || i.status === 'partial') && (
                  <button type="button" className="btn-primary btn-sm" onClick={() => setReceiving(i)}><Truck className="w-4 h-4" /> Receive goods</button>
                )}
                {i.status !== 'cancelled' && (
                  <button type="button" className="btn-secondary btn-sm" onClick={() => printIndent(i, partner)}><Printer className="w-4 h-4" /> Print</button>
                )}
                {(i.status === 'sent') && (
                  <a className="btn-secondary btn-sm" href={indentWhatsApp(i, partner)} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" /> WhatsApp again</a>
                )}
                {(i.status === 'draft' || i.status === 'sent') && (
                  <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => cancel(i)}><X className="w-4 h-4" /> Cancel</button>
                )}
                {i.status === 'received' && <span className="text-xs text-emerald-700 font-semibold inline-flex items-center gap-1"><PackageCheck className="w-4 h-4" /> Added to stock</span>}
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <IndentEditor indent={editing.indent} stock={stock} suppliers={suppliers} startWithLow={editing.low}
          onSuppliers={setSuppliers} onClose={() => setEditing(null)}
          onSaved={(i, send) => { upsert(i); setEditing(null); if (send) setSending(i); }} />
      )}
      {sending && (
        <Modal open onClose={() => setSending(null)} title={`Send ${sending.number}`}
          footer={<button type="button" className="btn-secondary" onClick={() => setSending(null)}>Close</button>}>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">To <b>{sending.supplier?.name ?? 'the supplier'}</b>{sending.supplier?.phone ? ` (${sending.supplier.phone})` : ''} — {sending.lines.length} medicine{sending.lines.length === 1 ? '' : 's'}.</p>
            <div className="grid sm:grid-cols-2 gap-2">
              <a className="btn-primary justify-center" href={indentWhatsApp(sending, partner)} target="_blank" rel="noreferrer"
                onClick={() => { void markSent(sending); setSending(null); }}>
                <MessageCircle className="w-4 h-4" /> Send on WhatsApp
              </a>
              <button type="button" className="btn-secondary justify-center" onClick={() => { printIndent(sending, partner); void markSent(sending); setSending(null); }}>
                <Printer className="w-4 h-4" /> Print / save PDF
              </button>
            </div>
            <button type="button" className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => { void markSent(sending); setSending(null); }}>
              Already sent another way? Mark as sent
            </button>
          </div>
        </Modal>
      )}
      {receiving && (
        <ReceiveIndentModal indent={receiving} onClose={() => setReceiving(null)}
          onSaved={i => { upsert(i); setReceiving(null); refreshStock(); }} />
      )}
      {showSuppliers && <SuppliersModal suppliers={suppliers} onChange={setSuppliers} onClose={() => setShowSuppliers(false)} />}
    </div>
  );
}
