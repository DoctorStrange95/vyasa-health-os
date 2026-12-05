import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Mail, MapPin, Phone, ShieldCheck, Users } from 'lucide-react';
import { usePadStore, orgAddress } from '@/store/usePadStore';
import { useAuthStore } from '@/store/useAuthStore';

const ROLE_LABEL: Record<string, string> = {
  clinic_admin: 'Clinic admin', admin: 'Admin', doctor: 'Doctor', nurse: 'Nurse', receptionist: 'Receptionist',
  pharmacist: 'Pharmacist', labtech: 'Lab technician', billing: 'Billing',
};

/** The clinic / hospital this user works in, shown on their profile. */
export function MyClinicCard() {
  const org = usePadStore(s => s.org);
  const loadOrg = usePadStore(s => s.loadOrg);
  // Re-check on open: a doctor added to a clinic sees it without signing out.
  useEffect(() => { void loadOrg(); }, [loadOrg]);
  const user = useAuthStore(s => s.user);
  if (!org) return null;
  const address = orgAddress(org);
  const isManager = org.owner_id === user?.id || user?.role === 'clinic_manager';

  return (
    <div className="card p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {org.logo_url
            ? <img src={org.logo_url} alt="" className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white" />
            : <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center"><Building2 className="w-6 h-6" /></div>}
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Your {org.type === 'hospital' ? 'hospital' : 'clinic'}</div>
            <h2 className="text-lg font-bold text-slate-900 truncate">{org.name}</h2>
          </div>
        </div>
        {isManager && <Link to="/app/settings?tab=clinic" className="btn-secondary btn-sm flex-none">Edit clinic</Link>}
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
        {org.membership && (
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-400 mt-0.5" />
            <div><dt className="text-xs text-slate-500">Your role</dt>
              <dd className="font-semibold text-slate-800">{ROLE_LABEL[org.membership.role] ?? org.membership.role}{org.membership.department ? ` · ${org.membership.department}` : ''}</dd></div>
          </div>
        )}
        {org.owner && (
          <div className="flex items-start gap-2">
            <Users className="w-4 h-4 text-slate-400 mt-0.5" />
            <div><dt className="text-xs text-slate-500">Clinic manager</dt><dd className="font-semibold text-slate-800">{org.owner.name}</dd></div>
          </div>
        )}
        {address && (
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 text-slate-400 mt-0.5" />
            <div><dt className="text-xs text-slate-500">Address</dt><dd className="text-slate-800">{address}</dd></div>
          </div>
        )}
        {org.phone && (
          <div className="flex items-start gap-2">
            <Phone className="w-4 h-4 text-slate-400 mt-0.5" />
            <div><dt className="text-xs text-slate-500">Phone</dt><dd><a href={`tel:${org.phone}`} className="text-teal-700 font-semibold">{org.phone}</a></dd></div>
          </div>
        )}
        {org.email && (
          <div className="flex items-start gap-2">
            <Mail className="w-4 h-4 text-slate-400 mt-0.5" />
            <div><dt className="text-xs text-slate-500">Email</dt><dd className="text-slate-800">{org.email}</dd></div>
          </div>
        )}
        {(org.locations?.length ?? 0) > 1 && (
          <div className="flex items-start gap-2 sm:col-span-2">
            <MapPin className="w-4 h-4 text-slate-400 mt-0.5" />
            <div>
              <dt className="text-xs text-slate-500">Clinics of this {org.type} ({org.locations!.length}) — patients are shared across all of them</dt>
              <dd className="text-slate-800">{org.locations!.map(l => `${l.name}${l.main ? ' (main)' : ''}`).join(' · ')}
                {isManager && <> · <Link to="/app/settings?tab=clinics" className="text-teal-700 font-semibold">Manage clinics</Link></>}</dd>
              {!isManager && (
                <dd className="text-sm text-teal-800 font-semibold mt-0.5">
                  You work at: {org.myClinicIds?.length
                    ? org.locations!.filter(l => org.myClinicIds!.includes(l.id)).map(l => l.name).join(', ')
                    : 'all clinics'}
                </dd>
              )}
            </div>
          </div>
        )}
        <div className="flex items-start gap-2">
          <Users className="w-4 h-4 text-slate-400 mt-0.5" />
          <div><dt className="text-xs text-slate-500">Team</dt><dd className="text-slate-800">{org.counts.doctors} doctor{org.counts.doctors === 1 ? '' : 's'} · {org.counts.members} member{org.counts.members === 1 ? '' : 's'}</dd></div>
        </div>
      </dl>
      <p className="text-xs text-slate-500">Patients of this {org.type === 'hospital' ? 'hospital' : 'clinic'} are shared between its doctors. Every prescription prints on the clinic's letterhead; only the clinic manager changes it.</p>
    </div>
  );
}
