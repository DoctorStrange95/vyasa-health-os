import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, FlaskConical, Search, Store } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { cn, formatDateTime } from '@/lib/utils';
import { showMrn } from '@/lib/mrn';
import type { LabOrder, LabStatus } from '@/types';
import { ClinicShopOrders } from '@/components/partners/ClinicShopOrders';

const STATUS: Record<LabStatus, [string, string]> = {
  ordered: ['To collect', 'bg-amber-100 text-amber-800'],
  collected: ['Collected', 'bg-sky-100 text-sky-800'],
  processing: ['Processing', 'bg-violet-100 text-violet-800'],
  resulted: ['Result ready', 'bg-emerald-100 text-emerald-800'],
  critical: ['Critical', 'bg-red-100 text-red-700'],
};

/**
 * The clinic lab technician's view of the tests the doctors ordered: one row
 * per patient with their tests — find a patient by name, MRN, phone or test.
 */
export default function LabTestsPage() {
  const { patients, labOrders } = useAppStore();
  const [q, setQ] = useState('');
  const [when, setWhen] = useState<'today' | 'week' | 'all'>('today');
  const [show, setShow] = useState<'pending' | 'all'>('pending');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // "Now" for the day / week filter, taken once when the page opens (not on every render).
  const [now] = useState(() => Date.now());

  const rows = useMemo(() => {
    const since = when === 'all' ? 0 : now - (when === 'today' ? 1 : 7) * 86_400_000;
    const t = q.trim().toLowerCase();
    return patients.map(p => {
      const tests = ((labOrders[p.id] || []) as LabOrder[])
        .filter(l => (show === 'all' || l.status === 'ordered' || l.status === 'collected' || l.status === 'processing')
          && (!since || new Date(l.orderedAt).getTime() >= since))
        .sort((a, b) => new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime());
      return { p, tests, latest: tests[0]?.orderedAt ?? '' };
    })
      .filter(r => r.tests.length > 0)
      .filter(r => !t || [r.p.name, r.p.mrn, r.p.phone, ...r.tests.map(x => x.testName)].some(x => String(x ?? '').toLowerCase().includes(t)))
      .sort((a, b) => {
        // Urgent first, then the newest.
        const u = (r: typeof a) => (r.tests.some(x => x.urgency === 'stat' || x.urgency === 'urgent') ? 0 : 1);
        return u(a) - u(b) || b.latest.localeCompare(a.latest);
      });
  }, [patients, labOrders, q, when, show, now]);
  const total = rows.reduce((n, r) => n + r.tests.length, 0);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><FlaskConical className="w-6 h-6 text-teal-600" /> Tests to do</h1>
          <p className="page-subtitle">{rows.length} patient{rows.length === 1 ? '' : 's'} · {total} test{total === 1 ? '' : 's'}</p>
        </div>
        <Link to="/app/clinic-partners" className="btn-secondary"><Store className="w-4 h-4" /> Clinic lab workspace</Link>
      </div>

      {/* Orders from patients and doctors waiting at the clinic's lab — one tap to open and reply. */}
      <ClinicShopOrders kind="lab" />

      <div className="rounded-2xl bg-white border border-slate-200 p-3 flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9 !py-2 text-sm" placeholder="Patient name, MRN, phone or test" value={q} onChange={e => setQ(e.target.value)} />
        </label>
        <div className="flex rounded-xl bg-slate-100 p-1">
          {([['pending', 'To do'], ['all', 'Incl. results']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setShow(k)} className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold', show === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>{l}</button>
          ))}
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1">
          {([['today', 'Today'], ['week', '7 days'], ['all', 'All']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setWhen(k)} className={cn('rounded-lg px-3 py-1.5 text-xs font-semibold', when === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>{l}</button>
          ))}
        </div>
      </div>

      {!rows.length && (
        <div className="rounded-2xl bg-white border border-slate-200 text-center py-12 text-slate-400">
          <FlaskConical className="w-10 h-10 mx-auto mb-2 text-slate-200" />
          {q ? 'No patient matches.' : when === 'today' ? 'No tests ordered today yet — try 7 days or All.' : 'No tests to do.'}
        </div>
      )}

      <div className="space-y-2">
        {rows.map(({ p, tests, latest }) => {
          const isOpen = open[p.id] ?? rows.length <= 5;
          const urgent = tests.some(x => x.urgency === 'stat' || x.urgency === 'urgent');
          return (
            <div key={p.id} className={cn('rounded-2xl bg-white border', urgent ? 'border-red-200' : 'border-slate-200')}>
              <button type="button" onClick={() => setOpen(o => ({ ...o, [p.id]: !isOpen }))} className="w-full flex items-center gap-3 p-3 text-left">
                {isOpen ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900">{p.name}
                    <span className="text-xs font-normal text-slate-500"> · {[p.age ? `${p.age}y` : '', p.gender].filter(Boolean).join(' ')}{p.mrn ? ` · ${showMrn(p.mrn)}` : ''}</span>
                    {urgent && <span className="ml-2 text-[11px] font-bold text-red-700 bg-red-50 rounded-full px-2 py-0.5">Urgent</span>}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{tests.length} test{tests.length === 1 ? '' : 's'}{tests[0]?.orderedBy ? ` · ${tests[0].orderedBy}` : ''}{latest ? ` · ${formatDateTime(latest)}` : ''}</div>
                </div>
                {!isOpen && <span className="hidden sm:block text-xs text-slate-500 truncate max-w-[40%]">{tests.map(x => x.testName).join(', ')}</span>}
              </button>
              {isOpen && (
                <ul className="border-t border-slate-100 px-4 py-2 space-y-1.5 text-sm">
                  {tests.map(x => {
                    const [label, tone] = STATUS[x.status] ?? STATUS.ordered;
                    return (
                      <li key={x.id} className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-800">{x.testName}</span>
                        {x.panel && <span className="text-xs text-slate-500">({x.panel})</span>}
                        {(x.urgency === 'stat' || x.urgency === 'urgent') && <span className="text-[11px] font-bold text-red-700 uppercase">{x.urgency}</span>}
                        <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{label}</span>
                        {x.result && <span className="text-xs text-slate-600">{x.result}{x.unit ? ` ${x.unit}` : ''}</span>}
                      </li>
                    );
                  })}
                  <li className="pt-1">
                    <Link to={`/app/patients/${p.id}?tab=labs`} className="btn-secondary btn-sm">Enter results / upload report</Link>
                  </li>
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
