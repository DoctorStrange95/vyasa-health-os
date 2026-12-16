import { useEffect, useState } from 'react';
import { FileText, Loader2, Printer, Receipt } from 'lucide-react';
import { cn } from '@/lib/utils';
import { billingApi, rupees, type Bill, type ClinicTariff } from '@/lib/billing';
import { BillEditor } from '@/components/billing/BillEditor';
import { printBill } from '@/lib/billPrint';
import { dischargeApi, printDischarge, type SavedDischarge } from '@/lib/dischargeDoc';
import { usePadStore, orgAddress } from '@/store/usePadStore';
import { useClinicLocations } from '@/lib/useClinicLocations';
import { useAppStore } from '@/store/useAppStore';
import type { Patient } from '@/types';

const STATUS: Record<Bill['status'], [string, string]> = {
  open: ['Due', 'bg-red-50 text-red-700'], partial: ['Partly paid', 'bg-amber-50 text-amber-800'],
  paid: ['Paid', 'bg-emerald-50 text-emerald-700'], cancelled: ['Cancelled', 'bg-slate-100 text-slate-500'],
};
const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** The patient's bills and discharge summaries, saved with their profile and ready to print again. */
export function PatientDocsTab({ patient, canBill, openBill = 0 }: { patient: Patient; canBill: boolean; openBill?: number }) {
  const [bills, setBills] = useState<Bill[] | null>(null);
  const [summaries, setSummaries] = useState<SavedDischarge[] | null>(null);
  const org = usePadStore(s => s.org);
  const clinics = useClinicLocations();
  const showToast = useAppStore(s => s.showToast);
  useEffect(() => {
    let alive = true;
    billingApi.list({ patientId: patient.id, days: 730 }).then(b => { if (alive) setBills(b); }).catch(() => { if (alive) setBills([]); });
    dischargeApi.forPatient(patient.id).then(d => { if (alive) setSummaries(d); }).catch(() => { if (alive) setSummaries([]); });
    return () => { alive = false; };
  }, [patient.id]);

  // The bill opens right here, beside the patient — not on the Billing page.
  const [open, setOpen] = useState<{ bill?: Bill } | null>(null);
  // The bill opens only once the price list is in: charges added before it came were priced ₹0 (bed day, tests).
  const [tariffs, setTariffs] = useState<ClinicTariff[] | null>(null);
  useEffect(() => { if (open && !tariffs) billingApi.tariffs().then(setTariffs).catch(() => setTariffs([])); }, [open, tariffs]);
  const running = bills?.find(b => b.status === 'open' || b.status === 'partial');
  // The Bill button at the top of the patient's page: open their running bill (or a new one) here.
  const [handled, setHandled] = useState(0);
  if (canBill && bills && openBill !== handled) {
    setHandled(openBill); setOpen({ bill: bills.find(b => b.status === 'open' || b.status === 'partial') });
  }
  const onChanged = (b: Bill) => setBills(xs => (xs ?? []).some(x => x.id === b.id) ? (xs ?? []).map(x => x.id === b.id ? b : x) : [b, ...(xs ?? [])]);

  function printOne(b: Bill) {
    const clinic = clinics.find(c => c.id === b.clinicId) ?? clinics[0];
    const head = org?.name || clinic?.name || '';
    const ok = printBill(b, { name: head, branch: clinic && clinic.name !== head ? clinic.name : '', address: clinic?.address || orgAddress(org), phone: clinic?.phone || org?.phone, email: org?.email, gstin: org?.gstin, logo: org?.logo_url },
      { age: patient.age, gender: patient.gender, phone: patient.phone, admitDate: patient.admitDate, ward: patient.ward, bed: patient.bed, doctor: patient.attendingDoctor });
    if (!ok) showToast('Allow pop-ups to print', 'error');
  }

  return (
    <div className="space-y-5">
      <section className="card p-4 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><FileText className="w-4 h-4 text-teal-600" /> Discharge summaries</h2>
        {!summaries ? <Loader2 className="w-5 h-5 animate-spin text-teal-500" /> : summaries.length === 0 ? (
          <p className="text-sm text-slate-500">None yet. The treating doctor prepares it when discharging the patient.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {summaries.map(d => (
              <li key={d.id} className="py-2.5 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{d.finalDiagnosis || 'Discharge summary'}</div>
                  <div className="text-xs text-slate-500">{d.admitDate ? `${day(d.admitDate)} – ` : ''}{day(d.dischargeDate)} · {d.dischargeType}{d.doc?.doctor.name ? ` · ${d.doc.doctor.name}` : ''}</div>
                </div>
                {d.doc
                  ? <button type="button" className="btn-secondary btn-sm" onClick={() => { if (!printDischarge(d.doc!)) showToast('Allow pop-ups to print', 'error'); }}><Printer className="w-4 h-4" /> Print</button>
                  : <span className="text-xs text-slate-400">Older summary</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Receipt className="w-4 h-4 text-teal-600" /> Bills</h2>
          {canBill && <button type="button" className="btn-primary btn-sm" disabled={!bills} onClick={() => setOpen({ bill: running })}>{running ? 'Open running bill' : 'New bill'}</button>}
        </div>
        {!bills ? <Loader2 className="w-5 h-5 animate-spin text-teal-500" /> : bills.length === 0 ? (
          <p className="text-sm text-slate-500">No bills yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {bills.map(b => {
              const [label, tone] = STATUS[b.status];
              return (
                <li key={b.id} className="py-2.5 flex items-center gap-3">
                  <div className={cn('flex-1 min-w-0', canBill && 'cursor-pointer')} onClick={canBill ? () => setOpen({ bill: b }) : undefined}>
                    <div className="font-semibold text-slate-900">{b.billNo} · {rupees(b.total)}</div>
                    <div className="text-xs text-slate-500">{day(b.createdAt)} · {b.items.length} item{b.items.length === 1 ? '' : 's'}{b.insurance?.company ? ` · ${b.insurance.company}` : ''}{b.balance > 0 && b.status !== 'cancelled' ? ` · ${rupees(b.balance)} due` : ''}</div>
                  </div>
                  <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{label}</span>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => printOne(b)}><Printer className="w-4 h-4" /> Print</button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {open && tariffs && <BillEditor key={open.bill?.id ?? patient.id} patient={patient} bill={open.bill} tariffs={tariffs} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </div>
  );
}
