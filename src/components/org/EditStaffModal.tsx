import { useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export interface EditableStaff {
  id: number;
  name: string;
  email: string;
  phone?: string;
  role: string;
  om_department?: string;
  specialty?: string;
  degrees?: string;
  reg_number?: string;
  profile_slug?: string;
  clinic_ids?: string[];
}

const ROLE_OPTIONS = [
  ['doctor', 'Doctor'], ['nurse', 'Nurse'], ['receptionist', 'Receptionist'], ['pharmacist', 'Pharmacist'],
  ['labtech', 'Lab Tech'], ['billing', 'Billing'], ['admin', 'Admin'],
] as const;
const DEPARTMENTS = ['OPD', 'IPD', 'Pharmacy', 'Laboratory', 'Billing', 'Administration', 'Emergency', 'ICU', 'Radiology', 'Nursing'];

/** Everything the clinic manager keeps up to date for a staff member, in one place. */
export function EditStaffModal({ member, clinics, onClose, onSaved }: {
  member: EditableStaff;
  clinics: { id: string; name: string; main?: boolean }[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [f, setF] = useState({
    name: member.name.replace(/^dr\.?\s*/i, ''),
    email: member.email ?? '',
    phone: member.phone ?? '',
    role: member.role,
    department: member.om_department ?? '',
    specialty: member.specialty ?? '',
    degrees: member.degrees ?? '',
    reg_number: member.reg_number ?? '',
    clinic_ids: member.clinic_ids ?? [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const isDoctor = f.role === 'doctor';
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  async function save() {
    if (f.name.trim().length < 2) { setError('Enter the name'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) { setError('Enter a valid email address'); return; }
    if (clinics.length > 1 && !f.clinic_ids.length) { setError('Choose at least one clinic they work at'); return; }
    setError(''); setSaving(true);
    try {
      await api.patch(`/org/staff/${member.id}`, {
        ...f,
        name: isDoctor ? `Dr. ${f.name.trim()}` : f.name.trim(),
        email: f.email.trim().toLowerCase(),
      });
      onSaved(`${isDoctor ? 'Dr. ' : ''}${f.name.trim()} updated`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally { setSaving(false); }
  }

  async function resetPassword() {
    if (!window.confirm(`Give ${member.name} a new temporary password? They will be signed out of all devices.`)) return;
    setResetting(true);
    try {
      const r = await api.post<{ temp_password: string }>(`/org/staff/${member.id}/reset-password`, {});
      setNewPassword(r.temp_password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reset the password');
    } finally { setResetting(false); }
  }

  const input = (label: string, k: 'email' | 'phone' | 'specialty' | 'degrees' | 'reg_number', placeholder = '', type = 'text') => (
    <div>
      <label className="label">{label}</label>
      <input className="input" type={type} placeholder={placeholder} value={f[k]} onChange={e => set(k, e.target.value)} />
    </div>
  );

  return (
    <Modal open onClose={onClose} title={`Edit ${member.name}`}
      footer={<><button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={save} disabled={saving} className="btn-primary">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Save changes
        </button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="label">Full name *</label>
            <div className="flex">
              {isDoctor && <span className="inline-flex items-center px-3 rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 text-sm font-semibold text-slate-600">Dr.</span>}
              <input className={cn('input', isDoctor && 'rounded-l-none')} value={f.name} onChange={e => set('name', e.target.value.replace(/^dr\.?\s*/i, ''))} />
            </div>
          </div>
          {input('Email (sign-in)', 'email', 'name@gmail.com', 'email')}
          {input('Phone', 'phone', 'Mobile number', 'tel')}
          <div>
            <label className="label">Role</label>
            <select className="input" value={f.role} onChange={e => set('role', e.target.value)}>
              {ROLE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Department</label>
            <select className="input" value={f.department} onChange={e => set('department', e.target.value)}>
              <option value="">—</option>
              {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          {isDoctor && (
            <>
              {input('Specialty', 'specialty', 'e.g. General Medicine')}
              {input('Qualifications', 'degrees', 'MBBS, MD')}
              {input('Registration no. (NMC / state council)', 'reg_number', 'e.g. WBMC-12345')}
            </>
          )}
        </div>

        {clinics.length > 1 && (
          <div>
            <label className="label">Works at *</label>
            <div className="flex flex-wrap gap-1.5">
              {clinics.map(c => {
                const on = f.clinic_ids.includes(c.id);
                return (
                  <button key={c.id} type="button" aria-pressed={on}
                    onClick={() => set('clinic_ids', on ? f.clinic_ids.filter(x => x !== c.id) : [...f.clinic_ids, c.id])}
                    className={cn('px-2.5 py-1 rounded-full border text-xs font-semibold', on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-slate-300')}>
                    {on ? '✓ ' : ''}{c.name}{c.main ? ' (main)' : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {isDoctor && member.profile_slug && (
          <a href={`https://vyasaa.com/dr/${member.profile_slug}`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700">
            <ExternalLink className="w-3.5 h-3.5" /> Public profile & booking page: vyasaa.com/dr/{member.profile_slug}
          </a>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-700">Sign-in</span>
            <button type="button" onClick={resetPassword} disabled={resetting} className="btn-secondary btn-sm">
              {resetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />} Reset password
            </button>
          </div>
          {newPassword && (
            <div className="text-sm">
              <p className="text-slate-600">New temporary password — share it with them now; it is shown only once:</p>
              <div className="mt-1 font-mono bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                <span>{newPassword}</span>
                <button type="button" className="text-xs font-semibold text-teal-700"
                  onClick={() => navigator.clipboard?.writeText(`Vyasa sign-in\nWebsite: https://app.vyasaa.com\nEmail: ${f.email}\nPassword: ${newPassword}`)}>Copy</button>
              </div>
            </div>
          )}
        </div>

        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </div>
    </Modal>
  );
}
