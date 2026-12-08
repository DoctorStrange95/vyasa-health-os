import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BellRing, ChevronLeft, ChevronRight, Download, Loader2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { crmApi, ROLE_LABEL, STAGE, type CrmFilters, type CrmList, type CrmPerson, type RoleGroup, type Stage } from '@/lib/crm';
import { PersonPanel, PersonRow } from '@/components/crm/PersonPanel';
import { NotifySheet } from '@/components/crm/NotifySheet';

const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const dateLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Super admin CRM — everyone on Vyasa in one place: segments that need
 * attention, each person's activity, and the team's notes, tags and follow-ups.
 */
export default function PeopleView() {
  // Opened from the Overview or the search bar: ?segment=…&role=…&q=…
  const [params] = useSearchParams();
  const [f, setF] = useState<CrmFilters>(() => ({
    segment: params.get('segment') || 'all', role: (params.get('role') as RoleGroup | null) ?? '', stage: (params.get('stage') as Stage | null) ?? '', sort: 'newest', page: 0,
  }));
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const [data, setData] = useState<CrmList | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [notifyFor, setNotifyFor] = useState<CrmPerson | null>(null);
  const [due, setDue] = useState<Awaited<ReturnType<typeof crmApi.followups>>>([]);
  const [exporting, setExporting] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      crmApi.people({ ...f, q: q.trim() })
        .then(r => { if (alive) { setData(r); setError(''); } })
        .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load people'); });
    }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [f, q, reload]);
  useEffect(() => {
    let alive = true;
    crmApi.followups().then(r => { if (alive) setDue(r.filter(x => x.due <= todayIst())); }).catch(() => {});
    return () => { alive = false; };
  }, [reload]);

  const set = (patch: Partial<CrmFilters>) => setF(x => ({ ...x, ...patch, page: patch.page ?? 0 }));
  const seg = data?.segments.find(s => s.key === f.segment);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  async function exportCsv() {
    setExporting(true);
    try { await crmApi.exportCsv({ ...f, q: q.trim() }); } catch (e) { setError(e instanceof Error ? e.message : 'Could not export'); }
    finally { setExporting(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">People</h1>
          <p className="text-sm text-slate-500">Everyone on Vyasa — who needs attention, what they’ve done, and your notes.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => { void exportCsv(); }} disabled={exporting || !data?.total}>
          {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Export to Excel
        </button>
      </div>

      {due.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <div className="text-sm font-bold text-amber-900 flex items-center gap-1.5 mb-1.5"><BellRing className="w-4 h-4" /> {due.length} follow-up{due.length === 1 ? '' : 's'} due</div>
          <div className="flex flex-wrap gap-2">
            {due.slice(0, 8).map(d => (
              <button key={d.id} type="button" onClick={() => setOpenId(d.userId)}
                className="text-left rounded-xl bg-white border border-amber-200 px-3 py-1.5 text-xs hover:border-amber-400">
                <b className="text-slate-900">{d.name}</b> <span className="text-slate-500">· {d.due < todayIst() ? `overdue since ${dateLabel(d.due)}` : 'today'}</span>
                {d.note && <div className="text-slate-600 truncate max-w-[220px]">{d.note}</div>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-[250px_1fr] gap-4 items-start">
        {/* Segments + tags */}
        <aside className="card p-2 lg:sticky lg:top-20 space-y-3">
          <div>
            <div className="px-2 pt-1 pb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Segments</div>
            {(data?.segments ?? []).map(s => (
              <button key={s.key} type="button" title={s.hint} onClick={() => set({ segment: s.key })}
                className={cn('w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm text-left',
                  f.segment === s.key ? 'bg-teal-600 text-white font-semibold' : 'text-slate-700 hover:bg-slate-50')}>
                <span className="truncate">{s.label}</span>
                <span className={cn('text-xs tabular-nums', f.segment === s.key ? 'text-teal-100' : s.key === 'followups' && s.count ? 'text-amber-600 font-bold' : 'text-slate-400')}>{s.count}</span>
              </button>
            ))}
          </div>
          {(data?.tags.length ?? 0) > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Tags</div>
              <div className="flex flex-wrap gap-1 px-1.5 pb-1">
                {data!.tags.map(t => (
                  <button key={t.tag} type="button" onClick={() => set({ tag: f.tag === t.tag ? '' : t.tag })}
                    className={cn('rounded-full px-2 py-0.5 text-xs font-semibold border', f.tag === t.tag ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-200 text-slate-600')}>
                    #{t.tag} <span className="opacity-70">{t.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        <section className="space-y-3 min-w-0">
          <div className="card p-3 space-y-2">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input className="input !pl-9 !py-1.5" placeholder="Search name, phone, email, city, clinic or shop…" value={q} onChange={e => { setQ(e.target.value); set({}); }} aria-label="Search people" />
              </div>
              <input className="input !w-36 !py-1.5" placeholder="City" value={f.city ?? ''} onChange={e => set({ city: e.target.value })} aria-label="City" />
              <select className="input !w-auto !py-1.5" value={f.stage ?? ''} onChange={e => set({ stage: e.target.value as Stage | '' })} aria-label="Stage">
                <option value="">Any stage</option>
                {(Object.keys(STAGE) as Stage[]).map(s => <option key={s} value={s}>{STAGE[s][0]}</option>)}
              </select>
              <select className="input !w-auto !py-1.5" value={f.sort} onChange={e => set({ sort: e.target.value })} aria-label="Sort">
                <option value="newest">Newest first</option>
                <option value="last_active">Last active</option>
                <option value="activity">Most active</option>
                <option value="name">Name</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => set({ role: '' })}
                className={cn('rounded-full px-3 py-1 text-xs font-semibold border', !f.role ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-200 text-slate-600')}>All</button>
              {(data?.roles ?? []).map(r => (
                <button key={r.key} type="button" onClick={() => set({ role: r.key })}
                  className={cn('rounded-full px-3 py-1 text-xs font-semibold border', f.role === r.key ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-200 text-slate-600')}>
                  {ROLE_LABEL[r.key]} <span className="opacity-70">{r.count}</span>
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}
          {!data && !error && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
          {data && (
            <div className="card overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 text-sm text-slate-600 flex flex-wrap justify-between gap-2">
                <span><b className="text-slate-900">{data.total.toLocaleString('en-IN')}</b> {data.total === 1 ? 'person' : 'people'}{seg && seg.key !== 'all' ? <> · {seg.label}</> : null}</span>
                {seg?.hint && <span className="text-xs text-slate-500">{seg.hint}</span>}
              </div>
              {data.people.length === 0 && <p className="text-sm text-slate-500 text-center py-10">Nobody matches.</p>}
              <div className="divide-y divide-slate-100">
                {data.people.map(p => <PersonRow key={p.id} p={p} onOpen={() => setOpenId(p.id)} onNotify={() => setNotifyFor(p)} />)}
              </div>
              {pages > 1 && (
                <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-sm">
                  <button type="button" className="btn-secondary btn-sm" disabled={(f.page ?? 0) === 0} onClick={() => set({ page: (f.page ?? 0) - 1 })}><ChevronLeft className="w-4 h-4" /> Previous</button>
                  <span className="text-slate-500">Page {(f.page ?? 0) + 1} of {pages}</span>
                  <button type="button" className="btn-secondary btn-sm" disabled={(f.page ?? 0) + 1 >= pages} onClick={() => set({ page: (f.page ?? 0) + 1 })}>Next <ChevronRight className="w-4 h-4" /></button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {openId != null && <PersonPanel id={openId} onClose={() => setOpenId(null)} onChanged={() => setReload(n => n + 1)} />}
      {notifyFor && <NotifySheet person={notifyFor} onClose={() => setNotifyFor(null)} />}
    </div>
  );
}
