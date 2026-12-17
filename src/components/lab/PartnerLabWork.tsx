import { useEffect, useState } from 'react';
import { Loader2, Printer, Send, Upload } from 'lucide-react';
import { ordersApi, type PartnerOrder } from '@/lib/portal';
import {
  benchApi, forgetBenchCache, formatChanged, loadBenchOnce, printReportFrom, rowsFor,
  type LabFormat, type LabRow,
} from '@/lib/labBench';
import { ResultEntry } from './ResultEntry';
import { cn } from '@/lib/utils';

type Sheet = { testName: string; rows: LabRow[]; notes: string };

/**
 * A lab's work on an order sent to it through Vyasa, after the sample is
 * collected: enter the values for each test on the lab's own sheet (saved with
 * the lab), approve to send the report to the patient and their doctor, and
 * print it. A PDF made elsewhere can still be uploaded instead.
 */
export function PartnerLabWork({ o, onChange, onUpload, busyUpload }: {
  o: PartnerOrder; onChange: (o: PartnerOrder) => void; onUpload: (f: File) => void; busyUpload: boolean;
}) {
  const [formats, setFormats] = useState<Record<string, LabFormat> | null>(null);
  const [defaultFormat, setDefaultFormat] = useState<'vyasa' | 'pad'>('vyasa');
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [remember, setRemember] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const released = !!o.releasedAt;

  useEffect(() => {
    let live = true;
    loadBenchOnce().then(b => { if (live) { setFormats(b.formats); setDefaultFormat(b.settings.format); } })
      .catch(() => { if (live) setFormats({}); });
    return () => { live = false; };
  }, []);

  // The sheets: what the lab saved, else its formats for each test on the order.
  const shown: Sheet[] = sheets ?? (formats ? o.items.map(i => i.name ?? '').filter(Boolean).map(name => {
    const saved = o.labValues?.find(t => t.testName === name);
    return { testName: name, rows: saved?.values.length ? saved.values : rowsFor(name, formats), notes: saved?.notes ?? '' };
  }) : []);
  const edit = (i: number, patch: Partial<Sheet>) => { setSheets(shown.map((s, k) => (k === i ? { ...s, ...patch } : s))); setDirty(true); };
  const changed = !!formats && shown.some(s => formatChanged(s.testName, s.rows, formats));

  async function act(key: string, fn: () => Promise<PartnerOrder>) {
    setBusy(key); setErr('');
    try { onChange(await fn()); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(''); }
  }
  const save = () => act('save', async () => {
    const r = await ordersApi.saveValues(o.id, shown.map(s => ({ testName: s.testName, values: s.rows, notes: s.notes })), remember && changed);
    if (remember && changed) forgetBenchCache();
    setDirty(false); setSheets(null);
    return r;
  });
  const approve = () => act('approve', async () => {
    if (!shown.some(s => s.rows.some(r => r.value.trim()))) throw new Error('Enter the results first');
    if (dirty || !o.labValues?.length) {
      await ordersApi.saveValues(o.id, shown.map(s => ({ testName: s.testName, values: s.rows, notes: s.notes })), remember && changed);
      if (remember && changed) forgetBenchCache();
    }
    setDirty(false); setSheets(null);
    return ordersApi.release(o.id);
  });
  async function print(format: 'vyasa' | 'pad') {
    setBusy(`print:${format}`); setErr('');
    const e = await printReportFrom(() => benchApi.report({ order: o.id }), format);
    if (e) setErr(e);
    setBusy('');
  }

  if (released) {
    return (
      <div className="basis-full flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-emerald-700">✓ Report {o.reportNo} sent to the patient{o.doctorName ? ' and their doctor' : ''}</span>
        {(defaultFormat === 'pad' ? ['pad', 'vyasa'] as const : ['vyasa', 'pad'] as const).map((f, i) => (
          <button key={f} type="button" className={i === 0 ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={!!busy} onClick={() => print(f)}>
            {busy === `print:${f}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} {f === 'vyasa' ? 'Print on letterhead' : 'Print on own pad'}
          </button>
        ))}
        {err && <span className="basis-full text-sm text-red-600">{err}</span>}
      </div>
    );
  }

  return (
    <div className="basis-full space-y-3 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {o.sampleId && <span className="font-semibold text-slate-700">Sample {o.sampleId}</span>}
        <span className={cn('rounded-full px-2 py-0.5 font-semibold', o.processingAt ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800')}>
          {o.processingAt ? 'Processing' : 'Collected'}
        </span>
        {!o.processingAt && (
          <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => act('proc', () => ordersApi.startProcessing(o.id))}>
            {busy === 'proc' && <Loader2 className="w-4 h-4 animate-spin" />} Start processing
          </button>
        )}
        {!!o.labValues?.length && !dirty && <span className="text-emerald-700 font-semibold">Results saved in the lab · not sent yet</span>}
      </div>
      {!formats ? <div className="py-3 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div> : shown.map((s, i) => (
        <div key={s.testName} className="space-y-1.5">
          <div className="text-sm font-bold text-slate-900">{s.testName}</div>
          <ResultEntry rows={s.rows} notes={s.notes} onChange={rows => edit(i, { rows })} onNotes={notes => edit(i, { notes })} />
        </div>
      ))}
      {changed && (
        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          <input type="checkbox" className="w-4 h-4 accent-teal-600" checked={remember} onChange={e => setRemember(e.target.checked)} />
          Remember these parameters and ranges for next time
        </label>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary btn-sm" disabled={!!busy || !formats} onClick={save}>{busy === 'save' && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
        <button type="button" className="btn-primary btn-sm" disabled={!!busy || !formats} onClick={approve}>
          {busy === 'approve' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Approve &amp; send report
        </button>
        <span className="text-xs text-slate-400">or</span>
        <label className={cn('btn-secondary btn-sm cursor-pointer', (busy || busyUpload) && 'opacity-60 pointer-events-none')}>
          {busyUpload ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload a PDF report
          <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden"
            onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onUpload(f); }} />
        </label>
      </div>
      <p className="text-[11px] text-slate-500">The patient and their doctor get the results only when you approve them.</p>
    </div>
  );
}
