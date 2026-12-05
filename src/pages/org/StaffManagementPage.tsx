import { useState, useEffect, useCallback } from 'react';
import { usePadStore } from '@/store/usePadStore';
import { UserPlus, Trash2, Edit2, CheckCircle2, X, Loader2, Users, Shield, AlertTriangle } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

const ROLES = [
  { value: 'doctor',       label: 'Doctor',       color: 'bg-teal-100 text-teal-700' },
  { value: 'receptionist', label: 'Receptionist', color: 'bg-blue-100 text-blue-700' },
  { value: 'nurse',        label: 'Nurse',        color: 'bg-purple-100 text-purple-700' },
  { value: 'pharmacist',   label: 'Pharmacist',   color: 'bg-amber-100 text-amber-700' },
  { value: 'labtech',      label: 'Lab Tech',     color: 'bg-rose-100 text-rose-700' },
  { value: 'billing',      label: 'Billing',      color: 'bg-emerald-100 text-emerald-700' },
  { value: 'admin',        label: 'Admin',        color: 'bg-slate-100 text-slate-700' },
];

const DEPARTMENTS = [
  'OPD','IPD','Pharmacy','Laboratory','Billing',
  'Administration','Emergency','ICU','Radiology','Nursing',
];

interface StaffMember {
  id: number;
  name: string;
  email: string;
  phone?: string;
  role: string;
  om_department?: string;
  clinic_ids?: string[];
  joined_at: string;
}

type AddForm = { name: string; email: string; phone: string; role: string; department: string; temp_password: string; clinic_ids: string[] };
type EditForm = { role: string; department: string; clinic_ids: string[] };

/** Tick the clinics a staff member works at (shown only when the organisation has several). */
function ClinicChecklist({ clinics, value, onChange, compact }: {
  clinics: { id: string; name: string; main?: boolean }[]; value: string[]; onChange: (v: string[]) => void; compact?: boolean;
}) {
  if (clinics.length < 2) return null;
  return (
    <div className={compact ? 'flex flex-wrap gap-1.5' : 'sm:col-span-2'}>
      {!compact && <label className="label">Works at *</label>}
      <div className="flex flex-wrap gap-1.5">
        {clinics.map(c => {
          const on = value.includes(c.id);
          return (
            <button key={c.id} type="button" aria-pressed={on}
              onClick={() => onChange(on ? value.filter(x => x !== c.id) : [...value, c.id])}
              className={cn('px-2.5 py-1 rounded-full border text-xs font-semibold',
                on ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-slate-300')}>
              {on ? '✓ ' : ''}{c.name}{c.main ? ' (main)' : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const EMAIL_DOMAINS = ['gmail.com', 'vyasaa.com', 'yahoo.com', 'outlook.com', 'icloud.com', 'hotmail.com', 'rediffmail.com'];

/** Doctors are always shown as "Dr. …". */
const withDr = (name: string, role: string) =>
  role === 'doctor' && name.trim() && !/^dr\.?\s/i.test(name.trim()) ? `Dr. ${name.trim()}` : name.trim();

/**
 * Type the part before @ and pick a domain, or type a full address.
 * Avoids the usual typos (gmial.com, missing .com).
 */
function EmailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [local, domainTyped] = value.includes('@') ? [value.slice(0, value.indexOf('@')), value.slice(value.indexOf('@') + 1)] : [value, ''];
  const suggestions = local && !EMAIL_DOMAINS.includes(domainTyped)
    ? EMAIL_DOMAINS.filter(d => d.startsWith(domainTyped.toLowerCase()))
    : [];
  return (
    <div>
      <input className="input" type="email" inputMode="email" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        placeholder="name@gmail.com" value={value} onChange={e => onChange(e.target.value.replace(/\s/g, ''))} />
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-1.5" aria-label="Email domain">
          {suggestions.map(d => (
            <button key={d} type="button" onClick={() => onChange(`${local}@${d}`)}
              className="text-xs font-semibold px-2.5 py-1 rounded-full border border-slate-300 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-700">
              @{d}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function roleColor(role: string) {
  return ROLES.find(r => r.value === role)?.color ?? 'bg-slate-100 text-slate-600';
}
function roleLabel(role: string) {
  return ROLES.find(r => r.value === role)?.label ?? role;
}

export default function StaffManagementPage() {
  const { user } = useAuthStore();

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);

  // The organisation's clinics, so staff can be assigned to the ones they work at.
  const orgClinics = usePadStore(s => s.org?.locations ?? []);
  const loadOrg = usePadStore(s => s.loadOrg);
  useEffect(() => { void loadOrg(); }, [loadOrg]);
  const clinicName = (id: string) => orgClinics.find(c => c.id === id)?.name ?? '';
  const mainClinic = orgClinics.find(c => c.main)?.id;
  const emptyAdd: AddForm = { name: '', email: '', phone: '', role: 'doctor', department: 'OPD', temp_password: '', clinic_ids: mainClinic ? [mainClinic] : [] };
  const [form, setForm] = useState<AddForm>(emptyAdd);
  const [editForm, setEditForm] = useState<EditForm>({ role: '', department: '', clinic_ids: [] });
  const [formError, setFormError] = useState('');
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function showMsg(msg: string, type: 'success' | 'error' = 'success') {
    setToast(msg);
    setToastType(type);
    setTimeout(() => setToast(''), 3500);
  }

  const fetchStaff = useCallback(async () => {
    setFetchError('');
    try {
      const data = await api.get<{ staff: StaffMember[] }>('/org/staff');
      setStaff(data.staff ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load staff';
      // 403 means this user isn't part of an org yet (solo doctor with no org setup)
      if (msg.includes('403') || msg.toLowerCase().includes('not part of an organization')) {
        setFetchError('You are not part of an organisation yet. Use the Settings page to invite staff via invite link, or register your clinic at /org-register.');
      } else {
        setFetchError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStaff(); }, [fetchStaff]);

  async function addStaff() {
    setFormError('');
    if (!form.name.trim()) { setFormError('Name is required'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setFormError('Enter a full email address, e.g. name@gmail.com'); return; }
    if (!form.role) { setFormError('Role is required'); return; }
    if (orgClinics.length > 1 && !form.clinic_ids.length) { setFormError('Choose at least one clinic they work at'); return; }
    setSaving(true);
    try {
      const name = withDr(form.name, form.role);
      const data = await api.post<{ existed: boolean; temp_password?: string }>('/org/staff', { ...form, name, email: form.email.trim().toLowerCase() });
      if (data.existed) {
        showMsg(`${name} already had a Vyasa account — added to this clinic. They sign in with their existing password.`);
      } else {
        // Kept on screen until dismissed: the password is shown only once.
        setCreated({ name, email: form.email.trim().toLowerCase(), password: data.temp_password ?? '' });
      }
      setShowAdd(false);
      setForm(emptyAdd);
      fetchStaff();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add staff');
    } finally {
      setSaving(false);
    }
  }

  async function updateStaff(id: number) {
    setSaving(true);
    try {
      await api.patch(`/org/staff/${id}`, editForm);
      showMsg('Staff member updated');
      setEditId(null);
      fetchStaff();
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function removeStaff(id: number) {
    const member = staff.find(s => s.id === id);
    try {
      await api.del(`/org/staff/${id}`);
      showMsg(`${member?.name ?? 'Staff member'} removed from organisation`);
      setConfirmRemove(null);
      fetchStaff();
    } catch (err) {
      showMsg(err instanceof Error ? err.message : 'Remove failed', 'error');
    }
  }

  const isAdmin = user?.role === 'clinic_admin' || user?.role === 'admin' || user?.role === 'clinic_manager';

  return (
    <div className="max-w-4xl mx-auto space-y-6">

      {/* Page header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <Users className="w-6 h-6 text-teal-500" />
            Staff Management
          </h1>
          <p className="page-subtitle">
            {loading ? 'Loading…' : `${staff.length} member${staff.length !== 1 ? 's' : ''} in your organisation`}
          </p>
        </div>
        {isAdmin && !loading && (
          <button onClick={() => { setShowAdd(true); setFormError(''); setForm(emptyAdd); }} className="btn-primary flex items-center gap-2">
            <UserPlus className="w-4 h-4" /> Add Staff
          </button>
        )}
      </div>

      {/* Fetch error */}
      {fetchError && (
        <div className="card px-5 py-4 border-amber-200 bg-amber-50 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-700">Could not load staff</p>
            <p className="text-xs text-amber-600 mt-0.5">{fetchError}</p>
            {fetchError.includes('not part of an organisation') ? (
              <a href="/app/settings" className="text-xs text-teal-700 font-semibold underline mt-2 inline-block">
                Go to Settings → Staff to invite via link
              </a>
            ) : (
              <button onClick={fetchStaff} className="text-xs text-amber-700 font-semibold underline mt-1">Retry</button>
            )}
          </div>
        </div>
      )}

      {created && (
        <div className="card p-5 border-emerald-200 bg-emerald-50">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-semibold text-emerald-900">{created.name} has been added</p>
              <p className="text-sm text-emerald-800">Share these sign-in details with them. The password is shown only now — they should change it after signing in.</p>
              <div className="mt-2 rounded-lg bg-white border border-emerald-200 px-3 py-2 text-sm font-mono text-slate-800">
                <div>Website: app.vyasaa.com</div>
                <div>Email: {created.email}</div>
                <div>Password: {created.password}</div>
              </div>
            </div>
            <button onClick={() => { setCreated(null); setCopied(false); }} aria-label="Dismiss" className="text-emerald-700 hover:text-emerald-900"><X className="w-4 h-4" /></button>
          </div>
          <button type="button" className="btn-secondary btn-sm mt-3"
            onClick={() => { navigator.clipboard?.writeText(`Vyasa sign-in\nWebsite: https://app.vyasaa.com\nEmail: ${created.email}\nPassword: ${created.password}`); setCopied(true); }}>
            {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : null} {copied ? 'Copied' : 'Copy sign-in details'}
          </button>
        </div>
      )}

      {/* Add staff form */}
      {showAdd && (
        <div className="card p-5 border-teal-200 bg-teal-50/40">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-900">Add New Staff Member</h3>
            <button onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Full Name *</label>
              {form.role === 'doctor' ? (
                <div className="flex">
                  <span className="inline-flex items-center px-3 rounded-l-lg border border-r-0 border-slate-300 bg-slate-100 text-sm font-semibold text-slate-600">Dr.</span>
                  <input className="input rounded-l-none" placeholder="e.g. Priya Sharma"
                    value={form.name.replace(/^dr\.?\s*/i, '')} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                </div>
              ) : (
                <input className="input" placeholder="e.g. Priya Sharma"
                  value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              )}
            </div>
            <div>
              <label className="label">Email *</label>
              <EmailField value={form.email} onChange={v => setForm(f => ({ ...f, email: v }))} />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" placeholder="Mobile number" type="tel"
                value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
            </div>
            <div>
              <label className="label">Role *</label>
              <select className="input" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
                {ROLES.filter(r => r.value !== 'clinic_admin').map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Department</label>
              <select className="input" value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))}>
                {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="label">
                Temp Password{' '}
                <span className="text-slate-400 font-normal text-xs">(leave blank to auto-generate)</span>
              </label>
              <input className="input" placeholder="Auto-generated if empty"
                value={form.temp_password} onChange={e => setForm(f => ({ ...f, temp_password: e.target.value }))} />
            </div>
            <ClinicChecklist clinics={orgClinics} value={form.clinic_ids} onChange={v => setForm(f => ({ ...f, clinic_ids: v }))} />
          </div>
          {formError && (
            <div className="mt-3 text-sm text-red-600 font-medium bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}
          <div className="flex gap-3 mt-4">
            <button onClick={() => { setShowAdd(false); setFormError(''); }} className="btn-secondary">Cancel</button>
            <button onClick={addStaff} disabled={saving}
              className="btn-primary flex items-center gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {saving ? 'Adding…' : 'Add Staff'}
            </button>
          </div>
        </div>
      )}

      {/* Staff list */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2 bg-slate-50/60">
          <Shield className="w-4 h-4 text-teal-500" />
          <h3 className="font-bold text-slate-900 text-sm">Organisation Members</h3>
        </div>

        {loading ? (
          <div className="py-16 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-teal-500 mx-auto mb-2" />
            <p className="text-sm text-slate-400">Loading staff…</p>
          </div>
        ) : staff.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="w-10 h-10 text-slate-200 mx-auto mb-3" />
            <p className="text-slate-400 text-sm">No staff added yet</p>
            {isAdmin && (
              <button onClick={() => setShowAdd(true)} className="btn-primary btn-sm mt-4 mx-auto flex items-center gap-2">
                <UserPlus className="w-3.5 h-3.5" /> Add first staff member
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {staff.map(s => (
              <div key={s.id} className={cn('flex items-center gap-4 px-5 py-3.5 transition-colors', confirmRemove === s.id ? 'bg-red-50' : 'hover:bg-slate-50')}>
                {/* Avatar */}
                <div className="w-9 h-9 rounded-full bg-teal-500/10 flex items-center justify-center text-teal-700 font-bold text-sm flex-shrink-0">
                  {s.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                </div>

                {/* Info / edit inline */}
                <div className="flex-1 min-w-0">
                  {editId === s.id ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <select className="input !py-1.5 !text-xs w-32"
                        value={editForm.role} onChange={e => setEditForm(f => ({ ...f, role: e.target.value }))}>
                        {ROLES.filter(r => r.value !== 'clinic_admin').map(r => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </select>
                      <select className="input !py-1.5 !text-xs w-36"
                        value={editForm.department} onChange={e => setEditForm(f => ({ ...f, department: e.target.value }))}>
                        {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                      <ClinicChecklist compact clinics={orgClinics} value={editForm.clinic_ids} onChange={v => setEditForm(f => ({ ...f, clinic_ids: v }))} />
                    </div>
                  ) : (
                    <>
                      <div className="text-sm font-semibold text-slate-900 truncate">{withDr(s.name, s.role)}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {s.email}{s.phone ? ` · ${s.phone}` : ''}
                      </div>
                      {orgClinics.length > 1 && (
                        <div className="text-[11px] text-teal-700 truncate">
                          {s.clinic_ids?.length ? `Works at: ${s.clinic_ids.map(clinicName).filter(Boolean).join(', ')}` : 'Works at: all clinics (not assigned)'}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Role + dept */}
                {editId !== s.id && (
                  <div className="flex-shrink-0 text-right">
                    <span className={cn('badge text-[11px]', roleColor(s.role))}>
                      {roleLabel(s.role)}
                    </span>
                    {s.om_department && (
                      <div className="text-[10px] text-slate-400 mt-1">{s.om_department}</div>
                    )}
                  </div>
                )}

                {/* Confirm remove inline */}
                {confirmRemove === s.id ? (
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-xs text-red-600 font-medium">Remove {s.name}?</span>
                    <button onClick={() => setConfirmRemove(null)} className="btn-secondary btn-sm">Cancel</button>
                    <button onClick={() => removeStaff(s.id)} className="btn-sm bg-red-500 hover:bg-red-600 text-white rounded-lg px-3 py-1.5 text-xs font-semibold">
                      Remove
                    </button>
                  </div>
                ) : isAdmin ? (
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {editId === s.id ? (
                      <>
                        <button onClick={() => updateStaff(s.id)} disabled={saving}
                          className="btn-primary btn-sm !px-2 !py-1">
                          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                        <button onClick={() => setEditId(null)} className="btn-secondary btn-sm !px-2 !py-1">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => { setEditId(s.id); setEditForm({ role: s.role, department: s.om_department ?? '', clinic_ids: s.clinic_ids ?? [] }); }}
                          className="btn-ghost btn-sm !px-2 !py-1 text-slate-400 hover:text-teal-600">
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmRemove(s.id)}
                          className="btn-ghost btn-sm !px-2 !py-1 text-slate-400 hover:text-red-500">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div className={cn(
          'fixed bottom-6 left-1/2 -translate-x-1/2 text-white text-sm px-5 py-3 rounded-2xl shadow-xl z-50 animate-fade-up',
          toastType === 'error' ? 'bg-red-600' : 'bg-slate-900',
        )}>
          {toast}
        </div>
      )}
    </div>
  );
}
