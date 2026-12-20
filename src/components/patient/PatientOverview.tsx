import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, FileText, FlaskConical,
  HeartPulse, History, Phone, Stethoscope, UserRound,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { PartnerOrdersCard } from './PartnerOrdersCard';
import { PatientFilesCard } from './PatientFilesCard';
import { cn, formatDate } from '@/lib/utils';
import { isAbnormal, isResulted, resultValues, supersededOrders } from '@/lib/labs';
import type { AppointmentEntry, LabOrder, Medication, Patient, VisitRecord } from '@/types';
import { drugKey, formAndDrug } from '@/lib/rxCourse';

type TabId = 'history' | 'vitals' | 'prescriptions' | 'labs' | 'appointments';

interface VitalRow {
  id: string; time: string; recordedBy?: string;
  bp?: string; pulse?: number; temp?: number; spo2?: number; rr?: number; weight?: number; height?: number; sugar?: number;
  sugarWhen?: 'fasting' | 'pp' | 'random'; notes?: string;
}

const SUGAR_WHEN: Record<string, string> = { fasting: 'Fasting', pp: 'PP', random: 'Random' };

interface Props {
  patient: Patient;
  visits: VisitRecord[];
  vitals: VitalRow[];          // newest first, already merged with visit snapshots
  labs: LabOrder[];            // newest first
  appointments: AppointmentEntry[];
  canConsult: boolean;         // nurses only record vitals
  onOpenTab: (tab: TabId) => void;
  onSchedule: () => void;
  /** The medicine chart: what is really running, stopped, held or finished (the visit only says what was written). */
  rx?: Medication[];
  /** Medicines from elsewhere, as the last consultation noted them (not on the chart). */
  elsewhere?: { meds: string[]; date: string; by: string } | null;
}

// ── helpers ──────────────────────────────────────────────────────────────────
const DAY = 86_400_000;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** "1 week" → 7 days after the visit. Returns null for SOS / free text. */
function addPeriod(fromIso: string, text?: string): Date | null {
  const m = /(\d+)\s*(d|day|w|wk|week|m|mo|month|y|yr|year)/i.exec(text ?? '');
  if (!m) return null;
  const n = +m[1], u = m[2].toLowerCase();
  const days = u.startsWith('d') ? n : u.startsWith('w') ? n * 7 : u.startsWith('y') ? n * 365 : n * 30;
  const d = new Date(fromIso);
  if (isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + days);
  return d;
}

function daysFromToday(d: Date) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  return Math.round((x.getTime() - startOfToday()) / DAY);
}

function ago(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const days = -daysFromToday(d);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.round(days / 30)} mo ago`;
  return `${(days / 365).toFixed(1)} yr ago`;
}

const safeDate = (iso?: string) => (iso && !isNaN(new Date(iso).getTime()) ? formatDate(iso) : '—');

/**
 * Which vitals are outside the usual adult range: an arrow (↑ high, ↓ low, doubled
 * when very far off) shown beside the value, and the words for hover and screen readers.
 */
type Flag = { sign: string; words: string };
const UP: Flag = { sign: '↑', words: 'High' }, DOWN: Flag = { sign: '↓', words: 'Low' };
function vitalFlags(v: VitalRow): Record<string, Flag> {
  const f: Record<string, Flag> = {};
  const [sys, dia] = (v.bp ?? '').split('/').map(x => parseInt(x));
  if (sys >= 180 || dia >= 120) f.bp = { sign: '↑↑', words: 'Very high' };
  else if (sys >= 140 || dia >= 90) f.bp = UP;
  else if (sys && sys < 90) f.bp = DOWN;
  if (v.pulse && v.pulse > 100) f.pulse = UP;
  if (v.pulse && v.pulse < 50) f.pulse = DOWN;
  if (v.temp) {
    const fever = v.temp > 50 ? v.temp >= 99.5 : v.temp >= 37.5;
    if (fever) f.temp = { sign: '↑', words: 'Fever' };
  }
  if (v.spo2 && v.spo2 < 94) f.spo2 = DOWN;
  if (v.rr && v.rr > 24) f.rr = UP;
  // Fasting sugar has its own limit (126); after food or random, 200.
  if (v.sugar && v.sugar < 70) f.sugar = DOWN;
  else if (v.sugar && v.sugar >= (v.sugarWhen === 'fasting' ? 126 : 200)) f.sugar = UP;
  return f;
}

function Card({ title, icon: Icon, action, children, className }: {
  title: string; icon: React.ComponentType<{ className?: string }>; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={cn('rounded-2xl border border-slate-200 bg-white overflow-hidden', className)}>
      <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Icon className="w-4 h-4 text-teal-600" />{title}
        </h3>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

const linkBtn = 'inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 hover:text-teal-800 min-h-[32px]';

// ── component ────────────────────────────────────────────────────────────────
export function PatientOverview({ patient, visits, vitals, labs, appointments, canConsult, onOpenTab, onSchedule, rx = [], elsewhere }: Props) {
  const { staff, assignNurse, showToast } = useAppStore();
  const [nurseOpen, setNurseOpen] = useState(false);
  const nurses = staff.filter(s => s.role === 'nurse' && s.status === 'active');
  const isIPD = patient.status === 'IPD' || patient.status === 'Critical';

  const sorted = [...visits].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const last = sorted[0];
  const lastWithRx = sorted.find(v => v.drugs?.some(d => d.drug?.trim()));
  const latestText = (pick: (v: VisitRecord) => string | undefined) => sorted.map(pick).find(t => t?.trim())?.trim() ?? '';

  // Allergies: the patient record plus anything written at a consultation.
  const allergyNote = latestText(v => v.allergiesNote);
  // The consultation starts its note from the record's list, so the same allergy is often in both: list it once.
  const allergies = [
    ...(patient.allergies ?? []),
    ...(allergyNote && !/^(nil|none|nkda|no known)/i.test(allergyNote) ? allergyNote.split(/[,;\n]+/) : []),
  ].map(a => a.trim()).filter((a, i, all) => a && all.findIndex(b => b.toLowerCase().replace(/\s+/g, ' ') === a.toLowerCase().replace(/\s+/g, ' ')) === i);
  const noKnownAllergy = !allergies.length && /^(nil|none|nkda|no known)/i.test(allergyNote);

  const conditions = Array.from(new Set(sorted.flatMap(v => v.comorbidities ?? [])));
  const history = [
    { l: 'Past medical', v: latestText(v => v.pastMedical) },
    { l: 'Past surgical', v: latestText(v => v.pastSurgical) },
    { l: 'Family', v: latestText(v => v.familyHistory) },
    { l: 'Social', v: latestText(v => v.socialHistory) },
  ].filter(h => h.v);

  // Follow-up: from the last visit's "follow up after", or the next booked appointment.
  const followDue = last ? addPeriod(last.date, last.followUp) : null;
  const followDays = followDue ? daysFromToday(followDue) : null;
  const today = new Date().toISOString().slice(0, 10);
  const nextApt = appointments
    .filter(a => a.date >= today && !['cancelled', 'completed', 'no-show'].includes(a.status))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];

  // Medicines from the last prescription, each with what the medicine chart says now: running,
  // held, stopped (by a doctor), changed (to another dose) or finished. Only a visit older than
  // the chart (no entry for it) falls back to counting the days written.
  const meds = (lastWithRx?.drugs ?? []).filter(d => d.drug?.trim()).map(d => {
    const k = drugKey(d.drug);
    const own = rx.filter(r => drugKey(r.drug) === k).sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''));
    let row = own.find(r => r.visitId === lastWithRx!.id) ?? own.find(r => (r.time ?? '') <= lastWithRx!.date.slice(0, 10) + 'T23:59') ?? own[own.length - 1];
    let changed = false;
    for (let i = 0; row && row.status === 'discontinued' && i < 10; i++) {
      const next = own.find(x => x.replaces === row!.id);
      if (!next) break;
      row = next; changed = true;
    }
    if (!row) {
      const end = addPeriod(lastWithRx!.date, d.duration);
      const on = !end || daysFromToday(end) > 0;
      return { ...d, label: on ? 'Ongoing' : 'Course over', tone: on ? 'run' : 'done', note: '' };
    }
    const when = (iso?: string | null) => (iso ? safeDate(iso) : '');
    switch (row.status) {
      case 'active': return { ...d, label: changed ? 'Changed' : 'Running', tone: 'run', note: changed ? `now ${[row.dose, row.frequency].filter(Boolean).join(' ')}` : row.endsOn ? `till ${safeDate(row.endsOn)}` : '' };
      case 'held': return { ...d, label: 'Held', tone: 'held', note: row.statusNote ?? '' };
      case 'completed': return { ...d, label: 'Finished', tone: 'done', note: row.endsOn ? `last day ${safeDate(row.endsOn)}` : when(row.statusAt) };
      default: return { ...d, label: changed ? 'Changed, stopped' : 'Stopped', tone: 'stop', note: [when(row.statusAt), row.statusNote].filter(Boolean).join(' · ') };
    }
  });

  // Skip entries saved with every field empty; show the latest real reading.
  const hasValue = (v: VitalRow) => [v.bp, v.pulse, v.temp, v.spo2, v.rr, v.weight, v.sugar].some(x => x !== undefined && x !== null && x !== '' && !Number.isNaN(x));
  const readings = vitals.filter(hasValue);
  const latestV = readings[0];
  // The reading before, to show the change; a sugar only against one taken the same way (fasting with fasting).
  const prevOf = (key: keyof VitalRow) => readings.slice(1).find(v => v[key] !== undefined && v[key] !== ''
    && (key !== 'sugar' || (v.sugarWhen ?? 'random') === (latestV.sugarWhen ?? 'random')))?.[key];
  const flags = latestV ? vitalFlags(latestV) : {};
  const height = vitals.find(v => v.height)?.height;
  const bmi = latestV?.weight && height ? latestV.weight / ((height / 100) ** 2) : undefined;
  const vitalTiles = latestV ? [
    { k: 'bp', l: 'BP', v: latestV.bp, unit: 'mmHg', prev: prevOf('bp') as string | undefined },
    { k: 'pulse', l: 'Pulse', v: latestV.pulse, unit: 'bpm', prev: prevOf('pulse') as number | undefined },
    { k: 'temp', l: 'Temp', v: latestV.temp, unit: latestV.temp && latestV.temp > 50 ? '°F' : '°C' },
    { k: 'spo2', l: 'SpO₂', v: latestV.spo2, unit: '%' },
    { k: 'rr', l: 'Resp. rate', v: latestV.rr, unit: '/min' },
    { k: 'sugar', l: `Sugar · ${SUGAR_WHEN[latestV.sugarWhen ?? 'random']}`, v: latestV.sugar, unit: 'mg/dL', prev: prevOf('sugar') as number | undefined },
    { k: 'weight', l: 'Weight', v: latestV.weight, unit: 'kg', prev: prevOf('weight') as number | undefined },
    ...(bmi ? [{ k: 'bmi', l: 'BMI', v: Math.round(bmi * 10) / 10, unit: '' }] : []),
  ].filter(t => t.v !== undefined && t.v !== '' && t.v !== null) : [];

  // An order whose test already has a result (it came back as a record of its own) is not awaited.
  const done = supersededOrders(labs);
  const pendingLabs = labs.filter(l => !isResulted(l) && !done.has(l.id));
  const resultLabs = labs.filter(isResulted).slice(0, 4);
  const criticalLabs = labs.filter(l => isResulted(l) && (l.critical || l.status === 'critical'));

  // ── alert strip ──
  const alerts: { tone: 'red' | 'amber'; text: string; onClick?: () => void }[] = [];
  if (allergies.length) alerts.push({ tone: 'red', text: `Allergy: ${allergies.join(', ')}` });
  if (criticalLabs.length) alerts.push({ tone: 'red', text: `Critical result: ${criticalLabs.map(l => l.testName).join(', ')}`, onClick: () => onOpenTab('labs') });
  if (followDays !== null && followDays < 0 && !nextApt) alerts.push({ tone: 'amber', text: `Follow-up overdue by ${-followDays} day${followDays === -1 ? '' : 's'}` });
  const FLAG_NAME: Record<string, string> = { bp: 'BP', pulse: 'Pulse', temp: 'Temp', spo2: 'SpO₂', rr: 'Resp. rate', sugar: 'Sugar' };
  if (Object.keys(flags).length) alerts.push({ tone: 'amber', text: `Vitals: ${Object.entries(flags).map(([k, f]) => `${FLAG_NAME[k] ?? k} ${f.sign}`).join(', ')}`, onClick: () => onOpenTab('vitals') });

  const genderText = patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : 'Other';
  const details = [
    { l: 'Age / sex', v: `${patient.age}y · ${genderText}` },
    { l: 'MRN', v: patient.mrn },
    { l: 'Vyasa Health ID', v: patient.healthId ?? undefined },
    { l: 'Blood group', v: patient.bloodGroup },
    { l: 'Locality', v: patient.locality },
    { l: 'Insurance', v: patient.insurance },
    { l: 'Attending', v: patient.attendingDoctor },
    { l: 'Registered', v: patient.createdAt ? safeDate(patient.createdAt) : undefined },
    ...(isIPD ? [
      { l: 'Ward / bed', v: [patient.ward, patient.bed].filter(Boolean).join(' · ') },
      { l: 'Admitted', v: patient.admitDate ? safeDate(patient.admitDate) : undefined },
    ] : []),
  ].filter(d => d.v);

  return (
    <div className="space-y-4">
      {/* Safety strip */}
      {(alerts.length > 0 || (!allergies.length && !noKnownAllergy)) && (
        <div className="flex flex-wrap gap-2">
          {alerts.map(a => (
            <button key={a.text} type="button" onClick={a.onClick} disabled={!a.onClick}
              className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold text-left',
                a.tone === 'red' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-amber-50 border-amber-200 text-amber-800',
                !a.onClick && 'cursor-default')}>
              <AlertTriangle className="w-3.5 h-3.5 flex-none" />{a.text}
            </button>
          ))}
          {!allergies.length && !noKnownAllergy && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              Allergies not recorded — ask at the next consultation
            </span>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* ── Main column ── */}
        <div className="space-y-4 lg:col-span-2 min-w-0">
          <Card title="Last consultation" icon={Stethoscope}
            action={last && <button type="button" className={linkBtn} onClick={() => onOpenTab('history')}>Full visit <ChevronRight className="w-3.5 h-3.5" /></button>}>
            {last ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="text-base font-bold text-slate-900">{last.diagnosis?.trim() || 'No diagnosis recorded'}</div>
                    {(last.icdCode || last.secondaryDx) && (
                      <div className="text-xs text-slate-500">{[last.icdCode, last.secondaryDx].filter(Boolean).join(' · ')}</div>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 text-right">
                    {safeDate(last.date)} · {ago(last.date)}<br />{last.doctorName}{'fromReferral' in last ? <span className="text-indigo-600 font-semibold"> · via referral</span> : null}
                  </div>
                </div>
                {last.chiefComplaint?.trim() && (
                  <p className="text-sm text-slate-700"><span className="font-semibold text-slate-500">Complaint: </span>{last.chiefComplaint}</p>
                )}
                {meds.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Medicines {lastWithRx !== last && lastWithRx ? `· from ${safeDate(lastWithRx.date)}` : ''}</span>
                      <button type="button" className={linkBtn} onClick={() => onOpenTab('prescriptions')}>All Rx <ChevronRight className="w-3.5 h-3.5" /></button>
                    </div>
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                      {meds.map((d, i) => (
                        <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-2">
                          <span className="text-sm font-semibold text-slate-800">
                            {formAndDrug(d.form, d.drug)}{d.strength ? ` ${d.strength}` : ''}
                          </span>
                          <span className="flex items-center gap-2 text-xs text-slate-500">
                            {[d.dose, d.frequency, d.duration].filter(Boolean).join(' · ')}
                            {d.note && <span className="text-[11px] text-slate-400">{d.note}</span>}
                            <span className={cn('px-1.5 py-0.5 rounded-full text-[10px] font-bold',
                              d.tone === 'run' ? 'bg-emerald-50 text-emerald-700' : d.tone === 'held' ? 'bg-amber-50 text-amber-700' : d.tone === 'stop' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500')}>
                              {d.label}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {elsewhere && elsewhere.meds.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Also taking, from elsewhere · noted {safeDate(elsewhere.date)}</span>
                      {meds.length === 0 && <button type="button" className={linkBtn} onClick={() => onOpenTab('prescriptions')}>All Rx <ChevronRight className="w-3.5 h-3.5" /></button>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {elsewhere.meds.map(m => <span key={m} className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-slate-800">{m}</span>)}
                    </div>
                  </div>
                )}
                {last.advice?.trim() && (
                  <p className="text-sm text-slate-700 whitespace-pre-line"><span className="font-semibold text-slate-500">Advice: </span>{last.advice}</p>
                )}
                {canConsult && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link to={`/app/consult/${patient.id}`} className="btn-primary btn-sm"><FileText className="w-3.5 h-3.5" /> New consultation</Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-6">
                <p className="text-sm text-slate-500">No consultation recorded yet.</p>
                {canConsult && (
                  <Link to={`/app/consult/${patient.id}`} className="btn-primary btn-sm mt-3 inline-flex"><FileText className="w-3.5 h-3.5" /> Start consultation</Link>
                )}
              </div>
            )}
          </Card>

          <Card title="Vitals" icon={HeartPulse}
            action={<button type="button" className={linkBtn} onClick={() => onOpenTab('vitals')}>{latestV ? 'Trend & add' : 'Add vitals'} <ChevronRight className="w-3.5 h-3.5" /></button>}>
            {vitalTiles.length ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {vitalTiles.map(t => {
                    const flag = flags[t.k];
                    const num = typeof t.v === 'number' ? t.v : parseInt(String(t.v));
                    const prevNum = typeof t.prev === 'number' ? t.prev : parseInt(String(t.prev ?? ''));
                    const delta = t.prev !== undefined && !isNaN(num) && !isNaN(prevNum) && num !== prevNum ? num - prevNum : null;
                    return (
                      <div key={t.k} className={cn('rounded-xl border p-3', flag ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-100')}>
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{t.l}</div>
                        <div className={cn('text-lg font-black leading-tight', flag ? 'text-red-700' : 'text-slate-900')}>
                          {t.v}<span className="text-[11px] font-semibold text-slate-500 ml-0.5">{t.unit}</span>
                          {flag && <span className="ml-1 text-red-600" title={flag.words} aria-label={flag.words} role="img">{flag.sign}</span>}
                        </div>
                        <div className="text-[11px] font-semibold min-h-[14px]">
                          {delta !== null && (
                            <span className="text-slate-500">{delta > 0 ? '↑' : '↓'} {Math.abs(Math.round(delta * 10) / 10)} since last</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {latestV!.notes?.trim() && <p className="text-sm text-slate-700 mt-2.5"><span className="font-semibold text-slate-500">Note:</span> {latestV!.notes.trim()}</p>}
                <p className="text-[11px] text-slate-500 mt-2">Recorded {safeDate(latestV!.time)} · {ago(latestV!.time)}{latestV!.recordedBy ? ` · ${latestV!.recordedBy}` : ''}</p>
              </>
            ) : (
              <p className="text-sm text-slate-500 text-center py-4">No vitals recorded yet.</p>
            )}
          </Card>

          <Card title={`Visits (${sorted.length})`} icon={History}
            action={sorted.length > 0 && <button type="button" className={linkBtn} onClick={() => onOpenTab('history')}>Visit history <ChevronRight className="w-3.5 h-3.5" /></button>}>
            {sorted.length ? (
              <ol className="relative border-l-2 border-slate-100 ml-1.5 space-y-3">
                {sorted.slice(0, 6).map(v => (
                  <li key={v.id} className="pl-4 relative">
                    <span className={cn('absolute -left-[7px] top-1.5 w-3 h-3 rounded-full bg-white border-2', 'fromReferral' in v ? 'border-indigo-500' : 'border-teal-500')} />
                    <button type="button" onClick={() => onOpenTab('history')} className="text-left w-full">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="text-sm font-semibold text-slate-800">{v.diagnosis?.trim() || v.chiefComplaint?.trim() || 'Consultation'}</span>
                        <span className="text-xs text-slate-500">{safeDate(v.date)}</span>
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {[v.chiefComplaint?.trim() && v.diagnosis?.trim() ? v.chiefComplaint : '',
                          v.drugs?.filter(d => d.drug?.trim()).length ? `${v.drugs.filter(d => d.drug?.trim()).length} medicine${v.drugs.filter(d => d.drug?.trim()).length === 1 ? '' : 's'}` : '',
                          v.doctorName, 'fromReferral' in v ? 'via referral' : ''].filter(Boolean).join(' · ')}
                      </div>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-500 text-center py-4">No visits yet.</p>
            )}
          </Card>
        </div>

        {/* ── Side column ── */}
        <div className="space-y-4 min-w-0">
          <Card title="Next step" icon={CalendarClock}>
            <div className="space-y-2.5">
              {nextApt ? (
                <div className="rounded-xl bg-teal-50 border border-teal-200 px-3 py-2.5">
                  <div className="text-xs font-semibold text-teal-700">Appointment booked</div>
                  <div className="text-sm font-bold text-slate-900">{safeDate(nextApt.date)}{nextApt.time ? ` · ${nextApt.time}` : ''}</div>
                  {nextApt.reason && <div className="text-xs text-slate-600">{nextApt.reason}</div>}
                </div>
              ) : followDue ? (
                <div className={cn('rounded-xl border px-3 py-2.5',
                  followDays! < 0 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-200')}>
                  <div className={cn('text-xs font-semibold', followDays! < 0 ? 'text-amber-800' : 'text-slate-600')}>
                    Follow-up {followDays! < 0 ? `overdue by ${-followDays!} day${followDays === -1 ? '' : 's'}` : followDays === 0 ? 'due today' : `due in ${followDays} day${followDays === 1 ? '' : 's'}`}
                  </div>
                  <div className="text-sm font-bold text-slate-900">{formatDate(followDue.toISOString())}</div>
                  <div className="text-xs text-slate-500">Advised "{last!.followUp}" at the last visit</div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">No follow-up planned.</p>
              )}
              {canConsult && (
                <div className="grid grid-cols-2 gap-2">
                  <Link to={`/app/consult/${patient.id}`} className="btn-primary btn-sm justify-center"><FileText className="w-3.5 h-3.5" /> Consult</Link>
                  <button type="button" onClick={onSchedule} className="btn-secondary btn-sm justify-center"><CalendarClock className="w-3.5 h-3.5" /> Schedule</button>
                </div>
              )}
            </div>
          </Card>

          <Card title="Clinical profile" icon={ClipboardList}>
            <div className="space-y-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1">Allergies</div>
                {allergies.length ? (
                  <div className="flex flex-wrap gap-1">
                    {allergies.map(a => <span key={a} className="text-xs bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded-full">{a}</span>)}
                  </div>
                ) : (
                  <span className="text-sm text-slate-600">{noKnownAllergy ? 'No known drug allergy' : 'Not recorded'}</span>
                )}
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1">Conditions</div>
                {conditions.length ? (
                  <div className="flex flex-wrap gap-1">
                    {conditions.map(c => <span key={c} className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full">{c}</span>)}
                  </div>
                ) : <span className="text-sm text-slate-600">None recorded</span>}
              </div>
              {history.map(h => (
                <div key={h.l}>
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{h.l} history</div>
                  <p className="text-sm text-slate-700 line-clamp-3 whitespace-pre-line">{h.v}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Labs" icon={FlaskConical}
            action={<button type="button" className={linkBtn} onClick={() => onOpenTab('labs')}>All labs <ChevronRight className="w-3.5 h-3.5" /></button>}>
            {labs.length ? (
              <div className="space-y-2">
                {pendingLabs.length > 0 && (
                  <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <b>{pendingLabs.length} awaiting result:</b> {pendingLabs.slice(0, 4).map(l => l.testName).join(', ')}{pendingLabs.length > 4 ? '…' : ''}
                  </div>
                )}
                {resultLabs.map(l => (
                  <div key={l.id} className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="text-slate-700 truncate">{l.testName}</span>
                    <span className={cn('font-semibold text-right', isAbnormal(l) ? 'text-red-700' : 'text-slate-900')}>
                      {resultValues(l) || (l.params?.some(p => p.value?.trim()) ? 'Within range'
                        : l.result?.trim() ? `${l.result}${l.unit ? ` ${l.unit}` : ''}` : 'Report attached')}
                    </span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-slate-500">No investigations ordered.</p>}
          </Card>

          <PatientFilesCard patientId={patient.id} />
          <PartnerOrdersCard patientId={patient.id} />

          <Card title="Patient details" icon={UserRound}>
            <div className="space-y-2.5">
              {patient.phone && (
                <div className="flex gap-2">
                  <a href={`tel:${patient.phone}`} className="btn-secondary btn-sm flex-1 justify-center"><Phone className="w-3.5 h-3.5" /> {patient.phone}</a>
                  <a href={`https://wa.me/${patient.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}`} target="_blank" rel="noreferrer"
                    className="btn-secondary btn-sm justify-center">WhatsApp</a>
                </div>
              )}
              <dl className="divide-y divide-slate-100">
                {details.map(d => (
                  <div key={d.l} className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-xs text-slate-500">{d.l}</dt>
                    <dd className="text-sm font-semibold text-slate-800 text-right">{d.v}</dd>
                  </div>
                ))}
              </dl>
              {/* Assigning a nurse makes the patient appear in that nurse's portal. */}
              <div className="pt-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">Assigned nurse</span>
                  {patient.assignedNurseName
                    ? <span className="text-sm font-semibold text-teal-700">{patient.assignedNurseName}</span>
                    : <span className="text-sm text-slate-500">Not assigned</span>}
                </div>
                {nurses.length > 0 && canConsult && (
                  <div className="relative mt-2">
                    <button type="button" onClick={() => setNurseOpen(o => !o)}
                      className="text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg px-2.5 py-1.5">
                      {patient.assignedNurseName ? 'Reassign nurse' : 'Assign nurse'}
                    </button>
                    {nurseOpen && (
                      <div className="absolute z-20 mt-1 left-0 w-56 max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg py-1">
                        {nurses.map(n => (
                          <button key={n.id} type="button"
                            onClick={() => { assignNurse(patient.id, n.id, n.name); showToast(`Assigned to ${n.name}`, 'success'); setNurseOpen(false); }}
                            className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-teal-50 flex items-center justify-between gap-2">
                            <span>{n.name}</span>
                            {patient.assignedNurseId === n.id && <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 flex-shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

