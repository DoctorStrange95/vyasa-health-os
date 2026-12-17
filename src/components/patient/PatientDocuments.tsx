import { useEffect, useState } from 'react';
import { Eye, EyeOff, FileText, FolderOpen, Loader2, Trash2, Upload } from 'lucide-react';
import { docsApi, DOC_KIND_LABEL, type DocKind, type PatientDocument } from '@/lib/visitFiles';
import { AttachmentThumb } from './AttachmentThumb';
import { useAppStore } from '@/store/useAppStore';
import { cn, formatDateTime } from '@/lib/utils';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const guessKind = (name: string, mime: string): DocKind =>
  /x-?ray|scan|usg|ct|mri|echo|ecg/i.test(name) ? 'scan' : /report|lab|cbc|blood|test/i.test(name) ? 'lab' : mime.startsWith('image/') ? 'photo' : 'other';

/**
 * The patient's documents: reports, scans and papers a doctor uploaded to the
 * record (any time), and photos attached in consultations. Each one can be shown
 * in the patient's app, or kept for the clinic only. A file uploaded by mistake
 * is deleted — from file storage too.
 */
export function PatientDocuments({ patientId, readOnly }: { patientId: string; readOnly?: boolean }) {
  const showToast = useAppStore(s => s.showToast);
  const [docs, setDocs] = useState<PatientDocument[] | null>(null);
  const [err, setErr] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<DocKind>('lab');
  const [docDate, setDocDate] = useState(today);
  const [forPatient, setForPatient] = useState(true);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let alive = true;
    docsApi.list(patientId).then(d => { if (alive) setDocs(d); }).catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'Could not load documents'); });
    return () => { alive = false; };
  }, [patientId]);

  function choose(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    setFiles(picked);
    if (picked.length === 1) setTitle(picked[0].name.replace(/\.[a-z0-9]+$/i, ''));
    setKind(guessKind(picked[0].name, picked[0].type));
  }

  async function upload() {
    if (!files.length) return;
    setBusy('upload');
    const added: PatientDocument[] = [];
    for (const f of files) {
      try {
        added.push(await docsApi.upload(patientId, f, { title: files.length === 1 ? title.trim() : '', kind, docDate, forPatient }));
      } catch (e) { showToast(`${f.name}: ${e instanceof Error ? e.message : 'could not upload'}`, 'error'); }
    }
    setBusy('');
    if (added.length) {
      setDocs(d => [...added, ...(d ?? [])]);
      setFiles([]); setTitle('');
      showToast(`${added.length} document${added.length === 1 ? '' : 's'} saved${forPatient ? ' — the patient can see them in their app' : ''}`, 'success');
    }
  }

  async function toggle(d: PatientDocument) {
    setBusy(`t:${d.id}`);
    try {
      const n = await docsApi.update(patientId, d.id, { forPatient: !d.forPatient });
      setDocs(list => (list ?? []).map(x => (x.id === d.id ? n : x)));
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not change it', 'error'); }
    finally { setBusy(''); }
  }

  async function remove(d: PatientDocument) {
    if (!window.confirm(`Delete “${d.title}”? Use this for a file uploaded by mistake — it is removed for good${d.forPatient ? ', also from the patient’s app' : ''}.`)) return;
    setBusy(`d:${d.id}`);
    try {
      await docsApi.remove(patientId, d.id);
      setDocs(list => (list ?? []).filter(x => x.id !== d.id));
      showToast('Document deleted', 'success');
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not delete it', 'error'); }
    finally { setBusy(''); }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-bold text-slate-900">Reports &amp; documents</h2>
        <p className="text-xs text-slate-500">Reports, scans and papers on this patient’s record. Those marked “Patient can see it” are in the patient’s app under Reports.</p>
      </div>
      {!readOnly && (
        <section className="card p-4 space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2"><Upload className="w-4 h-4 text-teal-600" /> Add a document</h3>
          <label className="flex items-center gap-3 justify-center border-2 border-dashed border-slate-300 rounded-xl py-4 cursor-pointer hover:border-teal-400 hover:bg-teal-50 transition-all">
            <FolderOpen className="w-5 h-5 text-slate-400" />
            <span className="text-sm text-slate-600 font-medium">{files.length ? files.map(f => f.name).join(', ') : 'Choose reports, scans or papers (photo or PDF)'}</span>
            <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { choose(e.target.files); e.target.value = ''; }} />
          </label>
          {files.length > 0 && (
            <div className="grid sm:grid-cols-3 gap-3">
              {files.length === 1 && (
                <label className="block sm:col-span-3"><span className="text-xs font-semibold text-slate-600">Title</span>
                  <input className="input mt-0.5" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. CBC report, Chest X-ray" /></label>
              )}
              <label className="block"><span className="text-xs font-semibold text-slate-600">Type</span>
                <select className="input mt-0.5" value={kind} onChange={e => setKind(e.target.value as DocKind)}>
                  {(Object.keys(DOC_KIND_LABEL) as DocKind[]).map(k => <option key={k} value={k}>{DOC_KIND_LABEL[k]}</option>)}
                </select></label>
              <label className="block"><span className="text-xs font-semibold text-slate-600">Date on the document</span>
                <input type="date" className="input mt-0.5" value={docDate} max={today()} onChange={e => setDocDate(e.target.value)} /></label>
              <label className="flex items-center gap-2 text-sm text-slate-700 self-end pb-2">
                <input type="checkbox" className="w-4 h-4 accent-teal-600" checked={forPatient} onChange={e => setForPatient(e.target.checked)} />
                Patient can see it in their app
              </label>
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={() => setFiles([])} disabled={!!busy}>Cancel</button>
                <button type="button" className="btn-primary btn-sm" onClick={upload} disabled={!!busy}>
                  {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Save {files.length > 1 ? `${files.length} documents` : 'document'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {err && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{err}</div>}
      {!docs && !err && <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {docs && docs.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 py-12 text-center text-sm text-slate-400">
          <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" /> No documents yet
        </div>
      )}
      {docs && docs.length > 0 && (
        <ul className="grid sm:grid-cols-2 gap-3">
          {docs.map(d => (
            <li key={d.id} className="card p-3 flex gap-3">
              <div className="w-24 flex-none">
                <AttachmentThumb patientId={patientId} a={{ id: d.id, fileId: d.id, mime: d.mime, label: d.fileName, type: d.mime.startsWith('image/') ? 'photo' : 'report', uploadedAt: d.uploadedAt }} />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-semibold text-slate-900 truncate" title={d.title}>{d.title}</div>
                <div className="text-xs text-slate-500">
                  {d.visitId ? 'From a consultation' : DOC_KIND_LABEL[d.kind] ?? 'Document'}{d.docDate ? ` · dated ${d.docDate.split('-').reverse().join('-')}` : ''}
                </div>
                <div className="text-[11px] text-slate-400">Added {formatDateTime(d.uploadedAt)}{d.uploadedBy ? ` by ${d.uploadedBy}` : ''}</div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {readOnly ? (
                    <span className={cn('text-[11px] font-semibold', d.forPatient ? 'text-teal-700' : 'text-slate-500')}>{d.forPatient ? 'Patient can see it' : 'Clinic only'}</span>
                  ) : (
                    <button type="button" onClick={() => toggle(d)} disabled={!!busy}
                      className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold', d.forPatient ? 'border-teal-300 bg-teal-50 text-teal-800' : 'border-slate-300 text-slate-600')}
                      title={d.forPatient ? 'Hide from the patient' : 'Show to the patient in their app'}>
                      {busy === `t:${d.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : d.forPatient ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      {d.forPatient ? 'Patient can see it' : 'Clinic only'}
                    </button>
                  )}
                  {!readOnly && d.canDelete && (
                    <button type="button" onClick={() => remove(d)} disabled={!!busy} aria-label={`Delete ${d.title}`}
                      className="ml-auto p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50">
                      {busy === `d:${d.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
