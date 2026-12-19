import { useState } from 'react';
import { ArrowRightLeft, FileText, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { dataUrlToObjectUrl, isResulted } from '@/lib/labs';
import { careBy, careLabReport, type CareFrom, type CareLab, type CareRx } from '@/lib/referralCare';
import { useAppStore } from '@/store/useAppStore';

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const sideWord = (f: CareFrom) => (f.side === 'specialist' ? 'the doctor you referred to' : 'referred the patient to you');

/** One block per doctor on the other side of a referral. */
function byDoctor<T extends { fromReferral: CareFrom }>(items: T[]): { from: CareFrom; items: T[] }[] {
  const groups = new Map<string, { from: CareFrom; items: T[] }>();
  for (const x of items) {
    const k = `${x.fromReferral.doctorName}|${x.fromReferral.side}`;
    if (!groups.has(k)) groups.set(k, { from: x.fromReferral, items: [] });
    groups.get(k)!.items.push(x);
  }
  return [...groups.values()];
}

function Heading({ from, what }: { from: CareFrom; what: string }) {
  return (
    <h3 className="text-xs font-bold uppercase tracking-wide text-indigo-700 mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <ArrowRightLeft className="w-3.5 h-3.5" /> {what} by {careBy(from)}
      <span className="normal-case font-semibold tracking-normal text-indigo-500">· {sideWord(from)}{from.specialty ? ` · ${from.specialty}` : ''}</span>
    </h3>
  );
}

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: 'Running', tone: 'bg-emerald-50 text-emerald-700' },
  held: { label: 'Held', tone: 'bg-amber-50 text-amber-700' },
  completed: { label: 'Finished', tone: 'bg-slate-100 text-slate-500' },
  discontinued: { label: 'Stopped', tone: 'bg-rose-50 text-rose-700' },
};

/** The other doctor's medicines, with what their chart says now. Read-only: only they change them. */
export function ReferralRxList({ rx }: { rx: CareRx[] }) {
  if (!rx.length) return null;
  return (
    <>
      {byDoctor(rx).map(g => (
        <div key={`${g.from.doctorName}${g.from.side}`} className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
          <Heading from={g.from} what="Prescribed" />
          <ul className="divide-y divide-indigo-100/70 text-sm">
            {g.items.map(m => {
              const st = STATUS[m.status] ?? STATUS.active;
              return (
                <li key={m.id} className="py-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <b className="text-slate-800">{m.drug}</b>
                  <span className="text-slate-600">{[m.dose, m.route, m.frequency, m.duration].filter(Boolean).join(' · ')}</span>
                  <span className={cn('px-1.5 py-0.5 rounded-full text-[10px] font-bold', st.tone)}>{st.label}</span>
                  <span className="text-xs text-slate-400 ml-auto">{day(m.time)}{m.statusNote ? ` · ${m.statusNote}` : ''}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-slate-500 mt-1.5">From their own record — only {careBy(g.from)} can change or stop these.</p>
        </div>
      ))}
    </>
  );
}

/** The other doctor's tests and results (and the report, when there is one). Read-only. */
export function ReferralLabsList({ labs, patientId }: { labs: CareLab[]; patientId: string }) {
  const showToast = useAppStore(s => s.showToast);
  const [opening, setOpening] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ title: string; url: string; isPdf: boolean } | null>(null);
  if (!labs.length) return null;

  async function open(l: CareLab) {
    setOpening(l.id);
    try {
      const { reportDataUrl } = await careLabReport(patientId, l.id);
      if (!reportDataUrl) throw new Error('none');
      setViewer({ title: l.testName, url: dataUrlToObjectUrl(reportDataUrl), isPdf: reportDataUrl.startsWith('data:application/pdf') });
    } catch {
      showToast('Could not open the report. Check your connection and try again.', 'error');
    } finally { setOpening(null); }
  }
  const close = () => { if (viewer) URL.revokeObjectURL(viewer.url); setViewer(null); };

  return (
    <>
      {byDoctor(labs).map(g => (
        <div key={`${g.from.doctorName}${g.from.side}`} className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 mb-4">
          <Heading from={g.from} what="Tests ordered" />
          <ul className="divide-y divide-indigo-100/70 text-sm">
            {g.items.map(l => {
              const done = isResulted(l);
              const values = (l.params ?? []).filter(p => p.value?.trim());
              return (
                <li key={l.id} className="py-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <b className="text-slate-800">{l.testName}</b>
                    <span className={cn('px-1.5 py-0.5 rounded-full text-[10px] font-bold', done ? (l.critical ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700') : 'bg-slate-100 text-slate-500')}>
                      {done ? (l.critical ? 'Critical' : 'Result') : 'Waiting for result'}
                    </span>
                    <span className="text-xs text-slate-400 ml-auto">{day(l.resultTime ?? l.orderedAt)}</span>
                  </div>
                  {l.result?.trim() && <div className="text-slate-700">{[l.result, l.unit].filter(Boolean).join(' ')}{l.refRange ? <span className="text-slate-400"> (ref {l.refRange})</span> : null}</div>}
                  {values.length > 0 && (
                    <div className="text-xs text-slate-600">{values.map(p => `${p.name} ${p.value}${p.unit ? ` ${p.unit}` : ''}`).join(' · ')}</div>
                  )}
                  {l.hasReport && (
                    <button type="button" onClick={() => { void open(l); }} disabled={opening === l.id}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline">
                      {opening === l.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} Open report
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {viewer && (
        <div role="dialog" aria-label={`${viewer.title} report`} className="fixed inset-0 z-[80] bg-slate-900/80 flex flex-col" onClick={close}>
          <div className="flex items-center justify-between px-4 py-3 text-white" onClick={e => e.stopPropagation()}>
            <span className="font-semibold truncate">{viewer.title} — report</span>
            <button type="button" aria-label="Close" onClick={close} className="p-1.5 rounded-lg hover:bg-white/10"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-auto flex items-start justify-center p-3" onClick={e => e.stopPropagation()}>
            {viewer.isPdf
              ? <iframe title={`${viewer.title} report`} src={viewer.url} className="w-full max-w-4xl h-full bg-white rounded-lg" />
              : <img src={viewer.url} alt={`${viewer.title} report`} className="max-w-full rounded-lg bg-white" />}
          </div>
        </div>
      )}
    </>
  );
}
