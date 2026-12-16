import { useState, useEffect } from 'react';
import { usePadStore } from '@/store/usePadStore';
import { Link, useSearchParams } from 'react-router-dom';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { Activity, Stethoscope, AlertTriangle, Clock, ChevronRight, User2, HeartPulse, CheckCircle2, Circle, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Patient } from '@/types';
import { useBedLabel } from '@/lib/useClinicLocations';

// Store lookups must return the same value when nothing changed: a new [] on every
// read makes the page redraw forever (React error 185, "Maximum update depth").
const NO_IDS: string[] = [];

// Data from older app versions or other screens can be missing or oddly shaped:
// never let one patient's record take the whole page down.
function arr<T>(v: T[] | null | undefined): T[] { return Array.isArray(v) ? v : []; }
function text(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join(', ');
  return '';
}

function priorityColor(p: string) {
  if (p === 'Critical') return 'bg-red-100 text-red-700 border-red-200';
  if (p === 'High') return 'bg-orange-100 text-orange-700 border-orange-200';
  if (p === 'Medium') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-emerald-100 text-emerald-700 border-emerald-200';
}

function TaskChecklist({ patientId, vitalsRecent, hasMar, hasNote }: {
  patientId: string; vitalsRecent: boolean; hasMar: boolean; hasNote: boolean;
}) {
  const [open, setOpen] = useState(false);
  const tasks = [
    { label: 'Vitals recorded (last 4h)', done: vitalsRecent, link: '/app/vitals' },
    { label: 'MAR checked', done: hasMar, link: '/app/mar' },
    { label: 'Nursing note added', done: hasNote, link: '/app/notes' },
    { label: 'Photo documentation', done: false, link: `/app/patients/${patientId}` },
  ];
  const doneCount = tasks.filter(t => t.done).length;

  return (
    <div style={{ borderTop: '1px solid #f1f5f9', marginTop: 10, paddingTop: 8 }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: 0 }}
      >
        <div style={{ display: 'flex', gap: 2 }}>
          {tasks.map((t, i) => (
            <div key={i} style={{ width: 8, height: 8, borderRadius: 2, background: t.done ? '#0d9488' : '#e2e8f0' }} />
          ))}
        </div>
        <span style={{ fontSize: 11, color: '#64748b', fontWeight: 500 }}>{doneCount}/{tasks.length} tasks done</span>
        {open ? <ChevronUp style={{ width: 12, height: 12, color: '#94a3b8', marginLeft: 'auto' }} /> : <ChevronDown style={{ width: 12, height: 12, color: '#94a3b8', marginLeft: 'auto' }} />}
      </button>
      {open && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {tasks.map((t, i) => (
            <Link key={i} to={t.link} style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', padding: '4px 6px', borderRadius: 6, background: t.done ? '#f0fdfa' : '#fff8f0' }}>
              {t.done
                ? <CheckCircle2 style={{ width: 13, height: 13, color: '#0d9488', flexShrink: 0 }} />
                : <Circle style={{ width: 13, height: 13, color: '#f59e0b', flexShrink: 0 }} />}
              <span style={{ fontSize: 12, color: t.done ? '#0f766e' : '#b45309', fontWeight: t.done ? 400 : 500 }}>{t.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function NursePatientsPage() {
  const bedOf = useBedLabel();
  const { user } = useAuthStore();
  const { patients, vitals, queue, nursingNotes, marEntries } = useAppStore();
  const [tab, setTab] = useState<'assigned' | 'queue'>('assigned');
  const [posting, setPosting] = useState<string>('');
  // When the page opened: "vitals due" is judged against it (it refreshes as the nurse moves around).
  const [openedAt] = useState(() => Date.now());

  // The nurse's posting (OPD / IPD / Both) decides which patients she covers.
  useEffect(() => {
    import('@/lib/api').then(({ isApiEnabled, api }) => {
      if (isApiEnabled()) api.get<{ department?: string }>('/auth/me').then(me => setPosting(me.department || '')).catch(() => {});
    });
  }, []);

  const [searchParams] = useSearchParams();
  const cardFilter = searchParams.get('filter') || 'all'; // all | assigned | opd | critical (from Home cards)

  const isIpd = (p: Patient) => p.status === 'IPD' || p.status === 'Critical';
  const isCritical = (p: Patient) => {
    if (p.priority === 'Critical') return true;
    const v = arr(vitals[p.id])[0];
    if (!v) return false;
    const sys = v.bp ? parseInt(String(v.bp)) : NaN;
    return (!Number.isNaN(sys) && (sys > 160 || sys < 90)) || (v.spo2 != null && v.spo2 < 94);
  };
  const inPosting = (p: Patient) => {
    if (posting === 'OPD') return p.status === 'OPD';
    if (posting === 'IPD') return isIpd(p);
    return true; // 'Both' or unset posting → all of the clinic's patients
  };
  // Nurses assigned to particular clinics see those clinics' patients.
  const myClinicIds = usePadStore(s => s.org?.myClinicIds ?? NO_IDS);
  const assigned = arr(patients).filter(p => {
    if (!p || !p.id) return false;
    if (!inPosting(p)) return false;
    if (myClinicIds.length && p.clinicId && !myClinicIds.includes(p.clinicId)) return false;
    if (cardFilter === 'assigned') return p.assignedNurseId === user?.id;
    if (cardFilter === 'opd') return p.status === 'OPD';
    if (cardFilter === 'critical') return isCritical(p);
    return true;
  });
  const myQueue   = arr(queue).filter(q => (q as { assignedNurse?: string }).assignedNurse === user?.name);

  const activeList: Patient[] = tab === 'assigned' ? assigned : myQueue.map(q => patients.find(p => p.id === q.patientId)).filter(Boolean) as Patient[];

  return (
    <div className="p-4 md:p-6 space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <HeartPulse className="w-6 h-6 text-pink-500" /> My Patients
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">{posting ? `${posting} · patients in your care` : 'Patients in your care'}</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {[
          { label: 'Assigned',     value: assigned.length,                                  color: 'bg-teal-50 text-teal-700', icon: User2 },
          { label: 'In Queue Today', value: myQueue.length,                                  color: 'bg-amber-50 text-amber-700', icon: Clock },
          { label: 'Critical',    value: assigned.filter(p => p.priority === 'Critical').length, color: 'bg-red-50 text-red-700', icon: AlertTriangle },
        ].map(s => (
          <div key={s.label} className={cn('rounded-2xl p-4 flex items-center gap-3', s.color, 'border border-current/10')}>
            <s.icon className="w-5 h-5 flex-shrink-0" />
            <div>
              <div className="text-2xl font-black">{s.value}</div>
              <div className="text-xs opacity-70">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Tab switch */}
      <div className="flex gap-2">
        {(['assigned', 'queue'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={cn('px-4 py-2 rounded-xl text-sm font-semibold transition-all',
              tab === t ? 'bg-teal-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}>
            {t === 'assigned' ? `Assigned (${assigned.length})` : `Queue (${myQueue.length})`}
          </button>
        ))}
      </div>

      {/* Patient list */}
      {activeList.length === 0 ? (
        <div className="card p-10 text-center">
          <User2 className="w-12 h-12 text-slate-200 mx-auto mb-3" />
          <p className="font-semibold text-slate-600">No patients {tab === 'assigned' ? 'assigned' : 'in queue'} yet</p>
          <p className="text-sm text-slate-400 mt-1">Ask the doctor or receptionist to assign patients to you</p>
        </div>
      ) : (
        <div className="space-y-2">
          {activeList.map(p => {
            const latestVitals = arr(vitals[p.id])[0];
            const needsVitals = !latestVitals || !(new Date(latestVitals.time as string).getTime() >= openedAt - 4 * 60 * 60 * 1000);
            const vitalsRecent = !needsVitals;
            const todayStr = new Date(openedAt).toISOString().slice(0, 10);
            const hasNote = arr(nursingNotes[p.id]).some(n => String(n?.time ?? '').slice(0, 10) === todayStr);
            const hasMar = arr(marEntries[p.id]).some(m => String(m?.scheduledTime ?? m?.givenTime ?? '').slice(0, 10) === todayStr && m?.status === 'given');
            return (
              <div key={p.id} className={cn('card p-4 hover:shadow-md transition-shadow border-l-4',
                p.priority === 'Critical' ? 'border-l-red-500' :
                p.priority === 'High' ? 'border-l-orange-400' :
                p.priority === 'Medium' ? 'border-l-amber-400' : 'border-l-emerald-400')}>
                <div className="flex items-center gap-4">
                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center font-bold text-teal-700 flex-shrink-0">
                  {String(p.name ?? '?').split(' ').map(w => w[0] ?? '').join('').slice(0, 2)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">{String(p.name ?? 'Patient')}</span>
                    <span className="text-xs text-slate-400">{p.age}Y/{p.gender}</span>
                    <span className={cn('text-xs font-semibold px-2 py-0.5 rounded-full border', priorityColor(p.priority))}>
                      {String(p.priority ?? 'Stable')}
                    </span>
                  </div>
                  <div className="text-sm text-slate-500 truncate mt-0.5">{text(p.diagnosis) || 'No diagnosis yet'}</div>
                  {latestVitals ? (
                    <div className="text-xs text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                      {latestVitals.bp && <span>BP {text(latestVitals.bp)}</span>}
                      {latestVitals.pulse && <span>Pulse {text(latestVitals.pulse)}</span>}
                      {latestVitals.spo2 && <span>SpO₂ {text(latestVitals.spo2)}%</span>}
                      {latestVitals.temp && <span>Temp {text(latestVitals.temp)}°F</span>}
                    </div>
                  ) : (
                    <div className="text-xs text-amber-500 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> No vitals recorded
                    </div>
                  )}
                  {(p.ward || p.bed) && <div className="text-xs text-slate-400">{bedOf(p)}</div>}
                </div>

                <div className="flex flex-col gap-1.5 flex-shrink-0">
                  <Link to={`/app/vitals`}
                    className={cn('btn-sm text-xs flex items-center gap-1', needsVitals ? 'btn-primary animate-pulse' : 'btn-secondary')}>
                    <Activity className="w-3 h-3" /> Vitals
                  </Link>
                  <Link to={`/app/patients/${p.id}`}
                    className="btn-secondary btn-sm text-xs flex items-center gap-1">
                    <Stethoscope className="w-3 h-3" /> View <ChevronRight className="w-3 h-3" />
                  </Link>
                </div>
                </div>
              <TaskChecklist patientId={p.id} vitalsRecent={vitalsRecent} hasMar={hasMar} hasNote={hasNote} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
