import { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePatientFiles } from '@/hooks/usePatientFiles';
import { PatientFilesModal } from './PatientFilesModal';

/** "📎 3" on the consult screen: reports the patient sent, one tap to open — without leaving the prescription. */
export function PatientFilesChip({ patientId, name }: { patientId: string; name: string }) {
  const { files } = usePatientFiles(patientId);
  const [open, setOpen] = useState(false);
  if (!files.length) return null;
  const fresh = files.some(f => f.isNew);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={`${files.length} report${files.length === 1 ? '' : 's'} from the patient`}
        className={cn('flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-bold flex-shrink-0 border',
          fresh ? 'bg-amber-100 text-amber-900 border-amber-200 animate-pulse' : 'bg-white text-slate-700 border-slate-200')}>
        <Paperclip className="w-3 h-3" /> {files.length}<span className="hidden sm:inline"> report{files.length === 1 ? '' : 's'}</span>
      </button>
      {open && <PatientFilesModal patientId={patientId} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
