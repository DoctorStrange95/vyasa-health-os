import { useState } from 'react';
import { CheckCircle2, Crosshair, Loader2, Plus, Trash2 } from 'lucide-react';
import { STATES, partnerErrors, type LabTest, type PartnerField, type PartnerInfo } from '@/lib/portal';
import { cn } from '@/lib/utils';

/** Match a reverse-geocoded state name to our list ("Jammu and Kashmir" → "Jammu & Kashmir"). */
function matchState(name: string): string {
  const n = name.toLowerCase().replace(/ and /g, ' & ').trim();
  return STATES.find(s => s.toLowerCase() === n) ?? STATES.find(s => n.includes(s.toLowerCase())) ?? '';
}

/**
 * Business details of a pharmacy or lab — used at sign-up and on the Profile
 * page. Required fields carry a red *, each problem shows under its field once
 * `showErrors` is on, and "Use my current location" fills the address in.
 */
export function PartnerDetailsFields({ value: p, onChange, showErrors = false }: {
  value: PartnerInfo; onChange: (p: PartnerInfo) => void; showErrors?: boolean;
}) {
  const lab = p.kind === 'lab';
  const [locating, setLocating] = useState<'' | 'finding' | 'address'>('');
  const [locNote, setLocNote] = useState('');
  const set = <K extends keyof PartnerInfo>(k: K, v: PartnerInfo[K]) => onChange({ ...p, [k]: v });
  const errors = showErrors ? partnerErrors(p) : {};

  const label = (text: string, htmlFor: string, required?: boolean) => (
    <label className="label" htmlFor={htmlFor}>{text}{required && <span className="text-red-500 ml-0.5" aria-hidden="true">*</span>}</label>
  );
  const err = (f: PartnerField) => (errors[f] ? <p className="text-xs text-red-600 mt-1" role="alert">{errors[f]}</p> : null);
  const text = (k: 'name' | 'contactName' | 'phone' | 'licenceNo' | 'nablNo' | 'gstin' | 'address' | 'city' | 'pincode' | 'hours', title: string,
    opts: { required?: boolean; placeholder?: string; extra?: React.InputHTMLAttributes<HTMLInputElement> } = {}) => {
    const id = `pf-${k}`;
    const bad = (errors as Record<string, string | undefined>)[k];
    return (
      <div>
        {label(title, id, opts.required)}
        <input id={id} className={cn('input', bad && '!border-red-400 focus:!ring-red-200')} value={p[k]} placeholder={opts.placeholder}
          aria-invalid={!!bad} aria-required={opts.required} onChange={e => set(k, e.target.value)} {...opts.extra} />
        {k !== 'nablNo' && k !== 'hours' && err(k as PartnerField)}
      </div>
    );
  };

  /** GPS → map pin, then the address from the pin (OpenStreetMap). */
  function fillFromLocation() {
    if (!navigator.geolocation) { setLocNote('This device cannot share its location — type the address instead.'); return; }
    setLocating('finding'); setLocNote('');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = Number(pos.coords.latitude.toFixed(6)), lng = Number(pos.coords.longitude.toFixed(6));
      let next: PartnerInfo = { ...p, lat, lng };
      setLocating('address');
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&zoom=18`, { headers: { 'Accept-Language': 'en' } });
        const j = await r.json() as { address?: Record<string, string> };
        const a = j.address ?? {};
        const street = [a.house_number, a.building || a.shop || a.amenity, a.road, a.neighbourhood || a.suburb || a.quarter].filter(Boolean).join(', ');
        const city = a.city || a.town || a.village || a.municipality || a.city_district || a.county || '';
        const pin = (a.postcode ?? '').replace(/\D/g, '').slice(0, 6);
        const state = matchState(a.state ?? '');
        next = {
          ...next,
          // Don't overwrite an address the person typed; city, state and pincode come from the pin.
          address: p.address.trim() ? p.address : street,
          city: city || p.city,
          state: state || p.state,
          pincode: pin.length === 6 ? pin : p.pincode,
        };
        setLocNote('Filled from your location — check the address and correct anything that’s off.');
      } catch {
        setLocNote('Location pinned. The address couldn’t be looked up — please type it.');
      }
      onChange(next);
      setLocating('');
    }, () => { setLocating(''); setLocNote('Location was not shared — allow it in the browser, or type the address.'); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60_000 });
  }

  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-500">Fields marked <span className="text-red-500">*</span> are required.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {text('name', lab ? 'Lab name' : 'Pharmacy name', { required: true, placeholder: lab ? 'e.g. City Diagnostics' : 'e.g. Sri Ram Medical Store' })}
        {text('contactName', lab ? 'Person in charge' : 'Registered pharmacist', { required: true, placeholder: 'Full name' })}
        {text('phone', 'Phone', { required: true, placeholder: 'Number patients can call', extra: { type: 'tel', inputMode: 'numeric' } })}
        {lab
          ? text('nablNo', 'NABL / registration no.', { placeholder: 'e.g. MC-1234 (optional)' })
          : text('licenceNo', 'Drug licence no. (Form 20/21)', { required: true, placeholder: 'e.g. WB/KOL/20B/12345' })}
        {lab && text('licenceNo', 'Clinical establishment reg.', { placeholder: 'Optional' })}
        {text('gstin', 'GSTIN', { placeholder: '15 characters (optional)', extra: { maxLength: 15 } })}
      </div>

      <div className="rounded-xl border border-slate-200 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-800">Location</div>
            <div className="text-xs text-slate-500">Patients nearby find you by this. Best done at the {lab ? 'lab' : 'shop'}.</div>
          </div>
          <button type="button" className={cn('btn-sm', p.lat !== null ? 'btn-secondary' : 'btn-primary')} onClick={fillFromLocation} disabled={!!locating}>
            {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : p.lat !== null ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Crosshair className="w-4 h-4" />}
            {locating === 'finding' ? 'Finding you…' : locating === 'address' ? 'Looking up the address…' : p.lat !== null ? 'Pinned — update' : 'Use my current location'}
          </button>
        </div>
        {locNote && <p className={cn('text-xs rounded-lg px-2.5 py-1.5', locNote.startsWith('Filled') ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800')}>{locNote}</p>}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">{text('address', 'Address', { required: true, placeholder: 'Shop / building, street, area' })}</div>
          {text('city', 'City / town', { required: true })}
          <div>
            {label('State', 'pf-state', true)}
            <select id="pf-state" className={cn('input', errors.state && '!border-red-400')} value={p.state} onChange={e => set('state', e.target.value)} aria-invalid={!!errors.state}>
              <option value="">Choose…</option>
              {STATES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {err('state')}
          </div>
          {text('pincode', 'Pincode', { required: true, placeholder: '6 digits', extra: { inputMode: 'numeric', maxLength: 6 } })}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {text('hours', 'Opening hours', { placeholder: 'e.g. Mon–Sat 8 am – 9 pm' })}
        <div>
          <span className="label">{lab ? 'Home sample collection' : 'Home delivery'}</span>
          <div className="flex items-center gap-3 min-h-[42px]">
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
