import { useEffect, useState, type ReactNode } from 'react';
import { BedDouble, CalendarClock, IndianRupee, Phone, Receipt, UserRound } from 'lucide-react';
import { billingApi, rupees, type Bill } from '@/lib/billing';
import { localDate } from '@/lib/utils';
import type { AppointmentEntry, Patient } from '@/types';
import { useBedLabel } from '@/lib/useClinicLocations';

function Row({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <Icon className="w-4 h-4 text-teal-600 mt-0.5 flex-none" />
      <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div><div className="text-sm text-slate-800">{children}</div></div>
    </div>
  );
}

/**
 * What the front desk and the cashier need about a patient — contact, where they
 * are admitted and under whom, visits booked, money due. No medical record.
 */
export function DeskOverview({ patient, appointments, billing, onBill }: {
  patient: Patient; appointments: AppointmentEntry[]; billing: boolean; onBill: () => void;
}) {
  const [bills, setBills] = useState<Bill[] | null>(null);
  const bedOf = useBedLabel();
  useEffect(() => {
    let alive = true;
    billingApi.list({ patientId: patient.id, days: 730 }).then(b => { if (alive) setBills(b); }).catch(() => { if (alive) setBills([]); });
    return () => { alive = false; };
  }, [patient.id]);
  const live = (bills ?? []).filter(b => b.status !== 'cancelled');
  const due = live.reduce((t, b) => t + b.balance, 0);
  const paid = live.reduce((t, b) => t + b.paid, 0);
  const today = localDate();
  const upcoming = appointments
    .filter(a => a.date >= today && !['cancelled', 'completed', 'no-show'].includes(String(a.status)))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    .slice(0, 3);
  const admitted = patient.status === 'IPD' || patient.status === 'Critical';

  return (
    <div className="grid gap-4 md:grid-cols-2 mb-4">
      <section className="card p-4 divide-y divide-slate-100">
        <Row icon={Phone} label="Contact">{patient.phone || 'No phone'}{patient.locality ? ` · ${patient.locality}` : ''}{patient.insurance ? ` · Insurance: ${patient.insurance}` : ''}</Row>
        {admitted
          ? <Row icon={BedDouble} label="Admitted">{bedOf(patient) || 'No bed yet'}{patient.admitDate ? ` · since ${new Date(patient.admitDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</Row>
          : <Row icon={BedDouble} label="Status">{patient.status}</Row>}
        {patient.attendingDoctor && <Row icon={UserRound} label="Doctor">{patient.attendingDoctor}</Row>}
        {!billing && (
          <Row icon={CalendarClock} label="Booked visits">
            {upcoming.length ? upcoming.map(a => (
              <div key={a.id}>{new Date(`${a.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · {a.time}{a.doctorName ? ` · ${a.doctorName}` : ''}{a.consultationType && a.consultationType !== 'offline' ? ` · ${a.consultationType}` : ''}</div>
            )) : 'None booked'}
          </Row>
        )}
      </section>
      <section className="card p-4 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><IndianRupee className="w-4 h-4 text-teal-600" /> Money</h2>
        {bills === null ? <p className="text-sm text-slate-400">Loading…</p> : (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Paid</div><div className="text-xl font-black text-emerald-700">{rupees(paid)}</div></div>
            <div className={due > 0 ? 'rounded-xl bg-red-50 p-3' : 'rounded-xl bg-slate-50 p-3'}><div className="text-xs text-slate-500">Due</div><div className={due > 0 ? 'text-xl font-black text-red-700' : 'text-xl font-black text-slate-700'}>{rupees(due)}</div></div>
          </div>
        )}
        <button type="button" className="btn-primary btn-sm" onClick={onBill}><Receipt className="w-4 h-4" /> {live.some(b => b.status === 'open' || b.status === 'partial') ? 'Open running bill' : 'New bill'}</button>
      </section>
    </div>
  );
}
