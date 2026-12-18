import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, X } from 'lucide-react';

/**
 * A report, photo or PDF shown over the page — the consultation stays where it
 * is underneath; Close brings the doctor straight back. "Open in a new tab" is
 * there for a PDF the phone cannot show inside the app.
 */
export function FileViewer({ title, mime, getLink, onClose }: {
  title: string; mime: string; getLink: () => Promise<{ url: string }>; onClose: () => void;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    getLink().then(r => { if (alive) setUrl(r.url); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not open the file'); });
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const pdf = mime === 'application/pdf';
  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex flex-col" role="dialog" aria-label={title} onClick={onClose}>
      <div className="flex items-center gap-2 bg-white px-3 py-2.5 shadow" onClick={e => e.stopPropagation()}>
        <span className="font-semibold text-slate-900 text-sm truncate flex-1">{title}</span>
        {url && <a href={url} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><ExternalLink className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Open in a new tab</span></a>}
        <button type="button" onClick={onClose} className="btn-primary btn-sm"><X className="w-4 h-4" /> Close</button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4" onClick={e => e.stopPropagation()}>
        {error ? <div className="rounded-xl bg-white px-4 py-3 text-sm text-red-700">{error}</div>
          : !url ? <Loader2 className="w-8 h-8 animate-spin text-white" />
          : pdf ? <iframe src={url} title={title} className="w-full h-full rounded-lg bg-white" />
          : <img src={url} alt={title} className="max-w-full max-h-full object-contain rounded-lg bg-white" />}
      </div>
    </div>
  );
}
