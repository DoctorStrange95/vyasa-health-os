import { Fragment, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, BookmarkPlus, CalendarDays, Layers, Loader2, Plus, Printer, Save, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { usePadStore, orgAddress } from '@/store/usePadStore';
import { useClinicLocations } from '@/lib/useClinicLocations';
import {
  billingApi, billTotals, lineTotal, paidTill, CATEGORIES, CATEGORY_LABEL, GST_SLABS, PAY_MODES, newId, rupees, suggestCharges, tariffFor,
  type Bill, type BillInsurance, type BillItem, type ChargeCategory, type ClinicTariff, type TariffItem,
} from '@/lib/billing';
import { printBill } from '@/lib/billPrint';
import { suppliesApi, type WardSupply } from '@/lib/wardSupplies';
import { dischargeApi } from '@/lib/dischargeDoc';
import { useAuthStore } from '@/store/useAuthStore';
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
  const { appointments, labOrders, visits, marEntries, loadClinicMAR, showToast } = useAppStore();
  const clinicDoctors = usePadStore(st => st.clinicDoctors);
  const loadClinicDoctors = usePadStore(st => st.loadClinicDoctors);
  useEffect(() => { void loadClinicDoctors(); }, [loadClinicDoctors]);
  const role = useAuthStore(st => st.user?.role);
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
  const [insurance, setInsurance] = useState<BillInsurance | null>(initial?.insurance ?? null);
  const [dischargedOn, setDischargedOn] = useState<string | undefined>();
  const [loaded, setLoaded] = useState(false);
  const [autoAdded, setAutoAdded] = useState(0);
  // Ward supplies issued by the pharmacy (gloves, strips…) — billed like everything else.
  const [supplies, setSupplies] = useState<WardSupply[]>([]);
  useEffect(() => {
    if (!patient.admitDate) return;
    let alive = true;
    suppliesApi.forPatient(patient.id).then(x => { if (alive) setSupplies(x); }).catch(() => {});
    return () => { alive = false; };
  }, [patient.id, patient.admitDate]);
  const [byDay, setByDay] = useState(!!patient.admitDate);
  // Price lists saved from this bill (rates the cashier typed), over the ones passed in.
  const [savedTariff, setSavedTariff] = useState<Record<string, TariffItem[]>>({});
  // Doses given on the ward (MAR) and the discharge date, for day-by-day charges.
  useEffect(() => {
    if (!patient.admitDate) return;
    void loadClinicMAR();
    dischargeApi.forPatient(patient.id).then(ds => { const d = ds.find(x => x.dischargeDate && x.dischargeDate.slice(0, 10) >= (patient.admitDate ?? '').slice(0, 10)); if (d) setDischargedOn(d.dischargeDate); }).catch(() => {});
  }, [patient.id, patient.admitDate, loadClinicMAR]);

  const clinic = clinics.find(c => c.id === clinicId);
  const tariff = useMemo(() => savedTariff[clinicId] ?? tariffs.find(t => t.clinicId === clinicId)?.items ?? [], [savedTariff, tariffs, clinicId]);
  const cancelled = bill?.status === 'cancelled';

  // The patient's other bills, so charges already billed are not suggested again.
  useEffect(() => {
    let alive = true;
    billingApi.list({ patientId: patient.id }).then(b => { if (alive) setOtherBills(b.filter(x => x.id !== bill?.id && x.status !== 'cancelled')); }).catch(() => {}).finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [patient.id, bill?.id]);

  const billedRefs = useMemo(() => new Set([...otherBills.flatMap(b => b.items), ...items].map(i => i.ref).filter((r): r is string => !!r)), [otherBills, items]);
  const suggestions = useMemo(() => suggestCharges({
    patient, appointments, labs: labOrders[patient.id] ?? [], visits: visits[patient.id] ?? [], clinic, tariff, billedRefs,
    mar: marEntries[patient.id] ?? [], dischargedOn,
    billedItems: [...otherBills.flatMap(b => b.items), ...items], supplies,
  }), [patient, appointments, labOrders, visits, clinic, tariff, billedRefs, marEntries, dischargedOn, otherBills, items, supplies]);

  // An admitted patient's running bill fills itself: each day's bed, nursing,
  // doctor visits, tests and medicines given are added when the bill is opened.
  const admittedStay = !!patient.admitDate && (patient.status === 'IPD' || patient.status === 'Critical' || !!dischargedOn);
  useEffect(() => {
    if (!loaded || !admittedStay || bill?.status === 'cancelled' || !suggestions.length) return;
    const t = setTimeout(() => {
      suggestions.forEach(addSuggestion);
      setAutoAdded(x => x + suggestions.length);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, admittedStay, suggestions.length]);

  const { subtotal, tax, total } = billTotals(items, discount);
  const paid = (bill?.payments ?? []).reduce((s, p) => s + p.amount, 0) + (bill ? 0 : prepaid.reduce((s, p) => s + p.amount, 0));
  const balance = Math.max(0, total - paid);
  // Part payments: up to which day the charges are paid.
  const till = paidTill(items, paid);
  const rowIns = Math.round(items.reduce((sum, i) => sum + (i.ins ?? 0), 0) * 100) / 100;
  const approved = Math.min(total, rowIns > 0 ? rowIns : insurance?.approved ?? 0);
  const insCols = !!insurance;
  const cols = insCols ? 8 : 6;
  const setIns1 = (i: BillItem, ins: number) => setItem(i.id, { ins: Math.max(0, Math.min(lineTotal(i), Math.round(ins * 100) / 100)) });
  const setIns = (patch: Partial<BillInsurance>) => change(() => setInsurance(x => ({ company: '', tpa: '', policyNo: '', claimNo: '', approved: 0, ...(x ?? {}), ...patch })));
  // Rates typed on this bill that the price list doesn't have yet (or has differently).
  const canEditPrices = ['clinic_manager', 'clinic_admin', 'admin', 'billing', 'receptionist'].includes(role ?? '');
  // Nurses, lab techs and pharmacists may look at a bill, never change it (the server refuses too).
  const readOnly = ['nurse', 'labtech', 'pharmacist'].includes(role ?? '');
  const newRates = items.filter(i => i.rate > 0 && i.category !== 'consultation' && !i.ref?.startsWith('apt:')).filter(i => {
    const key = i.category === 'bed' ? (clinic?.beds?.find(b => i.name.includes(`(${b.ward} ${b.number})`))?.type ?? 'General') : i.category === 'medicine' ? i.name.replace(/\s+\d.*$/, '') : i.name.replace(/\s+—.*$/, '');
    const t = tariffFor(tariff, i.category, key);
    return !t || t.rate !== i.rate || (t.gst ?? 0) !== (i.gst ?? 0);
  });
  async function saveRatesToPriceList() {
    const next: TariffItem[] = [...tariff];
    for (const i of newRates) {
      const name = i.category === 'bed' ? (clinic?.beds?.find(b => i.name.includes(`(${b.ward} ${b.number})`))?.type ?? 'General') : i.category === 'medicine' ? i.name.replace(/\s+\d.*$/, '') : i.name.replace(/\s+—.*$/, '');
      const hit = tariffFor(next, i.category, name);
      if (hit && hit.name.toLowerCase() === name.toLowerCase()) { hit.rate = i.rate; hit.gst = i.gst ?? 0; }
      else next.push({ id: newId('t'), category: i.category, name, rate: i.rate, gst: i.gst ?? 0, unit: i.category === 'bed' || i.ref?.startsWith('nurse:') ? 'day' : undefined });
    }
    try {
      const r = await billingApi.saveTariff(clinicId, next);
      setSavedTariff(x => ({ ...x, [clinicId]: r.items }));
      showToast(`${newRates.length} rate${newRates.length === 1 ? '' : 's'} saved to the price list`, 'success');
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not save the price list', 'error'); }
  }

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
    const hit = tariffFor(tariff, row.category, name);
    const rate = row.rate === '' ? hit?.rate ?? 0 : Number(row.rate) || 0;
    change(() => setItems(xs => [...xs, { id: newId('it'), category: row.category, name, qty, rate, amount: qty * rate, gst: hit?.gst ?? 0, date: new Date().toISOString().slice(0, 10) }]));
    setRow(r => ({ ...r, name: '', qty: '1', rate: '' }));
  }

  async function save(): Promise<Bill | undefined> {
    setBusy(true);
    try {
      const saved = bill
        ? await billingApi.update(bill.id, { items, discount, notes, clinicId, insurance })
        : await billingApi.create({ id: newId('bill'), patientId: patient.id, patientName: patient.name, mrn: patient.mrn, clinicId, items, discount, notes, insurance, payments: prepaid });
      setBill(saved); setPrepaid([]); setDirty(false); setAutoAdded(0); onChanged(saved);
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

  function print(since?: string) {
    if (!bill) return;
    const head = org?.name || clinic?.name || '';
    const ok = printBill(bill, {
      name: head, branch: clinic && clinic.name !== head ? clinic.name : '', address: clinic?.address || orgAddress(org),
      phone: clinic?.phone || org?.phone, email: org?.email, gstin: org?.gstin, logo: org?.logo_url,
    }, {
      age: patient.age, gender: patient.gender, phone: patient.phone, admitDate: patient.admitDate, dischargeDate: dischargedOn,
      ward: patient.ward, bed: clinic?.beds?.find(b => b.id === patient.bed)?.number ?? patient.bed, doctor: patient.attendingDoctor,
    }, { since });
    if (!ok) showToast('Allow pop-ups to print the bill', 'error');
  }

  // Consultation: each of the clinic's doctors with their own fee, as well as the price list.
  const doctorOptions: TariffItem[] = row.category === 'consultation'
    ? clinicDoctors.flatMap(d => [
        ...(d.fee != null ? [{ id: `doc-${d.id}`, category: 'consultation' as const, name: `Consultation — ${d.name}`, rate: Number(d.fee) }] : []),
        ...(d.tele_fee != null ? [{ id: `doctele-${d.id}`, category: 'consultation' as const, name: `Phone/video consultation — ${d.name}`, rate: Number(d.tele_fee) }] : []),
      ])
    : [];
  const nameOptions = [...doctorOptions, ...tariff.filter(t => t.category === row.category)];

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/40 flex justify-end" onClick={onClose}>
      <div className="w-full max-w-3xl h-full bg-white overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white border-b px-5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">{patient.name} <span className="font-normal text-slate-500 text-sm">· {showMrn(patient.mrn)}{patient.healthId ? ` · Vyasa ID ${patient.healthId}` : ''} · {patient.age}y {patient.gender}</span></div>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              {bill ? <>Bill {bill.billNo} · {new Date(bill.createdAt).toLocaleDateString('en-IN')}</> : 'New bill'}
              {bill && <span className={cn('px-2 py-0.5 rounded-full font-semibold', STATUS_STYLE[bill.status])}>{STATUS_LABEL[bill.status]}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {bill && <button type="button" onClick={() => print()} className="btn-secondary btn-sm"><Printer className="w-4 h-4" /> Print</button>}
            {bill && till && bill.items.some(i => i.date && i.date.slice(0, 10) > till.date) && (
              <button type="button" onClick={() => print(till.date)} className="btn-secondary btn-sm" title="Only the charges after the paid days, with the balance brought forward"><Printer className="w-4 h-4" /> Interim bill</button>
            )}
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {readOnly && <div className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">View only — billing, reception or the admin can change this bill.</div>}
          <fieldset disabled={readOnly} className="contents">
          {clinics.length > 1 && (
            <div className="flex items-center gap-2">
              <label className="text-sm font-semibold text-slate-600">Clinic</label>
              <select className="input !w-auto" value={clinicId} disabled={cancelled} onChange={e => change(() => setClinicId(e.target.value))}>
                {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}

          {autoAdded > 0 && dirty && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5"><Sparkles className="w-4 h-4" /> {autoAdded} new charge{autoAdded === 1 ? '' : 's'} added from the stay (bed, nursing, visits, tests, medicines given, ward supplies). Check the rates, then save.</span>
              <button type="button" onClick={() => { void save(); }} disabled={busy} className="btn-primary btn-sm"><Save className="w-4 h-4" /> Save</button>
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold" role="tablist" aria-label="Show charges">
              <button type="button" role="tab" aria-selected={!byDay} onClick={() => setByDay(false)} className={cn('px-3 py-1.5 rounded-md inline-flex items-center gap-1', !byDay ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}><Layers className="w-3.5 h-3.5" /> By type</button>
              <button type="button" role="tab" aria-selected={byDay} onClick={() => setByDay(true)} className={cn('px-3 py-1.5 rounded-md inline-flex items-center gap-1', byDay ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}><CalendarDays className="w-3.5 h-3.5" /> Day by day</button>
            </div>
            {canEditPrices && !cancelled && newRates.length > 0 && (
              <button type="button" onClick={() => { void saveRatesToPriceList(); }} className="btn-secondary btn-sm"><BookmarkPlus className="w-4 h-4" /> Save {newRates.length} rate{newRates.length === 1 ? '' : 's'} to price list</button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr><th className="text-left px-3 py-2">Item</th><th className="px-2 py-2 w-16">Qty</th><th className="px-2 py-2 w-24 text-right">Rate ₹</th><th className="px-2 py-2 w-20">GST</th><th className="px-3 py-2 w-24 text-right">Amount</th>
                  {insCols && <><th className="px-2 py-2 w-24 text-right text-sky-700">Insurance ₹</th><th className="px-2 py-2 w-24 text-right">Patient ₹</th></>}<th className="w-8" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 && <tr><td colSpan={cols} className="px-3 py-6 text-center text-slate-500">No items yet — add from the suggestions or below.</td></tr>}
                {(byDay
                  ? [...items].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category))
                  : [...items].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category))
                ).map((i, idx, arr) => (
                  <Fragment key={i.id}>
                  {byDay && (idx === 0 || (arr[idx - 1].date ?? '') !== (i.date ?? '')) && (
                    <tr className="bg-slate-50/80"><td colSpan={4} className="px-3 py-1.5 text-xs font-bold text-slate-700">{i.date ? new Date(`${i.date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Other charges'}</td>
                      <td className="px-3 text-right text-xs font-bold text-slate-700 tabular-nums">{rupees(arr.filter(x => (x.date ?? '') === (i.date ?? '')).reduce((sum, x) => sum + x.qty * x.rate, 0))}</td><td colSpan={cols - 5} /></tr>
                  )}
                  <tr>
                    <td className="px-3 py-1.5">
                      <input className="w-full bg-transparent font-medium text-slate-800 outline-none" value={i.name} disabled={cancelled} onChange={e => setItem(i.id, { name: e.target.value })} aria-label="Item" />
                      <div className="text-[10px] text-slate-500">{CATEGORY_LABEL[i.category]}{i.date ? ` · ${i.date}` : ''}</div>
                    </td>
                    <td className="px-2"><input className="input !py-1 !px-2 text-sm text-center" type="number" min={0} step="any" value={i.qty} disabled={cancelled} onChange={e => setItem(i.id, { qty: Number(e.target.value) || 0 })} aria-label="Quantity" /></td>
                    <td className="px-2"><input className="input !py-1 !px-2 text-sm text-right" type="number" min={0} step="any" value={i.rate} disabled={cancelled} onChange={e => setItem(i.id, { rate: Number(e.target.value) || 0 })} aria-label="Rate" /></td>
                    <td className="px-2">
                      <select className="input !py-1 !px-1.5 text-xs" value={i.gst ?? 0} disabled={cancelled} onChange={e => setItem(i.id, { gst: Number(e.target.value) })} aria-label="GST rate">
                        {GST_SLABS.map(g => <option key={g} value={g}>{g ? `${g}%` : 'Nil'}</option>)}
                      </select>
                    </td>
                    <td className="px-3 text-right font-semibold tabular-nums">{rupees(i.qty * i.rate)}{!i.rate && <div className="text-[10px] font-semibold text-amber-700">set rate</div>}</td>
                    {insCols && <>
                      <td className="px-2"><input className="input !py-1 !px-2 text-sm text-right !border-sky-200" type="number" min={0} step="any" value={i.ins ?? 0} disabled={cancelled} onChange={e => setIns1(i, Number(e.target.value) || 0)} aria-label={`Insurance share of ${i.name}`} /></td>
                      <td className="px-2"><input className="input !py-1 !px-2 text-sm text-right" type="number" min={0} step="any" value={Math.round((lineTotal(i) - (i.ins ?? 0)) * 100) / 100} disabled={cancelled} onChange={e => setIns1(i, lineTotal(i) - (Number(e.target.value) || 0))} aria-label={`Patient share of ${i.name}`} /></td>
                    </>}
                    <td>{!cancelled && <button type="button" aria-label="Remove item" onClick={() => change(() => setItems(xs => xs.filter(x => x.id !== i.id)))} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 className="w-3.5 h-3.5" /></button>}</td>
                  </tr>
                  </Fragment>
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

          <div className="rounded-xl border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-teal-600" /> Insurance / TPA</h3>
              {!insurance && !cancelled && <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setIns({})}>+ Add insurance</button>}
              {insurance && !cancelled && <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-600" onClick={() => change(() => setInsurance(null))}>Remove</button>}
            </div>
            {insurance ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <label className="block"><span className="text-[11px] font-semibold text-slate-600">Insurance company</span><input className="input !py-1.5 text-sm" value={insurance.company} disabled={cancelled} onChange={e => setIns({ company: e.target.value })} /></label>
                <label className="block"><span className="text-[11px] font-semibold text-slate-600">TPA</span><input className="input !py-1.5 text-sm" value={insurance.tpa} disabled={cancelled} onChange={e => setIns({ tpa: e.target.value })} /></label>
                <label className="block"><span className="text-[11px] font-semibold text-slate-600">Policy no.</span><input className="input !py-1.5 text-sm" value={insurance.policyNo} disabled={cancelled} onChange={e => setIns({ policyNo: e.target.value })} /></label>
                <label className="block"><span className="text-[11px] font-semibold text-slate-600">Claim / pre-auth no.</span><input className="input !py-1.5 text-sm" value={insurance.claimNo} disabled={cancelled} onChange={e => setIns({ claimNo: e.target.value })} /></label>
                {rowIns > 0
                  ? <div className="text-sm"><span className="block text-[11px] font-semibold text-slate-600">Insurer pays (sum of rows)</span><b className="tabular-nums text-sky-700">{rupees(rowIns)}</b></div>
                  : <label className="block"><span className="text-[11px] font-semibold text-slate-600">Approved amount ₹ (whole bill)</span><input className="input !py-1.5 text-sm text-right" type="number" min={0} value={insurance.approved || ''} disabled={cancelled} onChange={e => setIns({ approved: Number(e.target.value) || 0 })} /></label>}
                <div className="flex flex-col gap-1 self-end">
                  {!cancelled && <span className="flex gap-2 text-[11px] font-semibold">
                    <button type="button" className="text-sky-700" onClick={() => change(() => setItems(xs => xs.map(x => ({ ...x, ins: lineTotal(x) }))))}>Insurer covers all rows</button>
                    {rowIns > 0 && <button type="button" className="text-slate-500" onClick={() => change(() => setItems(xs => xs.map(x => ({ ...x, ins: 0 }))))}>Clear</button>}
                  </span>}
                  <p className="text-[11px] text-slate-500">Set each row's insurance share in the table, or one approved amount. Record the insurer's payment with mode "Insurance".</p>
                </div>
              </div>
            ) : <p className="text-xs text-slate-500">Cash patient. Add insurance for cashless or reimbursement claims.</p>}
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
              {tax > 0 && <div className="flex justify-between text-slate-600"><span>GST (CGST {rupees(tax / 2)} + SGST {rupees(tax / 2)})</span><span className="tabular-nums">{rupees(tax)}</span></div>}
              <div className="flex justify-between font-bold text-base border-t pt-1.5"><span>Total</span><span className="tabular-nums">{rupees(total)}</span></div>
              {approved > 0 && <>
                <div className="flex justify-between text-sky-700"><span>Insurer pays (approved)</span><span className="tabular-nums">{rupees(approved)}</span></div>
                <div className="flex justify-between font-semibold"><span>Patient pays</span><span className="tabular-nums">{rupees(Math.max(0, total - approved))}</span></div>
                {bill && (bill.patientPaid ?? 0) > Math.max(0, total - approved) + 0.5 && <div className="flex justify-between font-semibold text-amber-700"><span>Refund due to patient</span><span className="tabular-nums">{rupees((bill.patientPaid ?? 0) - Math.max(0, total - approved))}</span></div>}
              </>}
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-800">Payments</h3>
              {till && balance > 0 && <span className="text-xs font-semibold rounded-full bg-emerald-50 text-emerald-800 px-2.5 py-1">Paid till {new Date(`${till.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {rupees(balance)} due after</span>}
            </div>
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
          </fieldset>
        </div>
      </div>
    </div>,
    document.body,
  );
}
