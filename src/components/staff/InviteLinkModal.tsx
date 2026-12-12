import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { usePadStore } from '@/store/usePadStore';
import { useAuthStore } from '@/store/useAuthStore';
import { cn } from '@/lib/utils';
import { api, isApiEnabled } from '@/lib/api';
import { CLINIC_ROLES, ROLE_ICON } from './roles';
import type { Role } from '@/types';

/** A sign-up link for clinic staff: they join the chosen clinics as the chosen role, waiting for approval. */
export function InviteLinkModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { clinics } = usePadStore();
  const { user } = useAuthStore();
  const [selectedRole, setSelectedRole] = useState<Role>('nurse');
  const [selectedClinicIds, setSelectedClinicIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Default-select all clinics when modal opens
  useState(() => { if (clinics.length > 0 && selectedClinicIds.length === 0) setSelectedClinicIds(clinics.map(c => c.id)); });

  function toggleClinic(id: string) {
    setSelectedClinicIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    setCopied(false);
  }

  const selectedClinics = clinics.filter(c => selectedClinicIds.includes(c.id));
  const clinicIdsParam = selectedClinics.map(c => c.id).join(',');
  const clinicNamesParam = selectedClinics.map(c => c.name).join(',');
  // Token generated once per role+clinics selection (useMemo avoids Date.now() in render)
  const TOKEN = useMemo(
    () => btoa(`${selectedRole}-${clinicIdsParam}-${Date.now()}`).slice(0, 16),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedRole, clinicIdsParam],
  );
  // did = doctor's user ID — saved on registration so pending filter matches by who invited
  const link = selectedClinics.length > 0
    ? `${window.location.origin}/join?role=${selectedRole}&clinicIds=${encodeURIComponent(clinicIdsParam)}&clinicNames=${encodeURIComponent(clinicNamesParam)}&token=${TOKEN}&did=${user?.id ?? ''}`
    : '';

  async function copy() {
    if (!link) return;
    // Ensure selected clinics exist in backend DB so the pending-staff fallback
    // filter (for staff registered before invited_by_user_id was added) can match.
    // Safe here because this is user-triggered and syncClinicsFromApi has already
    // completed by the time the user opens this modal.
    if (isApiEnabled()) {
      await Promise.all(selectedClinics.map(c => api.post('/clinics', c).catch(() => {})));
    }
    navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); });
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite Staff via Link" size="md"
      footer={<button onClick={onClose} className="btn-secondary">Close</button>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Share this link with your staff member. They fill in their details, and you approve their access.</p>

        <div>
          <label className="label">Role for this invite</label>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {CLINIC_ROLES.map((r: Role) => (
              <button key={r} onClick={() => { setSelectedRole(r); setCopied(false); }}
                className={cn('flex flex-col items-center gap-1 p-2.5 rounded-xl border-2 text-xs font-semibold transition-all',
                  selectedRole === r ? 'border-teal-400 bg-teal-50 text-teal-700' : 'border-slate-200 text-slate-500 hover:border-slate-300')}>
                <span className="text-teal-500">{ROLE_ICON[r]}</span>
                <span className="capitalize">{r}</span>
              </button>
            ))}
          </div>
        </div>

        {clinics.length > 0 && (
          <div>
            <label className="label">Clinic(s) this staff will work at</label>
            <p className="text-xs text-slate-400 mb-2">Select all that apply — a nurse can work across multiple locations.</p>
            <div className="space-y-2">
              {clinics.map(c => (
                <label key={c.id} className={cn(
                  'flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all',
                  selectedClinicIds.includes(c.id) ? 'border-teal-400 bg-teal-50' : 'border-slate-200 hover:border-slate-300'
                )}>
                  <input type="checkbox" className="w-4 h-4 accent-teal-500"
                    checked={selectedClinicIds.includes(c.id)}
                    onChange={() => toggleClinic(c.id)} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-slate-800">{c.name}</div>
                    {c.address && <div className="text-xs text-slate-500 truncate">{c.address}</div>}
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {selectedClinics.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700">
            Select at least one clinic to generate the invite link.
          </div>
        ) : (
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <div className="text-xs text-slate-500 mb-2 font-medium">Invite link for {selectedClinics.map(c => c.name).join(' + ')}</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono truncate">{link}</code>
              <button onClick={copy} className={cn('btn btn-sm flex-shrink-0', copied ? 'btn-primary' : 'btn-secondary')}>
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-700 space-y-1">
          <p className="font-semibold">How it works:</p>
          <ol className="list-decimal list-inside space-y-0.5">
            <li>Share this link via WhatsApp or email</li>
            <li>They open it, enter their name & create a password</li>
            <li>You see their request in Pending Approvals → click Approve</li>
          </ol>
        </div>
      </div>
    </Modal>
  );
}
