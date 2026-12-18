import type { ReactNode } from 'react';
import { RELATION_LABEL, SEX_LABEL, type PatientProfile } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { HealthIdLine } from './HealthIdLine';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();

/** One family member's essentials: who they are, allergies, blood group, Vyasa Health ID and clinic MRNs. */
export function ProfileCard({ member, mrns, actions }: {
  member: PatientProfile; mrns: { patientId: string; clinicName: string; mrn: string }[]; actions?: ReactNode;
}) {
  return (
    <section className="card p-4 sm:p-5">
      <div className="flex gap-3 sm:gap-4">
        <div className="w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center flex-none text-lg font-black">
          {initials(member.name) || '?'}
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-bold text-slate-900">{member.name}</span>
            <span className="text-xs font-semibold text-slate-500">{RELATION_LABEL[member.relation]}</span>
          </div>
          <div className="text-sm text-slate-600">
            {[member.age != null ? `${member.age} yrs` : '', SEX_LABEL[member.sex as keyof typeof SEX_LABEL] ?? member.sex,
              member.bloodGroup ? `Blood ${member.bloodGroup}` : '', member.phone].filter(Boolean).join(' · ')}
          </div>
          <div className={cn('text-sm', member.allergies.length ? 'text-red-700 font-semibold' : 'text-slate-500')}>
            {member.allergies.length ? `⚠ Allergic to ${member.allergies.join(', ')}` : 'No known allergies recorded'}
          </div>
          {member.healthId && <HealthIdLine healthId={member.healthId} profileId={member.id} />}
          {mrns.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {mrns.map(c => <span key={c.patientId} className="text-[11px] rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{c.clinicName} · <b className="font-mono">{c.mrn}</b></span>)}
            </div>
          )}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-slate-100">{actions}</div>}
    </section>
  );
}
