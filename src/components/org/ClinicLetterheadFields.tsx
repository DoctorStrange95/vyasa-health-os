import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Lock } from 'lucide-react';
import { usePadStore, orgAddress } from '@/store/usePadStore';
import { useAuthStore } from '@/store/useAuthStore';

const FIELDS: { key: string; label: string; placeholder: string; span?: number }[] = [
  { key: 'clinicName', label: 'Clinic / Hospital Name', placeholder: 'e.g. Roy Clinic', span: 2 },
  { key: 'address', label: 'Address', placeholder: '123 Main St, Kolkata - 700001', span: 2 },
  { key: 'phone', label: 'Phone', placeholder: '+91 98765 43210' },
  { key: 'email', label: 'Email', placeholder: 'doctor@clinic.com' },
  { key: 'timings', label: 'Clinic Timings', placeholder: 'Mon–Sat  9am–1pm, 5pm–8pm', span: 2 },
];

/**
 * The clinic part of a doctor's prescription pad. A doctor who belongs to a
 * clinic/hospital uses the clinic's details — read-only here, edited only by
 * the clinic manager. Their own email and OPD timings stay editable.
 * A doctor with no clinic types their own details.
 */
export function ClinicLetterheadFields() {
  const { settings: S, setSettings, org } = usePadStore();
  const loadOrg = usePadStore(s => s.loadOrg);
  // Re-check on open: a doctor added to a clinic sees it without signing out.
  useEffect(() => { void loadOrg(); }, [loadOrg]);
  const user = useAuthStore(s => s.user);
  const set = (k: string, v: string) => setSettings({ [k]: v } as never);
  const input = (f: (typeof FIELDS)[number]) => (
    <div key={f.key} className={f.span === 2 ? 'sm:col-span-2' : ''}>
      <label className="label">{f.key === 'timings' && org ? 'Your OPD timings' : f.key === 'email' && org ? 'Your email on the prescription' : f.label}</label>
      <input value={(S as unknown as Record<string, string>)[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} placeholder={f.placeholder} className="input" />
    </div>
  );

  if (!org) {
    return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{FIELDS.map(input)}</div>;
  }

  const canEdit = user?.role === 'clinic_manager' || org.owner_id === user?.id;
  const address = orgAddress(org);
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start gap-3">
        {org.logo_url
          ? <img src={org.logo_url} alt="" className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200" />
          : <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 text-teal-700 flex items-center justify-center"><Building2 className="w-5 h-5" /></div>}
        <div className="min-w-0 flex-1 text-sm">
          <div className="font-bold text-slate-900">{org.name}</div>
          {address && <div className="text-slate-600">{address}</div>}
          {org.phone && <div className="text-slate-600">Phone: {org.phone}</div>}
          <div className="mt-1 text-xs text-slate-500 flex items-center gap-1">
            <Lock className="w-3 h-3" />
            {canEdit
              ? <>Printed on every prescription of this {org.type}. <Link to="/app/settings?tab=clinic" className="font-semibold text-teal-700">Edit clinic profile</Link></>
              : <>Printed on your prescriptions. Managed by {org.owner?.name ?? 'your clinic manager'}.</>}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{FIELDS.filter(f => f.key === 'email' || f.key === 'timings').map(input)}</div>
    </div>
  );
}
