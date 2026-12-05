import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Receipt, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';

interface FeeRow {
  id: string;
  patient: string;
  patientId?: string;
  mrn?: string;
  age?: number | null;
  gender?: string;
  billId?: string | null;
  billNo?: string | null;
  doctor?: string;
  date: string;
  time?: string;
  total: number;     // consultation fee
  paid: number;
  mode?: string;
  clinic?: string;
  status: 'paid' | 'pending' | 'partial' | 'free';
}

const PERIODS: [number, string][] = [[1, 'Today'], [7, '7 days'], [30, '30 days']];
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const STATUS_STYLE: Record<FeeRow['status'], string> = {
  paid: 'bg-emerald-50 text-emerald-700', partial: 'bg-amber-50 text-amber-800', pending: 'bg-red-50 text-red-700', free: 'bg-slate-100 text-slate-600',
};

/** Registration-fee collections: consultation fees of the clinic and what was collected — from registrations and bookings. */
export function RegistrationFees({ onOpenPatient, refresh = 0 }: { onOpenPatient?: (patientId: string, billId?: string) => void; refresh?: number }) {
  const [days, setDays] = useState(1);
  const [bills, setBills] = useState<FeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [clinicFilter, setClinicFilter] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    api.get<{ bills: FeeRow[] }>(`/org/bills?days=${days}`)
      .then(d => { if (alive) { setBills(d.bills ?? []); setError(''); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load collections'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [days, reload, refresh]);

  // "Today" means today's date only, not the last 24 hours.
  const today = new Date().toISOString().slice(0, 10);
  const clinicNames = useMemo(() => [...new Set(bills.map(b => b.clinic).filter((c): c is string => !!c))], [bills]);
  const shown = useMemo(() => (days === 1 ? bills.filter(b => b.date === today) : bills)
    .filter(b => !clinicFilter || b.clinic === clinicFilter)
    .filter(b => { const t = q.trim().toLowerCase(); return !t || (b.mrn ?? '').toLowerCase().includes(t) || b.patient.toLowerCase().includes(t) || (b.billNo ?? '').toLowerCase().includes(t); }),
  [bills, days, today, clinicFilter, q]);

  const sum = useMemo(() => {
    const billed = shown.reduce((s, b) => s + b.total, 0);
    const collected = shown.reduce((s, b) => s + b.paid, 0);
    const byMode = new Map<string, number>();
    const byDoctor = new Map<string, { visits: number; collected: number }>();
    const byClinic = new Map<string, { visits: number; collected: number }>();
    for (const b of shown) {
      const c = byClinic.get(b.clinic || '—') ?? { visits: 0, collected: 0 };
      c.visits++; c.collected += b.paid;
      byClinic.set(b.clinic || '—', c);
      if (b.paid) byMode.set(b.mode || 'Not recorded', (byMode.get(b.mode || 'Not recorded') ?? 0) + b.paid);
      const d = byDoctor.get(b.doctor || '—') ?? { visits: 0, collected: 0 };
      d.visits++; d.collected += b.paid;
      byDoctor.set(b.doctor || '—', d);
    }
    return {
      billed, collected, due: Math.max(0, billed - collected),
      byMode: [...byMode.entries()].sort((a, b) => b[1] - a[1]),
      byDoctor: [...byDoctor.entries()].sort((a, b) => b[1].collected - a[1].collected),
      byClinic: [...byClinic.entries()].sort((a, b) => b[1].collected - a[1].collected),
    };
  }, [shown]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500 flex items-center gap-1.5"><Receipt className="w-4 h-4 text-teal-500" /> Consultation fees recorded at registration and booking</p>
        <div className="flex flex-wrap items-center gap-2">
          <input className="input !py-1.5 !w-56 text-sm" placeholder="MRN or patient name" value={q} onChange={e => setQ(e.target.value)} aria-label="Search by MRN or name" />
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Period">
            {PERIODS.map(([d, l]) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => { setLoading(true); setDays(d); }}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold', days === d ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500')}>{l}</button>
            ))}
          </div>
          {clinicNames.length > 1 && (
            <select className="input !py-1.5 !text-xs" value={clinicFilter} onChange={e => setClinicFilter(e.target.value)} aria-label="Clinic">
              <option value="">All clinics</option>
              {clinicNames.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          <button type="button" onClick={() => { setLoading(true); setReload(n => n + 1); }} className="btn-secondary btn-sm" aria-label="Refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {error && (
        <div className="card px-5 py-4 border-red-200 bg-red-50 flex items-center gap-2 text-sm text-red-700"><AlertCircle className="w-4 h-4" /> {error}</div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { l: 'Consultations', v: String(shown.length) },
          { l: 'Fees billed', v: rupees(sum.billed) },
          { l: 'Collected', v: rupees(sum.collected) },
          { l: 'Still due', v: rupees(sum.due) },
        ].map(x => (
          <div key={x.l} className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{x.l}</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{x.v}</div>
          </div>
        ))}
      </div>

      {shown.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card p-4">
            <h2 className="text-sm font-bold text-slate-800 mb-2">By payment mode</h2>
            {sum.byMode.length ? sum.byMode.map(([m, v]) => (
              <div key={m} className="flex justify-between text-sm py-1 border-b border-slate-100 last:border-0"><span className="capitalize text-slate-700">{m}</span><span className="font-semibold tabular-nums">{rupees(v)}</span></div>
            )) : <p className="text-sm text-slate-500">No payments recorded.</p>}
          </div>
          {clinicNames.length > 1 && !clinicFilter && (
            <div className="card p-4 lg:col-span-2">
              <h2 className="text-sm font-bold text-slate-800 mb-2">By clinic</h2>
              {sum.byClinic.map(([c, v]) => (
                <div key={c} className="flex justify-between text-sm py-1 border-b border-slate-100 last:border-0"><span className="text-slate-700">{c} <span className="text-slate-400">· {v.visits}</span></span><span className="font-semibold tabular-nums">{rupees(v.collected)}</span></div>
              ))}
            </div>
          )}
          <div className="card p-4">
            <h2 className="text-sm font-bold text-slate-800 mb-2">By doctor</h2>
            {sum.byDoctor.map(([d, v]) => (
              <div key={d} className="flex justify-between text-sm py-1 border-b border-slate-100 last:border-0"><span className="text-slate-700">{d} <span className="text-slate-400">· {v.visits}</span></span><span className="font-semibold tabular-nums">{rupees(v.collected)}</span></div>
            ))}
          </div>
        </div>
      )}

      <div className="table-wrapper">
        <table className="data-table">
          <thead><tr><th>Date</th><th>MRN</th><th>Patient</th><th>Doctor{clinicNames.length > 1 ? ' · Clinic' : ''}</th><th className="text-right">Fee</th><th className="text-right">Paid</th><th>Mode</th><th>Status</th><th /></tr></thead>
          <tbody>
            {shown.map(b => (
              <tr key={b.id}>
                <td className="whitespace-nowrap text-xs text-slate-600">{formatDate(b.date)}{b.time ? ` · ${b.time}` : ''}</td>
                <td className="whitespace-nowrap font-mono text-xs font-semibold text-slate-700">{b.mrn || <span className="font-sans font-normal text-slate-400">Not registered</span>}</td>
                <td className="font-semibold text-slate-900">
                  {b.patientId ? <Link to={`/app/patients/${b.patientId}`} className="hover:text-teal-700">{b.patient}</Link> : b.patient}
                  {b.age ? <span className="block text-[11px] font-normal text-slate-500">{b.age}y{b.gender ? ` · ${b.gender}` : ''}</span> : null}
                </td>
                <td className="text-sm text-slate-600">{b.doctor ?? '—'}{clinicNames.length > 1 && b.clinic ? <span className="block text-[11px] text-slate-400">{b.clinic}</span> : null}</td>
                <td className="text-right tabular-nums">{rupees(b.total)}</td>
                <td className="text-right tabular-nums">{rupees(b.paid)}</td>
                <td className="capitalize text-sm text-slate-600">{b.mode || '—'}</td>
                <td>
                  <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full capitalize', STATUS_STYLE[b.status])}>{b.status === 'free' ? 'No fee' : b.status}</span>
                  {b.billNo && <span className="block text-[11px] text-slate-500 mt-0.5">On bill {b.billNo}</span>}
                </td>
                <td className="text-right whitespace-nowrap">
                  {b.patientId && onOpenPatient && (
                    <button type="button" className={b.status === 'pending' || b.status === 'partial' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                      onClick={() => onOpenPatient(b.patientId!, b.billId ?? undefined)}>
                      {b.billId ? 'Open bill' : b.status === 'pending' || b.status === 'partial' ? 'Collect' : 'Bill'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
        {!loading && !error && shown.length === 0 && <div className="text-center py-12 text-slate-400 text-sm">No consultations in this period.</div>}
      </div>
    </div>
  );
}
