import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileText, ImageIcon, Loader2, Paperclip, Upload } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { FILE_KINDS, FILE_KIND_LABEL, fileSize, fileTitle, patientFilesApi, type FileKind, type PatientFile } from '@/lib/patientFiles';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

/**
 * Send reports, old prescriptions and scans to the doctor of one confirmed
 * appointment, or to a doctor who has this person's record (no booking needed). New files are uploaded once and kept in Health records, so the
 * next doctor can be sent the same file with a tap.
 */
export function SendReportsSheet({ booking, onClose, onSent }: {
  booking: { id: number | null; patientId?: string | null; doctorId?: number; doctorName: string; date: string; profileId: string | null; patientName: string };
  onClose: () => void;
  onSent?: (count: number) => void;
}) {
  const [files, setFiles] = useState<PatientFile[] | null>(null);
  const [ready, setReady] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<FileKind>('lab');
  const [date, setDate] = useState('');
  const [uploading, setUploading] = useState<{ name: string; done: boolean; error?: string }[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    patientFilesApi.list()
      .then(r => { if (alive) { setFiles(r.files); setReady(r.ready); } })
      .catch(e => { if (alive) { setFiles([]); setError(e instanceof Error ? e.message : 'Could not load your files'); } });
    return () => { alive = false; };
  }, []);

  // This person's files only (a report belongs to one family member).
  const mine = (files ?? []).filter(f => !booking.profileId || !f.profileId || f.profileId === booking.profileId);
  const alreadySent = (f: PatientFile) => f.sharedWith.some(s => (booking.id != null ? s.bookingId === booking.id : s.doctorId === booking.doctorId));

  async function upload(list: FileList | null) {
    if (!list?.length || !booking.profileId) return;
    setError('');
    const queue = [...list].slice(0, 10);
    setUploading(queue.map(f => ({ name: f.name, done: false })));
    for (let k = 0; k < queue.length; k++) {
      try {
        const f = await patientFilesApi.upload(queue[k], { kind, date: date || undefined, profileId: booking.profileId });
        const withShares: PatientFile = { ...f, sharedWith: [] };
        setFiles(xs => [withShares, ...(xs ?? [])]);
        setPicked(p => new Set(p).add(f.id));
        setUploading(u => u.map((x, j) => (j === k ? { ...x, done: true } : x)));
      } catch (e) {
        setUploading(u => u.map((x, j) => (j === k ? { ...x, done: true, error: e instanceof Error ? e.message : 'Could not upload' } : x)));
      }
    }
    if (input.current) input.current.value = '';
  }

  async function send() {
    const ids = [...picked];
    if (!ids.length) { setError('Choose or upload at least one file'); return; }
    setSending(true); setError('');
    try {
      const r = await patientFilesApi.share(ids, { bookingId: booking.id, patientId: booking.patientId });
      setSent(r.shared); onSent?.(r.shared);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setSending(false); }
  }

  const busyUploading = uploading.some(u => !u.done);
  const footer = sent
    ? <button type="button" className="btn-primary" onClick={onClose}>Done</button>
    : <>
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={sending || busyUploading || !picked.size} onClick={send}>
          {sending && <Loader2 className="w-4 h-4 animate-spin" />} Send {picked.size || ''} to {booking.doctorName}
        </button>
      </>;

  return (
    <Modal open onClose={onClose} title={sent ? 'Sent' : `Send reports to ${booking.doctorName}`} footer={footer}>
      {sent ? (
        <div className="text-center py-4 space-y-2">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <p className="font-semibold text-slate-900">{sent} file{sent === 1 ? '' : 's'} sent to {booking.doctorName}</p>
          <p className="text-sm text-slate-600">They appear in {booking.patientName}'s record on the doctor's screen. You'll find them in Health records → Reports too, and can stop sharing any time.</p>
        </div>
      ) : !ready ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Sending files isn't switched on yet — please try again later.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Lab reports, old prescriptions, scans — anything that helps the doctor before the visit. Only <b>{booking.doctorName}</b> and their clinic team will see them.
          </p>

          {/* Upload new */}
          <div className="rounded-xl border-2 border-dashed border-teal-200 bg-teal-50/40 p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label" htmlFor="rep-kind">What is it?</label>
                <select id="rep-kind" className="input !py-1.5" value={kind} onChange={e => setKind(e.target.value as FileKind)}>
                  {FILE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="rep-date">Date of report <span className="text-slate-400 font-normal">(optional)</span></label>
                <input id="rep-date" className="input !py-1.5" type="month" value={date} onChange={e => setDate(e.target.value)} />
              </div>
            </div>
            <label className={cn('btn-primary w-full justify-center cursor-pointer', (busyUploading || !booking.profileId) && 'opacity-60 pointer-events-none')}>
              {busyUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Choose PDFs or photos
              <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={e => { void upload(e.target.files); }} />
            </label>
            <p className="text-[11px] text-slate-500">PDF or photo · up to 10 MB each · up to 10 at a time. On a phone you can take a photo of each page.</p>
            {uploading.length > 0 && (
              <ul className="text-xs space-y-0.5">
                {uploading.map((u, k) => (
                  <li key={k} className={cn('flex items-center gap-1.5', u.error ? 'text-red-600' : 'text-slate-600')}>
                    {!u.done ? <Loader2 className="w-3 h-3 animate-spin" /> : u.error ? '✕' : <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                    <span className="truncate">{u.name}</span>{u.error && <span>— {u.error}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pick from what's already in Health records */}
          {files === null ? (
            <div className="py-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>
          ) : mine.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Your files for {booking.patientName}</div>
              <div className="max-h-[38vh] overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                {mine.map(f => {
                  const on = picked.has(f.id);
                  const done = alreadySent(f);
                  return (
                    <label key={f.id} className={cn('flex items-center gap-3 px-3 py-2 cursor-pointer', on && 'bg-teal-50/60')}>
                      <input type="checkbox" className="w-4 h-4" checked={on} disabled={done}
                        onChange={() => setPicked(p => { const n = new Set(p); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })} />
                      {f.mime === 'application/pdf' ? <FileText className="w-4 h-4 text-red-500 flex-none" /> : <ImageIcon className="w-4 h-4 text-sky-600 flex-none" />}
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-slate-900 truncate">{fileTitle(f)}</span>
                        <span className="block text-[11px] text-slate-500">{FILE_KIND_LABEL[f.kind]}{f.docDate ? ` · ${f.docDate}` : ''} · {fileSize(f.size)}</span>
                      </span>
                      {done && <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1"><Paperclip className="w-3 h-3" /> Sent</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        </div>
      )}
    </Modal>
  );
}
