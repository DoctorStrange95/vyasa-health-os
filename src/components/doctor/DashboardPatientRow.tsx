import { Link } from 'react-router-dom';
import type { Patient, VisitRecord } from '@/types';

const titleCase = (s: string) => s.replace(/\S+/g, w => (w.length > 2 || /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w));
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?';
const dayMs = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / dayMs);
/** "1 week" → 7 (null when there's no dated follow-up). */
function followUpDays(text: string | undefined): number | null {
  const m = /(\d+)\s*(day|days|week|weeks|month|months)\b/i.exec(text ?? '');
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].toLowerCase().startsWith('d') ? n : m[2].toLowerCase().startsWith('w') ? n * 7 : n * 30;
}
const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** One patient on the dashboard: who, MRN, last visit and diagnosis, and a follow-up when it's near. */
export function DashboardPatientRow({ p, visits, today }: { p: Patient; visits: VisitRecord[]; today: string }) {
  const last = [...visits].sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastDay = last?.date?.slice(0, 10);
  const fu = followUpDays(last?.followUp);
  const fuIn = lastDay && fu != null ? daysBetween(today, new Date(new Date(`${lastDay}T00:00:00`).getTime() + fu * dayMs).toISOString().slice(0, 10)) : null;
  const fuChip = fuIn == null || fuIn > 7 || fuIn < -14 ? null
    : fuIn < 0 ? { text: `Overdue ${-fuIn}d`, cls: 'bg-red-50 text-red-700 border-red-200' }
    : fuIn === 0 ? { text: 'Due today', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
    : { text: `Due in ${fuIn}d`, cls: 'bg-teal-50 text-teal-700 border-teal-200' };
  const sinceLast = lastDay ? daysBetween(lastDay, today) : null;
  const lastLabel = sinceLast == null ? '' : sinceLast === 0 ? 'Today' : sinceLast === 1 ? 'Yesterday' : sinceLast < 7 ? `${sinceLast} days ago` : shortDate(lastDay!);
  const dx = last?.diagnosis?.trim() || p.diagnosis?.trim() || '';
  const critical = p.priority === 'Critical';

  return (
    <Link to={`/app/patients/${p.id}`} className="flex items-center gap-3 px-4 py-2 border-b border-slate-50 hover:bg-slate-50 transition-colors no-underline">
      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-extrabold flex-none ${critical ? 'bg-red-50 text-red-600' : 'bg-teal-50 text-teal-700'}`}>{initials(p.name)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] font-semibold text-slate-900 truncate">{titleCase(p.name)}</span>
          {(p.allergies?.length ?? 0) > 0 && <span className="text-[9px] font-black text-white bg-red-500 rounded-full w-3.5 h-3.5 flex items-center justify-center flex-none" title={`Allergy: ${p.allergies!.join(', ')}`} aria-label="Has allergies">!</span>}
          {critical && <span className="w-1.5 h-1.5 rounded-full bg-red-500 flex-none" aria-label="Critical" />}
        </div>
        <div className="text-[11px] text-slate-500 truncate">
          {[p.mrn, p.age ? `${p.age}y` : '', p.gender === 'M' ? 'M' : p.gender === 'F' ? 'F' : '', p.status !== 'OPD' ? p.status : ''].filter(Boolean).join(' · ')}
        </div>
        <div className="text-[11px] text-slate-700 truncate">{dx || <span className="text-slate-400">No visits yet</span>}</div>
      </div>
      <div className="text-right flex-none">
        {fuChip
          ? <span className={`inline-block text-[10px] font-semibold border rounded-full px-1.5 py-px ${fuChip.cls}`} title="Follow-up">{fuChip.text}</span>
          : lastLabel && <div className="text-[11px] font-semibold text-slate-600">{lastLabel}</div>}
        <div className="text-[10px] text-slate-400">{fuChip ? 'follow-up' : `${visits.length} visit${visits.length === 1 ? '' : 's'}`}</div>
      </div>
    </Link>
  );
}
