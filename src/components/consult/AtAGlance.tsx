import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, FileText, MessageSquareReply } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isApiEnabled } from '@/lib/api';
import { readingsApi, type Reading } from '@/lib/readings';
import { patientFilesApi, type DoctorFile } from '@/lib/patientFiles';
import { isAbnormal, isResulted, resultValues } from '@/lib/labs';
import type { LabOrder, Medication, Patient, VisitRecord, Vitals } from '@/types';
import type { Referral } from '@/lib/referrals';
import type { GlanceShared } from '@/lib/referralCare';
import { drugKey, medLabel } from '@/lib/rxCourse';

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const SUGAR: Record<string, string> = { fasting: 'F', pp: 'PP', random: 'R' };
const noAllergy = (s: string) => /^(none|nil|nkda|no known)/i.test(s.trim());

/**
 * The patient's background in one place, read before writing today's note:
 * allergies, conditions, what they take now, the last readings and results,
 * the last visit, files they sent and replies from doctors they were referred to —
 * and what the other doctor of a referral shared (their medicines, readings and results), marked as theirs.
 * Nothing here is edited; each line leads to where it is.
 */
export function AtAGlance({ patient, earlier, running, elsewhere, vitals, labs, replies, allergyNote, shared, onGo, children }: {
  patient: Patient;
  /** Earlier consultations, newest first (not the one being written). */
  earlier: VisitRecord[];
  running: Medication[];
  /** Medicines from elsewhere, as the last consultation noted them. */
  elsewhere?: { meds: string[]; date: string } | null;
  vitals: Vitals[];
  labs: LabOrder[];
  replies: Referral[];
  /** What the doctor has written as allergies today. */
  allergyNote: string;
  /** From the other doctor of a referral (read-only, each item says whose). */
  shared?: GlanceShared;
  onGo: (where: 's-rx' | 'replies' | 'files') => void;
  /** The past visits list (each opens to its full note, with Repeat this prescription). */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false); // phones: folded under one line
  const [home, setHome] = useState<Reading[]>([]);
  const [files, setFiles] = useState<DoctorFile[]>([]);
  useEffect(() => {
    if (!isApiEnabled()) return;
    let alive = true;
    readingsApi.forPatient(patient.id).then(r => { if (alive && r.shared) setHome(r.readings); }).catch(() => {});
    patientFilesApi.forPatient(patient.id).then(f => { if (alive) setFiles(f); }).catch(() => {});
    return () => { alive = false; };
  }, [patient.id]);

  const allergies = [
    ...(patient.allergies ?? []),
    ...[allergyNote, earlier.find(v => v.allergiesNote?.trim())?.allergiesNote ?? ''].filter(Boolean),
  ].map(a => a.trim()).filter(a => a && !noAllergy(a));
  const allergyText = [...new Set(allergies.map(a => a.toLowerCase()))].map(k => allergies.find(a => a.toLowerCase() === k)!).join(', ');
  const noneKnown = !allergyText && [allergyNote, ...earlier.map(v => v.allergiesNote ?? '')].some(a => a && noAllergy(a));
  const conditions = [...new Set([
    ...(earlier.find(v => v.comorbidities?.length)?.comorbidities ?? []),
    ...(patient.status === 'IPD' || patient.status === 'Critical' ? [patient.diagnosis].filter(Boolean) as string[] : []),
  ])];
  const clinic = [...vitals].sort((a, b) => b.time.localeCompare(a.time))[0];
  // The other doctor's: medicines not already on this record, their latest reading if newer, their results.
  const ownDrugs = new Set(running.map(m => drugKey(m.drug)));
  const theirRx = (shared?.rx ?? []).filter(m => !ownDrugs.has(drugKey(m.drug)));
  const theirLast = [...(shared?.vitals ?? [])].sort((a, b) => b.v.time.localeCompare(a.v.time))[0];
  const theirVitals = theirLast && (!clinic || theirLast.v.time > clinic.time) ? theirLast : undefined;
  const outside = (elsewhere?.meds ?? []).filter(m => !ownDrugs.has(drugKey(m)) && !theirRx.some(t => drugKey(t.drug) === drugKey(m)));
  const taking = running.length + theirRx.length + outside.length;
  const homeBp = home.filter(r => r.kind === 'bp').sort((a, b) => b.takenAt.localeCompare(a.takenAt))[0];
  const homeSugar = home.filter(r => r.kind === 'sugar').sort((a, b) => b.takenAt.localeCompare(a.takenAt))[0];
  const results = [
    ...labs.filter(isResulted).map(l => ({
      key: l.id, name: l.testName, date: l.resultTime ?? l.orderedAt, by: '',
      values: resultValues(l), critical: !!l.critical || l.status === 'critical', bad: isAbnormal(l),
    })),
    ...(shared?.labs ?? []),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const last = earlier[0];
  const fresh = files.filter(f => f.isNew).length;
  const bpHigh = (bp?: string) => { const [s, d] = String(bp ?? '').split('/').map(Number); return s >= 140 || d >= 90; };
  const readings = (v: Vitals) => (
    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs text-slate-700">
      {v.bp && <span>BP <b className={cn(bpHigh(v.bp) && 'text-amber-700')}>{v.bp}</b></span>}
      {v.pulse != null && <span>Pulse <b>{v.pulse}</b></span>}
      {v.spo2 != null && <span>SpO₂ <b className={cn(v.spo2 < 94 && 'text-red-600')}>{v.spo2}%</b></span>}
      {v.temp != null && <span>Temp <b>{v.temp}</b></span>}
      {v.sugar != null && <span>Sugar{v.sugarWhen ? ` ${SUGAR[v.sugarWhen]}` : ''} <b>{v.sugar}</b></span>}
      {v.weight != null && <span>Weight <b>{v.weight} kg</b></span>}
    </div>
  );

  const summary = [
    allergyText ? `Allergy: ${allergyText}` : null,
    taking ? `${taking} medicine${taking === 1 ? '' : 's'}` : null,
    (clinic ?? theirVitals?.v)?.bp ? `BP ${(clinic ?? theirVitals!.v).bp}` : null,
    last ? `last visit ${day(last.date)}` : 'first visit',
  ].filter(Boolean).join(' · ');

  return (
    <div className="card overflow-hidden text-sm">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left lg:cursor-default">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500 flex-shrink-0">At a glance</span>
        <span className={cn('text-xs truncate flex-1 lg:hidden', allergyText ? 'text-rose-700 font-semibold' : 'text-slate-500')}>{summary}</span>
        <span className="lg:hidden text-slate-400">{open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</span>
      </button>
      <div className={cn('px-3 pb-3 space-y-3 border-t border-slate-100 pt-3', open ? 'block' : 'hidden lg:block')}>
        {allergyText
          ? <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-rose-800 text-xs font-semibold flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-px" /> Allergy: {allergyText}</div>
          : <div className="text-xs text-slate-500">{noneKnown ? 'No known drug allergies' : 'Allergies: not recorded yet'}</div>}

        {conditions.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-0.5">Conditions</div>
            <div className="text-xs text-slate-700">{conditions.join(' · ')}</div>
          </div>
        )}

        <div>
          <div className="text-[11px] font-semibold text-slate-500 mb-0.5 flex items-center">
            Taking now ({taking})
            {running.length > 0 && <button type="button" onClick={() => onGo('s-rx')} className="ml-auto text-teal-700 font-semibold">Prescription →</button>}
          </div>
          {taking === 0 && <div className="text-xs text-slate-400">Nothing running</div>}
          {running.slice(0, 6).map(m => (
            <div key={m.id} className={cn('text-xs truncate', m.status === 'held' ? 'text-amber-700' : 'text-slate-700')}>
              {medLabel(m)}{m.status === 'held' ? ' · held' : ''}
            </div>
          ))}
          {running.length > 6 && <button type="button" onClick={() => onGo('s-rx')} className="text-xs text-teal-700">+{running.length - 6} more</button>}
          {theirRx.map(m => (
            <div key={m.key} className={cn('text-xs truncate', m.held ? 'text-amber-700' : 'text-slate-700')} title={`Prescribed by ${m.by}`}>
              {m.text}{m.held ? ' · held' : ''} <span className="text-indigo-600">· {m.by}</span>
            </div>
          ))}
          {outside.length > 0 && (
            <div className="mt-1">
              <div className="text-[10px] text-slate-400">From elsewhere · noted {day(elsewhere!.date)}</div>
              {outside.map(m => <div key={m} className="text-xs truncate text-slate-700">{m}</div>)}
            </div>
          )}
        </div>

        {(clinic || theirVitals || homeBp || homeSugar) && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-0.5">Last readings</div>
            {clinic && <>{readings(clinic)}<div className="text-[10px] text-slate-400">clinic {day(clinic.time)}</div></>}
            {theirVitals && <div className={cn(clinic && 'mt-1')}>{readings(theirVitals.v)}<div className="text-[10px] text-indigo-600">{theirVitals.by} {day(theirVitals.v.time)}</div></div>}
            {(homeBp || homeSugar) && (
              <div className="mt-1 text-xs text-slate-700">
                Home: {homeBp && <>BP <b className={cn(bpHigh(`${homeBp.systolic}/${homeBp.diastolic}`) && 'text-amber-700')}>{homeBp.systolic}/{homeBp.diastolic}</b> ({day(homeBp.takenAt)}) </>}
                {homeSugar && <>Sugar{homeSugar.sugarWhen ? ` ${SUGAR[homeSugar.sugarWhen] ?? ''}` : ''} <b>{homeSugar.value}</b> ({day(homeSugar.takenAt)})</>}
              </div>
            )}
          </div>
        )}

        {results.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-0.5">Recent results</div>
            {results.map(l => (
              <div key={l.key} className={cn('text-xs truncate', l.bad ? 'text-red-700' : 'text-slate-700')}>
                {l.name}{l.values ? `: ${l.values}` : ''} · {day(l.date)}{l.critical ? ' · critical' : ''}{l.by && <span className="text-indigo-600"> · {l.by}</span>}
              </div>
            ))}
          </div>
        )}


        {files.length > 0 && (
          <button type="button" onClick={() => onGo('files')} className="w-full text-left rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-2 text-xs text-teal-900 flex items-start gap-1.5">
            <FileText className="w-3.5 h-3.5 flex-shrink-0 mt-px" />
            <span><b>{files.length} file{files.length === 1 ? '' : 's'} from the patient</b>{fresh ? ` (${fresh} new)` : ''} <span className="text-teal-700 font-semibold">· open</span></span>
          </button>
        )}
        {replies.map(r => (
          <button key={r.id} type="button" onClick={() => onGo('replies')} className="w-full text-left rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs text-indigo-900 flex items-start gap-1.5">
            <MessageSquareReply className="w-3.5 h-3.5 flex-shrink-0 mt-px" />
            <span><b>Dr. {r.receivingDoctorName.replace(/^\s*dr\.?\s+/i, '')} replied</b>{r.reply?.diagnosis ? ` — ${r.reply.diagnosis}` : ''} <span className="font-semibold">· read</span></span>
          </button>
        ))}

        {children && <div className="pt-2 border-t border-slate-100">{children}</div>}
      </div>
    </div>
  );
}
