import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Package, Plus, Trash2, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { onRealtime } from '@/lib/socket';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { cn, formatDateTime } from '@/lib/utils';
import { billingApi, rupees, tariffFor, type TariffItem } from '@/lib/billing';
import { COMMON_SUPPLIES, suppliesApi, type SupplyItem, type WardSupply } from '@/lib/wardSupplies';

const ISSUERS = ['pharmacist', 'clinic_admin', 'clinic_manager', 'admin'];
const STATUS: Record<WardSupply['status'], [string, string]> = {
  requested: ['Waiting at pharmacy', 'bg-amber-50 text-amber-800 border-amber-200'],
  issued: ['Issued', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500 border-slate-200'],
};
const line = (i: SupplyItem) => `${i.name} × ${i.qty}`;

/** Ask the pharmacy for supplies: tap common items, set how many, add anything else. */
function AskForm({ onSend, busy, priced, tariff, known }: { onSend: (items: SupplyItem[], note: string) => void; busy: boolean; priced?: boolean; tariff?: TariffItem[]; known?: Record<string, number> }) {
  const [items, setItems] = useState<SupplyItem[]>([]);
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const add = (name: string) => {
    const n = name.trim(); if (!n) return;
    setItems(xs => xs.some(x => x.name.toLowerCase() === n.toLowerCase())
      ? xs.map(x => (x.name.toLowerCase() === n.toLowerCase() ? { ...x, qty: x.qty + 1 } : x))
      : [...xs, { name: n, qty: 1, ...(priced ? { rate: priceOf(tariff, n, known), gst: 0 } : {}) }]);
  };
  const set = (i: number, patch: Partial<SupplyItem>) => setItems(xs => xs.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {COMMON_SUPPLIES.map(s => (
          <button key={s} type="button" onClick={() => add(s)} className="text-xs font-semibold rounded-full border border-slate-200 px-3 py-2 text-slate-700 hover:border-teal-400 hover:bg-teal-50">+ {s}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input className="input !py-2 text-sm" placeholder="Something else (e.g. Ryle's tube 16 Fr)" value={other} onChange={e => setOther(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { add(other); setOther(''); } }} aria-label="Other item" />
        <button type="button" className="btn-secondary btn-sm" onClick={() => { add(other); setOther(''); }}><Plus className="w-4 h-4" /> Add</button>
      </div>
      {items.length > 0 && <ItemRows items={items} set={set} remove={i => setItems(xs => xs.filter((_, k) => k !== i))} priced={priced} />}
      <input className="input !py-2 text-sm" placeholder="Note for the pharmacy (optional)" value={note} onChange={e => setNote(e.target.value)} aria-label="Note" />
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || !items.length} onClick={() => onSend(items, note)}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} {priced ? 'Save as issued' : `Send to pharmacy (${items.length} item${items.length === 1 ? '' : 's'})`}
      </button>
    </div>
  );
}

/** Last price the pharmacy used for each item (so it is typed once), by lower-case name. */
const lastPrices = (list: WardSupply[] | null): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const s of [...(list ?? [])].reverse()) for (const i of s.issuedItems ?? []) if (i.rate) out[i.name.trim().toLowerCase()] = i.rate;
  return out;
};
/** Price list first, then what the pharmacy charged last time. */
const priceOf = (tariff: TariffItem[] | undefined, name: string, known: Record<string, number> = {}) => {
  const t = tariff?.length ? (tariffFor(tariff, 'consumable', name) ?? tariffFor(tariff, 'medicine', name))?.rate : undefined;
  const n = name.trim().toLowerCase();
  if (t || known[n]) return t || known[n];
  // A shop's stock name is often longer ("Surgical gloves 7.5") — take the first one that contains it.
  const k = n.length >= 4 ? Object.keys(known).find(x => x.includes(n)) : undefined;
  return k ? known[k] : 0;
};

/** Item lines: name, quantity — and with prices for the pharmacy. */
function ItemRows({ items, set, remove, priced }: { items: SupplyItem[]; set: (i: number, p: Partial<SupplyItem>) => void; remove: (i: number) => void; priced?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
      {items.map((it, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
          <input className="input !py-1 text-sm flex-1 min-w-[9rem]" value={it.name} onChange={e => set(i, { name: e.target.value })} aria-label="Item" />
          <label className="flex items-center gap-1 text-xs text-slate-500">Qty
            <input className="input !py-1 !px-1.5 text-sm w-16 text-center" inputMode="decimal" value={String(it.qty)} onChange={e => set(i, { qty: Number(e.target.value) || 0 })} aria-label={`${it.name} quantity`} />
          </label>
          {priced && (
            <label className="flex items-center gap-1 text-xs text-slate-500" title="Price each">₹ each
              <input className="input !py-1 !px-1.5 text-sm w-20 text-right" inputMode="decimal" value={String(it.rate ?? '')} onChange={e => set(i, { rate: Number(e.target.value) || 0 })} aria-label={`${it.name} price each`} />
            </label>
          )}
          {it.extra && <span className="text-[10px] font-bold text-violet-700">EXTRA</span>}
          <button type="button" onClick={() => remove(i)} className="p-1 text-slate-400 hover:text-red-600" aria-label={`Remove ${it.name}`}><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  );
}

/** The pharmacy gives what was asked: set prices, change quantities, add what else it gave. */
export function IssueForm({ supply, tariff, known = {}, onDone }: { supply: WardSupply; tariff: TariffItem[]; known?: Record<string, number>; onDone: (s: WardSupply) => void }) {
  const [items, setItems] = useState<SupplyItem[]>(() => supply.items.map(i => ({ ...i, rate: i.rate ?? priceOf(tariff, i.name, known), gst: i.gst ?? 0 })));
  const [extra, setExtra] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (i: number, patch: Partial<SupplyItem>) => setItems(xs => xs.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const total = items.reduce((t, i) => t + (i.rate ?? 0) * i.qty, 0);
  async function issue() {
    setBusy(true); setErr('');
    try { onDone(await suppliesApi.issue(supply.id, items.filter(i => i.name.trim() && i.qty > 0), note)); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-2">
      <ItemRows items={items} set={set} remove={i => setItems(xs => xs.filter((_, k) => k !== i))} priced />
      <div className="flex gap-2">
        <input className="input !py-1.5 text-sm" placeholder="Add something else you gave" value={extra} onChange={e => setExtra(e.target.value)} aria-label="Extra item"
          onKeyDown={e => { if (e.key === 'Enter' && extra.trim()) { setItems(xs => [...xs, { name: extra.trim(), qty: 1, rate: priceOf(tariff, extra, known), gst: 0, extra: true }]); setExtra(''); } }} />
        <button type="button" className="btn-secondary btn-sm" onClick={() => { if (extra.trim()) { setItems(xs => [...xs, { name: extra.trim(), qty: 1, rate: priceOf(tariff, extra, known), gst: 0, extra: true }]); setExtra(''); } }}><Plus className="w-4 h-4" /> Extra</button>
      </div>
      <input className="input !py-1.5 text-sm" placeholder="Note (optional)" value={note} onChange={e => setNote(e.target.value)} aria-label="Pharmacy note" />
      {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-slate-600">Goes on the bill: <b>{rupees(total)}</b></span>
        <button type="button" className="btn-primary btn-sm" disabled={busy || !items.length} onClick={issue}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Mark as issued</button>
      </div>
    </div>
  );
}

/**
 * On an admitted patient's page: supplies asked for and issued. Nurses and doctors ask;
 * the pharmacy (pharmacist / admin) issues here too, or adds items given without a request.
 */
export function WardSuppliesCard({ patientId, patientName }: { patientId: string; patientName: string }) {
  const role = useAuthStore(s => s.user?.role ?? '');
  const showToast = useAppStore(s => s.showToast);
  const canIssue = ISSUERS.includes(role);
  const [list, setList] = useState<WardSupply[] | null>(null);
  const [open, setOpen] = useState<'ask' | 'issueNow' | null>(null);
  const [issuing, setIssuing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [tariff, setTariff] = useState<TariffItem[]>([]);
  const load = useCallback(() => suppliesApi.forPatient(patientId).then(setList).catch(() => setList([])), [patientId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (canIssue) billingApi.tariffs().then(ts => setTariff(ts.flatMap(t => t.items))).catch(() => {}); }, [canIssue]);
  const issuedTotal = useMemo(() => (list ?? []).filter(s => s.status === 'issued').flatMap(s => s.issuedItems ?? []).reduce((t, i) => t + (i.rate ?? 0) * i.qty, 0), [list]);

  async function send(items: SupplyItem[], note: string) {
    setBusy(true);
    try {
      if (open === 'issueNow') await suppliesApi.issueNow(patientId, items, note); else await suppliesApi.ask(patientId, items, note);
      showToast(open === 'issueNow' ? 'Saved — it goes on the bill' : 'Sent to the pharmacy', 'success');
      setOpen(null); void load();
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not send', 'error'); } finally { setBusy(false); }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900 flex items-center gap-2"><Package className="w-4 h-4 text-teal-600" /> Ward supplies</h3>
          <p className="text-xs text-slate-500">Gloves, strips, cannulas and other items from the hospital pharmacy — everything issued goes on the bill.{issuedTotal ? ` Issued so far: ${rupees(issuedTotal)}.` : ''}</p>
        </div>
        <div className="flex gap-2">
          {canIssue && <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen('issueNow')}><Plus className="w-4 h-4" /> Add issued items</button>}
          <button type="button" className="btn-primary btn-sm" onClick={() => setOpen('ask')}><Plus className="w-4 h-4" /> Request from pharmacy</button>
        </div>
      </div>
      {list === null ? <p className="text-sm text-slate-400">Loading…</p> : !list.length ? <p className="text-sm text-slate-400">Nothing asked for yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {list.map(s => (
            <li key={s.id} className="py-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={cn('text-[11px] font-semibold border rounded-full px-2 py-0.5', STATUS[s.status][1])}>{STATUS[s.status][0]}</span>
                <span className="text-slate-800">{(s.issuedItems ?? s.items).map(line).join(', ')}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Asked by {s.requestedBy || '—'} · {formatDateTime(s.requestedAt)}{s.note ? ` · “${s.note}”` : ''}
                {s.issuedAt ? ` · issued by ${s.issuedBy} ${formatDateTime(s.issuedAt)}` : ''}{s.pharmacyNote ? ` · ${s.pharmacyNote}` : ''}
              </div>
              {s.status === 'requested' && (
                <div className="flex gap-2">
                  {canIssue && issuing !== s.id && <button type="button" className="btn-primary btn-sm" onClick={() => setIssuing(s.id)}>Issue</button>}
                  <button type="button" className="btn-secondary btn-sm" onClick={async () => { try { await suppliesApi.cancel(s.id); void load(); } catch (e) { showToast(e instanceof Error ? e.message : 'Could not cancel', 'error'); } }}><X className="w-4 h-4" /> Cancel</button>
                </div>
              )}
              {issuing === s.id && <IssueForm supply={s} tariff={tariff} known={lastPrices(list)} onDone={() => { setIssuing(null); showToast('Issued — it goes on the bill', 'success'); void load(); }} />}
            </li>
          ))}
        </ul>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open === 'issueNow' ? `Items issued to ${patientName}` : `Request supplies for ${patientName}`}>
        {open && <AskForm onSend={send} busy={busy} priced={open === 'issueNow'} tariff={tariff} known={lastPrices(list)} />}
      </Modal>
    </section>
  );
}

/** For the pharmacy: every waiting request in the hospital, to issue one by one. */
export function WardSupplyQueue({ prices, shop = false }: { prices?: Record<string, number>; shop?: boolean } = {}) {
  const [list, setList] = useState<WardSupply[] | null>(null);
  const [tariff, setTariff] = useState<TariffItem[]>([]);
  const [issuing, setIssuing] = useState<number | null>(null);
  const [done, setDone] = useState('');
  const appToast = useAppStore(s => s.showToast);
  // The hospital's own pharmacy shop (its own login) has no pop-up messages: say it on the card.
  const showToast = (m: string, kind: 'success' | 'error') => { if (shop) { setDone(m); setTimeout(() => setDone(''), 4000); } else appToast(m, kind); };
  const load = useCallback(() => suppliesApi.queue().then(setList).catch(() => setList([])), []);
  useEffect(() => { void load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  // A new request from the ward shows at once.
  useEffect(() => onRealtime<{ type?: string }>('notification', d => { if (d?.type === 'ward_order') void load(); }), [load]);
  // The hospital's price list (staff), or — for the shop — its own selling prices.
  useEffect(() => { if (!shop) billingApi.tariffs().then(ts => setTariff(ts.flatMap(t => t.items))).catch(() => {}); }, [shop]);
  const known = (l: WardSupply[] | null) => ({ ...(prices ?? {}), ...lastPrices(l) });
  const waiting = (list ?? []).filter(s => s.status === 'requested');
  if (!list || !list.length) return null;
  return (
    <section className="rounded-2xl border-2 border-amber-200 bg-amber-50/30 p-3 space-y-2">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Package className="w-4 h-4 text-amber-600" /> Ward supply requests {waiting.length > 0 && <span className="text-xs font-semibold bg-amber-500 text-white rounded-full px-2">{waiting.length} waiting</span>}</h2>
      {shop && <p className="text-xs text-slate-500">From the hospital's nurses and doctors — gloves, strips, cannulas and the like. What you issue goes on the patient's hospital bill.</p>}
      {done && <p className="text-sm font-semibold text-emerald-700" role="status">{done}</p>}
      <ul className="space-y-2">
        {list.map(s => (
          <li key={s.id} className="rounded-xl bg-white border border-slate-200 p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm">
                <b>{s.patient?.name}</b> <span className="text-xs text-slate-500">{[s.patient?.mrn, s.patient?.ward, s.patient?.bed && `Bed ${s.patient.bed}`].filter(Boolean).join(' · ')}</span>
                <div className="text-slate-700">{(s.issuedItems ?? s.items).map(line).join(', ')}</div>
                <div className="text-[11px] text-slate-500">{s.requestedBy} · {formatDateTime(s.requestedAt)}{s.note ? ` · “${s.note}”` : ''}</div>
              </div>
              {s.status === 'requested'
                ? issuing !== s.id && <button type="button" className="btn-primary btn-sm" onClick={() => setIssuing(s.id)}>Issue</button>
                : <span className={cn('text-[11px] font-semibold border rounded-full px-2 py-0.5', STATUS[s.status][1])}>{STATUS[s.status][0]}</span>}
            </div>
            {issuing === s.id && <IssueForm supply={s} tariff={tariff} known={known(list)} onDone={() => { setIssuing(null); showToast('Issued — it goes on the bill', 'success'); void load(); }} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
