import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { usePatientFiles } from '@/hooks/usePatientFiles';
import { PatientFileList } from './PatientFilesCard';

/** Reports a patient sent, in a pop-up (from a booking card or the consult screen). */
export function PatientFilesModal({ patientId, name, onClose }: { patientId: string; name: string; onClose: () => void }) {
  const { files, setFiles, loaded } = usePatientFiles(patientId);
  return (
    <Modal open onClose={onClose} title={`From ${name}`} footer={<button type="button" className="btn-secondary" onClick={onClose}>Close</button>}>
      <p className="text-xs text-slate-500 mb-2">Reports, old prescriptions and scans the patient sent. Tap one to open it.</p>
      {!loaded ? <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>
        : files.length ? <PatientFileList files={files} onOpened={id => setFiles(xs => xs.map(x => (x.id === id ? { ...x, isNew: false } : x)))} />
        : <p className="text-sm text-slate-500">Nothing shared right now — the patient may have withdrawn it.</p>}
    </Modal>
  );
}
