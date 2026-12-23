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
    <section className="card p-4 sm:p-5 space-y-3">
      {/* Who: photo circle, name, the essentials and allergies (in red when there are any). */}
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center flex-none text-lg font-black">
          {initials(member.name) || '?'}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-bold text-slate-900 leading-tight">{member.name}</span>
            <span className="text-xs font-semibold text-slate-500">{RELATION_LABEL[member.relation]}</span>
          </div>
          <div className="text-sm text-slate-600 mt-0.5">
            {[member.age != null ? `${member.age} yrs` : '', SEX_LABEL[member.sex as keyof typeof SEX_LABEL] ?? member.sex,
              member.bloodGroup ? `Blood ${member.bloodGroup}` : '', member.phone].filter(Boolean).join(' · ')}
          </div>
          <div className={cn('text-sm mt-0.5', member.allergies.length ? 'text-red-700 font-semibold' : 'text-slate-500')}>
            {member.allergies.length ? `⚠ Allergic to ${member.allergies.join(', ')}` : 'No known allergies recorded'}
          </div>
        </div>
      </div>
      {/* The IDs, full width so nothing wraps awkwardly on a phone. */}
      {member.healthId && <HealthIdLine healthId={member.healthId} profileId={member.id} />}
      {mrns.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mr-0.5">Clinic records</span>
          {mrns.map(c => <span key={c.patientId} className="text-[11px] rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{c.clinicName} · <b className="font-mono">{c.mrn}</b></span>)}
        </div>
      )}
      {/* Equal halves on a phone; side by side on wider screens. */}
      {actions && <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 sm:flex sm:flex-wrap [&>*]:justify-center">{actions}</div>}
    </section>
  );
}
