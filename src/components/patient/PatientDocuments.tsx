import { useEffect, useState } from 'react';
import { Check, ExternalLink, Eye, EyeOff, FileText, FolderOpen, Loader2, Pencil, Smartphone, Trash2, Upload, X } from 'lucide-react';
import { FILE_KIND_LABEL, fileTitle, openFile, patientFilesApi, type DoctorFile } from '@/lib/patientFiles';
import { referralsApi, type Referral } from '@/lib/referrals';
import { useAuthStore } from '@/store/useAuthStore';
import { bareDoctorName } from '@/lib/portal';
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
  // What the doctor calls each chosen file — the name the patient sees.
  const [titles, setTitles] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [kind, setKind] = useState<DocKind>('lab');
  const [docDate, setDocDate] = useState(today);
  const [forPatient, setForPatient] = useState(true);
  const [busy, setBusy] = useState('');
  // Files the patient sent from their app (theirs: the clinic opens them, the patient can stop sharing).
  const [sent, setSent] = useState<DoctorFile[]>([]);
  const [show, setShow] = useState<'all' | 'clinic' | 'consult' | 'patient' | 'referral'>('all');
  // Documents a referring doctor sent with a referral to this doctor (opened through the referral).
  const me = useAuthStore(s => s.user?.id);
  const [referred, setReferred] = useState<Referral[]>([]);
  const refFiles = referred.filter(r => r.receivingDoctorId === me && r.status === 'accepted')
    .flatMap(r => (r.packet?.files ?? []).map(f => ({ ...f, referral: r })));

  useEffect(() => {
    let alive = true;
    docsApi.list(patientId).then(d => { if (alive) setDocs(d); }).catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'Could not load documents'); });
    patientFilesApi.forPatient(patientId).then(f => { if (alive) setSent(f); }).catch(() => {});
    referralsApi.forPatient(patientId).then(r => { if (alive) setReferred(r); }).catch(() => {});
    return () => { alive = false; };
  }, [patientId]);

  function choose(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    setFiles(picked);
    // Start empty: a phone's file name ("WhatsApp_Image_…") means nothing to the patient.
    setTitles(picked.map(() => ''));
    setKind(guessKind(picked[0].name, picked[0].type));
  }

  async function upload() {
    if (!files.length) return;
    setBusy('upload');
    const added: PatientDocument[] = [];
    // Left blank: the type and the date, e.g. "Lab report · 17 Dec 2026".
    const fallback = `${DOC_KIND_LABEL[kind]} · ${new Date(`${docDate || today()}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    for (const [i, f] of files.entries()) {
      try {
        const t = (titles[i] ?? '').trim() || (files.length > 1 ? `${fallback} (${i + 1})` : fallback);
        added.push(await docsApi.upload(patientId, f, { title: t, kind, docDate, forPatient }));
      } catch (e) { showToast(`${f.name}: ${e instanceof Error ? e.message : 'could not upload'}`, 'error'); }
    }
    setBusy('');
    if (added.length) {
      setDocs(d => [...added, ...(d ?? [])]);
      setFiles([]); setTitles([]);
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

  async function rename() {
    if (!renaming) return;
    const t = renaming.title.trim();
    if (!t) { showToast('Write a name for the document', 'error'); return; }
    setBusy(`r:${renaming.id}`);
    try {
      const n = await docsApi.update(patientId, renaming.id, { title: t });
      setDocs(list => (list ?? []).map(x => (x.id === n.id ? n : x)));
      setRenaming(null);
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not rename it', 'error'); }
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
        <p className="text-xs text-slate-500">Reports, scans and papers on this patient’s record, photos from consultations, and files the patient sent from their app. Those marked “Patient can see it” are in the patient’s app under Reports.</p>
      </div>
      {!readOnly && (
        <section className="card p-4 space-y-3">
          <h3 className="font-bold text-slate-900 flex items-center gap-2"><Upload className="w-4 h-4 text-teal-600" /> Add a document</h3>
          <label className="flex items-center gap-3 justify-center border-2 border-dashed border-slate-300 rounded-xl px-3 py-4 cursor-pointer hover:border-teal-400 hover:bg-teal-50 transition-all min-w-0">
            <FolderOpen className="w-5 h-5 text-slate-400 flex-none" />
            <span className="text-sm text-slate-600 font-medium min-w-0 break-all">{files.length ? `${files.length} file${files.length === 1 ? '' : 's'} chosen — tap to choose again` : 'Choose reports, scans or papers (photo or PDF)'}</span>
            <input type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { choose(e.target.files); e.target.value = ''; }} />
          </label>
          {files.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
              <div className="sm:col-span-3 space-y-2 min-w-0">
                <span className="text-xs font-semibold text-slate-600">What is it? <span className="font-normal text-slate-500">— the name the patient sees</span></span>
                {files.map((f, i) => (
                  <div key={i} className="min-w-0">
                    <input className="input" value={titles[i] ?? ''} autoFocus={i === 0} maxLength={120}
                      onChange={e => setTitles(ts => ts.map((t, k) => (k === i ? e.target.value : t)))}
                      placeholder="e.g. CBC report, Chest X-ray, Discharge from AMRI" aria-label={`Name for ${f.name}`} />
                    <span className="block text-[11px] text-slate-400 truncate mt-0.5">{f.name}</span>
                  </div>
                ))}
              </div>
              <label className="block min-w-0"><span className="text-xs font-semibold text-slate-600">Type</span>
                <select className="input mt-0.5" value={kind} onChange={e => setKind(e.target.value as DocKind)}>
                  {(Object.keys(DOC_KIND_LABEL) as DocKind[]).map(k => <option key={k} value={k}>{DOC_KIND_LABEL[k]}</option>)}
                </select></label>
              <label className="block min-w-0"><span className="text-xs font-semibold text-slate-600">Date on the document</span>
                <input type="date" className="input mt-0.5" value={docDate} max={today()} onChange={e => setDocDate(e.target.value)} /></label>
              <label className="flex items-center gap-2 text-sm text-slate-700 self-end pb-2">
                <input type="checkbox" className="w-4 h-4 accent-teal-600" checked={forPatient} onChange={e => setForPatient(e.target.checked)} />
                Patient can see it in their app
              </label>
              <div className="sm:col-span-3 flex justify-end gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={() => { setFiles([]); setTitles([]); }} disabled={!!busy}>Cancel</button>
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
      {docs && (docs.length > 0 || sent.length > 0 || refFiles.length > 0) && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {([['all', 'All', docs.length + sent.length + refFiles.length], ['clinic', 'Clinic', docs.filter(d => !d.visitId).length], ['consult', 'Consultation photos', docs.filter(d => d.visitId).length], ['patient', 'Sent by patient', sent.length], ['referral', 'From referrals', refFiles.length]] as const)
            .filter(([k, , n]) => k === 'all' || n > 0).map(([k, label, n]) => (
              <button key={k} type="button" onClick={() => setShow(k)}
                className={cn('rounded-full border px-3 py-1 text-xs font-semibold', show === k ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>
                {label} <span className="font-normal text-slate-400">{n}</span>
              </button>
            ))}
        </div>
      )}
      {sent.length > 0 && (show === 'all' || show === 'patient') && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {sent.map(f => (
            <li key={f.id} className="card p-3 flex gap-3 min-w-0 border-teal-200">
              <div className="w-12 h-12 rounded-lg bg-teal-50 flex items-center justify-center flex-none"><Smartphone className="w-5 h-5 text-teal-600" /></div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start gap-2 min-w-0">
                  <div className="font-semibold text-slate-900 break-words min-w-0">{fileTitle(f)}</div>
                  {f.isNew && <span className="text-[10px] font-bold rounded-full bg-teal-600 text-white px-1.5 py-0.5 flex-none">NEW</span>}
                </div>
                <div className="text-xs text-slate-500">{FILE_KIND_LABEL[f.kind] ?? 'File'}{f.docDate ? ` · dated ${f.docDate.split('-').reverse().join('-')}` : ''}</div>
                <div className="text-[11px] text-teal-700 font-semibold">Sent by the patient · {formatDateTime(f.sharedAt)}</div>
                <div className="flex items-center gap-2 pt-1">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => { void openFile(() => patientFilesApi.doctorLink(f.id)); setSent(l => l.map(x => (x.id === f.id ? { ...x, isNew: false } : x))); }}>
                    <ExternalLink className="w-3.5 h-3.5" /> Open
                  </button>
                  <span className="text-[11px] text-slate-400">The patient's own file — they can stop sharing it.</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {refFiles.length > 0 && (show === 'all' || show === 'referral') && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {refFiles.map(f => (
            <li key={`${f.referral.id}-${f.id}`} className="card p-3 flex gap-3 min-w-0 border-indigo-200">
              <div className="w-12 h-12 rounded-lg bg-indigo-50 flex items-center justify-center flex-none"><FileText className="w-5 h-5 text-indigo-600" /></div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="font-semibold text-slate-900 break-words min-w-0">{f.title}</div>
                <div className="text-[11px] text-indigo-700 font-semibold">From referral · Dr. {bareDoctorName(f.referral.referringDoctorName)}</div>
                <button type="button" className="btn-secondary btn-sm" onClick={() => { void openFile(() => referralsApi.fileLink(f.referral.id, f.id)); }}>
                  <ExternalLink className="w-3.5 h-3.5" /> Open
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {docs && docs.length === 0 && sent.length === 0 && refFiles.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 py-12 text-center text-sm text-slate-400">
          <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" /> No documents yet
        </div>
      )}
      {docs && docs.length > 0 && show !== 'patient' && show !== 'referral' && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {docs.filter(d => show === 'all' || (show === 'consult' ? !!d.visitId : !d.visitId)).map(d => (
            <li key={d.id} className="card p-3 flex gap-3 min-w-0">
              <div className="w-20 sm:w-24 flex-none overflow-hidden">
                <AttachmentThumb patientId={patientId} a={{ id: d.id, fileId: d.id, mime: d.mime, label: d.fileName, type: d.mime.startsWith('image/') ? 'photo' : 'report', uploadedAt: d.uploadedAt }} />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                {renaming?.id === d.id ? (
                  <div className="flex items-center gap-1">
                    <input className="input !py-1 text-sm min-w-0 flex-1" value={renaming.title} autoFocus maxLength={120} aria-label="Document name"
                      onChange={e => setRenaming({ id: d.id, title: e.target.value })}
                      onKeyDown={e => { if (e.key === 'Enter') void rename(); if (e.key === 'Escape') setRenaming(null); }} />
                    <button type="button" className="p-1.5 rounded-lg text-teal-700 hover:bg-teal-50" onClick={() => void rename()} disabled={!!busy} aria-label="Save name">
                      {busy === `r:${d.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    </button>
                    <button type="button" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" onClick={() => setRenaming(null)} aria-label="Cancel"><X className="w-4 h-4" /></button>
                  </div>
                ) : (
                  <div className="flex items-start gap-1 min-w-0">
                    <div className="font-semibold text-slate-900 break-words min-w-0">{d.title}</div>
                    {!readOnly && (
                      <button type="button" className="p-1 -mt-0.5 rounded text-slate-400 hover:text-teal-700 flex-none" onClick={() => setRenaming({ id: d.id, title: d.title })}
                        aria-label={`Rename ${d.title}`} title="Rename — the patient sees this name"><Pencil className="w-3.5 h-3.5" /></button>
                    )}
                  </div>
                )}
                <div className="text-xs text-slate-500">
                  {d.visitId ? 'From a consultation' : DOC_KIND_LABEL[d.kind] ?? 'Document'}{d.docDate ? ` · dated ${d.docDate.split('-').reverse().join('-')}` : ''}
                </div>
                <div className="text-[11px] text-slate-400 break-words">Added {formatDateTime(d.uploadedAt)}{d.uploadedBy ? ` by ${d.uploadedBy}` : ''}</div>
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
