import { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PatientFilesModal } from './PatientFilesModal';

/** "📎 2 reports" on a schedule row — tap to read them. Amber while some are unopened. */
export function FilesBadge({ patientId, name, count, fresh = 0 }: { patientId: string; name: string; count: number; fresh?: number }) {
  const [open, setOpen] = useState(false);
  if (!count) return null;
  return (
    <>
      <button type="button" onClick={e => { e.stopPropagation(); setOpen(true); }}
        title={fresh ? `${fresh} new report${fresh === 1 ? '' : 's'} from the patient` : 'Reports from the patient'}
        className={cn('inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold border',
          fresh ? 'bg-amber-100 text-amber-900 border-amber-200' : 'bg-slate-50 text-slate-700 border-slate-200')}>
        <Paperclip className="w-3 h-3" /> {count} report{count === 1 ? '' : 's'}{fresh ? ' · new' : ''}
      </button>
      {open && <PatientFilesModal patientId={patientId} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
