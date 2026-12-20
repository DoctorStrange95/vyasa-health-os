// Patient billing: types, server calls and suggested charges built from the
// patient's record (appointments, bed stay, tests, medicines, procedures).
import { api } from '@/lib/api';
import { formAndDrug } from '@/lib/rxCourse';
import type { AppointmentEntry, Clinic, LabOrder, MAREntry, Patient, VisitRecord } from '@/types';

export type ChargeCategory = 'consultation' | 'bed' | 'investigation' | 'medicine' | 'consumable' | 'procedure' | 'service' | 'other';
export const CATEGORY_LABEL: Record<ChargeCategory, string> = {
  consultation: 'Consultation', bed: 'Bed / room', investigation: 'Investigation', medicine: 'Medicine', consumable: 'Consumables',
  procedure: 'Procedure', service: 'Service / nursing', other: 'Other',
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as ChargeCategory[];
export const PAY_MODES = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['insurance', 'Insurance'], ['bank', 'Bank transfer'], ['other', 'Other']] as const;

export interface BillItem { id: string; category: ChargeCategory; name: string; qty: number; rate: number; amount: number; gst?: number; /** The insurer's share of this line, ₹. */ ins?: number; date?: string; ref?: string }
/** A line with its GST. */
export const lineTotal = (i: Pick<BillItem, 'qty' | 'rate' | 'gst'>) => Math.round(i.qty * i.rate * (1 + (i.gst ?? 0) / 100) * 100) / 100;
/** GST slabs (%). Most healthcare services are exempt; medicines, consumables and some room rents are not. */
export const GST_SLABS = [0, 5, 12, 18, 28] as const;
export interface BillInsurance { company: string; tpa: string; policyNo: string; claimNo: string; approved: number }
export interface BillPayment { id: string; amount: number; mode: string; ref?: string; at: string; by?: string }
export interface Bill {
  id: string; billNo: string; clinicId: string; clinicName?: string; patientId: string; patientName: string; mrn: string;
  items: BillItem[]; payments: BillPayment[]; subtotal: number; discount: number; total: number; paid: number; balance: number;
  status: 'open' | 'partial' | 'paid' | 'cancelled'; notes: string; createdAt: string; updatedAt?: string;
  tax: number; insurance: BillInsurance | null; insuranceApproved?: number;
  /** Insurance split: what the insurer still owes, the patient's share, what the patient paid and still owes. */
  insurerDue: number; patientShare: number; patientPaid: number; patientDue: number;
}
export interface TariffItem { id: string; category: ChargeCategory; name: string; rate: number; unit?: string; gst?: number }
export interface ClinicTariff { clinicId: string; clinicName: string; items: TariffItem[]; bedTypes: string[] }

export const rupees = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString('en-IN')}`;
export const newId = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export const billingApi = {
  list: (q: { days?: number; q?: string; patientId?: string }) =>
    api.get<Bill[]>(`/billing/bills?days=${q.days ?? 30}&q=${encodeURIComponent(q.q ?? '')}&patientId=${encodeURIComponent(q.patientId ?? '')}`),
  create: (b: Omit<Partial<Bill>, 'payments'> & { payments?: Partial<BillPayment>[] }) => api.post<Bill>('/billing/bills', b),
  update: (id: string, patch: Partial<Pick<Bill, 'items' | 'discount' | 'notes' | 'clinicId' | 'insurance'>> & { status?: 'cancelled' | 'open' }) => api.patch<Bill>(`/billing/bills/${id}`, patch),
  pay: (id: string, p: { amount: number; mode: string; ref?: string; id?: string }) => api.post<Bill>(`/billing/bills/${id}/payments`, p),
  unpay: (id: string, pid: string) => api.del<Bill>(`/billing/bills/${id}/payments/${pid}`),
  tariffs: () => api.get<ClinicTariff[]>('/billing/tariff'),
  saveTariff: (clinicId: string, items: TariffItem[]) => api.put<{ items: TariffItem[] }>(`/billing/tariff/${clinicId}`, { items }),
};

/** The clinic's price-list entry for a name (exact, then contains). */
export function tariffFor(tariff: TariffItem[], category: ChargeCategory, name: string): TariffItem | undefined {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  const inCat = tariff.filter(t => t.category === category);
  return inCat.find(t => t.name.toLowerCase() === n) ?? inCat.find(t => n.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(n));
}
/** Price for a name from the clinic's list, else 0. */
export function priceFor(tariff: TariffItem[], category: ChargeCategory, name: string): number {
  return tariffFor(tariff, category, name)?.rate ?? 0;
}

/**
 * How far the payments reach, day by day: the last day whose charges (and all
 * days before it) are covered. A running bill paid in parts shows "Paid till
 * 12 Dec", and the next interim bill starts from the day after.
 */
export function paidTill(items: BillItem[], paid: number): { date: string; covered: number } | null {
  const days = [...new Set(items.map(i => i.date?.slice(0, 10)).filter((d): d is string => !!d))].sort();
  let sum = 0, last: { date: string; covered: number } | null = null;
  for (const d of days) {
    sum += items.filter(i => i.date?.slice(0, 10) === d).reduce((t, i) => t + lineTotal(i), 0);
    if (sum <= paid + 0.5) last = { date: d, covered: Math.round(sum * 100) / 100 }; else break;
  }
  return last;
}

/** GST on items after the discount, and the bill total — the same sums the server makes. */
export function billTotals(items: BillItem[], discount: number) {
  const subtotal = items.reduce((s, i) => s + i.qty * i.rate, 0);
  const off = Math.min(discount, subtotal);
  const tax = subtotal > 0 ? items.reduce((s, i) => s + i.qty * i.rate * (1 - off / subtotal) * ((i.gst ?? 0) / 100), 0) : 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { subtotal: r2(subtotal), discount: r2(off), tax: r2(tax), total: r2(Math.max(0, subtotal - off + tax)) };
}

export interface Suggestion { key: string; item: BillItem; prepaid?: { amount: number; mode: string }; why: string }

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Each calendar day of the stay, admission day included, up to (not after) the last day. */
function stayDays(from: string, to: Date): string[] {
  const out: string[] = [];
  const d = new Date(`${from.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return out;
  const last = isoDay(to);
  for (let i = 0; i < 366 && isoDay(d) <= last; i++) { out.push(isoDay(d)); d.setDate(d.getDate() + 1); }
  return out;
}
const fmt = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Charges the patient's record suggests that are not on any of their bills yet.
 * For an admitted patient this is day by day: bed and nursing for each day of
 * the stay, each doctor visit, each test, and the medicine doses the nurses
 * marked as given (from the MAR).
 */
export function suggestCharges(args: {
  patient: Patient; appointments: AppointmentEntry[]; labs: LabOrder[]; visits: VisitRecord[];
  clinic?: Clinic; tariff: TariffItem[]; billedRefs: Set<string>; mar?: MAREntry[]; dischargedOn?: string;
  /** Lines already on the patient's bills — a bed or nursing line typed by hand for a day counts as that day's charge. */
  billedItems?: BillItem[];
  /** Ward supplies the hospital pharmacy issued (gloves, strips…), with its prices. */
  supplies?: { id: number; status: string; issuedAt: string | null; issuedItems: { name: string; qty: number; rate?: number; gst?: number; extra?: boolean }[] | null }[];
}): Suggestion[] {
  const { patient, appointments, labs, visits, clinic, tariff, billedRefs, mar = [], dischargedOn, billedItems = [], supplies = [] } = args;
  const out: Suggestion[] = [];
  const add = (s: Suggestion) => { if (!billedRefs.has(s.item.ref!)) out.push(s); };
  const item = (category: ChargeCategory, name: string, qty: number, date: string | undefined, ref: string, priceName = name): BillItem => {
    const t = tariffFor(tariff, category, priceName);
    const rate = t?.rate ?? 0;
    return { id: newId('it'), category, name, qty, rate, amount: qty * rate, gst: t?.gst ?? 0, date, ref };
  };

  for (const a of appointments.filter(x => x.patientId === patient.id && x.status !== 'cancelled' && (x.consultationFee ?? 0) > 0)) {
    add({
      key: `apt:${a.id}`, why: `Appointment ${a.date}${a.amountPaid ? ` · ${rupees(a.amountPaid)} paid at registration` : ''}`,
      item: { id: newId('it'), category: 'consultation', name: `Consultation${a.doctorName ? ` — ${a.doctorName}` : ''}`, qty: 1, rate: a.consultationFee ?? 0, amount: a.consultationFee ?? 0, date: a.date, ref: `apt:${a.id}` },
      prepaid: a.amountPaid ? { amount: a.amountPaid, mode: a.paymentMode ?? 'cash' } : undefined,
    });
  }

  const admitted = patient.status === 'IPD' || patient.status === 'Critical';
  const stayEnd = admitted ? new Date() : dischargedOn ? new Date(dischargedOn) : null;
  const days = patient.admitDate && stayEnd ? stayDays(patient.admitDate, stayEnd) : [];
  // Bills made before day-by-day charges had one line for the whole stay.
  const oldWholeStay = !!patient.admitDate && billedRefs.has(`bed:${patient.admitDate}`);
  if (days.length && !oldWholeStay) {
    const bed = clinic?.beds?.find(b => b.id === patient.bed || b.number === patient.bed);
    // The bed's type; a bed without one is priced by its ward when the price list has it (ICU, Private…).
    const type = bed?.type || (bed?.ward && tariffFor(tariff, 'bed', bed.ward) ? bed.ward : 'General');
    // Days already charged by hand (any bed line / nursing line dated that day) are not charged again.
    const day = (i: BillItem) => i.date?.slice(0, 10) ?? '';
    const bedDays = new Set(billedItems.filter(i => i.category === 'bed').map(day));
    const nurseDays = new Set(billedItems.filter(i => /nursing/i.test(i.name)).map(day));
    const nursing = tariffFor(tariff, 'service', 'Nursing charges');
    for (const d of days) {
      const bedItem = item('bed', `Bed charges — ${type}${bed ? ` (${bed.ward} ${bed.number})` : ''}`, 1, d, `bedday:${patient.admitDate}:${d}`, type);
      if (!bedItem.rate) { const any = tariffFor(tariff, 'bed', 'bed'); if (any) { bedItem.rate = any.rate; bedItem.amount = any.rate; bedItem.gst = any.gst ?? 0; } }
      if (!bedDays.has(d)) add({ key: bedItem.ref!, why: `Day of stay · ${fmt(d)}`, item: bedItem });
      if (nursing && !nurseDays.has(d)) add({ key: `nurse:${patient.admitDate}:${d}`, why: `Day of stay · ${fmt(d)}`, item: item('service', nursing.name, 1, d, `nurse:${patient.admitDate}:${d}`) });
    }
    // Doctor visits during the stay.
    const first = days[0], last = days[days.length - 1];
    for (const v of visits.filter(x => x.patientId === patient.id && x.date && x.date.slice(0, 10) >= first && x.date.slice(0, 10) <= last)) {
      add({ key: `ipdvisit:${v.id}`, why: `Seen ${fmt(v.date)}${v.doctorName ? ` by ${v.doctorName}` : ''}`,
        item: item('service', `Doctor visit (IPD)${v.doctorName ? ` — ${v.doctorName}` : ''}`, 1, v.date.slice(0, 10), `ipdvisit:${v.id}`, 'Doctor visit (IPD)') });
    }
  }

  for (const l of labs.filter(x => x.patientId === patient.id)) {
    add({ key: `lab:${l.id}`, why: `Ordered ${new Date(l.orderedAt).toLocaleDateString('en-IN')}`,
      item: item('investigation', l.testName, 1, l.orderedAt?.slice(0, 10), `lab:${l.id}`) });
  }

  for (const v of visits.filter(x => x.patientId === patient.id)) {
    (v.procedures ?? []).forEach((p, i) => {
      add({ key: `proc:${v.id}:${i}`, why: `Done ${new Date(p.time || v.date).toLocaleDateString('en-IN')}`,
        item: item('procedure', p.name, 1, v.date?.slice(0, 10), `proc:${v.id}:${i}`) });
    });
  }

  // Medicines: doses given on the ward (MAR), one line per medicine per day.
  const given = mar.filter(m => m.patientId === patient.id && m.status === 'given' && (m.givenTime || m.scheduledTime));
  if (given.length) {
    const byDay = new Map<string, { drug: string; dose: string; date: string; n: number }>();
    for (const m of given) {
      const date = isoDay(new Date(m.givenTime || m.scheduledTime));
      const k = `${m.drug.trim().toLowerCase()}|${date}`;
      const cur = byDay.get(k);
      if (cur) cur.n += 1; else byDay.set(k, { drug: m.drug.trim(), dose: m.dose, date, n: 1 });
    }
    for (const [k, g] of byDay) {
      const ref = `mar:${k}`;
      add({ key: ref, why: `${g.n} dose${g.n === 1 ? '' : 's'} given · ${fmt(g.date)}`, item: item('medicine', `${g.drug}${g.dose ? ` ${g.dose}` : ''}`, g.n, g.date, ref, g.drug) });
    }
  } else if (!admitted && !days.length) {
    // OPD: medicines from the latest prescription — useful when the clinic dispenses.
    const lastRx = [...visits].filter(x => x.patientId === patient.id && x.drugs?.some(d => d.drug?.trim()))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
    lastRx?.drugs.filter(d => d.drug?.trim()).forEach((d, i) => {
      const name = [formAndDrug(d.form, d.drug), d.strength].filter(Boolean).join(' ');
      add({ key: `rx:${lastRx.id}:${i}`, why: `Prescribed ${new Date(lastRx.date).toLocaleDateString('en-IN')}`,
        item: item('medicine', name, 1, lastRx.date?.slice(0, 10), `rx:${lastRx.id}:${i}`, d.drug) });
    });
  }

  // Supplies issued by the pharmacy: each line as priced there.
  for (const sup of supplies.filter(x => x.status === 'issued')) {
    (sup.issuedItems ?? []).forEach((it, k) => {
      const ref = `supply:${sup.id}:${k}`;
      const rate = it.rate ?? tariffFor(tariff, 'consumable', it.name)?.rate ?? 0;
      add({ key: ref, why: `Issued by the pharmacy${sup.issuedAt ? ` · ${fmt(sup.issuedAt.slice(0, 10))}` : ''}${it.extra ? ' · extra' : ''}`,
        item: { id: newId('it'), category: 'consumable', name: it.name, qty: it.qty, rate, amount: it.qty * rate, gst: it.gst ?? 0, date: sup.issuedAt?.slice(0, 10), ref } });
    });
  }

  return out;
}

/** A starting price list for a new clinic (names only for tests, so nothing is guessed). */
export function starterTariff(clinic: Clinic | undefined, bedTypes: string[]): TariffItem[] {
  const fee = clinic?.fee ?? 0;
  return [
    { id: newId('t'), category: 'consultation', name: 'Consultation', rate: fee, unit: 'visit' },
    { id: newId('t'), category: 'consultation', name: 'Follow-up consultation', rate: Math.round(fee / 2), unit: 'visit' },
    ...(bedTypes.length ? bedTypes : ['General']).map(t => ({ id: newId('t'), category: 'bed' as const, name: t, rate: 0, unit: 'day' })),
    { id: newId('t'), category: 'service', name: 'Nursing charges', rate: 0, unit: 'day' },
    { id: newId('t'), category: 'service', name: 'Doctor visit (IPD)', rate: 0, unit: 'visit' },
    ...['CBC', 'Blood Sugar', 'LFT', 'KFT', 'Urine R/M', 'ECG', 'X-Ray'].map(n => ({ id: newId('t'), category: 'investigation' as const, name: n, rate: 0, unit: 'test' })),
    { id: newId('t'), category: 'procedure', name: 'Dressing', rate: 0, unit: 'each' },
    { id: newId('t'), category: 'procedure', name: 'Injection / IV cannulation', rate: 0, unit: 'each' },
  ];
}
