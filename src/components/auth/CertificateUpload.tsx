import { useRef, useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CertificateFile { name: string; data: string; type: string; size: number; preview: string }

const MAX = 5 * 1024 * 1024;
const MIN_SIDE = 300; // pixels — smaller pictures can't be read
const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * The doctor's medical registration certificate: PDF or a photo, up to 5 MB.
 * On a phone, "Upload" also offers the camera.
 */
export function CertificateUpload({ value, onChange, error, label = 'Upload your registration certificate', what = 'certificate' }: {
  value: CertificateFile | null;
  onChange: (f: CertificateFile | null) => void;
  error?: string;
  /** Button text, e.g. "Upload the drug licence". */
  label?: string;
  /** One word used in messages, e.g. "licence". */
  what?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');

  function pick(file: File | undefined) {
    setProblem('');
    if (!file) return;
    if (!TYPES.includes(file.type)) { setProblem('Choose a PDF, JPG or PNG file'); return; }
    if (file.size > MAX) { setProblem('The file must be 5 MB or smaller — a phone photo works well'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      const done = () => onChange({ name: file.name, type: file.type, size: file.size, data: url.split(',')[1] ?? '', preview: file.type.startsWith('image/') ? url : '' });
      if (!file.type.startsWith('image/')) { done(); return; }
      // A picture must be big enough to read (an accidental tiny screenshot isn't).
      const img = new Image();
      img.onload = () => {
        if (Math.min(img.naturalWidth, img.naturalHeight) < MIN_SIDE) setProblem(`This picture is too small to read — upload a clear photo or scan of the whole ${what}`);
        else done();
      };
      img.onerror = () => setProblem('Could not open that picture — please try another');
      img.src = url;
    };
    reader.onerror = () => setProblem('Could not read that file — please try another');
    reader.readAsDataURL(file);
  }

  const shown = problem || error;
  return (
    <div>
      <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden"
        onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} aria-label={label} />
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
          {value.preview
            ? <img src={value.preview} alt="" className="w-14 h-14 rounded-lg object-cover border border-white flex-none" />
            : <span className="w-14 h-14 rounded-lg bg-white border border-emerald-100 flex items-center justify-center flex-none"><FileText className="w-6 h-6 text-emerald-700" /></span>}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">{value.name}</div>
            <div className="text-xs text-slate-500">{kb(value.size)} · attached</div>
          </div>
          <button type="button" onClick={() => input.current?.click()} className="text-xs font-semibold text-teal-700 hover:underline">Change</button>
          <button type="button" onClick={() => onChange(null)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white" aria-label={`Remove ${what}`}><X className="w-4 h-4" /></button>
        </div>
      ) : (
        <button type="button" onClick={() => input.current?.click()}
          className={cn('w-full flex items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 text-left transition-colors',
            shown ? 'border-red-300 bg-red-50/40' : 'border-slate-300 hover:border-teal-400 hover:bg-teal-50/40')}>
          <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Upload className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-slate-800">{label}</span>
            <span className="block text-xs text-slate-500">PDF or a clear photo · up to 5 MB</span>
          </span>
        </button>
      )}
      {shown && <p className="mt-1 text-xs font-semibold text-red-600">{shown}</p>}
    </div>
  );
}
