import { useMemo, useState } from 'react';
import {
  AlertCircle, Camera, CheckCircle2, ClipboardList, Eye, FileText, FlaskConical, Loader2, Paperclip, Plus, Printer, Trash2, Upload, X,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore, uid, nowIso } from '@/store/useAppStore';
import { cn, formatDate, localDate } from '@/lib/utils';
import {
  COMMON_TESTS, abnormalValues, dataUrlToObjectUrl, flagOf, isAbnormal, isResulted, loadReport, previousValue,
  readReportFile, resultValues, supersededOrders, templateFor,
} from '@/lib/labs';
import type { LabOrder, LabParam } from '@/types';
import { benchApi, printReportFrom } from '@/lib/labBench';

interface Props {
  labs: LabOrder[];            // newest first; includes tests written in consultations
  patientId: string;
  doctorName: string;
  readOnly?: boolean;
}

type Filter = 'all' | 'awaiting' | 'abnormal';
const LAST_LAB_KEY = 'vyasa.lastLabName';

const safeDate = (iso?: string) => (iso && !isNaN(new Date(iso).getTime()) ? formatDate(iso) : '');

function FlagBadge({ f }: { f: 'H' | 'L' | null }) {
  if (!f) return null;
  return <span title={f === 'H' ? 'High' : 'Low'} aria-label={f === 'H' ? 'High' : 'Low'} role="img"
    className={cn('ml-1 px-1 rounded text-[11px] font-black', f === 'H' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800')}>{f === 'H' ? '↑' : '↓'}</span>;
}

export function LabsPanel({ labs: allLabs, patientId, doctorName, readOnly }: Props) {
  const { addLabOrder, saveLabResult, showToast } = useAppStore();
  // An order whose test already has a result (saved as a record of its own) is done:
  // not listed as awaiting, as in the lab table and the overview.
  const labs = useMemo(() => { const done = supersededOrders(allLabs); return allLabs.filter(l => !done.has(l.id)); }, [allLabs]);
  const [filter, setFilter] = useState<Filter>('all');
  const [orderOpen, setOrderOpen] = useState(false);
  const [editing, setEditing] = useState<LabOrder | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewer, setViewer] = useState<{ title: string; url: string; isPdf: boolean } | null>(null);
  const [loadingReport, setLoadingReport] = useState<string | null>(null);

  const awaiting = labs.filter(l => !isResulted(l));
  // Waiting tests whose results can be typed here (not those a lab on Vyasa is working on).
  const enterable = awaiting.filter(l => !l.releasedAt && l.status !== 'collected' && l.status !== 'processing');
  const [bulkOpen, setBulkOpen] = useState(false);
  const abnormal = labs.filter(l => isResulted(l) && isAbnormal(l));
  const shown = filter === 'awaiting' ? awaiting : filter === 'abnormal' ? abnormal : labs;

  // Tests ordered on the same day are shown together, like one requisition.
  const groups = useMemo(() => {
    const m = new Map<string, LabOrder[]>();
    for (const l of shown) {
      const k = safeDate(l.orderedAt) || 'Undated';
      m.set(k, [...(m.get(k) ?? []), l]);
    }
    return [...m.entries()];
  }, [shown]);

  async function openReport(l: LabOrder) {
    setLoadingReport(l.id);
    try {
      const data = await loadReport(l);
      if (!data) { showToast('This report is not available on this device yet.', 'error'); return; }
      const isPdf = data.startsWith('data:application/pdf');
      setViewer({ title: l.testName, url: dataUrlToObjectUrl(data), isPdf });
    } catch {
      showToast('Could not open the report. Check your connection and try again.', 'error');
    } finally {
      setLoadingReport(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Summary + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter tests">
          {([
            ['all', `All ${labs.length}`],
            ['awaiting', `Awaiting result ${awaiting.length}`],
            ['abnormal', `Abnormal ${abnormal.length}`],
          ] as [Filter, string][]).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
              className={cn('min-h-[34px] px-3 rounded-full text-xs font-semibold border',
                filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200',
                k === 'abnormal' && abnormal.length > 0 && filter !== k && 'text-red-700 border-red-200 bg-red-50',
                k === 'awaiting' && awaiting.length > 0 && filter !== k && 'text-amber-800 border-amber-200 bg-amber-50')}>
              {l}
            </button>
          ))}
        </div>
        {!readOnly && (
          <div className="flex flex-wrap gap-2 ml-auto">
            {enterable.length > 0 && (
              <button type="button" onClick={() => setBulkOpen(true)} className="btn-secondary btn-sm">
                <ClipboardList className="w-4 h-4" /> Enter results
              </button>
            )}
            <button type="button" onClick={() => setUploadOpen(true)} className="btn-secondary btn-sm">
              <Camera className="w-4 h-4" /> Upload report
            </button>
            <button type="button" onClick={() => setOrderOpen(true)} className="btn-primary btn-sm">
              <Plus className="w-4 h-4" /> Order tests
            </button>
          </div>
        )}
      </div>

      {labs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 py-12 px-4 text-center">
          <FlaskConical className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-600 font-medium">No investigations yet</p>
          <p className="text-xs text-slate-500 mt-1">Order tests, or upload a report the patient brought — a photo or PDF.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-500 text-center py-8">Nothing here.</p>
      ) : (
        groups.map(([day, list]) => (
          <section key={day} className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Ordered {day}</h3>
            {list.map(l => (
              <LabCard key={l.id} lab={l} all={labs} readOnly={readOnly}
                onEdit={() => setEditing(l)} onView={() => openReport(l)} loading={loadingReport === l.id} />
            ))}
          </section>
        ))
      )}

      {orderOpen && (
        <OrderModal onClose={() => setOrderOpen(false)} onOrder={(tests, urgency) => {
          tests.forEach(t => addLabOrder({ id: uid(), patientId, testName: t, panel: '', orderedBy: doctorName, orderedAt: nowIso(), status: 'ordered', urgency }));
          showToast(`${tests.length} test${tests.length === 1 ? '' : 's'} ordered`, 'success');
          setOrderOpen(false);
        }} />
      )}
      {editing && (
        <ResultModal lab={editing} all={labs} onClose={() => setEditing(null)} onSave={patch => {
          saveLabResult(editing, patch);
          showToast('Result saved', 'success');
          setEditing(null);
        }} />
      )}
      {bulkOpen && (
        <BulkResultModal tests={enterable} all={labs} onClose={() => setBulkOpen(false)} onSave={entries => {
          // A test in the report that was not ordered here is saved as a new one.
          entries.forEach(([l, patch]) => saveLabResult(l.id ? l : { ...l, id: uid(), patientId, panel: '', orderedBy: doctorName, orderedAt: nowIso(), status: 'ordered', urgency: 'routine' }, patch));
          showToast(`${entries.length} result${entries.length === 1 ? '' : 's'} saved`, 'success');
          setBulkOpen(false);
        }} />
      )}
      {uploadOpen && (
        <UploadModal awaiting={awaiting} onClose={() => setUploadOpen(false)} onSave={(targets, newName, patch) => {
          const now = nowIso();
          targets.forEach(l => saveLabResult(l, patch));
          if (newName.trim()) {
            saveLabResult({ id: uid(), patientId, testName: newName.trim(), panel: '', orderedBy: doctorName, orderedAt: now, status: 'ordered', urgency: 'routine' }, patch);
          }
          showToast('Report saved', 'success');
          setUploadOpen(false);
        }} />
      )}
      {viewer && (
        <div role="dialog" aria-label={`${viewer.title} report`} className="fixed inset-0 z-[80] bg-slate-900/80 flex flex-col"
          onClick={() => { URL.revokeObjectURL(viewer.url); setViewer(null); }}>
          <div className="flex items-center justify-between gap-2 px-4 py-3 text-white" onClick={e => e.stopPropagation()}>
            <span className="font-semibold truncate">{viewer.title} — report</span>
            <div className="flex gap-2">
              <a href={viewer.url} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Open in new tab</a>
              <button type="button" aria-label="Close" onClick={() => { URL.revokeObjectURL(viewer.url); setViewer(null); }}
                className="p-2 rounded-lg hover:bg-white/10"><X className="w-5 h-5" /></button>
            </div>
          </div>
          <div className="flex-1 overflow-auto flex items-start justify-center p-3" onClick={e => e.stopPropagation()}>
            {viewer.isPdf
              ? <iframe title={`${viewer.title} report`} src={viewer.url} className="w-full max-w-4xl h-full bg-white rounded-lg" />
              : <img src={viewer.url} alt={`${viewer.title} report`} className="max-w-full rounded-lg bg-white" />}
          </div>
        </div>
      )}
    </div>
  );
}

// ── One test ─────────────────────────────────────────────────────────────────
function LabCard({ lab: l, all, readOnly, onEdit, onView, loading }: {
  lab: LabOrder; all: LabOrder[]; readOnly?: boolean; onEdit: () => void; onView: () => void; loading: boolean;
}) {
  const removeLabOrder = useAppStore(st => st.removeLabOrder);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const done = isResulted(l);
  const bad = done && isAbnormal(l);
  const critical = l.critical || l.status === 'critical';
  const filledParams = (l.params ?? []).filter(p => p.value?.trim());
  const prev = !filledParams.length && l.result ? previousValue(all, l) : null;
  const hasValues = filledParams.length > 0 || !!l.result?.trim();
  const fromConsult = l.id.startsWith('visit-lab-') || l.id.startsWith('vlab-');
  const days = done && l.resultTime ? Math.round((new Date(l.resultTime).getTime() - new Date(l.orderedAt).getTime()) / 86_400_000) : null;
  // Approved by a lab on Vyasa: the lab's own report, which only the lab can correct.
  const fromLab = !!l.releasedAt;
  const inLab = !done && (l.status === 'collected' || l.status === 'processing');
  const showToast = useAppStore(st => st.showToast);
  const [printing, setPrinting] = useState(false);
  // Written by mistake and nobody has started it (no sample, lab, result or report): it can be removed.
  const removable = !readOnly && !done && !inLab && !fromLab && !l.sentAt && !hasValues && !l.hasReport && !l.reportDataUrl && !l.id.startsWith('visit-lab-');
  async function remove() {
    setRemoving(true);
    try { await removeLabOrder(l); showToast(`${l.testName} removed${l.id.startsWith('vlab-') ? ' — and taken out of the consultation' : ''}`, 'success'); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not remove the test', 'error'); setRemoving(false); setConfirmRemove(false); }
  }
  async function printLabReport() {
    setPrinting(true);
    const e = await printReportFrom(() => benchApi.report({ lab: l.id }), 'vyasa');
    setPrinting(false);
    if (e) showToast(e, 'error');
  }

  return (
    <div className={cn('rounded-2xl border bg-white overflow-hidden', critical ? 'border-red-300' : bad ? 'border-amber-200' : 'border-slate-200')}>
      <div className="flex items-start gap-3 px-4 py-3">
        <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5',
          !done ? 'bg-slate-100 text-slate-400' : critical ? 'bg-red-100 text-red-600' : bad ? 'bg-amber-100 text-amber-700' : hasValues ? 'bg-emerald-100 text-emerald-600' : 'bg-teal-50 text-teal-600')}>
          {!done ? <FlaskConical className="w-4 h-4" /> : bad ? <AlertCircle className="w-4 h-4" /> : hasValues ? <CheckCircle2 className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">{l.testName}{l.panel ? <span className="font-normal text-slate-500"> · {l.panel}</span> : null}</div>
              <div className="text-[11px] text-slate-500">
                {[fromConsult ? 'From consultation' : l.orderedBy, l.labName, l.reportDate ? `Report ${safeDate(l.reportDate)}` : '',
                  days !== null && days >= 0 ? (days === 0 ? 'Result same day' : `Result in ${days} day${days === 1 ? '' : 's'}`) : ''].filter(Boolean).join(' · ')}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {l.urgency && l.urgency !== 'routine' && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">{l.urgency}</span>
              )}
              <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full',
                !done ? 'bg-amber-50 text-amber-800' : critical ? 'bg-red-100 text-red-700' : bad ? 'bg-amber-100 text-amber-800' : hasValues ? 'bg-emerald-50 text-emerald-700' : 'bg-teal-50 text-teal-700')}>
                {!done ? (l.status === 'processing' ? 'In the lab' : l.status === 'collected' ? 'Sample collected' : l.sentAt ? 'Sent to lab' : 'Awaiting result') : critical ? 'Critical' : bad ? 'Abnormal' : hasValues ? 'Normal' : 'Report attached'}
              </span>
            </div>
          </div>

          {/* Values */}
          {filledParams.length > 0 && (
            <div className="rounded-xl border border-slate-100 overflow-hidden">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {filledParams.map(p => {
                    const f = flagOf(p.value, p.ref);
                    const pv = previousValue(all, l, p.name);
                    return (
                      <tr key={p.name}>
                        <td className="px-3 py-1.5 text-slate-600">{p.name}</td>
                        <td className={cn('px-3 py-1.5 font-semibold whitespace-nowrap', f === 'H' ? 'text-red-700' : f === 'L' ? 'text-amber-800' : 'text-slate-900')}>
                          {p.value}{p.unit ? <span className="text-xs font-normal text-slate-500"> {p.unit}</span> : null}<FlagBadge f={f} />
                        </td>
                        <td className="px-3 py-1.5 text-xs text-slate-500 hidden sm:table-cell">{p.ref}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-500 text-right whitespace-nowrap">{pv ? `prev ${pv.value}` : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!filledParams.length && l.result?.trim() && (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className={cn('text-base font-black', critical || flagOf(l.result, l.refRange) === 'H' ? 'text-red-700' : 'text-slate-900')}>
                {l.result}{l.unit ? ` ${l.unit}` : ''}<FlagBadge f={flagOf(l.result, l.refRange)} />
              </span>
              {l.refRange && <span className="text-xs text-slate-500">Ref {l.refRange}</span>}
              {prev && <span className="text-xs text-slate-500">· previously {prev.value} ({safeDate(prev.date)})</span>}
            </div>
          )}
          {done && abnormalValues(l).length > 1 && (
            <p className="text-xs text-red-700"><b>Out of range:</b> {resultValues(l)}</p>
          )}
          {l.notes?.trim() && <p className="text-sm text-slate-700 whitespace-pre-line"><span className="font-semibold text-slate-500">Comment: </span>{l.notes}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-slate-500">Ordered {safeDate(l.orderedAt)}{fromLab && l.reportNo ? ` · Lab report ${l.reportNo}` : ''}</span>
            <div className="flex flex-wrap gap-2">
              {fromLab && (
                <button type="button" onClick={printLabReport} disabled={printing}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 rounded-lg">
                  {printing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />} Lab report
                </button>
              )}
              {(l.hasReport || l.reportDataUrl) && (
                <button type="button" onClick={onView} disabled={loading}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 px-3 py-1.5 rounded-lg">
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />} View report
                </button>
              )}
              {removable && !confirmRemove && (
                <button type="button" onClick={() => setConfirmRemove(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-lg">
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
              {!readOnly && !fromLab && !inLab && (
                <button type="button" onClick={onEdit}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 px-3 py-1.5 rounded-lg">
                  {done ? 'Edit result' : 'Enter result'}
                </button>
              )}
            </div>
          </div>
          {confirmRemove && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2">
              <p className="text-sm text-red-800"><b>Remove {l.testName}?</b>{l.id.startsWith('vlab-') ? ' It is also taken out of the consultation’s investigations.' : ''}</p>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary btn-sm" disabled={removing} onClick={() => setConfirmRemove(false)}>Keep</button>
                <button type="button" className="btn-primary btn-sm !bg-red-600 hover:!bg-red-700 !border-red-600" disabled={removing} onClick={() => { void remove(); }}>
                  {removing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Remove
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Report picker used by both modals ────────────────────────────────────────
function ReportPicker({ value, onChange, existing }: { value: string; onChange: (v: string) => void; existing?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setBusy(true);
    try { onChange(await readReportFile(file)); } catch (x) { setErr(x instanceof Error ? x.message : 'Could not read the file.'); } finally { setBusy(false); }
  }
  const isPdf = value.startsWith('data:application/pdf');
  return (
    <div className="space-y-1.5">
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 p-2">
          {isPdf ? <FileText className="w-10 h-10 text-teal-600" /> : <img src={value} alt="Report preview" className="w-14 h-14 object-cover rounded-lg" />}
          <span className="flex-1 text-sm font-semibold text-teal-800">{isPdf ? 'PDF report attached' : 'Photo attached'}</span>
          <button type="button" onClick={() => onChange('')} aria-label="Remove report" className="p-2 rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 hover:border-teal-300 px-3 py-4 cursor-pointer text-center">
            {busy ? <Loader2 className="w-6 h-6 text-teal-600 animate-spin" /> : <Camera className="w-6 h-6 text-slate-400" />}
            <span className="text-xs font-semibold text-slate-600">Take photo</span>
            <input type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" />
          </label>
          <label className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 hover:border-teal-300 px-3 py-4 cursor-pointer text-center">
            <Upload className="w-6 h-6 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600">Choose photo / PDF</span>
            <input type="file" accept="image/*,application/pdf" onChange={pick} className="hidden" />
          </label>
        </div>
      )}
      {existing && !value && <p className="text-[11px] text-slate-500"><Paperclip className="inline w-3 h-3" /> A report is already attached; choosing a new one replaces it.</p>}
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}

// ── Enter / edit a result ────────────────────────────────────────────────────
function ResultModal({ lab, all, onClose, onSave }: { lab: LabOrder; all: LabOrder[]; onClose: () => void; onSave: (p: Partial<LabOrder>) => void }) {
  const tpl = templateFor(lab.testName);
  const [params, setParams] = useState<LabParam[]>(lab.params?.length ? lab.params : tpl ?? []);
  const [single, setSingle] = useState({ result: lab.result ?? '', unit: lab.unit ?? '', refRange: lab.refRange ?? '' });
  const [critical, setCritical] = useState(!!lab.critical);
  const [notes, setNotes] = useState(lab.notes ?? '');
  const [labName, setLabName] = useState(lab.labName ?? localStorage.getItem(LAST_LAB_KEY) ?? '');
  const [reportDate, setReportDate] = useState(lab.reportDate ?? localDate());
  const [report, setReport] = useState('');
  const useParams = params.length > 0;

  const setParam = (i: number, patch: Partial<LabParam>) => setParams(ps => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  function save() {
    if (labName.trim()) localStorage.setItem(LAST_LAB_KEY, labName.trim());
    const kept = params.filter(p => p.name.trim());
    onSave({
      // The text summary keeps the values readable anywhere that shows only one result line.
      ...(useParams
        ? { params: kept, result: kept.filter(p => p.value.trim()).map(p => `${p.name} ${p.value}${p.unit ? ' ' + p.unit : ''}`).join('; '), unit: '', refRange: '' }
        : { ...single, params: [] }),
      critical, notes: notes.trim(), labName: labName.trim(), reportDate,
      ...(report ? { reportDataUrl: report } : {}),
      status: critical ? 'critical' : 'resulted', resultTime: nowIso(),
    });
  }

  return (
    <Modal open onClose={onClose} title={`Result — ${lab.testName}`}
      footer={<><button onClick={onClose} className="btn-secondary">Cancel</button><button onClick={save} className="btn-primary">Save result</button></>}>
      <div className="space-y-4">
        {useParams ? (
          <div className="space-y-1.5">
            <div className="grid grid-cols-[1fr_88px_1fr] gap-2 text-[11px] font-semibold text-slate-500 px-1">
              <span>Parameter</span><span>Value</span><span>Normal range</span>
            </div>
            {params.map((p, i) => {
              const f = flagOf(p.value, p.ref);
              const pv = previousValue(all, lab, p.name);
              return (
                <div key={i} className="grid grid-cols-[1fr_88px_1fr] gap-2 items-center">
                  <input className="input text-sm py-1.5" value={p.name} onChange={e => setParam(i, { name: e.target.value })} aria-label="Parameter" />
                  <input className={cn('input text-sm py-1.5 font-semibold', f === 'H' && 'border-red-300 text-red-700', f === 'L' && 'border-amber-300 text-amber-800')}
                    inputMode="decimal" value={p.value} onChange={e => setParam(i, { value: e.target.value })} aria-label={`${p.name} value`}
                    placeholder={pv ? `prev ${pv.value}` : p.unit} />
                  <div className="flex items-center gap-1">
                    <input className="input text-xs py-1.5" value={p.ref ?? ''} onChange={e => setParam(i, { ref: e.target.value })} aria-label={`${p.name} range`} placeholder="e.g. 12–16" />
                    <span className="text-[10px] text-slate-500 w-10 truncate">{p.unit}</span>
                  </div>
                </div>
              );
            })}
            <div className="flex gap-3">
              <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setParams(ps => [...ps, { name: '', value: '', unit: '', ref: '' }])}>+ Add parameter</button>
              <button type="button" className="text-xs font-semibold text-slate-500" onClick={() => setParams([])}>Single value instead</button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Result</label>
                <input className="input" placeholder="e.g. 12.5, Positive" value={single.result} onChange={e => setSingle(s => ({ ...s, result: e.target.value }))} />
              </div>
              <div>
                <label className="label">Unit</label>
                <input className="input" placeholder="e.g. mg/dL" value={single.unit} onChange={e => setSingle(s => ({ ...s, unit: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="label">Normal range</label>
              <input className="input" placeholder="e.g. 11.5–16.5" value={single.refRange} onChange={e => setSingle(s => ({ ...s, refRange: e.target.value }))} />
            </div>
            <button type="button" className="text-xs font-semibold text-teal-700"
              onClick={() => setParams(tpl ?? [{ name: '', value: '', unit: '', ref: '' }])}>
              + Enter several values{tpl ? ` (${tpl.length} for ${lab.testName})` : ''}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Report date</label>
            <input type="date" className="input" value={reportDate} onChange={e => setReportDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Lab / centre</label>
            <input className="input" placeholder="e.g. SRL, Dr Lal" value={labName} onChange={e => setLabName(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Comment</label>
          <textarea className="input resize-y" rows={2} placeholder="Interpretation or note for the next visit" value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={critical} onChange={e => setCritical(e.target.checked)} className="w-4 h-4 accent-red-500" />
          <span className="text-sm font-medium text-slate-700">Critical — needs action</span>
        </label>
        <div>
          <label className="label">Report (photo or PDF)</label>
          <ReportPicker value={report} onChange={setReport} existing={!!(lab.hasReport || lab.reportDataUrl)} />
        </div>
      </div>
    </Modal>
  );
}

// ── Every waiting test on one screen ────────────────────────────────────────
const ALSO = '\u0000also';
/**
 * The results of a report, all at once: every test still waiting, with its values
 * (a panel's parameters, or one value), and one report date, lab and report for
 * them all. Only the tests with a value are saved; the rest stay waiting, to be
 * filled when the rest of the report comes.
 */
function BulkResultModal({ tests, all, onClose, onSave }: {
  tests: LabOrder[]; all: LabOrder[]; onClose: () => void;
  onSave: (entries: [LabOrder, Partial<LabOrder>][]) => void;
}) {
  // `fixed`: how many parameters came from the test's list (their names are not typed; added ones are).
  type Entry = { params: LabParam[]; fixed: number; result: string; unit: string; refRange: string };
  const entryFor = (l: Pick<LabOrder, 'testName' | 'params' | 'result' | 'unit' | 'refRange'>): Entry => {
    const params = l.params?.length ? l.params : templateFor(l.testName) ?? [];
    return { params, fixed: params.length, result: l.result ?? '', unit: l.unit ?? '', refRange: l.refRange ?? '' };
  };
  const [rows, setRows] = useState<Record<string, Entry>>(() => Object.fromEntries(tests.map(l => [l.id, entryFor(l)])));
  // Tests the report has that were not ordered here (keys "new-1", …; saved as new tests).
  const [extra, setExtra] = useState<{ key: string; testName: string }[]>([]);
  const [newName, setNewName] = useState('');
  function addTest() {
    const name = newName.trim(); if (!name) return;
    const key = `new-${extra.length + 1}`;
    setExtra(x => [...x, { key, testName: name }]);
    setRows(r => ({ ...r, [key]: entryFor({ testName: name }) }));
    setNewName('');
  }
  const addParam = (id: string) => setRows(r => ({ ...r, [id]: { ...r[id], params: [...r[id].params, { name: '', value: '', unit: '', ref: '' }] } }));
  const setParamField = (id: string, i: number, patch: Partial<LabParam>) =>
    setRows(r => ({ ...r, [id]: { ...r[id], params: r[id].params.map((p, j) => (j === i ? { ...p, ...patch } : p)) } }));
  const [labName, setLabName] = useState(localStorage.getItem(LAST_LAB_KEY) ?? '');
  const [reportDate, setReportDate] = useState(localDate());
  const [report, setReport] = useState('');
  const set = (id: string, patch: Partial<Entry>) => setRows(r => ({ ...r, [id]: { ...r[id], ...patch } }));
  const filled = (e: Entry) => (e.params.length ? e.params.some(p => p.value.trim()) : !!e.result.trim());
  // The new tests stand as orders without an id until saved.
  const extraTests = extra.map(x => ({ id: '', key: x.key, testName: x.testName }) as unknown as LabOrder & { key: string });
  const keyOf = (l: LabOrder) => (l as LabOrder & { key?: string }).key ?? l.id;
  const ready = [...tests, ...extraTests].filter(l => filled(rows[keyOf(l)]));

  // Grouped by the day they were ordered, like the list behind.
  const days = [...tests.reduce((m, l) => m.set(safeDate(l.orderedAt) || 'Undated', [...(m.get(safeDate(l.orderedAt) || 'Undated') ?? []), l]), new Map<string, LabOrder[]>())];
  if (extraTests.length) days.push([ALSO, extraTests]);

  function save() {
    if (!ready.length) return;
    if (labName.trim()) localStorage.setItem(LAST_LAB_KEY, labName.trim());
    const at = nowIso();
    onSave(ready.map((l): [LabOrder, Partial<LabOrder>] => {
      const e = rows[keyOf(l)];
      const kept = e.params.filter(p => p.name.trim());
      return [l.id ? l : ({ testName: l.testName } as LabOrder), {
        // As "Save result" does for one test: the values, and a readable one-line summary.
        ...(e.params.length
          ? { params: kept, result: kept.filter(p => p.value.trim()).map(p => `${p.name} ${p.value}${p.unit ? ' ' + p.unit : ''}`).join('; '), unit: '', refRange: '' }
          : { result: e.result.trim(), unit: e.unit.trim(), refRange: e.refRange.trim(), params: [] }),
        labName: labName.trim(), reportDate, status: 'resulted', resultTime: at,
        ...(report ? { reportDataUrl: report } : {}),
      }];
    }));
  }

  return (
    <Modal open onClose={onClose} title="Enter results" size="lg"
      footer={<>
        <span className="mr-auto text-xs text-slate-500">{ready.length ? 'Tests left empty stay waiting' : 'Fill the tests that came in the report'}</span>
        <button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={save} disabled={!ready.length} className="btn-primary">Save{ready.length ? ` ${ready.length} result${ready.length === 1 ? '' : 's'}` : ''}</button>
      </>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Report date</label>
            <input type="date" className="input" value={reportDate} onChange={e => setReportDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Lab / centre</label>
            <input className="input" placeholder="e.g. SRL, Dr Lal" value={labName} onChange={e => setLabName(e.target.value)} />
          </div>
        </div>
        {days.map(([day, list]) => (
          <section key={day} className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{day === ALSO ? 'Also in this report' : `Ordered ${day}`}</h3>
            {list.map(l => {
              const id = keyOf(l);
              const e = rows[id];
              return (
                <div key={l.id} className={cn('rounded-xl border p-3 space-y-2', filled(e) ? 'border-teal-300 bg-teal-50/40' : 'border-slate-200')}>
                  <div className="text-sm font-bold text-slate-900">{l.testName}</div>
                  {e.params.length ? (
                    <div className="space-y-1.5">
                      {e.params.map((p, i) => {
                        const f = flagOf(p.value, p.ref);
                        const pv = previousValue(all, l, p.name);
                        return (
                          <div key={i} className="grid grid-cols-[1fr_88px_1fr] gap-2 items-center">
                            {i < e.fixed ? <span className="text-sm text-slate-700 truncate">{p.name}</span>
                              : <input className="input text-sm py-1.5" placeholder="Parameter" value={p.name} onChange={ev => setParamField(id, i, { name: ev.target.value })} aria-label={`${l.testName}: new parameter`} />}
                            <input className={cn('input text-sm py-1.5 font-semibold', f === 'H' && 'border-red-300 text-red-700', f === 'L' && 'border-amber-300 text-amber-800')}
                              inputMode="decimal" value={p.value} onChange={ev => setParamField(id, i, { value: ev.target.value })} aria-label={`${l.testName}: ${p.name}`}
                              placeholder={pv ? `prev ${pv.value}` : p.unit} />
                            <span className="text-[11px] text-slate-500 truncate">{[p.ref, p.unit].filter(Boolean).join(' ')}{f ? <b className={f === 'H' ? 'text-red-700' : 'text-amber-800'}> {f === 'H' ? '↑' : '↓'}</b> : null}</span>
                          </div>
                        );
                      })}
                      <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => addParam(id)}>+ Add parameter</button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-[1fr_88px_1fr] gap-2 items-center">
                      <input className="input text-sm py-1.5 font-semibold" placeholder="Result, e.g. 12.5" value={e.result}
                        onChange={ev => set(id, { result: ev.target.value })} aria-label={`${l.testName} result`} />
                      <input className="input text-sm py-1.5" placeholder="Unit" value={e.unit} onChange={ev => set(id, { unit: ev.target.value })} aria-label={`${l.testName} unit`} />
                      <input className="input text-xs py-1.5" placeholder="Normal range" value={e.refRange} onChange={ev => set(id, { refRange: ev.target.value })} aria-label={`${l.testName} normal range`} />
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        <div className="flex gap-2">
          <input className="input text-sm" list="bulk-test-names" placeholder="A test in the report that was not ordered, e.g. CBC" value={newName}
            onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTest(); } }} aria-label="Add a test" />
          <datalist id="bulk-test-names">{COMMON_TESTS.map(t => <option key={t} value={t} />)}</datalist>
          <button type="button" className="btn-secondary btn-sm flex-none" onClick={addTest} disabled={!newName.trim()}><Plus className="w-4 h-4" /> Add a test</button>
        </div>
        <div>
          <label className="label">Report (photo or PDF) — kept with each test saved</label>
          <ReportPicker value={report} onChange={setReport} />
        </div>
      </div>
    </Modal>
  );
}

// ── Upload a report, for a pending test or a new one ────────────────────────
function UploadModal({ awaiting, onClose, onSave }: {
  awaiting: LabOrder[]; onClose: () => void;
  onSave: (targets: LabOrder[], newName: string, patch: Partial<LabOrder>) => void;
}) {
  const [report, setReport] = useState('');
  const [picked, setPicked] = useState<string[]>(awaiting.length === 1 ? [awaiting[0].id] : []);
  const [newName, setNewName] = useState('');
  const [labName, setLabName] = useState(localStorage.getItem(LAST_LAB_KEY) ?? '');
  const [reportDate, setReportDate] = useState(localDate());
  const [notes, setNotes] = useState('');
  const canSave = !!report && (picked.length > 0 || newName.trim().length > 0);

  function save() {
    if (labName.trim()) localStorage.setItem(LAST_LAB_KEY, labName.trim());
    onSave(awaiting.filter(l => picked.includes(l.id)), newName, {
      reportDataUrl: report, labName: labName.trim(), reportDate, notes: notes.trim(), status: 'resulted', resultTime: nowIso(),
    });
  }

  return (
    <Modal open onClose={onClose} title="Upload report"
      footer={<><button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={save} disabled={!canSave} className="btn-primary disabled:opacity-50">Save report</button></>}>
      <div className="space-y-4">
        <ReportPicker value={report} onChange={setReport} />
        {awaiting.length > 0 && (
          <div>
            <label className="label">Which test is this report for?</label>
            <div className="flex flex-wrap gap-2 mt-1">
              {awaiting.map(l => {
                const on = picked.includes(l.id);
                return (
                  <button key={l.id} type="button" aria-pressed={on}
                    onClick={() => setPicked(p => (on ? p.filter(x => x !== l.id) : [...p, l.id]))}
                    className={cn('min-h-[34px] px-3 rounded-full text-xs font-semibold border',
                      on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-300')}>
                    {on ? '✓ ' : ''}{l.testName}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Pick several if one report covers more than one test.</p>
          </div>
        )}
        <div>
          <label className="label">{awaiting.length ? 'Or a test not ordered here' : 'Test name'}</label>
          <input className="input" list="common-tests" placeholder="e.g. CBC, USG Abdomen" value={newName} onChange={e => setNewName(e.target.value)} />
          <datalist id="common-tests">{COMMON_TESTS.map(t => <option key={t} value={t} />)}</datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Report date</label>
            <input type="date" className="input" value={reportDate} onChange={e => setReportDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Lab / centre</label>
            <input className="input" placeholder="e.g. SRL, Dr Lal" value={labName} onChange={e => setLabName(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Comment (optional)</label>
          <textarea className="input resize-y" rows={2} placeholder="e.g. Hb low, repeat after iron" value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        <p className="text-[11px] text-slate-500">You can add the values later with Enter result.</p>
      </div>
    </Modal>
  );
}

// ── Order several tests at once ──────────────────────────────────────────────
function OrderModal({ onClose, onOrder }: { onClose: () => void; onOrder: (tests: string[], urgency: LabOrder['urgency']) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [urgency, setUrgency] = useState<NonNullable<LabOrder['urgency']>>('routine');
  const tests = [...picked, ...custom.split(/[,\n]/).map(s => s.trim()).filter(Boolean)];

  return (
    <Modal open onClose={onClose} title="Order tests"
      footer={<><button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={() => onOrder(tests, urgency)} disabled={!tests.length} className="btn-primary disabled:opacity-50">
          Order {tests.length || ''} test{tests.length === 1 ? '' : 's'}
        </button></>}>
      <div className="space-y-4">
        <div>
          <label className="label">Common tests — tap all you need</label>
          <div className="flex flex-wrap gap-2 mt-1">
            {COMMON_TESTS.map(t => {
              const on = picked.includes(t);
              return (
                <button key={t} type="button" aria-pressed={on} onClick={() => setPicked(p => (on ? p.filter(x => x !== t) : [...p, t]))}
                  className={cn('text-xs px-3 py-1.5 rounded-xl border font-medium',
                    on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300')}>
                  {on ? '✓ ' : ''}{t}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <label className="label">Other tests</label>
          <input className="input" placeholder="Separate with commas, e.g. Anti-CCP, RA factor" value={custom} onChange={e => setCustom(e.target.value)} />
        </div>
        <div>
          <label className="label">Urgency</label>
          <div className="grid grid-cols-3 gap-1 bg-slate-100 rounded-xl p-1">
            {(['routine', 'urgent', 'stat'] as const).map(u => (
              <button key={u} type="button" onClick={() => setUrgency(u)}
                className={cn('min-h-[34px] rounded-lg text-xs font-semibold capitalize', urgency === u ? 'bg-white shadow-sm text-teal-700' : 'text-slate-500')}>
                {u === 'stat' ? 'STAT' : u}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
