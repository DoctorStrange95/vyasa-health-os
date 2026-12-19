import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FileText, FlaskConical, Loader2, Pencil, Printer, RefreshCw, Search, Send, Store, TestTube } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { cn, formatDateTime } from '@/lib/utils';
import { showMrn } from '@/lib/mrn';
import { ClinicShopOrders } from '@/components/partners/ClinicShopOrders';
import { ResultEntry } from '@/components/lab/ResultEntry';
import { LabReportSettings } from '@/components/lab/LabReportSettings';
import { healthIdMatches } from '@/components/patient/HealthIdConnect';
import { ScanCardButton } from '@/components/patient/ScanHealthCard';
import {
  benchApi, formatChanged, formatKey, printReportFrom, rowsFor, withFlags,
  type Bench, type BenchOrder, type LabRow,
} from '@/lib/labBench';

type Tab = 'ordered' | 'collect' | 'process' | 'done';
interface Draft { rows: LabRow[]; notes: string; remember: boolean; dirty: boolean }

const urgent = (o: BenchOrder) => o.urgency === 'stat' || o.urgency === 'urgent';
const hasValues = (rows: LabRow[]) => rows.some(r => r.value.trim());
/** Written in a consultation and not sent to the lab: the patient may or may not come. */
const waiting = (o: BenchOrder) => o.fromConsult && !o.sentAt;
const inTab = (o: BenchOrder, t: Tab) =>
  t === 'ordered' ? o.status === 'ordered' && !o.releasedAt && waiting(o)
  : t === 'collect' ? o.status === 'ordered' && !o.releasedAt && !waiting(o)
    : t === 'process' ? !o.releasedAt && (o.status === 'collected' || o.status === 'processing')
      : !!o.releasedAt;

/**
 * The lab's own workspace. Tests the doctors ordered arrive here; the lab
 * collects the sample, processes it, enters the values on its own result sheet
 * and approves them. Only approval puts the results into the patient's record.
 * Then the lab prints its report — on its letterhead or its own pad.
 * The lab sees who the patient is (name, age, sex, MRN, bed), nothing more.
 */
export default function LabTestsPage() {
  const showToast = useAppStore(s => s.showToast);
  const [bench, setBench] = useState<Bench | null>(null);
  const [orders, setOrders] = useState<BenchOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [pickedTab, setTab] = useState<Tab>('collect');
  const [tabChosen, setTabChosen] = useState(false);
  const [q, setQ] = useState('');
  const [days, setDays] = useState(7);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [skip, setSkip] = useState<Record<string, boolean>>({});
  const [critical, setCritical] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await benchApi.load(days);
      setBench(r.bench); setOrders(r.orders); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load the lab work list'); }
    finally { setLoading(false); }
  }, [days]);

  useEffect(() => {
    // Load now, then keep the list fresh while the page is open and visible.
    const first = setTimeout(() => { void load(); }, 0);
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 60_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const merge = (fresh: BenchOrder[]) => setOrders(list => list.map(o => fresh.find(f => f.id === o.id) ?? o));

  const counts = useMemo(() => ({
    ordered: orders.filter(o => inTab(o, 'ordered')).length,
    collect: orders.filter(o => inTab(o, 'collect')).length,
    process: orders.filter(o => inTab(o, 'process')).length,
    done: orders.filter(o => inTab(o, 'done')).length,
  }), [orders]);
  // Open on "Ordered" when nothing was sent to the lab yet (until a tab is picked).
  const tab: Tab = !tabChosen && pickedTab === 'collect' && counts.collect === 0 && counts.ordered > 0 ? 'ordered' : pickedTab;

  const groups = useMemo(() => {
    const t = q.trim().toLowerCase();
    const map = new Map<string, BenchOrder[]>();
    for (const o of orders) {
      if (!inTab(o, tab)) continue;
      if (t && ![o.patient.name, o.patient.mrn, o.testName, o.sampleId, o.reportNo].some(x => String(x ?? '').toLowerCase().includes(t)) && !healthIdMatches(o.patient.healthId, t)) continue;
      map.set(o.patientId, [...(map.get(o.patientId) ?? []), o]);
    }
    return [...map.values()].sort((a, b) =>
      (Number(b.some(urgent)) - Number(a.some(urgent)))
      || (tab === 'done' ? b[0].releasedAt.localeCompare(a[0].releasedAt) : a[0].orderedAt.localeCompare(b[0].orderedAt)));
  }, [orders, tab, q]);

  // ── Result sheets ──
  const formats = bench?.formats ?? {};
  const draftOf = (o: BenchOrder): Draft => drafts[o.id] ?? {
    rows: o.values.length ? o.values : rowsFor(o.testName, formats),
    notes: o.notes, remember: !formats[formatKey(o.testName)], dirty: false,
  };
  const setDraft = (o: BenchOrder, patch: Partial<Draft>) => setDrafts(d => ({ ...d, [o.id]: { ...draftOf(o), ...patch, dirty: true } }));
  const dropDrafts = (ids: string[]) => setDrafts(d => { const n = { ...d }; for (const id of ids) delete n[id]; return n; });

  async function saveDraft(o: BenchOrder): Promise<void> {
    const d = draftOf(o);
    const remember = d.remember && formatChanged(o.testName, d.rows, formats);
    const r = await benchApi.saveValues(o.id, d.rows, d.notes, remember);
    merge([r.order]);
    dropDrafts([o.id]);
    if (remember && bench) {
      const params = d.rows.filter(x => x.name.trim()).map(x => ({ name: x.name, unit: x.unit, ref: x.ref }));
      setBench({ ...bench, formats: { ...bench.formats, [formatKey(o.testName)]: { name: o.testName, params } } });
    }
  }

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    try { await fn(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Something went wrong', 'error'); }
    finally { setBusy(''); }
  }

  const collect = (list: BenchOrder[]) => run(`collect:${list[0].patientId}`, async () => {
    const ids = list.filter(o => !skip[o.id]).map(o => o.id);
    if (!ids.length) { showToast('Tick the tests whose sample you collected', 'error'); return; }
    const r = await benchApi.collect(ids);
    merge(r.orders);
    showToast(`Sample ${r.orders[0]?.sampleId ?? ''} collected — now under “Processing”`, 'success');
  });

  const startProcessing = (o: BenchOrder) => run(`proc:${o.id}`, async () => { merge((await benchApi.processing([o.id])).orders); });

  const save = (o: BenchOrder) => run(`save:${o.id}`, async () => {
    await saveDraft(o);
    showToast(`${o.testName}: saved in the lab (not sent yet)`, 'success');
  });

  /** Approve: unsaved sheets are saved first, then the results go to the patient's record. */
  const approve = (list: BenchOrder[]) => run(`approve:${list[0].patientId}`, async () => {
    const ready: string[] = [];
    for (const o of list) {
      if (!hasValues(draftOf(o).rows)) continue;
      if (drafts[o.id]?.dirty || !o.values.length) await saveDraft(o);
      ready.push(o.id);
    }
    if (!ready.length) { showToast('Enter the results first', 'error'); return; }
    const r = await benchApi.release(ready, ready.filter(id => critical[id]));
    merge(r.orders);
    setEditing(e => { const n = { ...e }; for (const id of ready) delete n[id]; return n; });
    showToast(`Approved — sent to the patient’s record (report ${r.orders[0]?.reportNo ?? ''})`, 'success');
  });

  const print = (o: BenchOrder, format: 'vyasa' | 'pad') => run(`print:${o.id}:${format}`, async () => {
    const e = await printReportFrom(() => benchApi.report({ lab: o.id }), format);
    if (e) showToast(e, 'error');
  });

  const formatsOrder = (bench?.settings.format ?? 'vyasa') === 'pad' ? (['pad', 'vyasa'] as const) : (['vyasa', 'pad'] as const);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><FlaskConical className="w-6 h-6 text-teal-600" /> Lab work list</h1>
          <p className="page-subtitle">{bench?.header.name ?? 'Your lab'} · results reach the patient’s record when you approve them</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => setSettingsOpen(true)} disabled={!bench}><FileText className="w-4 h-4" /> Report settings</button>
          <Link to="/app/clinic-partners" className="btn-secondary"><Store className="w-4 h-4" /> Clinic lab workspace</Link>
        </div>
      </div>

      {/* Orders from patients and doctors waiting at the clinic's lab — one tap to open and reply. */}
      <ClinicShopOrders kind="lab" />

      <div className="rounded-2xl bg-white border border-slate-200 p-2 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-slate-100 p-1">
          {([['ordered', 'Ordered'], ['collect', 'To collect'], ['process', 'Processing'], ['done', 'Approved']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setTab(k); setTabChosen(true); }}
              className={cn('rounded-lg px-3 py-1.5 text-sm font-semibold', tab === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>
              {l} <span className={cn('ml-1 text-xs rounded-full px-1.5', tab === k ? 'bg-teal-100 text-teal-800' : 'bg-slate-200 text-slate-600')}>{counts[k]}</span>
            </button>
          ))}
        </div>
        <label className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9 !pr-10 !py-2 text-sm" placeholder="Patient, MRN, Vyasa ID, test, sample or report no." value={q} onChange={e => setQ(e.target.value)} />
          <ScanCardButton label="" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-slate-400 hover:text-teal-600 hover:bg-teal-50"
            onHealthId={setQ} onError={m => showToast(m, 'error')} />
        </label>
        {tab === 'done' && (
          <select className="input !w-auto !py-2 text-sm" value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Approved in the last">
            <option value={1}>Today</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
          </select>
        )}
        <button type="button" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100" onClick={() => { setLoading(true); void load(); }} aria-label="Refresh">
          <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
        </button>
      </div>

      {err && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{err}</div>}
      {loading && !bench && <div className="py-12 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}

      {bench && !groups.length && (
        <div className="rounded-2xl bg-white border border-slate-200 text-center py-12 text-slate-400">
          <TestTube className="w-10 h-10 mx-auto mb-2 text-slate-200" />
          {q ? 'Nothing matches.' : tab === 'ordered' ? 'No tests waiting for patients.' : tab === 'collect' ? 'No samples to collect.' : tab === 'process' ? 'Nothing in processing.' : 'No approved reports in this period.'}
        </div>
      )}

      <div className="space-y-3">
        {groups.map(list => {
          const p = list[0].patient;
          const isUrgent = list.some(urgent);
          const admitted = p.status === 'IPD' || p.status === 'Critical';
          const pid = list[0].patientId;
          return (
            <div key={pid} className={cn('rounded-2xl bg-white border', isUrgent ? 'border-red-200' : 'border-slate-200')}>
              <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-bold text-slate-900">{p.name}</span>
                <span className="text-xs text-slate-500">{[p.age != null ? `${p.age}y` : '', p.gender].filter(Boolean).join(' ')}{p.mrn ? ` · ${showMrn(p.mrn)}` : ''}{p.healthId ? ` · Vyasa ID ${p.healthId}` : ''}</span>
                {admitted && (p.ward || p.bed) && <span className="text-xs text-slate-500">· {[p.ward, p.bed].filter(Boolean).join(' / ')}</span>}
                {isUrgent && <span className="text-[11px] font-bold text-red-700 bg-red-50 rounded-full px-2 py-0.5">Urgent</span>}
                <span className="ml-auto text-xs text-slate-400">{list[0].orderedBy ? `${list[0].orderedBy} · ` : ''}{formatDateTime(list[0].orderedAt)}</span>
              </div>

              {tab === 'ordered' && (
                <div className="px-4 py-3 space-y-2">
                  <p className="text-xs text-slate-500">Written in the consultation. When the patient comes to the lab, tick the tests and mark the sample collected.</p>
                  {list.map(o => (
                    <label key={o.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={!skip[o.id]} onChange={e => setSkip(s => ({ ...s, [o.id]: !e.target.checked }))} className="w-4 h-4 accent-teal-600" />
                      <span className="font-semibold text-slate-800">{o.testName}</span>
                    </label>
                  ))}
                  <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => collect(list)}>
                    {busy === `collect:${pid}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <TestTube className="w-4 h-4" />} Patient came — sample collected
                  </button>
                </div>
              )}

              {tab === 'collect' && (
                <div className="px-4 py-3 space-y-2">
                  {list.map(o => (
                    <label key={o.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={!skip[o.id]} onChange={e => setSkip(s => ({ ...s, [o.id]: !e.target.checked }))} className="w-4 h-4 accent-teal-600" />
                      <span className="font-semibold text-slate-800">{o.testName}</span>
                      {urgent(o) && <span className="text-[11px] font-bold text-red-700 uppercase">{o.urgency}</span>}
                    </label>
                  ))}
                  <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => collect(list)}>
                    {busy === `collect:${pid}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <TestTube className="w-4 h-4" />} Sample collected
                  </button>
                </div>
              )}

              {tab === 'process' && (
                <div className="divide-y divide-slate-100">
                  {list.map(o => {
                    const d = draftOf(o);
                    const changed = formatChanged(o.testName, d.rows, formats);
                    return (
                      <div key={o.id} className="px-4 py-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">{o.testName}</span>
                          {o.sampleId && <span className="text-xs text-slate-500">Sample {o.sampleId}</span>}
                          <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', o.status === 'processing' ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800')}>
                            {o.status === 'processing' ? 'Processing' : 'Collected'}
                          </span>
                          {o.values.length > 0 && !drafts[o.id]?.dirty && <span className="text-[11px] text-emerald-700 font-semibold">Saved in the lab · not sent yet</span>}
                          {o.status === 'collected' && (
                            <button type="button" className="btn-secondary btn-sm ml-auto" disabled={!!busy} onClick={() => startProcessing(o)}>
                              {busy === `proc:${o.id}` && <Loader2 className="w-4 h-4 animate-spin" />} Start processing
                            </button>
                          )}
                        </div>
                        <ResultEntry rows={d.rows} notes={d.notes} onChange={rows => setDraft(o, { rows })} onNotes={notes => setDraft(o, { notes })} />
                        <div className="flex flex-wrap items-center gap-3">
                          {changed && (
                            <label className="flex items-center gap-1.5 text-xs text-slate-600">
                              <input type="checkbox" className="w-4 h-4 accent-teal-600" checked={d.remember} onChange={e => setDraft(o, { remember: e.target.checked })} />
                              Remember these parameters and ranges for {o.testName}
                            </label>
                          )}
                          <label className="flex items-center gap-1.5 text-xs text-red-700 font-semibold">
                            <input type="checkbox" className="w-4 h-4 accent-red-600" checked={!!critical[o.id]} onChange={e => setCritical(c => ({ ...c, [o.id]: e.target.checked }))} />
                            <AlertTriangle className="w-3.5 h-3.5" /> Critical value — alert the doctor
                          </label>
                          <button type="button" className="btn-secondary btn-sm ml-auto" disabled={!!busy} onClick={() => save(o)}>
                            {busy === `save:${o.id}` && <Loader2 className="w-4 h-4 animate-spin" />} Save
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <div className="px-4 py-3 bg-slate-50/60 rounded-b-2xl flex flex-wrap items-center gap-2">
                    <p className="text-xs text-slate-500 flex-1 min-w-[200px]">Check the values, then approve. The doctor and the patient’s record get them only after you approve.</p>
                    <button type="button" className="btn-primary" disabled={!!busy} onClick={() => approve(list)}>
                      {busy === `approve:${pid}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Approve &amp; send to patient record
                    </button>
                  </div>
                </div>
              )}

              {tab === 'done' && (
                <div className="divide-y divide-slate-100">
                  {[...new Set(list.map(o => o.reportNo || o.id))].map(no => {
                    const tests = list.filter(o => (o.reportNo || o.id) === no);
                    const correcting = tests.filter(o => editing[o.id]);
                    return (
                      <div key={no} className="px-4 py-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span className="font-semibold text-slate-900">Report {tests[0].reportNo || '—'}</span>
                          <span className="text-xs text-slate-500">approved {formatDateTime(tests[0].releasedAt)}{tests[0].releasedBy ? ` by ${tests[0].releasedBy}` : ''}</span>
                          {tests.some(o => o.amendedAt) && <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 rounded-full px-2 py-0.5">Amended</span>}
                          <div className="ml-auto flex flex-wrap gap-2">
                            {formatsOrder.map((f, i) => (
                              <button key={f} type="button" className={i === 0 ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={!!busy} onClick={() => print(tests[0], f)}>
                                {busy === `print:${tests[0].id}:${f}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                                {f === 'vyasa' ? 'Print on letterhead' : 'Print on own pad'}
                              </button>
                            ))}
                          </div>
                        </div>
                        {tests.map(o => (
                          <div key={o.id} className="rounded-xl border border-slate-100 p-2.5 space-y-2">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-slate-800">{o.testName}</span>
                              {o.critical && <span className="text-[11px] font-bold text-red-700">CRITICAL</span>}
                              {!editing[o.id] && (
                                <button type="button" className="ml-auto text-xs font-semibold text-slate-500 hover:text-teal-700 inline-flex items-center gap-1" onClick={() => setEditing(e => ({ ...e, [o.id]: true }))}>
                                  <Pencil className="w-3.5 h-3.5" /> Correct
                                </button>
                              )}
                            </div>
                            {editing[o.id] ? (
                              <ResultEntry rows={draftOf(o).rows} notes={draftOf(o).notes} onChange={rows => setDraft(o, { rows })} onNotes={notes => setDraft(o, { notes })} />
                            ) : (
                              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                                {withFlags(o.values).filter(v => v.value).map((v, i) => (
                                  <span key={i} className={v.flag ? 'text-red-700 font-semibold' : 'text-slate-600'}>{v.name} <b>{v.value}</b>{v.unit ? ` ${v.unit}` : ''}{v.flag ? ` ${v.flag}` : ''}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                        {correcting.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2">
                            <button type="button" className="btn-secondary btn-sm" onClick={() => {
                              setEditing(e => { const n = { ...e }; for (const o of correcting) delete n[o.id]; return n; });
                              dropDrafts(correcting.map(o => o.id));
                            }}>Cancel</button>
                            <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => approve(correcting)}>
                              {busy === `approve:${pid}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Approve correction
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {settingsOpen && bench && (
        <LabReportSettings bench={bench} onClose={() => setSettingsOpen(false)}
          onSaved={b => { setBench(b); setSettingsOpen(false); showToast('Report settings saved', 'success'); }} />
      )}
    </div>
  );
}
