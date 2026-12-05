// Patient billing: types, server calls and suggested charges built from the
// patient's record (appointments, bed stay, tests, medicines, procedures).
import { api } from '@/lib/api';
import type { AppointmentEntry, Clinic, LabOrder, Patient, VisitRecord } from '@/types';

export type ChargeCategory = 'consultation' | 'bed' | 'investigation' | 'medicine' | 'procedure' | 'service' | 'other';
export const CATEGORY_LABEL: Record<ChargeCategory, string> = {
  consultation: 'Consultation', bed: 'Bed / room', investigation: 'Investigation', medicine: 'Medicine',
  procedure: 'Procedure', service: 'Service / nursing', other: 'Other',
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as ChargeCategory[];
export const PAY_MODES = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['insurance', 'Insurance'], ['bank', 'Bank transfer'], ['other', 'Other']] as const;

export interface BillItem { id: string; category: ChargeCategory; name: string; qty: number; rate: number; amount: number; date?: string; ref?: string }
export interface BillPayment { id: string; amount: number; mode: string; ref?: string; at: string; by?: string }
export interface Bill {
  id: string; billNo: string; clinicId: string; clinicName?: string; patientId: string; patientName: string; mrn: string;
  items: BillItem[]; payments: BillPayment[]; subtotal: number; discount: number; total: number; paid: number; balance: number;
  status: 'open' | 'partial' | 'paid' | 'cancelled'; notes: string; createdAt: string; updatedAt?: string;
}
export interface TariffItem { id: string; category: ChargeCategory; name: string; rate: number; unit?: string }
export interface ClinicTariff { clinicId: string; clinicName: string; items: TariffItem[]; bedTypes: string[] }

export const rupees = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString('en-IN')}`;
export const newId = (p: string) => `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export const billingApi = {
  list: (q: { days?: number; q?: string; patientId?: string }) =>
    api.get<Bill[]>(`/billing/bills?days=${q.days ?? 30}&q=${encodeURIComponent(q.q ?? '')}&patientId=${encodeURIComponent(q.patientId ?? '')}`),
  create: (b: Omit<Partial<Bill>, 'payments'> & { payments?: Partial<BillPayment>[] }) => api.post<Bill>('/billing/bills', b),
  update: (id: string, patch: Partial<Pick<Bill, 'items' | 'discount' | 'notes' | 'clinicId'>> & { status?: 'cancelled' | 'open' }) => api.patch<Bill>(`/billing/bills/${id}`, patch),
  pay: (id: string, p: { amount: number; mode: string; ref?: string; id?: string }) => api.post<Bill>(`/billing/bills/${id}/payments`, p),
  unpay: (id: string, pid: string) => api.del<Bill>(`/billing/bills/${id}/payments/${pid}`),
  tariffs: () => api.get<ClinicTariff[]>('/billing/tariff'),
  saveTariff: (clinicId: string, items: TariffItem[]) => api.put<{ items: TariffItem[] }>(`/billing/tariff/${clinicId}`, { items }),
};

/** Price for a name from the clinic's list (exact, then contains), else 0. */
export function priceFor(tariff: TariffItem[], category: ChargeCategory, name: string): number {
  const n = name.trim().toLowerCase();
  const inCat = tariff.filter(t => t.category === category);
  return (inCat.find(t => t.name.toLowerCase() === n) ?? inCat.find(t => n.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(n)))?.rate ?? 0;
}

export interface Suggestion { key: string; item: BillItem; prepaid?: { amount: number; mode: string }; why: string }

const dayDiff = (from: string, to = new Date()) => Math.max(1, Math.ceil((to.getTime() - new Date(from).getTime()) / 86_400_000));

/** Charges the patient's record suggests that are not on any of their bills yet. */
export function suggestCharges(args: {
  patient: Patient; appointments: AppointmentEntry[]; labs: LabOrder[]; visits: VisitRecord[];
  clinic?: Clinic; tariff: TariffItem[]; billedRefs: Set<string>;
}): Suggestion[] {
  const { patient, appointments, labs, visits, clinic, tariff, billedRefs } = args;
  const out: Suggestion[] = [];
  const add = (s: Suggestion) => { if (!billedRefs.has(s.item.ref!)) out.push(s); };

  for (const a of appointments.filter(x => x.patientId === patient.id && x.status !== 'cancelled' && (x.consultationFee ?? 0) > 0)) {
    add({
      key: `apt:${a.id}`, why: `Appointment ${a.date}${a.amountPaid ? ` · ${rupees(a.amountPaid)} paid at registration` : ''}`,
      item: { id: newId('it'), category: 'consultation', name: `Consultation${a.doctorName ? ` — ${a.doctorName}` : ''}`, qty: 1, rate: a.consultationFee ?? 0, amount: a.consultationFee ?? 0, date: a.date, ref: `apt:${a.id}` },
      prepaid: a.amountPaid ? { amount: a.amountPaid, mode: a.paymentMode ?? 'cash' } : undefined,
    });
  }

  if (patient.admitDate && (patient.status === 'IPD' || patient.status === 'Critical' || patient.status === 'Discharged')) {
    const bed = clinic?.beds?.find(b => b.id === patient.bed || b.number === patient.bed);
    const type = bed?.type ?? 'General';
    const days = dayDiff(patient.admitDate);
    const rate = priceFor(tariff, 'bed', type) || priceFor(tariff, 'bed', 'bed');
    add({
      key: `bed:${patient.admitDate}`, why: `Admitted ${patient.admitDate} · ${days} day${days === 1 ? '' : 's'}${bed ? ` · ${bed.ward} bed ${bed.number}` : ''}`,
      item: { id: newId('it'), category: 'bed', name: `Bed charges — ${type}${bed ? ` (${bed.ward} ${bed.number})` : ''}`, qty: days, rate, amount: days * rate, date: patient.admitDate, ref: `bed:${patient.admitDate}` },
    });
  }

  for (const l of labs.filter(x => x.patientId === patient.id)) {
    const rate = priceFor(tariff, 'investigation', l.testName);
    add({ key: `lab:${l.id}`, why: `Ordered ${new Date(l.orderedAt).toLocaleDateString('en-IN')}`,
      item: { id: newId('it'), category: 'investigation', name: l.testName, qty: 1, rate, amount: rate, date: l.orderedAt?.slice(0, 10), ref: `lab:${l.id}` } });
  }

  for (const v of visits.filter(x => x.patientId === patient.id)) {
    (v.procedures ?? []).forEach((p, i) => {
      const rate = priceFor(tariff, 'procedure', p.name);
      add({ key: `proc:${v.id}:${i}`, why: `Done ${new Date(p.time || v.date).toLocaleDateString('en-IN')}`,
        item: { id: newId('it'), category: 'procedure', name: p.name, qty: 1, rate, amount: rate, date: v.date?.slice(0, 10), ref: `proc:${v.id}:${i}` } });
    });
  }

  // Medicines from the latest prescription — useful when the clinic dispenses.
  const lastRx = [...visits].filter(x => x.patientId === patient.id && x.drugs?.some(d => d.drug?.trim()))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
  lastRx?.drugs.filter(d => d.drug?.trim()).forEach((d, i) => {
    const name = [d.form, d.drug, d.strength].filter(Boolean).join(' ');
    const rate = priceFor(tariff, 'medicine', d.drug);
    add({ key: `rx:${lastRx.id}:${i}`, why: `Prescribed ${new Date(lastRx.date).toLocaleDateString('en-IN')}`,
      item: { id: newId('it'), category: 'medicine', name, qty: 1, rate, amount: rate, date: lastRx.date?.slice(0, 10), ref: `rx:${lastRx.id}:${i}` } });
  });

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
