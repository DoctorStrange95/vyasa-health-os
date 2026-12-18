import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, ImageIcon, Loader2, Send, Trash2, Upload, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { bareDoctorName } from '@/lib/portal';
import { SendReportsSheet } from './SendReportsSheet';
import { FILE_KINDS, FILE_KIND_LABEL, fileSize, fileTitle, openFile, patientFilesApi, type FileKind, type FileTarget, type PatientFile } from '@/lib/patientFiles';

/**
 * Reports, old prescriptions and scans this person uploaded — kept here to send
 * to any doctor later. Shows who each is shared with (and whether the doctor
 * has opened it); stop sharing or delete at any time.
 */
const shortDate = (d: string) => {
  const t = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export function MyUploads({ profileId, name }: { profileId: string; name: string }) {
  const [files, setFiles] = useState<PatientFile[] | null>(null);
  const [ready, setReady] = useState(true);
  const [kind, setKind] = useState<FileKind>('lab');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // "Send to a doctor": any doctor who has this person's record (a visit, a booking, a referral).
  const [doctors, setDoctors] = useState<FileTarget[] | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [sendTo, setSendTo] = useState<FileTarget | null>(null);

  const load = useCallback(() => patientFilesApi.list()
    .then(r => { setFiles(r.files); setReady(r.ready); })
    .catch(e => { setFiles(f => f ?? []); setError(e instanceof Error ? e.message : 'Could not load your files'); }), []);
  useEffect(() => { void load(); }, [load]);

  const mine = (files ?? []).filter(f => !f.profileId || f.profileId === profileId);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy('upload'); setError('');
    try { for (const f of [...list].slice(0, 10)) await patientFilesApi.upload(f, { kind, profileId }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not upload'); }
    finally { setBusy(''); if (input.current) input.current.value = ''; await load(); }
  }
  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setError('');
    try { await fn(); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(''); }
  }
  async function chooseDoctor() {
    setChoosing(true); setDoctors(null); setError('');
    try {
      const seen = new Set<number>();
      setDoctors((await patientFilesApi.targets())
        .filter(t => !t.profileId || t.profileId === profileId)
        .filter(t => (seen.has(t.doctorId) ? false : (seen.add(t.doctorId), true))));
    } catch (e) { setChoosing(false); setError(e instanceof Error ? e.message : 'Could not load your doctors'); }
  }
  async function open(f: PatientFile) {
    try { await openFile(() => patientFilesApi.link(f.id)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not open the file'); }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Uploaded by you{mine.length ? ` (${mine.length})` : ''}</h3>
        {ready && (
          <div className="flex items-center gap-2">
            <select className="input !py-1 !w-auto text-sm" value={kind} onChange={e => setKind(e.target.value as FileKind)} aria-label="What is it?">
              {FILE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <label className={cn('btn-secondary btn-sm cursor-pointer', busy === 'upload' && 'opacity-60 pointer-events-none')}>
              {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload
              <input ref={input} type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={e => { void upload(e.target.files); }} />
            </label>
          </div>
        )}
      </div>
      {ready && mine.length > 0 && (
        <button type="button" className="btn-primary btn-sm w-full sm:w-auto justify-center" onClick={() => { void chooseDoctor(); }}>
          <Send className="w-4 h-4" /> Send to a doctor
        </button>
      )}
      {files === null && <div className="py-3 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {files && !ready && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Uploading files isn't switched on yet — it will appear here shortly. Your other records are not affected.
        </p>
      )}
      {files && mine.length === 0 && (
        <p className="text-sm text-slate-500">Keep {name}'s old reports, prescriptions and scans here, and send them to any doctor who has {name}'s record.</p>
      )}
      <div className="divide-y divide-slate-100">
        {mine.map(f => (
          <div key={f.id} className="py-2.5 flex gap-3">
            {f.mime === 'application/pdf' ? <FileText className="w-5 h-5 text-red-500 flex-none mt-0.5" /> : <ImageIcon className="w-5 h-5 text-sky-600 flex-none mt-0.5" />}
            <div className="flex-1 min-w-0">
              <button type="button" className="font-semibold text-slate-900 hover:text-teal-700 text-left truncate max-w-full" onClick={() => { void open(f); }}>{fileTitle(f)}</button>
              <div className="text-xs text-slate-500">{FILE_KIND_LABEL[f.kind]}{f.docDate ? ` · ${f.docDate}` : ''} · {fileSize(f.size)} · added {new Date(f.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
              {f.sharedWith.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {f.sharedWith.map(s => (
                    <span key={s.doctorId} className="inline-flex items-center gap-1 text-[11px] font-semibold bg-teal-50 text-teal-800 rounded-full pl-2 pr-1 py-0.5">
                      Sent to {s.doctorName}{s.seen ? ' · opened' : ''}
                      <button type="button" className="p-0.5 rounded-full hover:bg-teal-100" aria-label={`Stop sharing with ${s.doctorName}`} title="Stop sharing"
                        disabled={!!busy} onClick={() => { void run(f.id + s.doctorId, () => patientFilesApi.unshare(f.id, s.doctorId)); }}><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button type="button" className="self-start p-1.5 rounded-lg hover:bg-red-50 text-red-500" aria-label={`Delete ${fileTitle(f)}`} disabled={!!busy}
              onClick={() => { if (window.confirm(`Delete “${fileTitle(f)}”? Doctors it was sent to will no longer see it.`)) void run('del' + f.id, () => patientFilesApi.remove(f.id)); }}>
              {busy === 'del' + f.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            </button>
          </div>
        ))}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {choosing && (
        <Modal open onClose={() => setChoosing(false)} title="Send to which doctor?">
          {doctors === null ? <div className="py-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>
            : doctors.length === 0 ? (
              <p className="text-sm text-slate-600">
                No doctor has {name}'s record yet. At the clinic, show {name}'s Vyasa Health ID (on the card above) — the doctor can then open the record, and you can send reports from here.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-slate-600">Doctors who have {name}'s record. Only the doctor you choose, and their clinic team, will see the files.</p>
                {doctors.map(d => (
                  <button key={d.doctorId} type="button" className="w-full text-left rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/50 px-3 py-2.5"
                    onClick={() => { setChoosing(false); setSendTo(d); }}>
                    <div className="font-semibold text-slate-900">Dr. {bareDoctorName(d.doctorName)}</div>
                    <div className="text-xs text-slate-500">{[d.clinicName, d.date ? `${d.bookingId ? 'appointment' : 'last visit'} ${shortDate(d.date)}` : ''].filter(Boolean).join(' · ')}</div>
                  </button>
                ))}
              </div>
            )}
        </Modal>
      )}
      {sendTo && (
        <SendReportsSheet
          booking={{ id: sendTo.bookingId, patientId: sendTo.patientId, doctorId: sendTo.doctorId, doctorName: `Dr. ${bareDoctorName(sendTo.doctorName)}`, date: sendTo.date, profileId, patientName: name }}
          onClose={() => setSendTo(null)} onSent={() => { void load(); }} />
      )}
    </div>
  );
}
