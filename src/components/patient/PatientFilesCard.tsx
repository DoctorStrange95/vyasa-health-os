import { useState } from 'react';
import { FileText, ImageIcon, Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FILE_KIND_LABEL, fileSize, fileTitle, patientFilesApi, type DoctorFile } from '@/lib/patientFiles';
import { FileViewer } from '@/components/ui/FileViewer';
import { usePatientFiles } from '@/hooks/usePatientFiles';

const when = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** The list itself — used in the patient's profile, a booking, and the consult screen. */
export function PatientFileList({ files, onOpened, compact = false }: { files: DoctorFile[]; onOpened?: (id: string) => void; compact?: boolean }) {
  // Opens over the page (the consultation stays underneath), not in another tab.
  const [viewing, setViewing] = useState<DoctorFile | null>(null);
  function open(f: DoctorFile) { setViewing(f); onOpened?.(f.id); }
  return (
    <div className="space-y-1">
      {files.map(f => (
        <button key={f.id} type="button" onClick={() => open(f)}
          className={cn('w-full text-left flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50', f.isNew && 'bg-amber-50/60')}>
          {f.mime === 'application/pdf' ? <FileText className="w-4 h-4 text-red-500 flex-none" /> : <ImageIcon className="w-4 h-4 text-sky-600 flex-none" />}
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-slate-900 truncate">{fileTitle(f)}</span>
            {!compact && <span className="block text-[11px] text-slate-500">{FILE_KIND_LABEL[f.kind]}{f.docDate ? ` · ${f.docDate}` : ''} · {fileSize(f.size)} · sent {when(f.sharedAt)}{f.sharedWith ? ` to ${f.sharedWith}` : ''}</span>}
          </span>
          {f.isNew && <span className="text-[10px] font-bold text-amber-800 bg-amber-100 rounded-full px-1.5 py-0.5 flex-none">NEW</span>}
        </button>
      ))}
      {viewing && <FileViewer title={fileTitle(viewing)} mime={viewing.mime} getLink={() => patientFilesApi.doctorLink(viewing.id)} onClose={() => setViewing(null)} />}
    </div>
  );
}

/** "From the patient" on the doctor's patient profile. */
export function PatientFilesCard({ patientId }: { patientId: string }) {
  const { files, setFiles } = usePatientFiles(patientId);
  if (!files.length) return null;
  const fresh = files.filter(f => f.isNew).length;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-slate-100">
        <Paperclip className="w-4 h-4 text-teal-600" /><h3 className="text-sm font-bold text-slate-800">From the patient</h3>
        <span className="text-xs text-slate-500">· reports, old prescriptions, scans</span>
        {fresh > 0 && <span className="ml-auto text-[11px] font-bold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">{fresh} new</span>}
      </header>
      <div className="p-2">
        <PatientFileList files={files} onOpened={id => setFiles(xs => xs.map(x => (x.id === id ? { ...x, isNew: false } : x)))} />
      </div>
    </section>
  );
}
