import { useState } from 'react';
import { Check, FileText, Loader2, Printer, Trash2, Upload, X } from 'lucide-react';
import { benchApi, printLabReport, sampleReport, type Bench, type BenchSettings } from '@/lib/labBench';
import { shrinkImage } from '@/lib/image';
import { cn } from '@/lib/utils';

/**
 * The lab's report settings: what its printed reports say at the top (name,
 * logo, address, NABL…) and bottom (pathologist and signature), how it prints
 * by default (its letterhead on Vyasa, or its own printed pad with blank
 * margins), and the test formats it has saved.
 */
export function LabReportSettings({ bench, onClose, onSaved }: { bench: Bench; onClose: () => void; onSaved: (b: Bench) => void }) {
  const [s, setS] = useState<BenchSettings>(bench.settings);
  const [formats, setFormats] = useState(bench.formats);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (patch: Partial<BenchSettings>) => setS(x => ({ ...x, ...patch }));
  // What prints when a field is left blank: the lab's profile.
  const shown: BenchSettings = { ...s, name: s.name || bench.header.name, address: s.address || bench.header.address,
    phone: s.phone || bench.header.phone, nabl: s.nabl || bench.header.nabl, licence: s.licence || bench.header.licence,
    logoUrl: s.logoUrl || bench.header.logoUrl };

  async function pick(field: 'logoUrl' | 'signatureUrl', f?: File) {
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) { setErr('Choose a PNG or JPG picture'); return; }
    try { set({ [field]: await shrinkImage(f, field === 'logoUrl' ? 320 : 400, 0.9) }); setErr(''); }
    catch { setErr('Could not read that picture'); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await benchApi.saveSettings(s);
      onSaved({ ...bench, settings: r.settings, header: r.header, formats });
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  async function forget(key: string) {
    const f = formats[key];
    if (!f || !window.confirm(`Forget the saved parameters and ranges for ${f.name}?`)) return;
    try { setFormats((await benchApi.saveFormat(f.name, [])).formats); }
    catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Could not remove'); }
  }

  const field = (id: keyof BenchSettings, label: string, placeholder = '', hint = '') => (
    <label className="block">
      <span className="text-xs font-semibold text-slate-600">{label}</span>
      <input id={`lrs-${id}`} className="input mt-0.5" value={String(s[id] ?? '')} placeholder={placeholder}
        onChange={e => set({ [id]: e.target.value } as Partial<BenchSettings>)} />
      {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
    </label>
  );

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <form onSubmit={save} onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><FileText className="w-5 h-5 text-teal-600" /> Lab report settings</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-5 py-4 space-y-5">
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">How reports print</h3>
            <div className="grid sm:grid-cols-2 gap-2">
              {([['vyasa', 'Lab letterhead', 'Your name, logo and address at the top, “Powered by Vyasa”'],
                 ['pad', 'Own printed pad', 'Nothing at the top or bottom — print on your pre-printed paper']] as const).map(([k, t, d]) => (
                <button key={k} type="button" onClick={() => set({ format: k })}
                  className={cn('text-left rounded-xl border p-3', s.format === k ? 'border-teal-500 bg-teal-50 ring-1 ring-teal-500' : 'border-slate-200 hover:border-slate-300')}>
                  <div className="font-semibold text-sm text-slate-900">{t}</div>
                  <div className="text-xs text-slate-500">{d}</div>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="text-xs font-semibold text-slate-600">Pad: blank space at top (mm)</span>
                <input className="input mt-0.5" type="number" min={0} max={120} value={s.padTopMm} onChange={e => set({ padTopMm: Number(e.target.value) || 0 })} /></label>
              <label className="block"><span className="text-xs font-semibold text-slate-600">Pad: blank space at bottom (mm)</span>
                <input className="input mt-0.5" type="number" min={0} max={120} value={s.padBottomMm} onChange={e => set({ padBottomMm: Number(e.target.value) || 0 })} /></label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary btn-sm" onClick={() => printLabReport(sampleReport(shown), 'vyasa')}><Printer className="w-4 h-4" /> Sample on letterhead</button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => printLabReport(sampleReport(shown), 'pad')}><Printer className="w-4 h-4" /> Sample on own pad</button>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Letterhead</h3>
            <div className="flex items-center gap-3">
              <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                {shown.logoUrl ? <img src={shown.logoUrl} alt="Lab logo" className="w-full h-full object-contain" /> : <span className="text-[10px] text-slate-400">No logo</span>}
              </div>
              <label className="btn-secondary btn-sm cursor-pointer"><Upload className="w-4 h-4" /> {s.logoUrl ? 'Change logo' : 'Upload logo'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => pick('logoUrl', e.target.files?.[0])} /></label>
              {s.logoUrl && <button type="button" className="text-xs text-red-600 font-semibold" onClick={() => set({ logoUrl: '' })}>Remove</button>}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {field('name', 'Lab name', bench.header.name)}
              {field('tagline', 'Line under the name', 'e.g. Pathology · Biochemistry · Microbiology')}
              {field('address', 'Address', bench.header.address)}
              {field('phone', 'Phone', bench.header.phone)}
              {field('email', 'Email')}
              {field('nabl', 'NABL no.', bench.header.nabl)}
              {field('licence', 'Licence no.', bench.header.licence)}
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Signatures</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {field('pathologist', 'Pathologist / signing doctor', 'e.g. Dr. A. Sharma')}
              {field('qualification', 'Qualification', 'e.g. MD (Pathology)')}
              {field('regNo', 'Registration no.')}
              {field('technician', 'Lab technician name', '', 'Blank: the person who approves the report')}
            </div>
            <div className="flex items-center gap-3">
              <div className="w-40 h-12 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                {s.signatureUrl ? <img src={s.signatureUrl} alt="Signature" className="h-full object-contain" /> : <span className="text-[10px] text-slate-400">No signature</span>}
              </div>
              <label className="btn-secondary btn-sm cursor-pointer"><Upload className="w-4 h-4" /> Signature picture
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => pick('signatureUrl', e.target.files?.[0])} /></label>
              {s.signatureUrl && <button type="button" className="text-xs text-red-600 font-semibold" onClick={() => set({ signatureUrl: '' })}>Remove</button>}
            </div>
            {field('footer', 'Note at the bottom', 'e.g. Sample collection 7 am – 9 pm, home collection available')}
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-800">Saved test formats</h3>
            <p className="text-xs text-slate-500">Parameters, units and normal ranges you saved while entering results. They fill in by themselves next time.</p>
            {Object.keys(formats).length === 0
              ? <p className="text-xs text-slate-400">None yet.</p>
              : <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {Object.entries(formats).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, f]) => (
                    <li key={k} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <span className="font-semibold text-slate-800">{f.name}</span>
                      <span className="text-xs text-slate-500 truncate flex-1">{f.params.map(p => p.name).join(', ')}</span>
                      <button type="button" className="p-1 text-slate-400 hover:text-red-600" onClick={() => forget(k)} aria-label={`Forget ${f.name}`}><Trash2 className="w-4 h-4" /></button>
                    </li>
                  ))}
                </ul>}
          </section>
          {err && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{err}</div>}
        </div>

        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2 sticky bottom-0 bg-white">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save</button>
        </div>
      </form>
    </div>
  );
}
