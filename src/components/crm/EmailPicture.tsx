import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { campaignApi } from '@/lib/crm';

const MAX_BYTES = 3 * 1024 * 1024;
const WIDTH = 1200; // twice the email's width: sharp on phones, still small

/**
 * Makes the picture email-ready: no wider than 1200 px, and PNG or JPG (some email apps
 * can't show WebP). An animated GIF is kept as it is.
 */
async function prepare(file: File): Promise<string> {
  const asData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('Could not read the picture')); r.readAsDataURL(b); });
  if (file.type === 'image/gif') {
    if (file.size > MAX_BYTES) throw new Error('This GIF is over 3 MB — use a smaller one');
    return asData(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That file is not a picture we can use')); i.src = url; });
    const scale = Math.min(1, WIDTH / img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d')!;
    const png = file.type === 'image/png';
    if (!png) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    let data = c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88);
    if (data.length * 0.75 > MAX_BYTES) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); data = c.toDataURL('image/jpeg', 0.85); }
    if (data.length * 0.75 > MAX_BYTES) throw new Error('The picture is still over 3 MB — use a smaller one');
    return data;
  } finally { URL.revokeObjectURL(url); }
}

/** An optional picture across the top of an email: add, see, describe, remove. */
export function EmailPicture({ url, alt, onChange }: { url: string; alt: string; onChange: (v: { url: string; alt: string }) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const data = await prepare(file);
      const r = await campaignApi.uploadImage(data, file.name);
      onChange({ url: r.url, alt: alt || '' });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not add the picture'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-slate-500">Picture at the top (optional)</div>
      {url ? (
        <div className="rounded-2xl border border-slate-200 overflow-hidden">
          <img src={url} alt={alt || 'Email picture'} className="block w-full max-h-64 object-contain bg-slate-50" />
          <div className="p-2.5 space-y-2 border-t border-slate-100">
            <label className="block text-[11px] font-semibold text-slate-500">Describe the picture (shown when pictures are turned off)
              <input className="input mt-1" maxLength={150} placeholder="e.g. Happy New Year from Vyasa" value={alt} onChange={e => onChange({ url, alt: e.target.value })} /></label>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />} Change
              </button>
              <button type="button" className="btn-secondary btn-sm text-red-600" disabled={busy} onClick={() => onChange({ url: '', alt: '' })}><Trash2 className="w-3.5 h-3.5" /> Remove</button>
            </div>
          </div>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()}
          className="w-full rounded-2xl border-2 border-dashed border-slate-200 hover:border-teal-400 px-4 py-4 text-sm text-slate-600 flex items-center justify-center gap-2">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4 text-teal-600" />}
          {busy ? 'Adding the picture…' : 'Add a picture (JPG, PNG or GIF · about 1200 px wide is best)'}
        </button>
      )}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={e => { void pick(e.target.files?.[0]); }} />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-[11px] text-slate-400">Use your own design. Keep the main words in the message too: many email apps hide pictures until the reader taps “show images”.</p>
    </div>
  );
}
