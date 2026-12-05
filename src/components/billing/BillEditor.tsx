import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, Loader2, Plus, Printer, Save, Sparkles, Trash2, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { usePadStore, orgAddress } from '@/store/usePadStore';
import { useClinicLocations } from '@/lib/useClinicLocations';
import {
  billingApi, CATEGORIES, CATEGORY_LABEL, PAY_MODES, newId, priceFor, rupees, suggestCharges,
  type Bill, type BillItem, type ChargeCategory, type ClinicTariff,
} from '@/lib/billing';
import { cn, formatDateTime } from '@/lib/utils';
import type { Patient } from '@/types';
import { showMrn } from '@/lib/mrn';

const STATUS_STYLE: Record<Bill['status'], string> = {
  open: 'bg-red-50 text-red-700', partial: 'bg-amber-50 text-amber-800', paid: 'bg-emerald-50 text-emerald-700', cancelled: 'bg-slate-100 text-slate-500',
};
const STATUS_LABEL: Record<Bill['status'], string> = { open: 'Due', partial: 'Partly paid', paid: 'Paid', cancelled: 'Cancelled' };

/**
 * One patient's bill: items (from the price list or typed), suggested charges
 * from their record, discount, payments (full or partial) and the balance.
 */
export function BillEditor({ patient, bill: initial, tariffs, onClose, onChanged }: {
  patient: Patient; bill?: Bill; tariffs: ClinicTariff[];
  onClose: () => void; onChanged: (b: Bill) => void;
}) {
  const { appointments, labOrders, visits, showToast } = useAppStore();
  const org = usePadStore(s => s.org);
  const clinics = useClinicLocations();
  const [bill, setBill] = useState<Bill | undefined>(initial);
  const [clinicId, setClinicId] = useState(initial?.clinicId || patient.clinicId || clinics[0]?.id || '');
  const [items, setItems] = useState<BillItem[]>(initial?.items ?? []);
  const [discount, setDiscount] = useState(initial?.discount ?? 0);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [prepaid, setPrepaid] = useState<{ amount: number; mode: string; ref: string }[]>([]);
  const [dirty, setDirty] = useState(!initial);
  const [busy, setBusy] = useState(false);
  const [otherBills, setOtherBills] = useState<Bill[]>([]);
  const [row, setRow] = useState({ category: 'investigation' as ChargeCategory, name: '', qty: '1', rate: '' });
  const [pay, setPay] = useState({ amount: '', mode: 'cash', ref: '' });

  const clinic = clinics.find(c => c.id === clinicId);
  const tariff = useMemo(() => tariffs.find(t => t.clinicId === clinicId)?.items ?? [], [tariffs, clinicId]);
  const cancelled = bill?.status === 'cancelled';

  // The patient's other bills, so charges already billed are not suggested again.
  useEffect(() => {
    let alive = true;
    billingApi.list({ patientId: patient.id }).then(b => { if (alive) setOtherBills(b.filter(x => x.id !== bill?.id && x.status !== 'cancelled')); }).catch(() => {});
    return () => { alive = false; };
  }, [patient.id, bill?.id]);

  const billedRefs = useMemo(() => new Set([...otherBills.flatMap(b => b.items), ...items].map(i => i.ref).filter((r): r is string => !!r)), [otherBills, items]);
  const suggestions = useMemo(() => suggestCharges({
    patient, appointments, labs: labOrders[patient.id] ?? [], visits: visits[patient.id] ?? [], clinic, tariff, billedRefs,
  }), [patient, appointments, labOrders, visits, clinic, tariff, billedRefs]);

  const subtotal = items.reduce((s, i) => s + i.qty * i.rate, 0);
  const total = Math.max(0, subtotal - Math.min(discount, subtotal));
  const paid = (bill?.payments ?? []).reduce((s, p) => s + p.amount, 0) + (bill ? 0 : prepaid.reduce((s, p) => s + p.amount, 0));
  const balance = Math.max(0, total - paid);

  const change = (fn: () => void) => { fn(); setDirty(true); };
  const setItem = (id: string, patch: Partial<BillItem>) => change(() => setItems(xs => xs.map(i => i.id === id ? { ...i, ...patch, amount: (patch.qty ?? i.qty) * (patch.rate ?? i.rate) } : i)));

  function addSuggestion(s: (typeof suggestions)[number]) {
    change(() => setItems(xs => [...xs, s.item]));
    if (s.prepaid) {
      if (bill) void recordPayment(s.prepaid.amount, s.prepaid.mode, 'Paid at registration');
      else setPrepaid(p => [...p, { ...s.prepaid!, ref: 'Paid at registration' }]);
    }
  }

  function addRow() {
    const name = row.name.trim();
    if (!name) { showToast('Enter what is being charged', 'error'); return; }
    const qty = Number(row.qty) || 1;
    const rate = row.rate === '' ? priceFor(tariff, row.category, name) : Number(row.rate) || 0;
    change(() => setItems(xs => [...xs, { id: newId('it'), category: row.category, name, qty, rate, amount: qty * rate, date: new Date().toISOString().slice(0, 10) }]));
    setRow(r => ({ ...r, name: '', qty: '1', rate: '' }));
  }

  async function save(): Promise<Bill | undefined> {
    setBusy(true);
    try {
      const saved = bill
        ? await billingApi.update(bill.id, { items, discount, notes, clinicId })
        : await billingApi.create({ id: newId('bill'), patientId: patient.id, patientName: patient.name, mrn: patient.mrn, clinicId, items, discount, notes, payments: prepaid });
      setBill(saved); setPrepaid([]); setDirty(false); onChanged(saved);
      showToast(bill ? 'Bill saved' : `Bill ${saved.billNo} created`, 'success');
      return saved;
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save the bill', 'error');
    } finally { setBusy(false); }
  }

  async function recordPayment(amount: number, mode: string, ref: string) {
    const target = bill && !dirty ? bill : await save();
    if (!target) return;
    setBusy(true);
    try {
      const b = await billingApi.pay(target.id, { amount, mode, ref, id: newId('pay') });
      setBill(b); onChanged(b);
      setPay({ amount: '', mode: 'cash', ref: '' });
      showToast(`${rupees(amount)} received`, 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not record the payment', 'error');
    } finally { setBusy(false); }
  }

  async function removePayment(pid: string) {
    if (!bill || !window.confirm('Remove this payment? Use this only for a payment entered by mistake.')) return;
    const b = await billingApi.unpay(bill.id, pid); setBill(b); onChanged(b);
  }

  async function setCancelled(on: boolean) {
    if (!bill) return;
    if (on && !window.confirm('Cancel this bill? It stays on record, marked cancelled.')) return;
    const b = await billingApi.update(bill.id, { status: on ? 'cancelled' : 'open' }); setBill(b); onChanged(b);
  }

  function print() {
    const b = bill;
    if (!b) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const head = org?.name ? `${org.name}${clinic && clinic.name !== org.name ? ` — ${clinic.name}` : ''}` : clinic?.name ?? '';
    const addr = clinic?.address || orgAddress(org);
    const rows = b.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}<div class="c">${CATEGORY_LABEL[i.category as ChargeCategory] ?? ''}</div></td><td class="r">${i.qty}</td><td class="r">${rupees(i.rate)}</td><td class="r">${rupees(i.amount)}</td></tr>`).join('');
    const pays = b.payments.map(p => `<tr><td colspan="3">${new Date(p.at).toLocaleString('en-IN')} · ${esc(p.mode.toUpperCase())}${p.ref ? ` · ${esc(p.ref)}` : ''}</td><td class="r" colspan="2">${rupees(p.amount)}</td></tr>`).join('');
    const html = `<!doctype html><html><head><title>${esc(b.billNo)}</title><style>
      body{font-family:Arial,sans-serif;color:#0f172a;margin:24px;font-size:13px} h1{font-size:18px;margin:0} .m{color:#475569}
      table{width:100%;border-collapse:collapse;margin-top:12px} th,td{padding:6px 4px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}
      .r{text-align:right} .c{font-size:10px;color:#64748b} .t td{border:none;padding:3px 4px} .b{font-weight:700;font-size:15px}
    </style></head><body>
      <h1>${esc(head)}</h1><div class="m">${esc(addr)}${org?.phone ? ` · ${esc(org.phone)}` : ''}${org?.gstin ? ` · GSTIN ${esc(org.gstin)}` : ''}</div>
      <hr/><div style="display:flex;justify-content:space-between"><div><b>${esc(b.patientName)}</b><div class="m">MRN ${esc(b.mrn || '—')}</div></div>
      <div class="r"><b>Bill ${esc(b.billNo)}</b><div class="m">${new Date(b.createdAt).toLocaleDateString('en-IN')}</div><div class="m">${STATUS_LABEL[b.status]}</div></div></div>
      <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
      <table class="t"><tr><td class="r">Subtotal</td><td class="r" style="width:120px">${rupees(b.subtotal)}</td></tr>
      ${b.discount ? `<tr><td class="r">Discount</td><td class="r">− ${rupees(b.discount)}</td></tr>` : ''}
      <tr><td class="r b">Total</td><td class="r b">${rupees(b.total)}</td></tr><tr><td class="r">Paid</td><td class="r">${rupees(b.paid)}</td></tr>
      <tr><td class="r b">Balance due</td><td class="r b">${rupees(b.balance)}</td></tr></table>
      ${pays ? `<h3 style="font-size:13px;margin-top:16px">Payments</h3><table>${pays}</table>` : ''}
      ${b.notes ? `<p class="m">${esc(b.notes)}</p>` : ''}
      <p class="m" style="margin-top:24px">Computer-generated bill · Powered by Vyasa</p>
      <script>window.onload=()=>{window.print()}</script></body></html>`;
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) { showToast('Allow pop-ups to print the bill', 'error'); return; }
    w.document.write(html); w.document.close();
  }

  const nameOptions = tariff.filter(t => t.category === row.category);

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/40 flex justify-end" onClick={onClose}>
      <div className="w-full max-w-3xl h-full bg-white overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white border-b px-5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">{patient.name} <span className="font-normal text-slate-500 text-sm">· {showMrn(patient.mrn)} · {patient.age}y {patient.gender}</span></div>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              {bill ? <>Bill {bill.billNo} · {new Date(bill.createdAt).toLocaleDateString('en-IN')}</> : 'New bill'}
              {bill && <span className={cn('px-2 py-0.5 rounded-full font-semibold', STATUS_STYLE[bill.status])}>{STATUS_LABEL[bill.status]}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {bill && <button type="button" onClick={print} className="btn-secondary btn-sm"><Printer className="w-4 h-4" /> Print</button>}
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {clinics.length > 1 && (
            <div className="flex items-center gap-2">
              <label className="text-sm font-semibold text-slate-600">Clinic</label>
              <select className="input !w-auto" value={clinicId} disabled={cancelled} onChange={e => change(() => setClinicId(e.target.value))}>
                {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}

          {!cancelled && suggestions.length > 0 && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-teal-800 flex items-center gap-1.5"><Sparkles className="w-4 h-4" /> From the patient's record</span>
                <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => suggestions.forEach(addSuggestion)}>Add all</button>
              </div>
              {suggestions.map(s => (
                <div key={s.key} className="flex items-center justify-between gap-3 text-sm bg-white rounded-lg border border-teal-100 px-3 py-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{s.item.name}{s.item.qty > 1 ? ` × ${s.item.qty}` : ''}</div>
                    <div className="text-[11px] text-slate-500">{CATEGORY_LABEL[s.item.category]} · {s.why}{s.item.rate ? '' : ' · set the rate after adding'}</div>
                  </div>
                  <div className="flex items-center gap-2 flex-none">
                    <span className="font-semibold tabular-nums">{s.item.rate ? rupees(s.item.qty * s.item.rate) : '—'}</span>
                    <button type="button" onClick={() => addSuggestion(s)} className="btn-primary btn-sm">Add</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr><th className="text-left px-3 py-2">Item</th><th className="px-2 py-2 w-16">Qty</th><th className="px-2 py-2 w-24 text-right">Rate ₹</th><th className="px-3 py-2 w-24 text-right">Amount</th><th className="w-8" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No items yet — add from the suggestions or below.</td></tr>}
                {[...items].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category)).map(i => (
                  <tr key={i.id}>
                    <td className="px-3 py-1.5">
                      <input className="w-full bg-transparent font-medium text-slate-800 outline-none" value={i.name} disabled={cancelled} onChange={e => setItem(i.id, { name: e.target.value })} aria-label="Item" />
                      <div className="text-[10px] text-slate-500">{CATEGORY_LABEL[i.category]}{i.date ? ` · ${i.date}` : ''}</div>
                    </td>
                    <td className="px-2"><input className="input !py-1 !px-2 text-sm text-center" type="number" min={0} step="any" value={i.qty} disabled={cancelled} onChange={e => setItem(i.id, { qty: Number(e.target.value) || 0 })} aria-label="Quantity" /></td>
                    <td className="px-2"><input className="input !py-1 !px-2 text-sm text-right" type="number" min={0} step="any" value={i.rate} disabled={cancelled} onChange={e => setItem(i.id, { rate: Number(e.target.value) || 0 })} aria-label="Rate" /></td>
                    <td className="px-3 text-right font-semibold tabular-nums">{rupees(i.qty * i.rate)}</td>
                    <td>{!cancelled && <button type="button" aria-label="Remove item" onClick={() => change(() => setItems(xs => xs.filter(x => x.id !== i.id)))} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 className="w-3.5 h-3.5" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!cancelled && (
              <div className="bg-slate-50 border-t border-slate-200 p-2 grid grid-cols-12 gap-2 items-center">
                <select className="input !py-1.5 text-sm col-span-12 sm:col-span-3" value={row.category} onChange={e => setRow(r => ({ ...r, category: e.target.value as ChargeCategory, name: '', rate: '' }))} aria-label="Category">
                  {CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
                </select>
                <input className="input !py-1.5 text-sm col-span-12 sm:col-span-4" list="tariff-names" placeholder="Search price list or type" value={row.name}
                  onChange={e => { const name = e.target.value; const hit = nameOptions.find(t => t.name === name); setRow(r => ({ ...r, name, rate: hit ? String(hit.rate) : r.rate })); }}
                  onKeyDown={e => { if (e.key === 'Enter') addRow(); }} aria-label="Item name" />
                <datalist id="tariff-names">{nameOptions.map(t => <option key={t.id} value={t.name}>{rupees(t.rate)}{t.unit ? ` / ${t.unit}` : ''}</option>)}</datalist>
                <input className="input !py-1.5 text-sm col-span-3 sm:col-span-1 text-center" type="number" min={0} step="any" value={row.qty} onChange={e => setRow(r => ({ ...r, qty: e.target.value }))} aria-label="Quantity" />
                <input className="input !py-1.5 text-sm col-span-5 sm:col-span-2 text-right" type="number" min={0} step="any" placeholder="Rate" value={row.rate} onChange={e => setRow(r => ({ ...r, rate: e.target.value }))} aria-label="Rate" />
                <button type="button" onClick={addRow} className="btn-secondary btn-sm col-span-4 sm:col-span-2 justify-center"><Plus className="w-4 h-4" /> Add</button>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="label">Notes</label>
              <textarea className="input resize-y" rows={3} value={notes} disabled={cancelled} onChange={e => change(() => setNotes(e.target.value))} placeholder="e.g. Insurance claim no., package details" />
            </div>
            <div className="rounded-xl border border-slate-200 p-3 space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-slate-600">Subtotal</span><span className="tabular-nums">{rupees(subtotal)}</span></div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-600">Discount</span>
                <div className="flex items-center gap-1">
                  {!cancelled && [5, 10].map(p => (
                    <button key={p} type="button" className="text-[11px] px-1.5 py-0.5 rounded border border-slate-300" onClick={() => change(() => setDiscount(Math.round(subtotal * p) / 100))}>{p}%</button>
                  ))}
                  <input className="input !py-1 !px-2 !w-24 text-right text-sm" type="number" min={0} value={discount} disabled={cancelled} onChange={e => change(() => setDiscount(Number(e.target.value) || 0))} aria-label="Discount in rupees" />
                </div>
              </div>
              <div className="flex justify-between font-bold text-base border-t pt-1.5"><span>Total</span><span className="tabular-nums">{rupees(total)}</span></div>
              <div className="flex justify-between text-emerald-700"><span>Paid</span><span className="tabular-nums">{rupees(paid)}</span></div>
              <div className={cn('flex justify-between font-bold text-base', balance > 0 ? 'text-red-700' : 'text-emerald-700')}><span>Balance due</span><span className="tabular-nums">{rupees(balance)}</span></div>
            </div>
          </div>

          {!cancelled && (
            <div className="flex flex-wrap gap-2 justify-end">
              {bill && <button type="button" onClick={() => setCancelled(true)} className="btn-ghost btn-sm text-red-600 mr-auto"><Ban className="w-4 h-4" /> Cancel bill</button>}
              <button type="button" onClick={() => { void save(); }} disabled={busy || (!dirty && !!bill)} className="btn-primary">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {bill ? (dirty ? 'Save changes' : 'Saved') : 'Create bill'}
              </button>
            </div>
          )}
          {cancelled && <div className="flex justify-between items-center rounded-xl bg-slate-100 p-3 text-sm text-slate-600">This bill is cancelled.<button type="button" className="btn-secondary btn-sm" onClick={() => setCancelled(false)}>Reopen</button></div>}

          <div className="rounded-xl border border-slate-200 p-3 space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Payments</h3>
            {(bill?.payments ?? []).length === 0 && prepaid.length === 0 && <p className="text-sm text-slate-500">No payments yet.</p>}
            {prepaid.map((p, i) => <div key={i} className="flex justify-between text-sm"><span className="text-slate-600">{p.ref} · {p.mode.toUpperCase()} (recorded when the bill is created)</span><span className="font-semibold">{rupees(p.amount)}</span></div>)}
            {(bill?.payments ?? []).map(p => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-slate-600">{formatDateTime(p.at)} · {p.mode.toUpperCase()}{p.ref ? ` · ${p.ref}` : ''}{p.by ? ` · ${p.by}` : ''}</span>
                <span className="flex items-center gap-2"><b className="tabular-nums">{rupees(p.amount)}</b>
                  {!cancelled && <button type="button" aria-label="Remove payment" onClick={() => removePayment(p.id)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>}</span>
              </div>
            ))}
            {!cancelled && balance > 0 && (
              <div className="grid grid-cols-12 gap-2 items-center border-t pt-3">
                <input className="input !py-1.5 col-span-4 sm:col-span-3 text-right" type="number" min={1} placeholder={String(balance)} value={pay.amount} onChange={e => setPay(p => ({ ...p, amount: e.target.value }))} aria-label="Amount received" />
                <select className="input !py-1.5 col-span-4 sm:col-span-3" value={pay.mode} onChange={e => setPay(p => ({ ...p, mode: e.target.value }))} aria-label="Payment mode">
                  {PAY_MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <input className="input !py-1.5 col-span-4 sm:col-span-3" placeholder="Ref / UTR (optional)" value={pay.ref} onChange={e => setPay(p => ({ ...p, ref: e.target.value }))} aria-label="Reference" />
                <button type="button" disabled={busy} className="btn-primary btn-sm col-span-12 sm:col-span-3 justify-center"
                  onClick={() => recordPayment(Number(pay.amount) || balance, pay.mode, pay.ref)}>
                  Record {rupees(Number(pay.amount) || balance)}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
