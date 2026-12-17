import { useEffect, useState } from 'react';
import { FileText, ImageOff, Loader2 } from 'lucide-react';
import { visitFileLink } from '@/lib/visitFiles';
import type { AttachmentEntry } from '@/types';
import { cn } from '@/lib/utils';

const isPicture = (a: AttachmentEntry) => a.type === 'photo' || a.type === 'xray' || !!a.mime?.startsWith('image/');

/**
 * One attached photo or report: a thumbnail that opens the file. Works for files
 * in storage (fileId) and for older consultations that kept the picture inline.
 */
export function AttachmentThumb({ patientId, a, className }: { patientId: string; a: AttachmentEntry; className?: string }) {
  const [url, setUrl] = useState<string | null>(a.dataUrl ?? null);
  const [failed, setFailed] = useState(false);
  const picture = isPicture(a);

  useEffect(() => {
    if (a.dataUrl || !a.fileId || !picture) return;
    let live = true;
    visitFileLink(patientId, a.fileId).then(u => { if (live) setUrl(u); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [patientId, a.fileId, a.dataUrl, picture]);

  function open() {
    if (a.dataUrl) { window.open(a.dataUrl, '_blank', 'noopener'); return; }
    if (!a.fileId) return;
    const w = window.open('', '_blank');
    visitFileLink(patientId, a.fileId).then(u => { if (w) w.location.href = u; else window.location.href = u; }).catch(() => w?.close());
  }

  return (
    <button type="button" onClick={open} title={a.label}
      className={cn('block w-full text-left rounded-xl overflow-hidden border border-slate-200 hover:border-teal-400 transition-colors bg-slate-50', className)}>
      <div className="w-full h-20 flex items-center justify-center">
        {picture && url ? <img src={url} alt={a.label} className="w-full h-20 object-cover" onError={() => setFailed(true)} />
          : picture && !failed && a.fileId ? <Loader2 className="w-5 h-5 animate-spin text-slate-300" />
          : picture ? <ImageOff className="w-5 h-5 text-slate-300" />
          : <FileText className="w-6 h-6 text-slate-400" />}
      </div>
      <div className="text-[11px] text-slate-600 px-2 py-1 truncate border-t border-slate-100 bg-white">{a.label}</div>
    </button>
  );
}
