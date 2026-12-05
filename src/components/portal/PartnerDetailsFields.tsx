import { useState } from 'react';
import { Crosshair, Plus, Trash2 } from 'lucide-react';
import { STATES, type LabTest, type PartnerInfo } from '@/lib/portal';

/** Business details of a pharmacy or lab — used at sign-up and on its home page. */
export function PartnerDetailsFields({ value: p, onChange }: { value: PartnerInfo; onChange: (p: PartnerInfo) => void }) {
  const lab = p.kind === 'lab';
  const [locating, setLocating] = useState('');
  const set = <K extends keyof PartnerInfo>(k: K, v: PartnerInfo[K]) => onChange({ ...p, [k]: v });
  const text = (k: 'name' | 'contactName' | 'phone' | 'licenceNo' | 'nablNo' | 'gstin' | 'address' | 'city' | 'pincode' | 'hours', label: string, placeholder = '', extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label">{label}</label>
      <input className="input" value={p[k]} placeholder={placeholder} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  );

  function pinLocation() {
    if (!navigator.geolocation) { setLocating('This device cannot share its location'); return; }
    setLocating('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      pos => { onChange({ ...p, lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) }); setLocating(''); },
      () => setLocating('Location was not shared — allow it in the browser, or skip this'),
      { timeout: 10000 },
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-3">
        {text('name', lab ? 'Lab name' : 'Pharmacy name', lab ? 'e.g. City Diagnostics' : 'e.g. Sri Ram Medical Store')}
        {text('contactName', lab ? 'Person in charge' : 'Registered pharmacist', 'Full name')}
        {text('phone', 'Phone', 'Number patients can call', { type: 'tel', inputMode: 'numeric' })}
        {lab
          ? text('nablNo', 'NABL / registration no. (optional)', 'e.g. MC-1234')
          : text('licenceNo', 'Drug licence no. (Form 20/21)', 'e.g. WB/KOL/20B/12345')}
        {lab && text('licenceNo', 'Clinical establishment reg. (optional)')}
        {text('gstin', 'GSTIN (optional)', '15 characters', { maxLength: 15 })}
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">{text('address', 'Address', 'Shop / building, street, area')}</div>
        {text('city', 'City / town')}
        <div>
          <label className="label">State</label>
          <select className="input" value={p.state} onChange={e => set('state', e.target.value)}>
            <option value="">—</option>
            {STATES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        {text('pincode', 'Pincode', '6 digits', { inputMode: 'numeric', maxLength: 6 })}
        <div>
          <label className="label">Map location</label>
          <button type="button" className="btn-secondary w-full justify-center" onClick={pinLocation}>
            <Crosshair className="w-4 h-4" /> {p.lat !== null ? 'Location pinned ✓ — update' : 'Use my current location'}
          </button>
          {locating && <p className="text-[11px] text-slate-500 mt-1">{locating}</p>}
          {!locating && p.lat === null && <p className="text-[11px] text-slate-500 mt-1">Do this at the {lab ? 'lab' : 'shop'}, so patients nearby can find you.</p>}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {text('hours', 'Opening hours', 'e.g. Mon–Sat 8 am – 9 pm')}
        <div>
          <label className="label">{lab ? 'Home sample collection' : 'Home delivery'}</label>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={p.homeService} onChange={e => set('homeService', e.target.checked)} /> Available
            </label>
            {p.homeService && (
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                within
                <input className="input !w-20 !py-1.5" type="number" min={0} max={100} value={p.radiusKm ?? ''} onChange={e => set('radiusKm', e.target.value === '' ? null : Number(e.target.value))} aria-label="Radius in km" />
                km
              </label>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A lab's tests and prices. */
export function LabTestsEditor({ tests, onChange }: { tests: LabTest[]; onChange: (t: LabTest[]) => void }) {
  const [q, setQ] = useState('');
  const shown = q.trim() ? tests.filter(t => t.name.toLowerCase().includes(q.trim().toLowerCase())) : tests;
  const setRow = (id: string, patch: Partial<LabTest>) => onChange(tests.map(t => (t.id === id ? { ...t, ...patch } : t)));
  const add = (names: string[]) => onChange([...tests, ...names.map((name, i) => ({ id: `t-${Date.now()}-${i}`, name, price: 0, tat: '' }))]);
  const COMMON = ['CBC', 'Blood sugar (fasting)', 'Blood sugar (PP)', 'HbA1c', 'Lipid profile', 'LFT', 'KFT', 'Thyroid profile (T3 T4 TSH)', 'Urine R/M', 'ECG', 'X-ray chest PA', 'Vitamin D', 'Vitamin B12', 'CRP', 'Dengue NS1'];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input !w-56" placeholder="Search tests" value={q} onChange={e => setQ(e.target.value)} />
        <span className="text-xs text-slate-500">{tests.length} test{tests.length === 1 ? '' : 's'}</span>
        <div className="ml-auto flex gap-2">
          {tests.length === 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => add(COMMON)}>Start with common tests</button>}
          <button type="button" className="btn-secondary btn-sm" onClick={() => add([''])}><Plus className="w-4 h-4" /> Add test</button>
        </div>
      </div>
      {tests.length > 0 && (
        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
          <div className="hidden sm:flex gap-2 px-3 py-1.5 text-[11px] font-semibold text-slate-500 bg-slate-50 rounded-t-xl">
            <span className="flex-1">Test</span><span className="w-24 text-right">Price ₹</span><span className="w-28">Report in</span><span className="w-8" />
          </div>
          {shown.map(t => (
            <div key={t.id} className="flex flex-wrap sm:flex-nowrap gap-2 px-3 py-1.5 items-center">
              <input className="input !py-1.5 flex-1 min-w-[10rem] text-sm" placeholder="Test name" value={t.name} onChange={e => setRow(t.id, { name: e.target.value })} aria-label="Test name" />
              <input className="input !py-1.5 !w-24 text-sm text-right" type="number" min={0} value={t.price} onChange={e => setRow(t.id, { price: Number(e.target.value) || 0 })} aria-label="Price" />
              <input className="input !py-1.5 !w-28 text-sm" placeholder="e.g. same day" value={t.tat ?? ''} onChange={e => setRow(t.id, { tat: e.target.value })} aria-label="Report time" />
              <button type="button" aria-label="Remove test" className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg" onClick={() => onChange(tests.filter(x => x.id !== t.id))}><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
