import { useState } from 'react';
import { Building2, CheckCircle2, ImagePlus, Loader2, Save, Trash2 } from 'lucide-react';
import { usePadStore, orgAddress, type OrgInfo } from '@/store/usePadStore';
import { useAppStore } from '@/store/useAppStore';
import { RxPadLivePreview } from '@/components/RxPadLivePreview';

type Form = Pick<OrgInfo, 'name' | 'type' | 'address' | 'city' | 'state' | 'phone' | 'email' | 'gstin' | 'reg_number' | 'logo_url'>;

const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

/** Logos are scaled to fit 256 px so the letterhead stays light. */
async function readLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image (PNG or JPG).');
  const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(new Error('Could not read the image.')); r.readAsDataURL(file); });
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read the image.')); i.src = src; });
  const scale = Math.min(1, 256 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

/** The clinic manager edits the clinic's details; every doctor's prescription uses them as letterhead. */
export function ClinicProfileTab() {
  const { org, saveOrg, settings } = usePadStore();
  const { showToast } = useAppStore();
  const [form, setForm] = useState<Form | null>(org ? {
    name: org.name ?? '', type: org.type ?? 'clinic', address: org.address ?? '', city: org.city ?? '', state: org.state ?? '',
    phone: org.phone ?? '', email: org.email ?? '', gstin: org.gstin ?? '', reg_number: org.reg_number ?? '', logo_url: org.logo_url ?? '',
  } : null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  if (!org || !form) {
    return (
      <div className="card p-8 text-center text-slate-500">
        <Building2 className="w-8 h-8 mx-auto mb-2 text-slate-300" />
        <p className="text-sm">No clinic is linked to this account yet.</p>
      </div>
    );
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm(f => f && ({ ...f, [k]: v })); setSaved(false); };

  async function save() {
    if (!form || form.name.trim().length < 2) { setError('Enter the clinic name.'); return; }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setError('Enter a valid email address.'); return; }
    setError(''); setSaving(true);
    try {
      await saveOrg(form);
      setSaved(true);
      showToast('Clinic details saved', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally { setSaving(false); }
  }

  const field = (label: string, k: keyof Form, placeholder = '', type = 'text') => (
    <div>
      <label className="label">{label}</label>
      <input className="input" type={type} placeholder={placeholder} value={form[k] as string} onChange={e => set(k, e.target.value as never)} />
    </div>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,420px)]">
      <div className="card p-6 space-y-5">
        <div>
          <h2 className="font-semibold text-slate-800">Clinic profile</h2>
          <p className="text-xs text-slate-500">Shown on every doctor's prescription in this clinic, their profiles and your booking page.</p>
        </div>

        <div className="flex items-center gap-4">
          {form.logo_url
            ? <img src={form.logo_url} alt="Clinic logo" className="w-16 h-16 rounded-xl object-contain border border-slate-200 bg-white" />
            : <div className="w-16 h-16 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center"><Building2 className="w-7 h-7" /></div>}
          <div className="flex gap-2">
            <label className="btn-secondary btn-sm cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" /> {form.logo_url ? 'Change logo' : 'Upload logo'}
              <input type="file" accept="image/*" className="hidden" onChange={async e => {
                const f = e.target.files?.[0]; e.target.value = '';
                if (!f) return;
                try { set('logo_url', await readLogo(f)); } catch (x) { setError(x instanceof Error ? x.message : 'Could not read the image'); }
              }} />
            </label>
            {form.logo_url && <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => set('logo_url', '')}><Trash2 className="w-3.5 h-3.5" /> Remove</button>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">{field('Clinic / hospital name *', 'name', 'e.g. Roy Clinic')}</div>
          <div>
            <label className="label">Type</label>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1">
              {(['clinic', 'hospital'] as const).map(t => (
                <button key={t} type="button" onClick={() => set('type', t)}
                  className={`min-h-[34px] rounded-lg text-sm font-semibold capitalize ${form.type === t ? 'bg-white shadow-sm text-teal-700' : 'text-slate-500'}`}>{t}</button>
              ))}
            </div>
          </div>
          {field('Phone', 'phone', '+91 98765 43210', 'tel')}
          <div className="sm:col-span-2">{field('Address', 'address', 'Building, street, area')}</div>
          {field('City', 'city', 'e.g. Kolkata')}
          <div>
            <label className="label">State</label>
            <select className="input" value={form.state} onChange={e => set('state', e.target.value)}>
              <option value="">Select state</option>
              {STATES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {field('Clinic email', 'email', 'contact@yourclinic.com', 'email')}
          {field('Registration number', 'reg_number', 'Clinical establishment reg. no.')}
          {field('GSTIN', 'gstin', 'Optional')}
        </div>

        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex justify-end">
          <button type="button" onClick={save} disabled={saving} className="btn-primary px-6">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saved ? 'Saved' : 'Save clinic details'}
          </button>
        </div>
      </div>

      <div className="card overflow-hidden self-start lg:sticky lg:top-4">
        <div className="px-4 py-3 border-b border-slate-100">
          <span className="text-sm font-semibold text-slate-700">How your doctors' prescriptions will look</span>
        </div>
        <div className="p-3 bg-slate-100 overflow-auto max-h-[70vh]">
          <RxPadLivePreview
            pad={{ ...settings, doctorName: 'Dr. Sample Doctor', clinicName: '', address: '', phone: '', logoUrl: form.logo_url }}
            clinicName={form.name} clinicAddress={orgAddress({ ...org, ...form })} clinicPhone={form.phone} />
        </div>
      </div>
    </div>
  );
}
