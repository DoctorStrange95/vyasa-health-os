import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, FilePlus2, Loader2, Receipt, RefreshCw, Search } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore } from '@/store/usePadStore';
import { billingApi, rupees, type Bill, type ClinicTariff } from '@/lib/billing';
import { BillEditor } from '@/components/billing/BillEditor';
import { PriceList } from '@/components/billing/PriceList';
import { RegistrationFees } from '@/components/billing/RegistrationFees';
import { cn } from '@/lib/utils';
import type { Patient } from '@/types';
import { showMrn } from '@/lib/mrn';
import { useBedLabel } from '@/lib/useClinicLocations';
import { healthIdMatches } from '@/components/patient/HealthIdConnect';
import { ScanCardButton } from '@/components/patient/ScanHealthCard';

type Tab = 'bills' | 'prices' | 'fees';
const TABS: [Tab, string][] = [['bills', 'Patient bills'], ['prices', 'Price list'], ['fees', 'Registration fees']];
const PERIODS: [number, string][] = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [365, '1 year']];
const STATUS_STYLE: Record<Bill['status'], string> = {
  open: 'bg-red-50 text-red-700', partial: 'bg-amber-50 text-amber-800', paid: 'bg-emerald-50 text-emerald-700', cancelled: 'bg-slate-100 text-slate-500',
};
const STATUS_LABEL: Record<Bill['status'], string> = { open: 'Due', partial: 'Partly paid', paid: 'Paid', cancelled: 'Cancelled' };

/** Hospital billing: each patient's bill (found by MRN), the clinic price list, and registration-fee collections. */
export default function BillingPage() {
  const bedOf = useBedLabel();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'bills';
  const user = useAuthStore(s => s.user);
  const org = usePadStore(s => s.org);
  const patients = useAppStore(s => s.patients);
  const showToast = useAppStore(s => s.showToast);
  // The owner / manager, and the cashier and reception desk, keep the price list.
  const canEditPrices = ['clinic_manager', 'admin', 'billing', 'receptionist'].includes(user?.role ?? '') || (!!org && org.owner_id === user?.id) || (!org && (user?.role === 'doctor' || user?.role === 'clinic_admin'));

  const [days, setDays] = useState(30);
  const [status, setStatus] = useState<'due' | 'paid' | 'all'>('all');
  const [q, setQ] = useState('');
  const [bills, setBills] = useState<Bill[]>([]);
  const [tariffs, setTariffs] = useState<ClinicTariff[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState<{ patient: Patient; bill?: Bill } | null>(null);

  useEffect(() => {
    let alive = true;
    billingApi.list({ days, q: q.trim().length >= 2 ? q.trim() : '' })
      .then(b => { if (alive) { setBills(b); setError(''); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load bills'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [days, q, reload]);

  useEffect(() => {
    let alive = true;
    billingApi.tariffs().then(t => { if (alive) setTariffs(t); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Opened from a patient's page: /app/billing?patient=<id>
  const linked = params.get('patient');
  useEffect(() => {
    if (!linked) return;
    const p = patients.find(x => x.id === linked);
    if (!p) return;
    const next = new URLSearchParams(params); next.delete('patient'); setParams(next, { replace: true });
    billingApi.list({ patientId: p.id, days: 730 })
      .then(b => b.find(x => x.status === 'open' || x.status === 'partial'))
      .catch(() => undefined)
      .then(bill => setOpen({ patient: p, bill }));
  }, [linked, patients, params, setParams]);

  const ql = q.trim().toLowerCase();
  const matches = useMemo(() => ql.length < 2 ? [] : patients.filter(p =>
    p.mrn?.toLowerCase().includes(ql) || healthIdMatches(p.healthId, ql) || p.name.toLowerCase().includes(ql) || p.phone?.replace(/\D/g, '').includes(ql.replace(/\D/g, '') || '~'),
  ).slice(0, 8), [patients, ql]);

  const shown = bills.filter(b => status === 'all' ? true : status === 'due' ? (b.status === 'open' || b.status === 'partial') : b.status === 'paid');
  const live = useMemo(() => bills.filter(b => b.status !== 'cancelled'), [bills]);
  const sum = { billed: live.reduce((s, b) => s + b.total, 0), collected: live.reduce((s, b) => s + b.paid, 0), due: live.reduce((s, b) => s + b.balance, 0), dueCount: live.filter(b => b.balance > 0).length };
  // The list is by patient: each patient once, their bills underneath (newest first).
  const byPatient = useMemo(() => {
    const m = new Map<string, Bill[]>();
    for (const b of shown) m.set(b.patientId, [...(m.get(b.patientId) ?? []), b]);
    return [...m.values()].map(list => {
      const sorted = [...list].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
      const counted = sorted.filter(b => b.status !== 'cancelled');
      return { id: sorted[0].patientId, name: sorted[0].patientName, mrn: sorted[0].mrn, bills: sorted,
        total: counted.reduce((t, b) => t + b.total, 0), paid: counted.reduce((t, b) => t + b.paid, 0), balance: counted.reduce((t, b) => t + b.balance, 0),
        running: sorted.find(b => b.status === 'open' || b.status === 'partial') };
    });
  }, [shown]);
  const dueByPatient = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of live) if (b.balance > 0) m.set(b.patientId, (m.get(b.patientId) ?? 0) + b.balance);
    return m;
  }, [live]);

  function openBill(b: Bill) {
    const p = patients.find(x => x.id === b.patientId)
      ?? ({ id: b.patientId, name: b.patientName, mrn: b.mrn, age: 0, gender: '', clinicId: b.clinicId } as unknown as Patient);
    setOpen({ patient: p, bill: b });
  }
  // Open a patient's bill: the one asked for, else their running bill, else a new one.
  async function openPatient(patientId: string, billId?: string) {
    const theirs = await billingApi.list({ patientId, days: 730 }).catch(() => [] as Bill[]);
    const bill = theirs.find(x => x.id === billId) ?? theirs.find(x => x.status === 'open' || x.status === 'partial');
    const p = patients.find(x => x.id === patientId);
    if (p) setOpen({ patient: p, bill });
    else if (bill) openBill(bill);
    else showToast('This patient is not on this device yet — press refresh at the top and try again', 'error');
  }
  const [changes, setChanges] = useState(0);
  const onChanged = (b: Bill) => { setChanges(n => n + 1); setBills(xs => xs.some(x => x.id === b.id) ? xs.map(x => x.id === b.id ? b : x) : [b, ...xs]); };
  const setTab = (t: Tab) => { const n = new URLSearchParams(params); n.set('tab', t); setParams(n, { replace: true }); };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Receipt className="w-6 h-6 text-teal-500" /> Billing</h1>
          <p className="page-subtitle">Bill each patient for consultation, bed, tests, medicines and procedures — record full or part payments</p>
        </div>
      </div>

      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit" role="tablist">
        {TABS.map(([t, l]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn('px-4 py-2 rounded-lg text-sm font-semibold', tab === t ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>{l}</button>
        ))}
      </div>

      {tab === 'prices' && <PriceList tariffs={tariffs} canEdit={canEditPrices} onSaved={t => setTariffs(xs => xs.map(x => x.clinicId === t.clinicId ? t : x))} />}
      {tab === 'fees' && <RegistrationFees refresh={changes} onOpenPatient={(pid, bid) => { void openPatient(pid, bid); }} />}

      {tab === 'bills' && <>
        <div className="card p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !pl-9 !pr-11" placeholder="Search by MRN, Vyasa ID, patient name, phone or bill no." value={q} autoFocus
              onChange={e => { setLoading(true); setQ(e.target.value); }} aria-label="Search patient or bill" />
            <ScanCardButton label="" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-teal-600 hover:bg-teal-50"
              onHealthId={id => { setLoading(true); setQ(id); }} onError={m => showToast(m, 'error')} />
          </div>
          {matches.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {matches.map(p => (
                <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{p.name} <span className="text-xs font-normal text-slate-500">{showMrn(p.mrn)}{p.healthId ? ` · Vyasa ID ${p.healthId}` : ''} · {p.age}y {p.gender}{p.phone ? ` · ${p.phone}` : ''}</span></div>
                    <div className="text-xs text-slate-500">{p.status}{p.bed ? ` · ${bedOf({ bed: p.bed, clinicId: p.clinicId })}` : ''}{dueByPatient.get(p.id) ? <span className="text-red-600 font-semibold"> · {rupees(dueByPatient.get(p.id)!)} due</span> : null}</div>
                  </div>
                  <button type="button" className="btn-primary btn-sm flex-none" onClick={() => {
                    const existing = bills.find(b => b.patientId === p.id && (b.status === 'open' || b.status === 'partial'));
                    setOpen({ patient: p, bill: existing });
                  }}><FilePlus2 className="w-4 h-4" /> {bills.some(b => b.patientId === p.id && (b.status === 'open' || b.status === 'partial')) ? 'Open bill' : 'New bill'}</button>
                </div>
              ))}
            </div>
          )}
          {ql.length >= 2 && matches.length === 0 && <p className="text-xs text-slate-500">No patient matches — showing bills that match.</p>}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { l: 'Billed', v: rupees(sum.billed) },
            { l: 'Collected', v: rupees(sum.collected) },
            { l: 'Balance due', v: rupees(sum.due), red: sum.due > 0 },
            { l: 'Patients with dues', v: String(new Set(live.filter(b => b.balance > 0).map(b => b.patientId)).size) },
          ].map(x => (
            <div key={x.l} className="card p-4">
              <div className="text-xs font-semibold text-slate-500">{x.l}</div>
              <div className={cn('text-2xl font-black tabular-nums', x.red ? 'text-red-700' : 'text-slate-900')}>{x.v}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Status">
            {([['all', 'All'], ['due', 'Due'], ['paid', 'Paid']] as const).map(([s, l]) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold', status === s ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500')}>{l}</button>
            ))}
          </div>
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Period">
            {PERIODS.map(([d, l]) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => { setLoading(true); setDays(d); }}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold', days === d ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500')}>{l}</button>
            ))}
          </div>
          <button type="button" onClick={() => { setLoading(true); setReload(n => n + 1); }} className="btn-secondary btn-sm ml-auto" aria-label="Refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>

        {error && <div className="card px-5 py-4 border-red-200 bg-red-50 flex items-center gap-2 text-sm text-red-700"><AlertCircle className="w-4 h-4" /> {error}</div>}

        <div className="table-wrapper">
          <table className="data-table">
            <thead><tr><th>Patient / bill</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th></tr></thead>
            {byPatient.map(g => (
              <tbody key={g.id} className="border-t-2 border-slate-200">
                <tr className="bg-slate-50/70">
                  <td>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">{g.name}</div>
                        <div className="text-[11px] text-slate-500">{showMrn(g.mrn)} · {g.bills.length} bill{g.bills.length === 1 ? '' : 's'}</div>
                      </div>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => { void openPatient(g.id, g.running?.id); }}>
                        <FilePlus2 className="w-3.5 h-3.5" /> {g.running ? 'Open running bill' : 'New bill'}
                      </button>
                    </div>
                  </td>
                  <td className="text-right tabular-nums font-semibold">{rupees(g.total)}</td>
                  <td className="text-right tabular-nums font-semibold text-emerald-700">{rupees(g.paid)}</td>
                  <td className={cn('text-right tabular-nums font-bold', g.balance > 0 ? 'text-red-700' : 'text-slate-500')}>{rupees(g.balance)}</td>
                  <td>{g.balance > 0 ? <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700">Due</span> : <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Settled</span>}</td>
                </tr>
                {g.bills.map(b => (
                  <tr key={b.id} className="cursor-pointer hover:bg-slate-50" onClick={() => openBill(b)}>
                    <td className="!pl-8 whitespace-nowrap"><span className="font-semibold text-slate-800">{b.billNo}</span> <span className="text-[11px] text-slate-500">{new Date(b.createdAt).toLocaleDateString('en-IN')}{b.clinicName ? ` · ${b.clinicName}` : ''} · {b.items.length} item{b.items.length === 1 ? '' : 's'}</span></td>
                    <td className="text-right tabular-nums">{rupees(b.total)}</td>
                    <td className="text-right tabular-nums text-emerald-700">{rupees(b.paid)}</td>
                    <td className={cn('text-right tabular-nums', b.balance > 0 ? 'text-red-700 font-semibold' : 'text-slate-500')}>{rupees(b.balance)}</td>
                    <td><span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full', STATUS_STYLE[b.status])}>{STATUS_LABEL[b.status]}</span></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {loading && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
          {!loading && !error && shown.length === 0 && <div className="text-center py-12 text-slate-400 text-sm">No bills in this period. Search a patient by MRN above to start one.</div>}
        </div>
      </>}

      {open && <BillEditor key={open.bill?.id ?? open.patient.id} patient={open.patient} bill={open.bill} tariffs={tariffs} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </div>
  );
}
