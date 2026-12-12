import { useEffect, useRef, useState } from 'react';
import { Camera, FileUp, FlaskConical, Pill, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { shrinkImage } from '@/lib/image';
import { portalApi, type PatientProfile } from '@/lib/portal';
import { OrderSheet } from './OrderSheet';

const MAX = 8 * 1024 * 1024;

/**
 * A prescription from outside Vyasa: take a photo (or pick a PDF), choose
 * medicines or tests and who it is for, then send it to nearby pharmacies or
 * labs for quotes — the same order sheet as a Vyasa prescription.
 */
export function UploadPrescription({ className, compact = false }: { className?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <button type="button" className={cn('btn-secondary btn-sm', className)} onClick={() => setOpen(true)}><FileUp className="w-3.5 h-3.5" /> Upload a prescription</button>
      ) : (
        <button type="button" onClick={() => setOpen(true)}
          className={cn('w-full text-left rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 to-white p-4 flex items-center gap-3 hover:border-teal-300', className)}>
          <span className="w-11 h-11 rounded-xl bg-teal-600 text-white flex items-center justify-center flex-none"><Camera className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-bold text-slate-900">Upload a prescription</span>
            <span className="block text-xs text-slate-600">Got a paper prescription? Snap it — nearby pharmacies and labs reply with a price.</span>
          </span>
        </button>
      )}
      {open && <UploadSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function UploadSheet({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [accountPhone, setAccountPhone] = useState('');
  const [profileId, setProfileId] = useState('');
  const [kind, setKind] = useState<'pharmacy' | 'lab'>('pharmacy');
  const [file, setFile] = useState<{ name: string; data: string; preview: string } | null>(null);
  const [err, setErr] = useState('');
  const [reading, setReading] = useState(false);
  const [next, setNext] = useState(false);

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => {
      if (!alive) return;
      const list = m.profiles ?? [];
      setProfiles(list); setAccountPhone(m.account.phone ?? '');
      setProfileId((list.find(p => p.relation === 'self') ?? list[0])?.id ?? '');
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  async function pick(f: File | undefined) {
    setErr('');
    if (!f) return;
    const okType = f.type === 'application/pdf' || /^image\/(png|jpe?g|webp)$/.test(f.type);
    if (!okType) { setErr('Choose a photo (JPG / PNG) or a PDF'); return; }
    setReading(true);
    try {
      let dataUrl: string;
      // Phone photos are big: shrink them, but keep them easy to read.
      if (f.type.startsWith('image/') && f.size > 1.2 * 1024 * 1024) dataUrl = await shrinkImage(f, 2200, 0.85);
      else {
        if (f.size > MAX) { setErr('The file must be 8 MB or smaller'); return; }
        dataUrl = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error('Could not read the file')); r.readAsDataURL(f); });
      }
      setFile({ name: f.name, data: dataUrl.split(',')[1] ?? '', preview: dataUrl.startsWith('data:image') ? dataUrl : '' });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read the file'); }
    finally { setReading(false); }
  }

  const who = profiles.find(p => p.id === profileId);
  if (next && file) {
    return <OrderSheet kind={kind} upload={file} profileId={profileId || undefined} defaultPhone={who?.phone || accountPhone} onClose={onClose} />;
  }

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[92svh] flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><FileUp className="w-5 h-5 text-teal-600" /> Upload a prescription</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" aria-label="Prescription photo or PDF"
            onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          {file ? (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
              {file.preview ? <img src={file.preview} alt="" className="w-16 h-16 rounded-lg object-cover" /> : <span className="w-16 h-16 rounded-lg bg-white border flex items-center justify-center text-xs font-bold text-slate-500">PDF</span>}
              <div className="flex-1 min-w-0"><div className="text-sm font-semibold text-slate-900 truncate">{file.name}</div><div className="text-xs text-slate-500">Make sure the medicines / tests are readable</div></div>
              <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => input.current?.click()}>Change</button>
            </div>
          ) : (
            <button type="button" onClick={() => input.current?.click()} disabled={reading}
              className="w-full rounded-2xl border-2 border-dashed border-slate-300 hover:border-teal-400 hover:bg-teal-50/40 p-6 flex flex-col items-center gap-2 text-slate-600">
              <Camera className="w-8 h-8 text-teal-600" />
              <span className="font-semibold text-slate-800">{reading ? 'Reading…' : 'Take a photo or choose a file'}</span>
              <span className="text-xs">Photo of the paper prescription, or a PDF · up to 8 MB</span>
            </button>
          )}

          <div>
            <span className="label">What do you need?</span>
            <div className="grid grid-cols-2 gap-2">
              {([['pharmacy', 'Medicines', Pill], ['lab', 'Tests', FlaskConical]] as const).map(([k, l, Icon]) => (
                <button key={k} type="button" onClick={() => setKind(k)}
                  className={cn('rounded-xl border-2 p-3 flex items-center gap-2 text-sm font-semibold', kind === k ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600')}>
                  <Icon className="w-4 h-4" /> {l} <span className="text-xs font-normal text-slate-500">({k === 'lab' ? 'lab' : 'pharmacy'})</span>
                </button>
              ))}
            </div>
          </div>

          {profiles.length > 1 && (
            <div>
              <label className="label" htmlFor="up-who">For</label>
              <select id="up-who" className="input" value={profileId} onChange={e => setProfileId(e.target.value)}>
                {profiles.map(p => <option key={p.id} value={p.id}>{p.name}{p.relation === 'self' ? ' (you)' : ''}</option>)}
              </select>
            </div>
          )}
          {err && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{err}</div>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!file || reading} onClick={() => setNext(true)}>Choose {kind === 'lab' ? 'labs' : 'pharmacies'}</button>
        </div>
      </div>
    </div>
  );
}
