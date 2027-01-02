import { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react';
import { PatientFilesChip } from '@/components/patient/PatientFilesChip';
import { PatientFilesModal } from '@/components/patient/PatientFilesModal';
import { freeBeds } from '@/lib/beds';
import { useClinicLocations } from '@/lib/useClinicLocations';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { editTimeLeft, formatTimeLeft } from '@/lib/visitEdit';
import {
  ChevronDown, ChevronUp, CheckCircle2, Printer, Send, Save, Plus, ArrowLeft, FileText, Loader2, Activity, Pill, FlaskConical, ClipboardList, MessageCircle, X, BedDouble, Share2, Syringe, Scissors, Upload, Camera, Calculator, Pencil, GripVertical, UserPlus, History,
} from 'lucide-react';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy,
  useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useConsultSectionOrder, type SectionId } from '@/hooks/useConsultSectionOrder';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore } from '@/store/usePadStore';
import { BodyExam } from '@/components/exam/BodyExam';
import { hasBodyExam } from '@/lib/examModel';
import { ClinicalCalculators } from '@/components/ClinicalCalculators';
import { PrintPreview, formatReferral, type ShareChoice } from '@/components/PrintPreview';
import { RxSection, type RxRow, type RxForm } from '@/components/prescription/RxSection';
import { ReadyMixPanel } from '@/components/prescription/ReadyMixPanel';
import { RxStartFrom, RxAlsoTaking, RxPicker, fromNoted, fromRunning, notedList, type PickedDrug } from '@/components/prescription/OpdMedicines';
import { AtAGlance } from '@/components/consult/AtAGlance';
import { drugKey, drugWithDose, medLabel, notedElsewhere, rxFromRow, takingNow, type RoundAct } from '@/lib/rxCourse';
import { RoundMedicines, roundOrders, roundChangeLines } from '@/components/ipd/RoundMedicines';

// Ward round one-tap shortcuts: they write the same text a doctor would type.
const ROUND_TESTS = ['CBC', 'CRP', 'KFT', 'LFT', 'Electrolytes', 'RBS', 'Blood culture', 'Urine routine', 'Chest X-ray', 'ABG', 'ECG', 'PT/INR'];
const ROUND_ORDERS = ['Vitals 4-hourly', 'Strict input / output', 'SpO₂ monitoring', 'Head end up 30°', 'Sugar before meals', 'Nil by mouth', 'Soft diet', 'Diabetic diet', 'Bed rest', 'Ambulate with support', 'Chest physiotherapy', 'Call me if SBP < 90 or SpO₂ < 90'];
const hasLine = (text: string, line: string) => text.split(/\n|;\s*/).some(x => x.trim().toLowerCase() === line.toLowerCase());
const hasTest = (text: string, t: string) => text.split(/[,;\n]+/).some(x => x.trim().toLowerCase() === t.toLowerCase());
import { referralsApi, type DoctorChoice, type Referral } from '@/lib/referrals';
import { DoctorPicker } from '@/components/referrals/DoctorPicker';
import { PacketView, ReplyView } from '@/components/referrals/ReferralParts';
import { SendReferralModal } from '@/pages/doctor/ReferralsPage';
import { SpecialtyExamSection, detectSpecialty, specialtyLabel, ALL_SPECIALTY_MODULES, MODULE_META, SPECIALTY_COLORS } from '@/components/prescription/SpecialtyExamSection';
import type { SpecialtyKey } from '@/components/prescription/SpecialtyExamSection';
import { cn, formatDateTime, localDate, tempUnit } from '@/lib/utils';
import { api, isApiEnabled, trackEvent } from '@/lib/api';
import { connectSocket, joinPatientRoom, leavePatientRoom } from '@/lib/socket';
import type { VaccineEntry, ProcedureEntry, AttachmentEntry, VisitRecord, LabOrder, Vitals, Medication } from '@/types';
import { glanceShared, useReferralCare } from '@/lib/referralCare';
import { useCompactChrome } from '@/store/useCompactChrome';
import { tempMrn, showMrn } from '@/lib/mrn';
import { AskSpecialist } from '@/components/ipd/IpdCarePanel';
import { whatsAppWithLink } from '@/lib/patientLink';
import { PatientProfileEditor } from '@/components/patient/PatientProfileEditor';
import { VitalsTable } from '@/components/vitals/VitalsTable';
import { LabChart } from '@/components/ipd/LabChart';
import { AttachmentThumb } from '@/components/patient/AttachmentThumb';
import { uploadVisitFile } from '@/lib/visitFiles';
import { bareDoctorName } from '@/lib/portal';
import { complaintOf, todaysAppointment } from '@/lib/bookedComplaint';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ConsultDraft {
  chiefComplaint: string;
  hopi: string;
  pastMedical: string;
  pastSurgical: string;
  familyHistory: string;
  socialHistory: string;
  allergiesNote: string;
  currentMeds: string;
  generalExam: string;
  systemicExam: string;
  investigation: string;
  diagnosis: string;
  icdCode: string;
  secondaryDx: string;
  differentials: string;
  rxRows: RxRow[];
  bodyNotes: Record<string, string>;
  bodySigns: string[];
  bodyFindings: Record<string, string[]>;
  spineTests: string[];
  advice: string;
  followUp: string;
  referredTo: string;
  privateNote: string;
  vitals: { bp: string; hr: string; temp: string; spo2: string; weight: string; height: string; rr: string; };
  comorbidities: string[];
  specialtyExam: Record<string, string>;
  consultationType?: 'offline' | 'video' | 'phone';
}

const COMORBIDITY_OPTIONS = ['Diabetes (DM)', 'Hypertension (HTN)', 'Thyroid disorder', 'Asthma / COPD', 'Cardiac disease', 'CKD', 'Cancer', 'Epilepsy', 'Tuberculosis', 'Hepatitis B/C', 'HIV'];

/** A saved "Ongoing Medication" line without the medicines on the chart (those show in the prescription box). */
function outsideOnly(line: string, rx: Medication[]): string {
  const keys = takingNow(rx).map(r => drugKey(r.drug)).filter(Boolean);
  return line.split(/,\s*/).map(x => x.trim()).filter(x => x && !keys.some(k => drugKey(x).startsWith(k))).join(', ');
}

const BLANK_RX_ROW = (): RxRow => ({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, form: 'Tab', drug: '', dose: '', strength: '', puffs: '', doseML: '', route: 'Oral', frequency: 'OD', duration: '5 days', instructions: '' });

const BLANK_DRAFT: ConsultDraft = {
  chiefComplaint: '', hopi: '', pastMedical: '', pastSurgical: '',
  familyHistory: '', socialHistory: '', allergiesNote: '', currentMeds: '',
  generalExam: '', systemicExam: '', investigation: '',
  diagnosis: '', icdCode: '', secondaryDx: '', differentials: '',
  rxRows: [{ id: '1', form: 'Tab', drug: '', dose: '', strength: '', puffs: '', doseML: '', route: 'Oral', frequency: 'OD', duration: '5 days', instructions: '' }],
  advice: '', followUp: '1 week', referredTo: '', privateNote: '',
  vitals: { bp: '', hr: '', temp: '', spo2: '', weight: '', height: '', rr: '' },
  comorbidities: [],
  bodyNotes: {},
  bodySigns: [],
  bodyFindings: {},
  spineTests: [],
  specialtyExam: {},
};

const FORM_ROUTES: Record<RxForm, string> = { Tab: 'Oral', Cap: 'Oral', Syr: 'Oral', MDI: 'Inhaled', Drops: 'Topical', Cream: 'Topical', Inj: 'IM', Sachet: 'Oral', Vati: 'Oral', Churna: 'Oral', Kashaya: 'Oral', Arishta: 'Oral', Taila: 'Topical', Ghrita: 'Oral', Avaleha: 'Oral', Bhasma: 'Oral' };
const FOLLOW_UPS = ['2 days', '3 days', '1 week', '2 weeks', '1 month', '3 months', 'As needed', 'No follow-up'];

// ─── Previous Visits panel ────────────────────────────────────────────────────

function PreviousVisitsPanel({ visits, labs, openKey = 0, onRepeat }: {
  patientId: string; visits: VisitRecord[]; labs: LabOrder[];
  /** Changes when "Visits →" in At a glance is tapped: the panel opens. */
  openKey?: number;
  /** Repeat a visit's prescription (choose which medicines). */
  onRepeat?: (v: VisitRecord) => void;
}) {
  const [open, setOpen] = useState(true);
  useEffect(() => { if (openKey) setOpen(true); }, [openKey]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const sharedBy = (v: VisitRecord) => (v as VisitRecord & { sharedBy?: string }).sharedBy;
  const past = visits.filter(v => sharedBy(v) || !v.date.startsWith(today)).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  if (past.length === 0) return <div id="s-prev" className="text-xs text-slate-500">First visit here — no past visits.</div>;

  // Lives inside "At a glance": the patient's past visits, newest first, each one tap to open.
  return (
    <div id="s-prev">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center gap-1 text-[11px] font-semibold text-slate-500">
        <ClipboardList className="w-3.5 h-3.5" /> Past visits ({past.length})
        <span className="ml-auto text-slate-400">{open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}</span>
      </button>
      {open && (
        <div className="space-y-1.5 mt-1.5">
          {past.slice(0, all ? past.length : 6).map(v => {
            const isExp = expanded === v.id;
            const dateLabel = new Date(v.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
            return (
              <div key={v.id} className="rounded-lg border border-slate-200 overflow-hidden">
                <button type="button" onClick={() => setExpanded(isExp ? null : v.id)}
                  className="w-full flex items-start gap-2 px-2.5 py-2 text-left hover:bg-slate-50 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 rounded px-1.5 py-0.5">{dateLabel}</span>
                      {v.diagnosis && <span className="text-xs font-medium text-slate-700 truncate">{v.diagnosis}</span>}
                    </div>
                    {v.chiefComplaint && <p className="text-xs text-slate-500 mt-0.5 truncate">{v.chiefComplaint}</p>}
                    {sharedBy(v) && <p className="text-[11px] font-semibold text-indigo-600 mt-0.5 truncate">{sharedBy(v)}</p>}
                  </div>
                  {isExp ? <ChevronUp className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />}
                </button>
                {isExp && (() => {
                  const visitDate = v.date.slice(0, 10);
                  // Another doctor's visit: only the tests ordered in it; one's own: that day's tests.
                  const visitLabs = labs.filter(l => (sharedBy(v) ? l.visitId === v.id : !('fromReferral' in l) && (l.orderedAt || '').slice(0, 10) === visitDate));
                  return (
                    <div className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-100 text-xs space-y-1.5 text-slate-600">
                      {v.vitalsSnapshot && Object.values(v.vitalsSnapshot).some(Boolean) && (
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-500 bg-slate-50 rounded px-2 py-1.5">
                          {v.vitalsSnapshot.bp && <span>BP: <b>{v.vitalsSnapshot.bp}</b></span>}
                          {v.vitalsSnapshot.hr && <span>Pulse: <b>{v.vitalsSnapshot.hr}</b></span>}
                          {v.vitalsSnapshot.temp && <span>Temp: <b>{v.vitalsSnapshot.temp}{tempUnit(v.vitalsSnapshot.temp)}</b></span>}
                          {v.vitalsSnapshot.spo2 && <span>SpO₂: <b>{v.vitalsSnapshot.spo2}%</b></span>}
                          {v.vitalsSnapshot.weight && <span>Wt: <b>{v.vitalsSnapshot.weight}kg</b></span>}
                        </div>
                      )}
                      {v.hopi && <p><span className="font-medium text-slate-500">History: </span>{v.hopi}</p>}
                      {(v.generalExam || v.systemicExam) && <p><span className="font-medium text-slate-500">Examination: </span>{[v.generalExam, v.systemicExam].filter(x => x?.trim()).join('; ')}</p>}
                      {v.investigation && <p><span className="font-medium text-slate-500">Investigations: </span>{v.investigation}</p>}
                      {visitLabs.length > 0 && (
                        <div>
                          <span className="font-medium text-slate-500 block mb-1">Lab Results: </span>
                          <div className="flex flex-wrap gap-1.5">
                            {visitLabs.map(l => (
                              <span key={l.id} className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                                l.critical ? 'bg-red-50 border-red-200 text-red-700' : l.result ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-500')}>
                                {l.testName}{l.result ? `: ${l.result}${l.unit ? ' ' + l.unit : ''}` : ' (pending)'}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {v.differentials && <p><span className="font-medium text-slate-500">Differentials: </span>{v.differentials}</p>}
                      {(v.drugs ?? []).some(d => d.drug?.trim()) && (
                        <div>
                          <span className="font-medium text-slate-500 block mb-0.5">Medicines:</span>
                          <ol className="list-decimal pl-4 space-y-0.5">
                            {(v.drugs ?? []).filter(d => d.drug?.trim()).map((d, i) => (
                              <li key={i}><b className="text-slate-700">{d.drug}</b> {[d.dose, d.route, d.frequency, d.duration].filter(Boolean).join(' · ')}{d.instructions ? ` — ${d.instructions}` : ''}</li>
                            ))}
                          </ol>
                          {onRepeat && (
                            <button type="button" onClick={() => onRepeat(v)}
                              className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100">
                              ↻ Repeat this prescription
                            </button>
                          )}
                        </div>
                      )}
                      {(v.rxChanges?.length ?? 0) > 0 && <p><span className="font-medium text-slate-500">Changed on this round: </span>{v.rxChanges!.join(' · ')}</p>}
                      {v.advice && <p><span className="font-medium text-slate-500">{v.rxChanges !== undefined ? 'Orders: ' : 'Advice: '}</span>{v.advice}</p>}
                      {v.followUp && <p><span className="font-medium text-slate-500">Follow-up: </span>{v.followUp}</p>}
                    </div>
                  );
                })()}
              </div>
            );
          })}
          {past.length > 6 && (
            <button type="button" onClick={() => setAll(a => !a)} className="w-full text-xs font-semibold text-teal-700 pt-0.5">
              {all ? 'Show the last 6 only' : `Show all ${past.length} visits`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Section wrapper ──────────────────────────────────────────────────────────

// Context that provides the current sectionOrder so Section/SortableItem can
// look up their own CSS order index without prop drilling.
/**
 * Scrolls so `el` starts just below the consult page's pinned header (patient, tabs, specialty row).
 * A plain scrollIntoView put the section at the very top of the page, under that header (about
 * 200px of it hidden on a computer, 150px on a phone). The header's height is read at the moment
 * of the tap, since it differs between phone and computer and when its rows wrap.
 */
function scrollBelowHeader(el: HTMLElement, header: HTMLElement | null) {
  // The box that actually scrolls: the app's page area (or the window if none does).
  let box: HTMLElement | null = el.parentElement;
  while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
  // Where the header's bottom sits once it is pinned (at the top of that box).
  const headerBottom = (box ? box.getBoundingClientRect().top : 0) + (header ? header.offsetHeight : 0);
  const by = el.getBoundingClientRect().top - headerBottom - 8;
  if (box) {
    const top = box.scrollTop + by;
    try { box.scrollTo({ top, behavior: 'smooth' }); } catch { box.scrollTop = top; }
  } else {
    const top = window.pageYOffset + by;
    try { window.scrollTo({ top, behavior: 'smooth' }); } catch { window.scrollTo(0, top); }
  }
}

const SectionOrderCtx = createContext<string[]>([]);
// Quick mode shows only what most OPD visits need; the rest stays one tap away.
const QUICK_SECTIONS = new Set(['s-cc', 's-dx', 's-rx', 's-advice']);
const HiddenSectionsCtx = createContext<Set<string>>(new Set());

function Section({ id, title, icon: Icon, filled, children, sectionIdx }: {
  id: string; title: string; icon: typeof Activity; filled: boolean; children: React.ReactNode; sectionIdx?: number;
}) {
  const [open, setOpen] = useState(true);
  const order = useContext(SectionOrderCtx);
  const idx = order.indexOf(id);
  const {
    attributes, listeners, setNodeRef, setActivatorNodeRef,
    transform, transition, isDragging,
  } = useSortable({ id });
  const hiddenSections = useContext(HiddenSectionsCtx);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : undefined,
    order: idx >= 0 ? idx : (sectionIdx ?? 0),
  };

  if (hiddenSections.has(id)) return null;

  return (
    <div ref={setNodeRef} style={style} className="card overflow-hidden" id={id}>
      <div className="w-full flex items-center gap-3 px-3 sm:px-5 py-3 sm:py-3.5 hover:bg-slate-50 transition-colors">
        {/* Drag handle (not on phones: a finger scrolling the page would drag sections) */}
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          className="hidden sm:block cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-400 flex-shrink-0 touch-none"
          title="Drag to reorder"
          aria-label="Drag to reorder section"
        >
          <GripVertical className="w-4 h-4" />
        </button>
        {/* Title (click to collapse) */}
        <button type="button" onClick={() => setOpen(o => !o)}
          className="flex items-center gap-3 flex-1 text-left">
          <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0',
            filled ? 'bg-teal-500 text-white' : 'bg-slate-100 text-slate-400')}>
            {filled ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-3.5 h-3.5" />}
          </div>
          <span className="font-semibold text-slate-800 text-sm flex-1">{title}</span>
          {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </button>
      </div>
      {open && <div className="px-3 sm:px-5 pb-4 sm:pb-5 border-t border-slate-100">{children}</div>}
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function ConsultPage() {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  // What the other doctor of a referral did for this patient (both ways): shown in "At a glance".
  const care = useReferralCare(patientId);
  const { patients, appointments, queue, prescriptions, labOrders, vitals, visits, setPrescriptions, saveConsultMedicines, saveRoundMedicines, addVitals, upsertPatient, addVisit, updateVisit, updateAppointment, showToast, setVitals } = useAppStore();
  const { user } = useAuthStore();
  const { settings: pad, recordPrescriptionUsage, consultLayout, setConsultLayout, org } = usePadStore();
  // The clinic this consultation happens at: one of the clinics this doctor
  // works at (in an organisation: its clinics), defaulting to the clinic of
  // the patient's appointment today. It decides the prescription's address.
  const allClinics = useClinicLocations();
  const myClinicIds = org?.myClinicIds ?? [];
  const clinics = myClinicIds.length ? allClinics.filter(c => myClinicIds.includes(c.id)) : allClinics;
  const todayAptClinicId = appointments.find(a => a.patientId === patientId && a.date === localDate() && clinics.some(c => c.id === a.clinicId))?.clinicId;
  const [selectedClinicId, setSelectedClinicId] = useState<string>('');
  const activeClinic = clinics.find(c => c.id === (selectedClinicId || todayAptClinicId)) ?? clinics[0];

  // Nurses cannot open the consultation (vitals-only) — bounce deep-links out.
  useEffect(() => {
    if (user?.role === 'nurse') navigate('/app/patients', { replace: true });
  }, [user?.role, navigate]);

  // Load the nurse-recorded vitals so the IPD round trend chart has data.
  useEffect(() => {
    if (!patientId || !isApiEnabled()) return;
    api.get<Vitals[]>(`/vitals/patient/${patientId}`).then(rows => { if (rows.length) setVitals(patientId, rows); }).catch(() => {});
  }, [patientId, setVitals]);

  // Join the patient's socket room so live vitals from nurses appear automatically
  // while the doctor has the consult open. Also re-fetches vitals if the doctor
  // comes back to the tab after the nurse recorded them.
  useEffect(() => {
    if (!patientId || !isApiEnabled()) return;
    connectSocket();
    joinPatientRoom(patientId);
    return () => { leavePatientRoom(patientId); };
  }, [patientId]);

  // Re-sync visits for this patient when the doctor focuses the tab (cross-device sync).
  // This ensures that if a visit was saved on phone, the computer shows it on next focus.
  useEffect(() => {
    if (!patientId || !isApiEnabled()) return;
    const { syncFromBackend } = useAppStore.getState();
    const handleFocus = () => {
      syncFromBackend().catch(() => {});
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [patientId]);

  const patient = patients.find(p => p.id === patientId);

  // For booking-derived (apt-) or walk-in (WI) patients, the patient record may not exist yet.
  // Recreate from the queue/appointment so the doctor never sees "Patient not found".
  useEffect(() => {
    if (patient || !patientId) return;

    // Walk-in: look up the queue entry or appointment
    if (patientId.startsWith('WI')) {
      const qEntry = queue.find(q => q.patientId === patientId);
      const apt = appointments.find(a => a.patientId === patientId);
      const name = qEntry?.patientName ?? apt?.patientName ?? 'Walk-in Patient';
      upsertPatient({
        id: patientId,
        name,
        age: (apt as any)?.patientAge ?? 0,
        gender: ((apt as any)?.patientGender as 'M' | 'F' | 'Other') ?? 'M',
        mrn: tempMrn(),
        phone: '',
        status: 'OPD',
        priority: 'Stable',
        clinicId: apt?.clinicId ?? '',
        attendingDoctor: user?.name,
        attendingDoctorId: typeof user?.id === 'number' ? user.id : undefined,
        diagnosis: qEntry?.reason ?? apt?.reason ?? '',
        allergies: [],
      });
      return;
    }

    // Online booking patient (BR- prefix) — created from booking request
    if (patientId.startsWith('BR-')) {
      const bookingApt = appointments.find(a => a.id === patientId);
      if (bookingApt) {
        upsertPatient({
          id: patientId,
          name: bookingApt.patientName,
          age: bookingApt.patientAge ?? 0,
          gender: (bookingApt.patientGender as 'M' | 'F' | 'Other') ?? 'M',
          mrn: tempMrn(),
          phone: bookingApt.patientPhone ?? '',
          status: 'OPD',
          priority: 'Stable',
          clinicId: bookingApt.clinicId ?? '',
          attendingDoctor: bookingApt.doctorName ?? user?.name,
          attendingDoctorId: typeof user?.id === 'number' ? user.id : undefined,
          diagnosis: bookingApt.reason ?? '',
          allergies: [],
        });
      }
      return;
    }

    // Booking-derived patient (apt- prefix)
    const aptId = patientId.startsWith('apt-') ? patientId.slice(4) : null;
    if (!aptId) return;
    const apt = appointments.find(a => a.id === aptId);
    if (apt) {
      upsertPatient({
        id: patientId,
        name: apt.patientName,
        age: apt.patientAge ?? 0,
        gender: 'M',
        mrn: tempMrn(),
        phone: '',
        status: 'OPD',
        priority: 'Stable',
        clinicId: apt.clinicId ?? '',
        attendingDoctor: apt.doctorName ?? user?.name,
        attendingDoctorId: typeof apt.doctorId === 'number' ? apt.doctorId : undefined,
        diagnosis: apt.reason ?? '',
        allergies: [],
      });
    }
  }, [patientId, patient, appointments]);
  const prevRx = prescriptions[patientId ?? ''] ?? [];
  useEffect(() => {
    if (!patientId || !isApiEnabled()) return;
    let alive = true;
    referralsApi.forPatient(patientId).then(r => { if (alive) setReferrals(r); }).catch(() => {});
    return () => { alive = false; };
  }, [patientId]);
  // The patient's medicines as the server has them now (courses that ended, changes made elsewhere).
  useEffect(() => {
    if (!patientId || !isApiEnabled()) return;
    api.get<Record<string, unknown>[]>(`/prescriptions/patient/${patientId}`)
      .then(rows => { if (Array.isArray(rows) && rows.length) setPrescriptions(patientId, rows.map(rxFromRow)); })
      .catch(() => {});
  }, [patientId, setPrescriptions]);
  const prevLabs = labOrders[patientId ?? ''] ?? [];
  // The latest reading by its time (the list is newest-first, but never rely on its order).
  const prevVitals = (vitals[patientId ?? ''] ?? []).reduce<Vitals | undefined>(
    (a, v) => (!a || new Date(v.time).getTime() > new Date(a.time).getTime() ? v : a), undefined);

  // Live vitals auto-fill: when nurse records vitals while doctor has consult open,
  // update the vitals section in the draft so doctor sees latest values immediately.
  useEffect(() => {
    if (!prevVitals) return;
    setDraft(d => ({
      ...d,
      vitals: {
        bp:     prevVitals.bp       ?? d.vitals.bp,
        hr:     prevVitals.pulse    ? String(prevVitals.pulse)  : d.vitals.hr,
        temp:   prevVitals.temp     ? String(prevVitals.temp)   : d.vitals.temp,
        spo2:   prevVitals.spo2     ? String(prevVitals.spo2)   : d.vitals.spo2,
        weight: prevVitals.weight   ? String(prevVitals.weight) : d.vitals.weight,
        height: prevVitals.height   ? String(prevVitals.height) : d.vitals.height,
        rr:     prevVitals.rr       ? String(prevVitals.rr)     : d.vitals.rr,
      },
    }));
  // Only fire when patientId changes or a new vitals entry arrives (identified by its id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prevVitals?.id, patientId]);

  const [draft, setDraft] = useState<ConsultDraft>({ ...BLANK_DRAFT });
  const [editingPatient, setEditingPatient] = useState(false);
  // The full patient details editor (name, age, sex, phone, email, blood group, allergies…).
  const [profileOpen, setProfileOpen] = useState<null | 'all' | 'phone'>(null);
  const [patientEdit, setPatientEdit] = useState({ name: '', age: '', gender: 'M' as 'M' | 'F' | 'Other' });
  const [saving, setSaving] = useState(false);
  const [autoSaved, setAutoSaved] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [waIntent, setWaIntent] = useState(false); // came from the WhatsApp button: point at it in the preview
  const [showAllSections, setShowAllSections] = useState(false);
  // Sections opened on purpose while in Quick mode (e.g. via the Body Diagram
  // shortcut). They stay visible even though they are still empty.
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const headerRef = useRef<HTMLDivElement>(null);
  // While a tab's jump is under way the phone header keeps its size (see `compact` below), so the
  // section still lands just below it.
  const compactHoldUntil = useRef(0);
  // On a computer the patient panel (At a glance, past visits) stays in view while the note
  // scrolls. It used to stick at the very top, under the pinned header, so its top was hidden
  // and its bottom ran past the screen. It now sticks just below the header and is as tall as
  // the room left, both measured (the header's height changes with screen width and wrapping).
  const [glanceFit, setGlanceFit] = useState<{ top: number; maxH: number } | null>(null);
  useEffect(() => {
    const head = headerRef.current;
    if (!head) return;
    let box: HTMLElement | null = head.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const measure = () => {
      const view = box ? box.clientHeight : window.innerHeight;
      const top = head.offsetHeight + 8;
      const maxH = Math.max(240, view - top - 8);
      setGlanceFit(f => (f && f.top === top && f.maxH === maxH ? f : { top, maxH }));
    };
    const frame = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    // The header grows or shrinks (rows wrapping, editing the patient's name), and the page area
    // does when a bar above it comes or goes (e.g. "Turn on the ring"): follow both where the browser can tell us.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) { ro.observe(head); if (box) ro.observe(box); }
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', measure); if (ro) ro.disconnect(); };
  }, [patient?.id]);

  // Phones: while the doctor scrolls down through the note, the pinned header slims to one row
  // (patient's name + section tabs) and the app's top bar and alerts bar step aside, so about
  // twice the room is left for writing. Scrolling up a little, or being near the top, brings it
  // all back. Computers and tablets: unchanged.
  const [compact, setCompact] = useState(false);
  const setCompactChrome = useCompactChrome(s => s.setCompact);
  useEffect(() => {
    const head = headerRef.current;
    if (!head) return;
    let box: HTMLElement | null = head.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const phone = window.matchMedia('(max-width: 639px)');
    const pos = () => (box ? box.scrollTop : window.pageYOffset);
    let last = pos();
    let on = false;
    let quietUntil = 0;
    const apply = (v: boolean) => {
      if (v === on) return;
      on = v;
      // Slimming moves the page: the scroll events that causes are not the doctor's, so ignore them briefly.
      quietUntil = Date.now() + 400;
      setCompact(v);
      setCompactChrome(v);
    };
    const onScroll = () => {
      const y = pos();
      if (Date.now() < quietUntil || Date.now() < compactHoldUntil.current) { last = y; return; }
      if (!phone.matches || y < 120) { apply(false); last = y; return; }
      if (y - last > 12) { apply(true); last = y; }        // writing on, further down
      else if (last - y > 24) { apply(false); last = y; }  // a deliberate move back up
    };
    const onPhoneChange = () => { if (!phone.matches) apply(false); };
    const target: HTMLElement | Window = box ?? window;
    target.addEventListener('scroll', onScroll, { passive: true });
    if (phone.addEventListener) phone.addEventListener('change', onPhoneChange); else phone.addListener(onPhoneChange);
    return () => {
      target.removeEventListener('scroll', onScroll);
      if (phone.removeEventListener) phone.removeEventListener('change', onPhoneChange); else phone.removeListener(onPhoneChange);
      // Leaving the page (or another patient): everything back as it was.
      setCompact(false);
      setCompactChrome(false);
    };
  }, [patient?.id, setCompactChrome]);
  const scrollToId = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    compactHoldUntil.current = Date.now() + 1200;
    scrollBelowHeader(el, headerRef.current);
  };
  const revealAndScroll = (sid: string, target?: string) => {
    setRevealed(r => (r.has(sid) ? r : new Set(r).add(sid)));
    // Wait a frame so a section that was hidden has rendered before scrolling.
    // `target` is a spot inside the section (e.g. one specialty's block); the section itself if it isn't there.
    setTimeout(() => scrollToId(target && document.getElementById(target) ? target : sid), 60);
  };
  const [printFromSave, setPrintFromSave] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [askingSpecialist, setAskingSpecialist] = useState(false);
  const [showAdmit, setShowAdmit] = useState(false);
  const [showRefer, setShowRefer] = useState(false);
  const [admitTab, setAdmitTab] = useState<'admit'|'refer'>('admit');
  const [admitForm, setAdmitForm] = useState({ type: 'Medical' as 'Medical'|'Surgical'|'Day Care'|'Emergency', ward: '', bed: '', duration: '', instructions: '' });
  const [referForm, setReferForm] = useState({ specialty: '', doctorName: '', reason: '', urgency: 'Routine' as 'Routine'|'Urgent'|'Emergency', notes: '' });
  const [referHigher, setReferHigher] = useState({ hospital: '', dept: '', doctor: '', reason: '', urgency: 'Routine' as 'Routine'|'Urgent'|'Emergency' });
  const [vaccines, setVaccines] = useState<VaccineEntry[]>([]);
  const [procedures, setProcedures] = useState<ProcedureEntry[]>([]);
  const [attachments, setAttachments] = useState<AttachmentEntry[]>([]);
  const [uploading, setUploading] = useState(0);
  // Referrals about this patient: the specialist sees what was sent and can send their note back;
  // the referring doctor sees the reply.
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [sendBack, setSendBack] = useState(true);
  const [careBy, setCareBy] = useState<'back' | 'me' | 'both'>('back');
  const [vyasaRefer, setVyasaRefer] = useState(false);
  // The doctor chosen in the Refer box: on Vyasa (send it there), or to invite on WhatsApp.
  const [referPick, setReferPick] = useState<{ doctor?: DoctorChoice; invite?: string } | null>(null);
  // OPD: running medicines the doctor chose to stop at this consultation.
  const [stopRx, setStopRx] = useState<Set<string>>(new Set());
  // "Repeat this prescription" from a past visit: the picker opens at that visit.
  const [repeatFrom, setRepeatFrom] = useState<string | null>(null);
  // Reports the patient sent, opened over the consultation (never another page or tab).
  const [showFiles, setShowFiles] = useState(false);
  // Ward round: what the doctor does with each running order (none = continue).
  const [roundActs, setRoundActs] = useState<Record<string, RoundAct>>({});
  // Vitals boxes start with the last reading; they are recorded as a new reading only if typed in now.
  const vitalsTouched = useRef(false);
  // Whether the doctor has typed anything yet (a consultation loading late must not overwrite it).
  const typedRef = useRef(false);
  // Which consultation (patient | ?edit) was loaded into the form, so it loads once.
  const loadedEdit = useRef('');
  const [customVaxName, setCustomVaxName] = useState('');
  const [customProcName, setCustomProcName] = useState('');
  const [vaxDropOpen, setVaxDropOpen] = useState(false);
  const [vaxSearch, setVaxSearch] = useState('');
  const [procDropOpen, setProcDropOpen] = useState(false);
  const [procSearch, setProcSearch] = useState('');
  const [editVisitId, setEditVisitId] = useState<string | null>(null);
  // The visit this session already saved. Saving again (after going back from
  // the print preview to fix something) updates it instead of adding a copy.
  const [sessionVisit, setSessionVisit] = useState<{ patientId: string; id: string } | null>(null);
  const [searchParams] = useSearchParams();
  const editParam = searchParams.get('edit');
  const autoSaveTimer = useRef<number>(0);

  // ── Drag-and-drop section order ────────────────────────────────────────────
  const { order: sectionOrder, reorder: reorderSections } = useConsultSectionOrder(patient?.status === 'IPD' || patient?.status === 'Critical' ? 'ipd' : 'opd');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIdx = sectionOrder.indexOf(active.id as SectionId);
      const newIdx = sectionOrder.indexOf(over.id as SectionId);
      if (oldIdx !== -1 && newIdx !== -1) {
        reorderSections(arrayMove(sectionOrder, oldIdx, newIdx));
      }
    }
  }

  // Pre-fill from patient data + auto-populate currentMeds from previous active Rx
  useEffect(() => {
    if (patient) {
      const prevActiveMeds = prevRx
        .filter(r => r.status === 'active')
        .map(r => `${r.drug}${r.dose ? ' ' + r.dose : ''}${r.frequency ? ' ' + r.frequency : ''}`)
        .filter((m, i, all) => all.findIndex(x => x.toLowerCase() === m.toLowerCase()) === i) // the same medicine saved twice prints once
        .join(', ');

      // Today's appointment (India day; the one being seen now first): phone / video / clinic.
      const todayApt = todaysAppointment(appointments, patientId);
      const consultationType = todayApt?.consultationType ?? undefined;
      // The reason written at booking or registration is the complaint, not a diagnosis.
      const booked = complaintOf(todayApt?.reason).toLowerCase();
      const standingDx = patient.diagnosis ?? '';
      // The patient record's diagnosis is written once (the first booking reason or the admission
      // diagnosis) and never updated by later visits. A new OPD visit therefore starts with an empty
      // diagnosis, and the Diagnosis box offers the last visit's one as a one-tap suggestion.
      // Admitted patients keep it: their admission diagnosis (a ward round then carries on from the last round).
      const admitted = patient.status === 'IPD' || patient.status === 'Critical';

      setDraft(d => ({
        ...d,
        allergiesNote: patient.allergies?.join(', ') ?? '',
        diagnosis: !admitted ? d.diagnosis : booked && standingDx.trim().toLowerCase() === booked ? '' : standingDx,
        // Only auto-fill currentMeds if it's still empty (don't overwrite what doctor typed)
        // OPD lists running medicines in the prescription box; this field is for ones from elsewhere.
        currentMeds: d.currentMeds.trim() || !(patient.status === 'IPD' || patient.status === 'Critical') ? d.currentMeds : (prevActiveMeds || d.currentMeds),
        consultationType: d.consultationType ?? consultationType,
        vitals: prevVitals ? {
          bp: prevVitals.bp ?? '', hr: String(prevVitals.pulse ?? ''),
          temp: String(prevVitals.temp ?? ''), spo2: String(prevVitals.spo2 ?? ''),
          weight: String(prevVitals.weight ?? ''), height: String(prevVitals.height ?? ''),
          rr: String(prevVitals.rr ?? ''),
        } : d.vitals,
      }));
    }
  }, [patientId]);

  // What the patient said they are coming for (written when booking online, or at the front
  // desk) starts the chief complaint of today's new OPD consultation. The appointments can
  // arrive a moment after the page opens, so this waits for them; once per patient, never over
  // what the doctor typed or a consultation already saved today.
  const complaintFilled = useRef('');
  useEffect(() => {
    if (!patientId || complaintFilled.current === patientId || editParam) return;
    const p = useAppStore.getState().patients.find(x => x.id === patientId);
    if (!p || p.status === 'IPD' || p.status === 'Critical') return;
    const complaint = complaintOf(todaysAppointment(appointments, patientId)?.reason);
    if (!complaint) return;
    complaintFilled.current = patientId;
    if (typedRef.current || (sessionVisit && sessionVisit.patientId === patientId)) return;
    if ((visits[patientId] ?? []).some(v => localDate(new Date(v.date)) === localDate())) return;
    setDraft(d => (d.chiefComplaint.trim() ? d : { ...d, chiefComplaint: complaint }));
  }, [patientId, appointments, patient?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Edit mode: a consultation chosen from Visit History (?edit=<id>), or
  // today's. Only the doctor who wrote it may edit, for 24 hours after it was
  // first saved; otherwise a new consultation starts.
  const patientVisitCount = (visits[patientId ?? ''] ?? []).length;
  useEffect(() => {
    // Load once per patient / ?edit. The visits may arrive from the server a
    // moment after the page opens (a fresh sign-in, another device): today's
    // consultation still opens for editing then, unless the doctor has already
    // started typing or saved in this session.
    const guard = `${patientId}|${editParam ?? ''}`;
    if (loadedEdit.current === guard) return;
    if (typedRef.current || (sessionVisit && sessionVisit.patientId === patientId)) return;
    const list = visits[patientId ?? ''] ?? [];
    const requested = editParam ? list.find(v => v.id === editParam) : undefined;
    // Visit dates are stored in UTC; compare by the local (India) calendar day.
    const todayVisit = requested ?? list.find(v => localDate(new Date(v.date)) === localDate());
    const p = useAppStore.getState().patients.find(p => p.id === patientId);
    const isIPDPatient = p?.status === 'IPD' || p?.status === 'Critical';
    if (!todayVisit) {
      setEditVisitId(null);
      // Medicines from elsewhere noted at the last consultation carry on into this one's box
      // (the doctor clears what has stopped); otherwise they would drop out of the record.
      if (!isIPDPatient) {
        const noted = notedElsewhere(list, useAppStore.getState().prescriptions[patientId ?? ''] ?? []);
        if (noted) setDraft(d => (d.currentMeds.trim() ? d : { ...d, currentMeds: noted.meds.join(', ') }));
      }
      // A ward round carries on from the last one: the diagnosis, the differentials still
      // being considered and the standing orders for the nurses, until the doctor changes them.
      const last = isIPDPatient ? [...list].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0] : undefined;
      if (last) {
        loadedEdit.current = guard;
        setDraft(d => ({
          ...d,
          diagnosis: last.diagnosis || d.diagnosis, icdCode: last.icdCode ?? d.icdCode, secondaryDx: last.secondaryDx ?? d.secondaryDx,
          differentials: last.differentials ?? '', advice: last.advice ?? '',
        }));
      }
      return;
    }
    loadedEdit.current = guard;
    if (!isIPDPatient && editTimeLeft(todayVisit, useAuthStore.getState().user) <= 0) {
      setEditVisitId(null);
      if (requested) showToast('This consultation can no longer be edited. Add an addendum from Visit History instead.', 'error');
      return;
    }
    if (!isIPDPatient) {
      setEditVisitId(todayVisit.id);
    } else {
      setEditVisitId(null);
    }
    setDraft(d => ({
      ...d,
      chiefComplaint: todayVisit.chiefComplaint ?? '',
      hopi: todayVisit.hopi ?? '',
      pastMedical: todayVisit.pastMedical ?? '',
      pastSurgical: todayVisit.pastSurgical ?? '',
      familyHistory: todayVisit.familyHistory ?? '',
      socialHistory: todayVisit.socialHistory ?? '',
      allergiesNote: todayVisit.allergiesNote ?? d.allergiesNote,
      // Saved ongoing medicines; if none were written, keep the patient's running medicines filled in above.
      currentMeds: !isIPDPatient
        ? outsideOnly(todayVisit.currentMeds ?? '', useAppStore.getState().prescriptions[patientId ?? ''] ?? [])
        : todayVisit.currentMeds?.trim() ? todayVisit.currentMeds : d.currentMeds,
      generalExam: todayVisit.generalExam ?? '',
      systemicExam: todayVisit.systemicExam ?? '',
      bodyNotes: todayVisit.bodyNotes ?? {},
      bodySigns: todayVisit.bodySigns ?? [],
      bodyFindings: todayVisit.bodyFindings ?? {},
      spineTests: todayVisit.spineTests ?? [],
      // A second round today must not order the first round's tests again (each round is its own note).
      investigation: isIPDPatient ? '' : todayVisit.investigation ?? '',
      diagnosis: todayVisit.diagnosis ?? '',
      icdCode: todayVisit.icdCode ?? '',
      secondaryDx: todayVisit.secondaryDx ?? '',
      differentials: todayVisit.differentials ?? '',
      // A ward round's medicines live on the chart (shown above the new ones), not as rows to write again.
      rxRows: isIPDPatient ? d.rxRows : (todayVisit.drugs ?? []).length > 0
        ? (todayVisit.drugs ?? []).map((rx, i) => ({
            id: String(Date.now() + i),
            form: (rx.form as RxForm) ?? 'Tab',
            drug: rx.drug ?? '', dose: rx.dose ?? '',
            strength: rx.strength ?? '', puffs: rx.puffs ?? '', doseML: '',
            route: rx.route ?? '', frequency: rx.frequency ?? '', duration: rx.duration ?? '',
            instructions: rx.instructions ?? '',
          }))
        : d.rxRows,
      advice: todayVisit.advice ?? '',
      followUp: todayVisit.followUp ?? d.followUp,
      privateNote: todayVisit.privateNote ?? '',
      comorbidities: todayVisit.comorbidities ?? [],
      specialtyExam: todayVisit.specialtyExam ?? {},
      consultationType: todayVisit.consultationType ?? d.consultationType,
      vitals: todayVisit.vitalsSnapshot ? {
        bp: todayVisit.vitalsSnapshot.bp ?? '',
        hr: todayVisit.vitalsSnapshot.hr ?? '',
        temp: todayVisit.vitalsSnapshot.temp ?? '',
        spo2: todayVisit.vitalsSnapshot.spo2 ?? '',
        weight: todayVisit.vitalsSnapshot.weight ?? '',
        height: todayVisit.vitalsSnapshot.height ?? '',
        rr: todayVisit.vitalsSnapshot.rr ?? '',
      } : d.vitals,
    }));
    if (todayVisit.referral) {
      setReferForm({
        specialty: todayVisit.referral.specialty,
        doctorName: todayVisit.referral.doctorName,
        reason: todayVisit.referral.reason,
        urgency: todayVisit.referral.urgency as 'Routine' | 'Urgent' | 'Emergency',
        notes: '',
      });
    }
    if (todayVisit.vaccines?.length) setVaccines(todayVisit.vaccines);
    if (todayVisit.procedures?.length) setProcedures(todayVisit.procedures);
    // Photos and reports already attached: saving again must keep them.
    setAttachments(todayVisit.attachments ?? []);
  }, [patientId, editParam, patientVisitCount, prevRx.length]);

  const set = useCallback(<K extends keyof ConsultDraft>(key: K, val: ConsultDraft[K]) => {
    typedRef.current = true;
    setDraft(d => ({ ...d, [key]: val }));
    clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = window.setTimeout(() => {
      setAutoSaved(true);
      setTimeout(() => setAutoSaved(false), 2000);
    }, 1500);
  }, []);

  const setV = useCallback((key: keyof ConsultDraft['vitals'], val: string) => {
    vitalsTouched.current = true; typedRef.current = true;
    setDraft(d => ({ ...d, vitals: { ...d.vitals, [key]: val } }));
  }, []);

  // Keyboard shortcuts: Shift+A = add drug row, Shift+S = save/finalise, Shift+P = print
  // Use a ref so the handler always calls the latest handleFinalize without stale closure.
  const handleFinalizeRef = useRef<() => void>(() => {});
  useEffect(() => { handleFinalizeRef.current = handleFinalize; });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.shiftKey) return;
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (e.key === 'A') { e.preventDefault(); addRxRow(); }
      if (e.key === 'S') { e.preventDefault(); handleFinalizeRef.current(); }
      if (e.key === 'P') { e.preventDefault(); setShowPrint(true); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  function addRxRow() {
    set('rxRows', [...draft.rxRows, BLANK_RX_ROW()]);
  }

  function updateRxForm(id: string, form: RxForm) {
    // Strip any stale form prefix from drug name when switching form type
    const FORM_PREFIXES = /^(tab\.?|cap\.?|syr\.?|syrup|mdi\.?|drops?\.?|cream\.?|inj\.?|injection\.?|sachet\.?)\s+/i;
    set('rxRows', draft.rxRows.map(r => {
      if (r.id !== id) return r;
      return { ...r, form, route: FORM_ROUTES[form], drug: r.drug.replace(FORM_PREFIXES, '') };
    }));
  }

  function updateRx(id: string, field: keyof RxRow, val: string) {
    set('rxRows', draft.rxRows.map(r => r.id === id ? { ...r, [field]: val } : r));
  }

  function removeRx(id: string) {
    set('rxRows', draft.rxRows.filter(r => r.id !== id));
  }

  function updateRxMulti(id: string, fields: Partial<RxRow>) {
    set('rxRows', draft.rxRows.map(r => r.id === id ? { ...r, ...fields } : r));
  }

  function sendWhatsApp(makePdf?: () => Promise<File | null>, choice?: ShareChoice) {
    if (!patient) return;
    const { settings: p } = usePadStore.getState();
    const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const doc = p.doctorName || user?.name || 'Doctor';
    // The same choice as the PDF: sections and medicines left out stay out of the message too.
    const drugs = choice && !choice.rx ? [] : draft.rxRows.filter(r => r.drug.trim() && !choice?.hiddenRx.includes(r.id));

    let msg = `*${doc}*\n`;
    if (p.clinicName) msg += `${p.clinicName}\n`;
    if (p.phone) msg += `📞 ${p.phone}\n`;
    msg += `\n*Patient:* ${patient.name}, ${patientAge}Y/${patient.gender}\n`;
    msg += `*Date:* ${today}\n`;
    if (draft.diagnosis && choice?.diagnosis !== false) msg += `*Diagnosis:* ${draft.diagnosis}\n`;
    if (drugs.length) {
      msg += `\n*℞ Prescription:*\n`;
      drugs.forEach((r, i) => {
        msg += `${i + 1}. ${drugWithDose(r.drug, r.dose)} — ${r.route}, ${r.frequency}, ${r.duration}`;
        if (r.instructions) msg += ` (${r.instructions})`;
        msg += '\n';
      });
    }
    if (draft.advice && choice?.advice !== false) msg += `\n*Advice:* ${draft.advice}\n`;
    if (draft.followUp && draft.followUp !== 'No follow-up' && choice?.followup !== false) msg += `*Follow-up:* After ${draft.followUp}\n`;
    msg += `\n_Sent via Vyasa Health OS_`;

    // With the patient's own sign-in link, so their records open on their phone without a form.
    void whatsAppWithLink(patient.id, patient.phone, msg, { makePdf });
  }

  async function handleFinalize() {
    if (!patient || !draft.diagnosis.trim()) {
      showToast('Please enter at least a diagnosis before finalising', 'error');
      return;
    }
    if (uploading > 0) {
      showToast('A photo is still uploading — wait a moment and save again', 'error');
      return;
    }
    setSaving(true);
    await new Promise(r => setTimeout(r, 600));

    // Save prescriptions — only on NEW visits to avoid duplicates in edit mode.
    // In edit mode the full visit record (drugs array) is already updated via updateVisit.
    const activeDrugs = draft.rxRows.filter(r => r.drug.trim());
    const sessionVisitId = sessionVisit && sessionVisit.patientId === patient.id ? sessionVisit.id : null;
    const targetVisitId = editVisitId ?? sessionVisitId;
    const newVisitId = `visit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const thisVisitId = targetVisitId ?? newVisitId;

    // Vitals: one reading per consultation, and only if typed in now (the boxes
    // start with the last reading). Saving again updates that same reading.
    if (vitalsTouched.current && Object.values(draft.vitals).some(Boolean)) {
      const earlier = (useAppStore.getState().vitals[patient.id] ?? []).find(v => v.id === `v-${thisVisitId}`);
      addVitals({
        id: `v-${thisVisitId}`, patientId: patient.id,
        time: earlier?.time ?? new Date().toISOString(), recordedBy: user?.name ?? 'Doctor',
        bp: draft.vitals.bp, pulse: Number(draft.vitals.hr) || undefined,
        temp: Number(draft.vitals.temp) || undefined, spo2: Number(draft.vitals.spo2) || undefined,
        rr: Number(draft.vitals.rr) || undefined, weight: Number(draft.vitals.weight) || undefined,
        height: Number(draft.vitals.height) || undefined,
      });
    }

    if (!(patient.status === 'IPD' || patient.status === 'Critical')) {
      // OPD: today's medicines saved together — each replaces its earlier entry, a course ends
      // by itself, the ones chosen to stop are stopped, and saving again updates the same rows.
      saveConsultMedicines({
        patientId: patient.id, visitId: thisVisitId, prescribedBy: user?.name ?? 'Doctor', time: new Date().toISOString(),
        meds: activeDrugs.map(r => ({ drug: r.drug, dose: r.dose, route: r.route, frequency: r.frequency, duration: r.duration, instructions: r.instructions })),
        stop: running.filter(r => stopRx.has(r.id) && !inRx.has(drugKey(r.drug))).map(r => ({ id: r.id })),
      });
      setStopRx(new Set());
    } else {
      // Ward round: the chart's orders continue unless changed, held or stopped; new ones are
      // added (one already running at another dose becomes a change). Saved together, and the
      // nurses and the pharmacy are told once. Saving the same round again changes nothing twice.
      saveRoundMedicines({
        patientId: patient.id, visitId: thisVisitId, prescribedBy: user?.name ?? 'Doctor', time: new Date().toISOString(),
        actions: Object.entries(roundActs).filter(([id]) => roundRx.some(r => r.id === id)).map(([id, a]) => ({ id, ...a })),
        meds: activeDrugs.map(r => ({ drug: r.drug, dose: r.dose, route: r.route, frequency: r.frequency, duration: r.duration, instructions: r.instructions })),
        orders: draft.advice.trim(), ordersChanged: draft.advice.trim() !== (earlierVisits[0]?.advice ?? '').trim(),
      });
      setRoundActs({});
    }
    if (activeDrugs.length > 0) {
      recordPrescriptionUsage(activeDrugs.map(r => ({ drug: r.drug, dose: r.dose, route: r.route, frequency: r.frequency, duration: r.duration, instructions: r.instructions })), draft.diagnosis);
    }

    // Save full visit record for longitudinal tracking
    const visitPayload = {
      patientId: patient.id,
      date: new Date().toISOString(),
      doctorName: user?.name ?? 'Doctor',
      doctorId: user?.id,
      chiefComplaint: draft.chiefComplaint,
      hopi: draft.hopi,
      pastMedical: draft.pastMedical,
      pastSurgical: draft.pastSurgical,
      familyHistory: draft.familyHistory,
      socialHistory: draft.socialHistory,
      allergiesNote: draft.allergiesNote,
      currentMeds: ongoingLine,
      vitalsSnapshot: draft.vitals,
      comorbidities: draft.comorbidities.length ? draft.comorbidities : undefined,
      generalExam: draft.generalExam,
      systemicExam: draft.systemicExam,
      bodyNotes: Object.keys(draft.bodyNotes).length ? draft.bodyNotes : undefined,
      bodySigns: draft.bodySigns.length ? draft.bodySigns : undefined,
      bodyFindings: Object.values(draft.bodyFindings).some(v => v.length) ? draft.bodyFindings : undefined,
      spineTests: draft.spineTests.length ? draft.spineTests : undefined,
      investigation: draft.investigation,
      diagnosis: draft.diagnosis,
      icdCode: draft.icdCode,
      secondaryDx: draft.secondaryDx,
      differentials: isIPD ? draft.differentials : undefined,
      // A ward round's note lists every order after the round, and what changed on it.
      drugs: (isIPD ? roundRxRows : draft.rxRows).filter(r => r.drug.trim()).map(r => ({ form: r.form, drug: r.drug, dose: r.dose, strength: r.strength, puffs: r.puffs, route: r.route, frequency: r.frequency, duration: r.duration, instructions: r.instructions })),
      rxChanges: isIPD ? roundChanges : undefined,
      vaccines,
      procedures,
      attachments,
      advice: draft.advice,
      followUp: draft.followUp,
      referral: referForm.specialty || referForm.reason ? referForm : undefined,
      privateNote: draft.privateNote,
      specialtyExam: Object.keys(draft.specialtyExam).length ? draft.specialtyExam : undefined,
      consultationType: draft.consultationType,
      // Which clinic of the organisation this visit happened at.
      atClinicId: activeClinic?.id,
      atClinicName: activeClinic?.name,
    };

    if (targetVisitId) {
      const original = (visits[patient.id] ?? []).find(v => v.id === targetVisitId);
      if (original && editTimeLeft(original, user) <= 0) {
        showToast('The 24-hour editing window has closed. Add an addendum from Visit History instead.', 'error');
        setSaving(false);
        return;
      }
      updateVisit(targetVisitId, visitPayload);
    } else {
      addVisit({ id: newVisitId, ...visitPayload });
      setSessionVisit({ patientId: patient.id, id: newVisitId });
    }

    showToast(targetVisitId ? 'Consultation updated' : 'Consultation saved', 'success');

    // A referred patient: the note and prescription go back to the referring doctor (if ticked).
    for (const r of referredHere) {
      if (!sendBack) break;
      void referralsApi.reply(r.id, {
        visitId: thisVisitId, diagnosis: [draft.diagnosis, draft.secondaryDx].filter(x => x.trim()).join('; '),
        summary: [draft.chiefComplaint && `Complaint: ${draft.chiefComplaint}`, (draft.generalExam || draft.systemicExam) && `Examination: ${[draft.generalExam, draft.systemicExam].filter(Boolean).join('; ')}`].filter(Boolean).join('\n'),
        meds: activeDrugs.map(m => ({ drug: m.drug, dose: m.dose, route: m.route, frequency: m.frequency, duration: m.duration, instructions: m.instructions })),
        tests: draft.investigation, advice: draft.advice, followUp: draft.followUp === 'No follow-up' ? '' : draft.followUp, followUpBy: careBy,
      }).then(() => {
        setReferrals(list => list.map(x => (x.id === r.id ? { ...x, repliedAt: new Date().toISOString() } : x)));
        showToast(`Sent back to Dr. ${bareDoctorName(r.referringDoctorName)}`, 'success');
      }).catch(e => showToast(`Not sent to the referring doctor: ${e instanceof Error ? e.message : 'try saving again'}`, 'error'));
    }
    setSaving(false);

    const p = useAppStore.getState().patients.find(pt => pt.id === patientId);
    const isIPDPatient = p?.status === 'IPD' || p?.status === 'Critical';

    trackEvent('consult_saved', {
      mode: targetVisitId ? 'edit' : 'new',
      kind: isIPDPatient ? 'ipd_round' : 'opd',
      rx_count: draft.rxRows.filter(r => r.drug.trim()).length,
      has_diagnosis: Boolean(draft.diagnosis.trim()),
      labs: draft.investigation.trim() ? 1 : 0,
      comorbidities: draft.comorbidities.length,
    });
    
    if (!isIPDPatient) {
      // Show the customised PAD print preview (NOT the raw page print)
      setPrintFromSave(true);
      setShowPrint(true);
    } else {
      // For IPD patients, return to the patients list directly
      navigate('/app/patients');
    }
  }

  function handleAdmit() {
    if (!patient) return;
    upsertPatient({
      ...patient,
      status: 'IPD',
      ward: admitForm.ward || activeClinic?.beds?.find(b => b.id === admitForm.bed)?.ward || 'General Ward',
      bed: admitForm.bed || undefined,
      clinicId: activeClinic?.id ?? patient.clinicId,
      admitDate: new Date().toISOString().slice(0, 10),
      diagnosis: draft.diagnosis || patient.diagnosis,
    });
    showToast(`${patient.name} admitted to ${admitForm.ward || 'General Ward'}`, 'success');
    setShowAdmit(false);
    handleFinalize();
  }

  function handleReferHigher() {
    if (!patient) return;
    upsertPatient({
      ...patient,
      status: 'Referred',
      referredHospital: referHigher.hospital,
      referredDept: referHigher.dept,
      referredDoctor: referHigher.doctor,
      referralReason: referHigher.reason,
      referralUrgency: referHigher.urgency,
      diagnosis: draft.diagnosis || patient.diagnosis,
    });
    showToast(`${patient.name} referred to ${referHigher.hospital || 'higher centre'}`, 'success');
    setShowAdmit(false);
    handleFinalize();
  }

  function printReferral() {
    if (!patient) return;
    const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const esc = (s: unknown) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const padData = usePadStore.getState();
    const eSign = padData.eSignUrl || '';
    const stamp = (padData.settings as { stampUrl?: string }).stampUrl || '';
    const urgencyBg = referForm.urgency === 'Emergency' ? '#fee2e2' : referForm.urgency === 'Urgent' ? '#fef3c7' : '#dcfce7';
    const urgencyColor = referForm.urgency === 'Emergency' ? '#b91c1c' : referForm.urgency === 'Urgent' ? '#b45309' : '#166534';

    const html = `<!DOCTYPE html><html><head><title>Referral Letter</title>
    <style>
      @page { size: A4; margin: 18mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; color: #111827; margin: 0; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0d9488; padding-bottom: 12px; margin-bottom: 20px; }
      .doc-name { font-size: 17px; font-weight: 800; color: #0d9488; }
      .doc-sub { font-size: 12px; color: #475569; margin-top: 2px; }
      h2 { font-size: 18px; font-weight: 800; margin: 0 0 4px; color: #111827; }
      .date { font-size: 12px; color: #6b7280; margin-bottom: 20px; }
      .to-box { background: #f1f5f9; border-left: 4px solid #0d9488; padding: 12px 16px; border-radius: 0 8px 8px 0; margin-bottom: 20px; }
      .to-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; margin-bottom: 4px; }
      .to-name { font-size: 15px; font-weight: 700; color: #0f172a; }
      label { display: block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; margin-top: 14px; margin-bottom: 3px; }
      .val { font-size: 13px; color: #1e293b; font-weight: 500; }
      .urgency { display:inline-block; padding: 3px 12px; border-radius: 20px; font-size: 12px; font-weight: 700; background: ${urgencyBg}; color: ${urgencyColor}; }
      .sig-block { margin-top: 48px; display: flex; align-items: flex-end; gap: 24px; }
      .sig-line { border-top: 1px solid #374151; padding-top: 6px; font-size: 12px; color: #374151; min-width: 180px; }
      .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; text-align: center; }
    </style></head><body>
    <div class="header">
      <div>
        <div class="doc-name">${esc(user?.name || 'Doctor')}</div>
        <div class="doc-sub">${esc([padData.settings.degrees, padData.settings.specialty].filter(Boolean).join(', '))}</div>
        ${padData.settings.regNumber ? `<div class="doc-sub">Reg. No: ${esc(padData.settings.regNumber)}</div>` : ''}
      </div>
      <div style="text-align:right;font-size:11px;color:#64748b;">
        ${padData.settings.clinicName ? `<div style="font-weight:700;color:#374151;">${esc(padData.settings.clinicName)}</div>` : ''}
        ${padData.settings.address ? `<div>${esc(padData.settings.address)}</div>` : ''}
        ${padData.settings.phone ? `<div>${esc(padData.settings.phone)}</div>` : ''}
      </div>
    </div>

    <h2>Referral Letter</h2>
    <div class="date">Date: ${esc(today)}</div>

    <div class="to-box">
      <div class="to-label">Referred To</div>
      <div class="to-name">${referForm.doctorName ? `Dr. ${esc(bareDoctorName(referForm.doctorName))}` : 'Concerned Specialist'}${referForm.specialty ? ` — ${esc(referForm.specialty)}` : ''}</div>
    </div>

    <label>Patient Details</label>
    <div class="val">${esc(patient.name)}, ${patient.age ? `${patient.age}Y` : ''}/${esc(patient.gender)} · MRN: ${esc(patient.mrn || '—')}${patient.healthId ? ` · Vyasa ID: ${esc(patient.healthId)}` : ''}</div>

    <label>Urgency</label>
    <div class="val"><span class="urgency">${esc(referForm.urgency)}</span></div>

    <label>Reason for Referral</label>
    <div class="val">${esc(referForm.reason || draft.diagnosis || 'For specialist evaluation')}</div>

    <label>Provisional Diagnosis</label>
    <div class="val">${esc(draft.diagnosis || '—')}</div>

    ${referForm.notes ? `<label>Clinical Summary / Notes</label><div class="val">${esc(referForm.notes)}</div>` : ''}

    ${draft.rxRows.some(r => r.drug.trim()) ? `
    <label>Current Medications</label>
    <div class="val">${draft.rxRows.filter(r => r.drug.trim()).map(r => `${esc(r.drug)} ${esc(r.dose)} — ${esc(r.frequency)}`).join('<br/>')}</div>` : ''}

    ${draft.vitals.bp || draft.vitals.hr ? `
    <label>Recent Vitals</label>
    <div class="val">${[
      draft.vitals.bp && `BP: ${draft.vitals.bp}`,
      draft.vitals.hr && `Pulse: ${draft.vitals.hr}/min`,
      draft.vitals.temp && `Temp: ${draft.vitals.temp}${tempUnit(draft.vitals.temp)}`,
      draft.vitals.spo2 && `SpO₂: ${draft.vitals.spo2}%`,
    ].filter(Boolean).join(' · ')}</div>` : ''}

    <div class="sig-block">
      <div>
        ${eSign ? `<img src="${esc(eSign)}" alt="Signature" style="max-height:48px;max-width:140px;object-fit:contain;display:block;margin-bottom:6px;" />` : '<div style="height:44px;"></div>'}
        ${stamp ? `<img src="${esc(stamp)}" alt="Stamp" style="max-height:56px;max-width:110px;object-fit:contain;display:block;margin-bottom:6px;" />` : ''}
        <div class="sig-line">
          ${esc(user?.name || 'Doctor')}<br/>
          <span style="font-size:11px;color:#64748b;">${esc(padData.settings.degrees || '')}</span>
        </div>
      </div>
    </div>

    <div class="footer">This referral letter is confidential and intended solely for the receiving clinician.</div>
    </body></html>`;

    // Use hidden iframe (no popup blocker, works on mobile)
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) { document.body.removeChild(iframe); return; }
    doc.open(); doc.write(html); doc.close();
    const win = iframe.contentWindow!;
    setTimeout(() => {
      win.focus();
      win.print();
      setTimeout(() => { try { document.body.removeChild(iframe); } catch {} }, 1000);
    }, 350);
  }

  // ─── BMI ───────────────────────────────────────────────────────────────────
  const bmiVal = draft.vitals.height && draft.vitals.weight
    ? parseFloat(draft.vitals.weight) / Math.pow(parseFloat(draft.vitals.height) / 100, 2)
    : null;
  const bmi = bmiVal ? bmiVal.toFixed(1) : null;
  const bmiCategory = bmiVal
    ? bmiVal < 18.5 ? { label: 'Underweight', color: 'text-blue-600' }
    : bmiVal < 25   ? { label: 'Normal', color: 'text-green-600' }
    : bmiVal < 30   ? { label: 'Overweight', color: 'text-amber-600' }
    : bmiVal < 35   ? { label: 'Obese I', color: 'text-orange-600' }
    : { label: 'Obese II+', color: 'text-red-600' }
    : null;

  const isPediatric = typeof patient?.age === 'number' && patient.age < 12;
  const patientWeightKg = parseFloat(draft.vitals.weight) || null;

  // ─── Completeness ──────────────────────────────────────────────────────────
  // Specialists auto-open their own module; GPs / family / general medicine start
  // fully collapsed (nothing open) until the doctor taps a chip.
  const specialtyKey = detectSpecialty(user?.specialty || pad.specialty);
  const defaultModules = () =>
    specialtyKey && specialtyKey !== 'general_medicine'
      ? new Set<SpecialtyKey>([specialtyKey])
      : new Set<SpecialtyKey>();

  const [openModules, setOpenModules] = useState<Set<SpecialtyKey>>(defaultModules);
  // Track whether the doctor has manually toggled any module this session
  const [modulesManuallySet, setModulesManuallySet] = useState(false);

  // If specialty resolves after first render (profile loads from API), sync the
  // default open module — but only if the doctor hasn't touched the toggles.
  useEffect(() => {
    if (!modulesManuallySet) setOpenModules(defaultModules());
  }, [specialtyKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggleModule(key: SpecialtyKey) {
    setModulesManuallySet(true);
    setOpenModules(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }
  // A specialty button in the header: opening it goes straight to that specialty's block in
  // Examination (not the top of Examination, which starts with the body diagram). Closing it
  // (the ✕) just closes it, without moving the page.
  function openSpecialty(key: SpecialtyKey) {
    const opening = !openModules.has(key);
    toggleModule(key);
    if (opening) revealAndScroll('s-exam', `s-mod-${key}`);
  }

  const filled = {
    vitals: Object.values(draft.vitals).some(Boolean),
    complaint: draft.chiefComplaint.trim().length > 0,
    history: draft.hopi.trim().length > 0,
    pastHistory: [draft.pastMedical, draft.familyHistory].some(s => s.trim().length > 0),
    exam: draft.generalExam.trim().length > 0 || draft.systemicExam.trim().length > 0 || hasBodyExam(draft),
    labs: draft.investigation.trim().length > 0,
    diagnosis: draft.diagnosis.trim().length > 0,
    rx: draft.rxRows.some(r => r.drug.trim().length > 0),
    advice: draft.advice.trim().length > 0,
    specialty: Object.values(draft.specialtyExam).some(v => v.trim().length > 0),
  };
  const completePct = Math.round((Object.values(filled).filter(Boolean).length / Object.values(filled).length) * 100);

  if (!patient) {
    // For auto-createable IDs, show a loading spinner while the useEffect creates the patient record
    const isAutoCreate = patientId?.startsWith('BR-') || patientId?.startsWith('WI') || patientId?.startsWith('apt-');
    if (isAutoCreate) {
      return (
        <div className="p-12 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-teal-600 mx-auto mb-3" />
          <p className="text-slate-500 text-sm">Loading patient...</p>
        </div>
      );
    }
    return (
      <div className="p-6 text-center">
        <p className="text-slate-500">Patient not found</p>
        <button onClick={() => navigate('/app/patients')} className="btn-secondary mt-4">← Back to patients</button>
      </div>
    );
  }

  const patientAge = typeof patient.age === 'number' ? patient.age : '';
  const isIPD = patient.status === 'IPD' || patient.status === 'Critical';

  // Quick mode (OPD only — IPD rounds need the full form). A section is never
  // hidden once it holds data, e.g. vitals a nurse already recorded.
  const sectionHasData: Record<string, boolean> = {
    's-vitals': filled.vitals, 's-hopi': filled.history, 's-past': filled.pastHistory,
    's-exam': filled.exam || filled.specialty, 's-inv': filled.labs,
    's-vax': vaccines.length > 0, 's-proc': procedures.length > 0, 's-attach': attachments.length > 0,
  };
  const quickHideable = consultLayout === 'quick' && !isIPD
    ? Object.keys(sectionHasData).filter(sid => !QUICK_SECTIONS.has(sid) && !sectionHasData[sid])
    : [];
  const editingVisit = editVisitId ? (visits[patientId ?? ''] ?? []).find(v => v.id === editVisitId) : undefined;
  const stillHidden = quickHideable.filter(sid => !revealed.has(sid));
  const hiddenSections = new Set(showAllSections ? [] : stillHidden);

  const referredHere = referrals.filter(r => r.receivingDoctorId === user?.id && r.status === 'accepted');
  const repliesHere = referrals.filter(r => r.referringDoctorId === user?.id && r.reply);
  // OPD prescription box: earlier consultations to start from, and what the patient takes now.
  const thisVisitId = editVisitId ?? (sessionVisit && sessionVisit.patientId === patientId ? sessionVisit.id : null);
  const earlierVisits = [...(visits[patientId ?? ''] ?? [])]
    .filter(v => v.id !== thisVisitId)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const running = takingNow(prevRx, thisVisitId);
  // From elsewhere, as the last consultation noted it (the box below starts from it).
  const notedBefore = isIPD ? null : notedElsewhere(earlierVisits, prevRx);
  // "At a glance" also reads what was shared through referrals, each item marked with whose it is.
  const shared = glanceShared(care, referredHere, patientId ?? '');
  const glanceEarlier = [...earlierVisits, ...shared.visits].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  // The most recent earlier visit that has a diagnosis: offered under an empty Diagnosis box (OPD).
  const lastDx = isIPD ? undefined : glanceEarlier.find(v => (v.diagnosis ?? '').trim());
  const inRx = new Set(draft.rxRows.map(r => drugKey(r.drug)).filter(Boolean));
  function bringIn(drugs: PickedDrug[]) {
    const have = new Set(inRx);
    const rows = drugs.filter(d => { const k = drugKey(d.drug); if (!k || have.has(k)) return false; have.add(k); return true; })
      .map(d => ({ ...BLANK_RX_ROW(), form: (d.form ?? 'Tab') as RxRow['form'], drug: d.drug, dose: d.dose ?? '', strength: d.strength ?? '', puffs: d.puffs ?? '', route: d.route || 'Oral', frequency: d.frequency || 'OD', duration: d.duration || '5 days', instructions: d.instructions ?? '' }));
    if (rows.length) set('rxRows', [...draft.rxRows.filter(r => r.drug.trim()), ...rows]);
  }
  // Ward round: the chart's orders, what changes on this round, and every order after it.
  const roundRx = isIPD ? roundOrders(prevRx) : [];
  const newRows = draft.rxRows.filter(r => r.drug.trim());
  const roundChanges = isIPD ? [
    ...roundChangeLines(prevRx, roundActs),
    ...newRows.flatMap(r => {
      const was = roundRx.find(o => drugKey(o.drug) === drugKey(r.drug) && !roundActs[o.id]);
      if (!was) return [`Start: ${[drugWithDose(r.drug, r.dose), r.route, r.frequency].filter(Boolean).join(' ')}`];
      const same = (was.dose ?? '').toLowerCase() === r.dose.toLowerCase() && (was.frequency ?? '').toLowerCase() === r.frequency.toLowerCase();
      return same ? [] : [`Change: ${was.drug} → ${[r.dose, r.frequency].filter(Boolean).join(' ')}`];
    }),
  ] : [];
  const roundRxRows: RxRow[] = isIPD ? [
    ...roundRx.flatMap(o => {
      const a = roundActs[o.id];
      if (a?.act === 'stop' || a?.act === 'hold' || (o.status === 'held' && !a)) return [];
      if (inRxKey(o.drug)) return [];
      const m = a?.act === 'change' ? a : o;
      return [{ ...BLANK_RX_ROW(), id: `chart-${o.id}`, form: '' as RxRow['form'], drug: o.drug, dose: m.dose ?? '', route: m.route ?? '', frequency: m.frequency ?? '', duration: m.duration ?? '', instructions: m.instructions ?? '' }];
    }),
    ...newRows,
  ] : draft.rxRows;
  function inRxKey(drug: string) { return newRows.some(r => drugKey(r.drug) === drugKey(drug)); }
  // Printed as "Ongoing Medication": running medicines kept (not in today's Rx), then ones from elsewhere.
  const ongoingLine = isIPD ? draft.currentMeds : ([
    ...running.filter(r => !inRx.has(drugKey(r.drug)) && !stopRx.has(r.id)).map(medLabel),
    ...(draft.currentMeds.trim() && !/^none$/i.test(draft.currentMeds.trim()) ? [draft.currentMeds.trim()] : []),
  ].join(', ') || draft.currentMeds.trim());

  return (
    <div className="flex flex-col h-full">
      {/* ─── Sticky header ─────────────────────────────────────────────────── */}
      <div ref={headerRef} className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-sm">
        <div className={cn('px-3 flex items-center gap-2', compact ? 'py-1' : 'py-2.5')}>
          <button onClick={() => navigate(-1)} className="btn-ghost p-1.5 rounded-lg flex-shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </button>

          {/* Patient chip */}
          {editingPatient ? (
            <div className="flex items-center gap-1.5 bg-teal-50 border border-teal-300 rounded-xl px-2.5 py-1.5 min-w-0 flex-1 flex-wrap">
              <input autoFocus value={patientEdit.name}
                onChange={e => setPatientEdit(p => ({ ...p, name: e.target.value }))}
                placeholder="Name" className="text-sm font-semibold text-slate-900 bg-transparent outline-none w-28 min-w-0" />
              <input value={patientEdit.age} type="number" min={0} max={120}
                onChange={e => setPatientEdit(p => ({ ...p, age: e.target.value }))}
                placeholder="Age" className="text-xs text-slate-600 bg-transparent outline-none w-10 min-w-0" />
              <select value={patientEdit.gender}
                onChange={e => setPatientEdit(p => ({ ...p, gender: e.target.value as 'M' | 'F' | 'Other' }))}
                className="text-xs text-slate-600 bg-transparent outline-none">
                <option value="M">M</option>
                <option value="F">F</option>
                <option value="Other">Other</option>
              </select>
              <button onClick={() => {
                if (patientEdit.name.trim()) {
                  upsertPatient({ ...patient, name: patientEdit.name.trim(), age: Number(patientEdit.age) || patient.age, gender: patientEdit.gender });
                }
                setEditingPatient(false);
              }} className="ml-auto text-teal-700 font-semibold text-xs bg-teal-100 rounded-lg px-2 py-0.5 hover:bg-teal-200">Save</button>
              <button onClick={() => setEditingPatient(false)} className="text-slate-400 hover:text-slate-600"><X className="w-3.5 h-3.5" /></button>
            </div>
          ) : (
            <div className={cn('flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 min-w-0 flex-1', compact ? 'py-1' : 'py-1.5')}>
              <div className={cn('w-7 h-7 rounded-lg bg-navy-800 flex items-center justify-center text-white text-xs font-bold flex-shrink-0', compact && 'hidden')}
                style={{ background: '#0a1628' }}>
                {patient.name.charAt(0)}
              </div>
              <div className="min-w-[5.5rem] flex-auto">
                <div className="font-semibold text-slate-900 text-sm truncate leading-tight">{patient.name}</div>
                <div className={cn('text-[11px] text-slate-500 leading-tight truncate', compact && 'hidden')}>{patientAge}y · {patient.gender} · {showMrn(patient.mrn)}{' · '}
                  {patient.phone
                    ? <a href={`tel:${patient.phone}`} className="text-teal-700 font-semibold">{patient.phone}</a>
                    : <button type="button" onClick={() => setProfileOpen('phone')} className="text-amber-700 font-semibold hover:underline">+ Add phone</button>}
                </div>
              </div>
              <button onClick={() => setProfileOpen('all')}
                className="ml-auto p-1 rounded-lg hover:bg-slate-200 text-slate-400 hover:text-slate-600 flex-shrink-0" title="Edit patient details">
                <Pencil className="w-3 h-3" />
              </button>
              <PatientFilesChip patientId={patient.id} name={patient.name} />
              {isIPD ? (
                <div className="hidden sm:flex items-center gap-1 bg-blue-50 rounded-lg px-2 py-0.5 flex-shrink-0">
                  <BedDouble className="w-3 h-3 text-blue-600" />
                  <span className="text-[11px] font-semibold text-blue-800">{patient.ward || 'Ward'}</span>
                </div>
              ) : clinics.length > 0 && (
                <select value={activeClinic?.id ?? ''} onChange={e => setSelectedClinicId(e.target.value)}
                  className="hidden sm:block text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-1.5 py-0.5 outline-none cursor-pointer min-w-0 flex-shrink max-w-28">
                  {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </div>
          )}

          {/* Auto-save indicator */}
          {autoSaved && (
            <span className="text-[11px] text-teal-600 flex items-center gap-1 flex-shrink-0">
              <CheckCircle2 className="w-3 h-3" />
              <span className="hidden sm:inline">Saved</span>
            </span>
          )}

          {/* Slim (phone, writing): Save and Print stay in the bottom bar, the calculator in the tabs row */}
          <div className={cn('flex items-center gap-1.5 flex-shrink-0', compact && 'hidden')}>
            {isIPD && patient && (
              <button onClick={() => setAskingSpecialist(true)} title="Ask a specialist of the hospital for an opinion"
                className="flex items-center gap-2 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs flex-shrink-0">
                <UserPlus className="w-4 h-4" /><span className="hidden md:inline">Ask specialist</span>
              </button>
            )}
            <button
              onClick={() => setShowCalc(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-700 font-semibold text-xs transition-all flex-shrink-0"
              title="Clinical Calculators"
            >
              <Calculator className="w-4 h-4" />
              <span className="hidden md:inline">Calculator</span>
            </button>
            {!isIPD && (
              <button onClick={() => setShowPrint(true)} className="hidden sm:flex btn-secondary btn-sm p-2" title="Print Prescription">
                <Printer className="w-3.5 h-3.5" />
              </button>
            )}
            <button type="button" onClick={handleFinalize} disabled={saving} className="btn-primary btn-sm px-3 py-2">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{saving ? 'Saving…' : editVisitId ? 'Update' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* Mobile clinic selector (header chip hides it below sm) */}
        {!isIPD && clinics.length > 1 && (
          <div className={cn('sm:hidden px-3 pb-2 flex items-center gap-2', compact && 'hidden')}>
            <span className="text-[11px] text-slate-400 font-medium flex-shrink-0">Clinic</span>
            <select value={activeClinic?.id ?? ''} onChange={e => setSelectedClinicId(e.target.value)}
              className="flex-1 min-w-0 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-2 py-1 outline-none">
              {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}

        {/* Progress bar */}
        <div className={cn('px-4 pb-2 flex items-center gap-2', compact && 'hidden')}>
          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-teal-500 transition-all duration-500" style={{ width: `${completePct}%` }} />
          </div>
          <span className="text-xs text-slate-500 flex-shrink-0">{completePct}%</span>
          <span className="hidden lg:inline text-xs text-slate-400 flex-shrink-0">· Diagnosis required, rest optional</span>
          {/* Quick / Full switch — in the sticky header so it stays in reach while scrolling */}
          {!isIPD && (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Consultation layout">
                {(['quick', 'full'] as const).map(l => (
                  <button key={l} type="button" aria-pressed={consultLayout === l}
                    onClick={() => { setConsultLayout(l); setShowAllSections(false); }}
                    className={cn('px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap',
                      consultLayout === l ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
                    {l === 'quick' ? '⚡ Quick' : 'Full'}
                  </button>
                ))}
              </div>
              {consultLayout === 'quick' && stillHidden.length > 0 && (
                <button type="button" onClick={() => setShowAllSections(v => !v)}
                  title={showAllSections ? 'Back to essentials' : `Show ${stillHidden.length} more sections`}
                  className="px-2 py-1 rounded-lg border border-teal-200 bg-teal-50 text-xs font-semibold text-teal-700 hover:bg-teal-100 whitespace-nowrap">
                  {showAllSections ? 'Less' : `+${stillHidden.length}`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── Section navigation chips ── */}
        <div className="overflow-x-auto border-t border-slate-100 bg-slate-50/60">
          <div className="flex items-center gap-1.5 px-3 py-2 min-w-max">
            {[
              { id: 's-vitals',  label: 'Vitals',        dot: filled.vitals },
              { id: 's-cc',      label: 'Chief Complaint', dot: filled.complaint },
              { id: 's-hopi',    label: 'HOPI',           dot: filled.history },
              ...(!isIPD ? [{ id: 's-past', label: 'Past History', dot: filled.pastHistory }] : []),
              { id: 's-exam',    label: 'Examination',    dot: filled.exam },
              { id: 's-inv',     label: 'Investigations', dot: filled.labs },
              { id: 's-dx',      label: 'Diagnosis',      dot: filled.diagnosis },
              { id: 's-rx',      label: 'Prescription',   dot: filled.rx },
              { id: 's-vax',     label: 'Vaccines',       dot: vaccines.length > 0 },
              { id: 's-proc',    label: 'Procedures',     dot: procedures.length > 0 },
            ].filter(s => !hiddenSections.has(s.id)).map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => scrollToId(s.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all whitespace-nowrap',
                  s.dot
                    ? 'border-teal-300 bg-teal-50 text-teal-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700'
                )}
              >
                {s.dot && <span className="w-1.5 h-1.5 rounded-full bg-teal-500 flex-shrink-0" />}
                {s.label}
              </button>
            ))}

            {/* Divider */}
            <div className="w-px h-5 bg-slate-200 mx-1 flex-shrink-0" />

            {/* Clinical Calculator — quick-access chip */}
            <button
              type="button"
              onClick={() => setShowCalc(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition-all whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              Clinical Calculator
            </button>

            {/* Scroll to Body Diagram chip */}
            <button
              type="button"
              onClick={() => revealAndScroll('s-exam')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 text-xs font-semibold hover:bg-violet-100 transition-all whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5" />
              Body Diagram
            </button>
          </div>
        </div>

        {/* ── Specialty modules row (2nd chip bar) — on phones too, and in the slim phone header:
             it used to sit at the far end of the tabs row on phones, out of sight until swiped to ── */}
        <div className="overflow-x-auto border-t border-slate-100 bg-white">
          <div className="flex items-center gap-1.5 px-3 py-2 min-w-max">
            <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider mr-1 flex-shrink-0">Specialty</span>
            {ALL_SPECIALTY_MODULES.map(key => {
              const m = MODULE_META[key];
              const isOpen = openModules.has(key);
              const color = SPECIALTY_COLORS[key];
              return (
                <button key={key} type="button" onClick={() => openSpecialty(key)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all whitespace-nowrap"
                  style={isOpen
                    ? { borderColor: color, background: `${color}15`, color }
                    : { borderColor: '#e2e8f0', color: '#64748b' }}>
                  <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: isOpen ? color : '#cbd5e1' }} />
                  {m.short}
                  {isOpen && <span className="ml-0.5 text-[10px] opacity-60">✕</span>}
                </button>
              );
            })}
            <div className="w-px h-5 bg-slate-200 mx-1 flex-shrink-0" />
            <button
              type="button"
              onClick={() => setShowCalc(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-700 text-xs font-bold hover:bg-teal-100 transition-all whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              Clinical Calculator
            </button>
          </div>
        </div>
      </div>

      {/* ─── Body ──────────────────────────────────────────────────────────── */}
      {/* The whole app page scrolls (this box just grows), so it must not be a scroll box of its own:
          as one (overflow-y-auto) it kept the patient panel beside the note from staying in view.
          overflow-x-clip still trims anything too wide, as before, without making it one. */}
      <div className="flex-1 overflow-x-clip px-0 py-3 sm:p-4 pb-32 sm:pb-20">
       <div className="lg:flex lg:items-start lg:gap-4">
        {/* The patient's background, read first: beside today's note on a computer, folded above it on a phone */}
        <aside className="mb-3 lg:mb-0 lg:w-72 lg:flex-shrink-0 lg:sticky lg:top-[var(--glance-top,0px)] lg:max-h-[var(--glance-max,calc(100vh-14rem))] lg:overflow-y-auto"
          style={glanceFit ? { '--glance-top': `${glanceFit.top}px`, '--glance-max': `${glanceFit.maxH}px` } as React.CSSProperties : undefined}>
          <AtAGlance patient={patient} earlier={glanceEarlier} running={isIPD ? roundRx : running} elsewhere={notedBefore} vitals={vitals[patient.id] ?? []}
            labs={labOrders[patient.id] ?? []} replies={repliesHere} allergyNote={draft.allergiesNote} shared={shared}
            onGo={w => {
              if (w === 'files') setShowFiles(true);
              else if (w === 'replies') scrollToId('referral-replies');
              else revealAndScroll(w);
            }}>
            <PreviousVisitsPanel patientId={patient.id} visits={[...(visits[patient.id] ?? []), ...shared.visits]}
              labs={[...(labOrders[patient.id] ?? []), ...care.labs]}
              onRepeat={glanceEarlier.some(v => (v.drugs ?? []).some(d => d.drug?.trim())) ? v => setRepeatFrom(v.id) : undefined} />
          </AtAGlance>
        </aside>
        <div className="flex-1 min-w-0">

        {/* Edit-mode banner */}
        {editVisitId && editingVisit && (
          <div className="flex items-center gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-sm text-amber-800 mb-3">
            <CheckCircle2 className="w-4 h-4 text-amber-500 flex-shrink-0" />
            <span>
              <strong>Editing the consultation of {formatDateTime(editingVisit.createdAt ?? editingVisit.date)}</strong>
              {' '}— editable for {formatTimeLeft(editTimeLeft(editingVisit, user))} more. The earlier version is kept in the visit history, and a reprint is marked “Revised”.
            </span>
          </div>
        )}

        {referredHere.map(r => (
          <details key={r.id} className="mb-3 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-2.5" open={!r.repliedAt}>
            <summary className="cursor-pointer text-sm text-indigo-900">
              <b>Referred by Dr. {bareDoctorName(r.referringDoctorName)}</b>{r.referringDoctorSpecialty ? ` (${r.referringDoctorSpecialty})` : ''} — {r.reason}
            </summary>
            <div className="mt-2 space-y-2">
              {r.notes && <div className="text-xs text-slate-700 whitespace-pre-line">{r.notes}</div>}
              {r.packet && <PacketView referral={r} packet={r.packet} />}
              <div className="rounded-lg border border-indigo-200 bg-white p-2.5 space-y-2">
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-0.5" checked={sendBack} onChange={() => setSendBack(v => !v)} />
                  <span><b>On saving, send my note &amp; prescription back to Dr. {bareDoctorName(r.referringDoctorName)}</b>
                    {r.repliedAt && <span className="block text-[11px] text-emerald-700">Sent {formatDateTime(r.repliedAt)} — changes you make to it later reach them too</span>}</span>
                </label>
                {sendBack && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-semibold">Follow-up with</span>
                    {(['back', 'me', 'both'] as const).map(k => (
                      <button key={k} type="button" onClick={() => setCareBy(k)}
                        className={cn('rounded-lg border px-2.5 py-1 font-semibold', careBy === k ? 'border-indigo-400 bg-indigo-100 text-indigo-900' : 'border-slate-200 text-slate-600')}>
                        {k === 'back' ? `Dr. ${bareDoctorName(r.referringDoctorName)}` : k === 'me' ? 'Me' : 'Both'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </details>
        ))}
        {repliesHere.map((r, i) => (
          <div key={r.id} className="mb-3" id={i === 0 ? 'referral-replies' : undefined}>
            <ReplyView referral={r} reply={r.reply!} onBringIn={isIPD ? undefined : meds => bringIn(meds.map(m => ({ drug: m.drug, dose: m.dose ?? '', route: m.route ?? 'Oral', frequency: m.frequency ?? '', duration: m.duration ?? '', instructions: m.instructions ?? '' })))} />
          </div>
        ))}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={sectionOrder} strategy={verticalListSortingStrategy}>
            <SectionOrderCtx.Provider value={sectionOrder}>
            <HiddenSectionsCtx.Provider value={hiddenSections}>
            {/* sections rendered in sectionOrder — CSS order drives visual position */}
            <div className="flex flex-col gap-3">

        {/* 1. Vitals */}
        {/* Readings as a table (date, time, values; clinic and home together) — the graph is on the patient's Overview.
            Admitted patients have the nursing vitals trend inside Vitals instead. */}
        {patient?.id && !isIPD && (
          <details className="rounded-2xl border border-slate-200 bg-white px-3 sm:px-4 py-3" open>
            <summary className="cursor-pointer text-sm font-bold text-slate-800">Readings <span className="font-normal text-slate-500">· clinic and home, latest first</span></summary>
            <div className="mt-3"><VitalsTable vitals={vitals[patient.id] ?? []} patientId={patient.id} initialLimit={6} compact /></div>
          </details>
        )}
        {/* Investigations over time: one table, a row per test, a column per date */}
        {patient?.id && prevLabs.length > 0 && (
          <details className="rounded-2xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer text-sm font-bold text-slate-800">Lab results table <span className="font-normal text-slate-500">({prevLabs.length} test{prevLabs.length === 1 ? '' : 's'})</span></summary>
            <div className="mt-3"><LabChart patientId={patient.id} /></div>
          </details>
        )}
        <Section id="s-vitals" title="Vitals" icon={Activity} filled={filled.vitals}>
          <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            {([
              { key: 'bp',     label: 'BP',      placeholder: '120/80', unit: 'mmHg' },
              { key: 'hr',     label: 'Pulse',   placeholder: '72',     unit: '/min' },
              { key: 'temp',   label: 'Temp',    placeholder: '98.6',   unit: '°F' },
              { key: 'spo2',   label: 'SpO₂',    placeholder: '98',     unit: '%' },
              { key: 'rr',     label: 'RR',      placeholder: '16',     unit: '/min' },
              { key: 'weight', label: 'Weight',  placeholder: '70',     unit: 'kg' },
              { key: 'height', label: 'Height',  placeholder: '170',    unit: 'cm' },
            ] as const).map(v => (
              <div key={v.key} className="flex flex-col">
                <label className="text-xs text-slate-500 font-medium mb-1">{v.label}</label>
                <div className="relative">
                  <input value={draft.vitals[v.key]}
                    onChange={e => {
                      let val = e.target.value;
                      // BP: auto-insert "/" once the systolic is complete — 3 digits if it
                      // starts 1/2 (100–250), or 2 digits if it starts 3–9 (30–99, e.g. 90/60).
                      if (v.key === 'bp' && val.length > draft.vitals.bp.length && (/^[12]\d{2}$/.test(val) || /^[3-9]\d$/.test(val))) val += '/';
                      setV(v.key, val);
                    }}
                    placeholder={v.placeholder}
                    className="input text-sm pr-8 text-center" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">{v.key === 'temp' ? tempUnit(draft.vitals.temp) : v.unit}</span>
                </div>
              </div>
            ))}
          </div>

          {/* IPD Round — nursing vitals trend chart (BP/PR/SpO₂/Temp/RR/Sugar/Urine/Drain over time) */}
          {(patient?.status === 'IPD' || patient?.status === 'Critical') && (vitals[patientId ?? ''] ?? []).length > 0 && (() => {
            const rows = (vitals[patientId ?? ''] ?? []).slice(0, 14);
            const cols: { key: keyof typeof rows[number]; label: string; crit?: (v: typeof rows[number]) => boolean }[] = [
              { key: 'bp', label: 'BP', crit: v => !!v.bp && (parseInt(v.bp) > 160 || parseInt(v.bp) < 90) },
              { key: 'pulse', label: 'PR', crit: v => v.pulse != null && (v.pulse > 100 || v.pulse < 50) },
              { key: 'spo2', label: 'SpO₂', crit: v => v.spo2 != null && v.spo2 < 94 },
              { key: 'temp', label: 'Temp', crit: v => v.temp != null && v.temp > 100 },
              { key: 'rr', label: 'RR' },
              { key: 'sugar', label: 'Sugar', crit: v => v.sugar != null && (v.sugar > 250 || v.sugar < 60) },
              { key: 'urineOutput', label: 'Urine' },
              { key: 'drainOutput', label: 'Drain' },
            ];
            const active = cols.filter(c => rows.some(v => (v as any)[c.key] != null && (v as any)[c.key] !== ''));
            return (
              <div className="mt-4 rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3 py-2 bg-teal-50/50 text-xs font-bold text-teal-700 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" /> Nursing Vitals Trend (latest first)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-400 border-b border-slate-100 bg-slate-50/50">
                        <th className="text-left px-3 py-1.5 font-semibold">Time</th>
                        {active.map(c => <th key={String(c.key)} className="px-2 py-1.5 text-center font-semibold">{c.label}</th>)}
                        <th className="text-left px-3 py-1.5 font-semibold">By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(v => (
                        <tr key={v.id} className="border-b border-slate-50">
                          <td className="px-3 py-1.5 text-slate-500 whitespace-nowrap">{formatDateTime(v.time)}</td>
                          {active.map(c => {
                            const val = (v as any)[c.key];
                            return <td key={String(c.key)} className={cn('px-2 py-1.5 text-center font-semibold', c.crit?.(v) ? 'text-red-600' : 'text-slate-700')}>{val ?? '—'}</td>;
                          })}
                          <td className="px-3 py-1.5 text-slate-400 whitespace-nowrap">{v.recordedBy || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* BMI auto-calc */}
          {bmi && (
            <div className="mt-3 flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">BMI</span>
                <span className="text-base font-black text-slate-900">{bmi}</span>
                <span className={cn('text-xs font-bold', bmiCategory?.color)}>{bmiCategory?.label}</span>
              </div>
              {isPediatric && patientWeightKg && (
                <div className="ml-4 text-xs text-violet-700 bg-violet-50 border border-violet-200 px-2.5 py-1 rounded-lg">
                  <span className="font-semibold">Pediatric:</span> {patientWeightKg} kg · Use weight-based dosing
                </div>
              )}
            </div>
          )}

          {/* Known comorbidities / chronic diseases — tick all that apply, printed on Rx */}
          <div className="mt-4">
            <label className="text-xs font-semibold text-slate-600 mb-1.5 block">Known Comorbidities / Chronic Diseases</label>
            <div className="flex flex-wrap gap-2">
              {COMORBIDITY_OPTIONS.map(c => {
                const on = draft.comorbidities.includes(c);
                return (
                  <button key={c} type="button"
                    onClick={() => set('comorbidities',
                      on ? draft.comorbidities.filter(x => x !== c) : [...draft.comorbidities, c])}
                    className={cn('px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors',
                      on ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
                    {on ? '✓ ' : ''}{c}
                  </button>
                );
              })}
            </div>
          </div>
        </Section>

        {/* 2. Chief Complaint / Progress Note */}
        <Section id="s-cc" title={isIPD ? 'Progress Note — Today\'s Findings' : 'Chief Complaint'} icon={MessageCircle} filled={filled.complaint}>
          <div className="pt-4">
            {isIPD && (
              <div className="mb-2 text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                Ward round note — how is the patient today? Any new complaints or changes since last round?
              </div>
            )}
            <textarea value={draft.chiefComplaint}
              onChange={e => set('chiefComplaint', e.target.value)}
              rows={isIPD ? 3 : 2} className="input resize-none w-full"
              placeholder={isIPD
                ? 'e.g. Patient is conscious and comfortable. No fresh complaints. Fever subsided. Accepting oral feeds…'
                : "Patient's chief complaint in their own words (e.g. 'Chest pain radiating to left arm, since 2 hours')"
              } />
          </div>
        </Section>

        {/* 3. HOPI / Round Note */}
        <Section id="s-hopi" title={isIPD ? 'Detailed Round Note' : 'History of Present Illness (HOPI)'} icon={ClipboardList} filled={filled.history}>
          <div className="pt-4">
            <textarea value={draft.hopi}
              onChange={e => set('hopi', e.target.value)}
              rows={4} className="input resize-none w-full"
              placeholder={isIPD
                ? 'Detailed progress: response to treatment, input/output, vitals trend, pain score, specific system findings, clinical changes…'
                : 'Onset, duration, character, radiation, associated symptoms, aggravating/relieving factors, progression…'
              } />
          </div>
        </Section>

        {/* 4. Past History — OPD only (IPD history already taken on admission) */}
        {!isIPD && <Section id="s-past" title="Past & Family History" icon={FileText} filled={filled.pastHistory}>
          <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {([
              { key: 'pastMedical',   label: 'Past Medical History', placeholder: 'HTN, DM, Asthma, TB, Epilepsy…' },
              { key: 'pastSurgical',  label: 'Past Surgical History', placeholder: 'Previous surgeries, hospitalizations…' },
              { key: 'familyHistory', label: 'Family History',       placeholder: 'DM, IHD, Cancer in family…' },
              { key: 'socialHistory', label: 'Social History',       placeholder: 'Smoker, alcohol, occupation, travel…' },
              { key: 'allergiesNote', label: 'Known Allergies',      placeholder: 'Penicillin, Sulpha, NSAIDs, food…' },
            ] as const).map(f => (
              <div key={f.key}>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 block">{f.label}</label>
                  <button type="button" onClick={() => set(f.key, 'Nil significant')}
                    className="text-[10px] font-semibold text-teal-600 hover:text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded px-1.5 py-0.5">
                    Nil significant
                  </button>
                </div>
                <textarea value={draft[f.key]}
                  onChange={e => set(f.key, e.target.value)}
                  rows={2} className="input resize-none text-sm w-full" placeholder={f.placeholder} />
              </div>
            ))}

          </div>
        </Section>}

        {/* 5. Examination */}
        <Section id="s-exam" title="Examination Findings" icon={Activity} filled={filled.exam}>
          <div className="pt-4 space-y-3">
            <BodyExam
              data={draft}
              onChange={patch => (Object.keys(patch) as (keyof typeof patch)[]).forEach(k => set(k, patch[k] as never))}
            />
            {/* ── Specialty Exam Modules ──────────────────────────────────────── */}
            <div className="mt-4 border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Specialty Exam Modules</span>
                {openModules.size > 0 && (
                  <span className="text-[10px] font-bold bg-indigo-500 text-white px-2 py-0.5 rounded-full">
                    {openModules.size} open
                  </span>
                )}
              </div>
              {/* Horizontally scrollable chip row */}
              <div className="px-3 py-2.5 bg-white overflow-x-auto">
                <div className="flex gap-2 min-w-max sm:min-w-0 sm:flex-wrap">
                  {ALL_SPECIALTY_MODULES.map(key => {
                    const m = MODULE_META[key];
                    const isOpen = openModules.has(key);
                    const color = SPECIALTY_COLORS[key];
                    return (
                      <button key={key} type="button" onClick={() => toggleModule(key)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-150 whitespace-nowrap"
                        style={isOpen
                          ? { borderColor: color, background: `${color}15`, color }
                          : { borderColor: '#e2e8f0', color: '#64748b' }}>
                        <span className="w-2 h-2 rounded-full flex-shrink-0 transition-colors"
                          style={{ background: isOpen ? color : '#cbd5e1' }} />
                        {m.short}
                        {isOpen
                          ? <span className="ml-0.5 text-[10px] opacity-70">✕</span>
                          : <span className="ml-0.5 text-[10px] opacity-40">+</span>}
                      </button>
                    );
                  })}

                  {/* Clinical Calculator */}
                  <button
                    type="button"
                    onClick={() => setShowCalc(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-700 text-xs font-bold whitespace-nowrap hover:bg-teal-100 transition-all"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    Clinical Calculator
                  </button>
                </div>
              </div>
              {/* Expanded module panels */}
              {openModules.size > 0 && (
                <div className="divide-y divide-slate-100">
                  {ALL_SPECIALTY_MODULES.filter(key => openModules.has(key)).map(key => {
                    const color = SPECIALTY_COLORS[key];
                    return (
                      <div key={key} id={`s-mod-${key}`}>
                        <div className="flex items-center justify-between px-4 py-2.5"
                          style={{ borderLeft: `3px solid ${color}`, background: `${color}08` }}>
                          <span className="text-xs font-bold text-slate-700 tracking-wide">
                            {MODULE_META[key].icon} {specialtyLabel(key)}
                          </span>
                          <button type="button" onClick={() => toggleModule(key)}
                            className="text-slate-400 hover:text-slate-700 text-[11px] px-2 py-0.5 rounded-md border border-slate-200 hover:border-slate-300 transition-colors">
                            Close ✕
                          </button>
                        </div>
                        <div className="px-4 py-4 bg-white">
                          <SpecialtyExamSection
                            specialtyKey={key}
                            data={draft.specialtyExam}
                            onChange={(k, val) => set('specialtyExam', { ...draft.specialtyExam, [k]: val })}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </Section>

        {/* 6. Investigations */}
        <Section id="s-inv" title="Investigations" icon={FlaskConical} filled={filled.labs}>
          <div className="pt-4 space-y-3">
            {prevLabs.length > 0 && (
              <div>
                <div className="text-xs font-medium text-slate-500 mb-2">Previous Results</div>
                <div className="flex flex-wrap gap-2">
                  {prevLabs.slice(0, 6).map(l => (
                    <span key={l.id} className={cn('text-xs px-2.5 py-1 rounded-full font-medium',
                      l.status === 'critical' ? 'bg-red-100 text-red-700' :
                      l.status === 'resulted' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
                      {l.testName} {l.result ? `→ ${l.result}` : `(${l.status})`}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Investigation Plan / Orders</label>
              {isIPD && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {ROUND_TESTS.map(t => {
                    const on = hasTest(draft.investigation, t);
                    return (
                      <button key={t} type="button" aria-pressed={on}
                        onClick={() => set('investigation', on
                          ? draft.investigation.split(/[,;\n]+/).map(x => x.trim()).filter(x => x && x.toLowerCase() !== t.toLowerCase()).join(', ')
                          : [draft.investigation.trim().replace(/[,;]\s*$/, ''), t].filter(Boolean).join(', '))}
                        className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold',
                          on ? 'border-violet-400 bg-violet-50 text-violet-800' : 'border-slate-200 bg-white text-slate-600 hover:border-violet-300')}>
                        {on ? '✓ ' : '+ '}{t}
                      </button>
                    );
                  })}
                </div>
              )}
              <textarea value={draft.investigation}
                onChange={e => set('investigation', e.target.value)}
                rows={2} className="input resize-none text-sm w-full"
                placeholder="CBC, BMP, LFT, ECG, Echo, CXR, USG Abdomen… (ordered investigations)" />
              {isIPD && <p className="text-[11px] text-slate-400 mt-1">Tests written here go to the hospital's lab when you save the round.</p>}
            </div>
          </div>
        </Section>

        {/* 7. Diagnosis */}
        <Section id="s-dx" title="Diagnosis" icon={CheckCircle2} filled={filled.diagnosis}>
          <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Primary Diagnosis *</label>
              <input value={draft.diagnosis} onChange={e => set('diagnosis', e.target.value)}
                className="input w-full" placeholder="e.g. Type 2 Diabetes Mellitus with Hypertension" />
              {lastDx && !draft.diagnosis.trim() && (
                <button type="button"
                  onClick={() => setDraft(d => ({
                    ...d,
                    diagnosis: lastDx.diagnosis ?? '',
                    icdCode: d.icdCode.trim() ? d.icdCode : (lastDx.icdCode ?? ''),
                    secondaryDx: d.secondaryDx.trim() ? d.secondaryDx : (lastDx.secondaryDx ?? ''),
                  }))}
                  className="mt-1.5 w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-dashed border-teal-300 bg-teal-50/60 hover:bg-teal-50 text-xs text-slate-600">
                  <History className="w-3.5 h-3.5 text-teal-600 flex-shrink-0" />
                  <span className="min-w-0 truncate">
                    Last visit{lastDx.date ? `, ${new Date(lastDx.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(new Date(lastDx.date).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })}` : ''}:{' '}
                    <span className="font-semibold text-slate-800">{lastDx.diagnosis}</span>
                  </span>
                  <span className="ml-auto flex-shrink-0 font-semibold text-teal-700">Use</span>
                </button>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">ICD-10 Code</label>
              <input value={draft.icdCode} onChange={e => set('icdCode', e.target.value)}
                className="input w-full" placeholder="e.g. E11, I10" />
            </div>
            <div className="sm:col-span-3">
              <label className="text-xs font-medium text-slate-600 mb-1 block">Secondary / Co-morbid Diagnoses</label>
              <input value={draft.secondaryDx} onChange={e => set('secondaryDx', e.target.value)}
                className="input w-full" placeholder="e.g. CKD Stage 3, Hypothyroidism" />
            </div>
            {isIPD && (
              <div className="sm:col-span-3">
                <label className="text-xs font-medium text-slate-600 mb-1 block">Differentials (DDs) <span className="font-normal text-slate-400">— carried to the next round until you remove them</span></label>
                <input value={draft.differentials} onChange={e => set('differentials', e.target.value)}
                  className="input w-full" placeholder="e.g. Pulmonary TB, Lung abscess" />
              </div>
            )}
          </div>
        </Section>


        {/* 8. Prescription */}
        <Section id="s-rx" title="Prescription" icon={Pill} filled={filled.rx}>
          <div className="pt-4 space-y-3">
            {/* Known allergies — asked here, where the drugs are chosen. The only
                other place to record them is Past History, which IPD never shows
                and OPD doctors often scroll past, yet the printout states the
                allergy status. Same draft field, so both places stay in sync. */}
            <div className={cn('rounded-xl px-4 py-3 border',
              draft.allergiesNote.trim() && !/^(none|nil|nkda|no known)/i.test(draft.allergiesNote.trim())
                ? 'bg-rose-50 border-rose-300' : 'bg-slate-50 border-slate-200')}>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-rose-800">Known Drug Allergies</span>
                <button type="button" onClick={() => set('allergiesNote', 'No known drug allergies')}
                  className="text-[10px] font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 rounded px-1.5 py-0.5">
                  None known
                </button>
              </div>
              <input value={draft.allergiesNote}
                onChange={e => set('allergiesNote', e.target.value)}
                className="input text-sm w-full bg-white"
                placeholder="Ask the patient — e.g. Penicillin, Sulpha, NSAIDs" />
            </div>

            {isIPD ? (<>
            {/* Ward round: the chart's running orders, each continued unless changed, held or stopped. */}
            <RoundMedicines rx={prevRx} acts={roundActs} onChange={next => { typedRef.current = true; setRoundActs(next); }} />
            <div className="text-xs font-semibold text-slate-600 pt-1">New medicines today <span className="font-normal text-slate-400">— one already on the chart at another dose is saved as a change</span></div>
            </>) : (
              <RxStartFrom visits={earlierVisits} running={running} onAdd={(d, from) => { bringIn(d); trackEvent(from === 'last' ? 'rx_repeat_last' : 'rx_start_from', { from, meds: d.length }); }} />
            )}
            <ReadyMixPanel
              diagnosis={draft.diagnosis}
              currentRx={draft.rxRows.filter(r => r.drug.trim()).map(r => ({ drug: r.drug, dose: r.dose, route: r.route, frequency: r.frequency, duration: r.duration, instructions: r.instructions }))}
              onAddDrug={(drug) => {
                set('rxRows', [...draft.rxRows.filter(r => r.drug.trim()), { ...BLANK_RX_ROW(), drug: drug.drug ?? '', dose: drug.dose ?? '', route: drug.route ?? 'Oral', frequency: drug.frequency ?? 'OD', duration: drug.duration ?? '5 days', instructions: drug.instructions ?? '' }]);
              }}
              onLoadBundle={(drugs, dx) => {
                trackEvent('ready_mix_used', { regimen: dx?.name ?? 'bundle', meds: drugs.length });
                const newRows = drugs.map(d => ({ ...BLANK_RX_ROW(), drug: d.drug ?? '', dose: d.dose ?? '', route: d.route ?? 'Oral', frequency: d.frequency ?? 'OD', duration: d.duration ?? '5 days', instructions: d.instructions ?? '' }));
                // Auto-fill diagnosis from the regimen — but never overwrite what the doctor typed.
                if (dx && !draft.diagnosis.trim()) {
                  setDraft(prev => ({ ...prev, diagnosis: dx.name, icdCode: prev.icdCode.trim() ? prev.icdCode : dx.icd, rxRows: [...prev.rxRows.filter(r => r.drug.trim()), ...newRows] }));
                } else {
                  set('rxRows', [...draft.rxRows.filter(r => r.drug.trim()), ...newRows]);
                }
              }}
            />
            <RxSection
              rxRows={draft.rxRows}
              onUpdateRxForm={updateRxForm}
              onUpdateRx={updateRx}
              onUpdateRxMulti={updateRxMulti}
              onRemoveRx={removeRx}
              onAddRx={addRxRow}
              isPediatric={isPediatric}
              patientWeightKg={patientWeightKg}
              showAddButton={true}
            />

            {isIPD ? (
              <div className="mt-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-amber-800">Also taking (from home / elsewhere, not on the ward chart)</span>
                  <button type="button" onClick={() => set('currentMeds', 'None')}
                    className="text-[10px] font-semibold text-amber-700 hover:text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded px-1.5 py-0.5">None</button>
                </div>
                <input type="text" value={draft.currentMeds} onChange={e => set('currentMeds', e.target.value)}
                  className="input text-sm w-full bg-white" placeholder="e.g. own inhaler, eye drops brought from home" aria-label="Also taking" />
              </div>
            ) : (
              <RxAlsoTaking running={running} inRx={inRx} stopped={stopRx}
                onStop={(id, stop) => { typedRef.current = true; setStopRx(x => { const n = new Set(x); if (stop) n.add(id); else n.delete(id); return n; }); }}
                onAddToRx={r => bringIn([fromRunning(r, earlierVisits)])}
                outside={draft.currentMeds} onOutside={v => set('currentMeds', v)}
                notedOn={!editVisitId && notedBefore ? notedBefore.date : undefined}
                onContinue={meds => {
                  bringIn(meds.map(fromNoted));
                  const moved = new Set(meds.map(drugKey));
                  set('currentMeds', notedList(draft.currentMeds).filter(m => !moved.has(drugKey(m))).join(', '));
                }} />
            )}
          </div>
        </Section>

        {/* 9. Vaccines Given */}
        <Section id="s-vax" title="Vaccines Given" icon={Syringe} filled={vaccines.length > 0}>
          {(() => {
            const VAX_LIST = [
              // Neonatal / Infants
              { name: 'BCG', schedule: '1 dose at birth', route: 'ID', nextDue: '' },
              { name: 'OPV (Oral Polio)', schedule: '4 doses: birth + 6w + 10w + 14w; boosters at 18m, 5y', route: 'Oral', nextDue: '' },
              { name: 'IPV (Inactivated Polio)', schedule: '2 doses: 6w + 14w', route: 'IM', nextDue: '' },
              { name: 'Hepatitis B (0)', schedule: '1st dose at birth; total 3 doses (0-6w-14w)', route: 'IM', nextDue: '' },
              { name: 'Pentavalent (DPT+HiB+HepB)', schedule: '3 primary doses: 6w, 10w, 14w', route: 'IM', nextDue: '' },
              { name: 'PCV (Pneumococcal)', schedule: '3 doses: 6w, 10w, 14w + booster at 15m', route: 'IM', nextDue: '' },
              { name: 'Rotavirus', schedule: '2-3 doses starting at 6w (brand-dependent)', route: 'Oral', nextDue: '' },
              // Older infants
              { name: 'MMR', schedule: '2 doses: 9–12m + 15–18m; catch-up up to 12y', route: 'SC', nextDue: '' },
              { name: 'Varicella', schedule: '2 doses: 15–18m + 4–6y', route: 'SC', nextDue: '' },
              { name: 'Hepatitis A', schedule: '2 doses: from 1y, 2nd dose 6–18m later', route: 'IM', nextDue: '' },
              { name: 'Typhoid (Vi conjugate)', schedule: '1 dose from 6m; booster every 3y', route: 'IM', nextDue: '' },
              { name: 'JE (Japanese Encephalitis)', schedule: '2 doses: 28 days apart (from 1y in endemic areas)', route: 'IM', nextDue: '' },
              // DPT Boosters
              { name: 'DPT Booster 1', schedule: '1st booster at 18 months', route: 'IM', nextDue: '' },
              { name: 'DPT Booster 2', schedule: '2nd booster at 5 years', route: 'IM', nextDue: '' },
              // Pre-adolescent / Adult
              { name: 'HPV', schedule: '2 doses 9–14y (0, 6m); 3 doses 15+y (0, 1–2m, 6m)', route: 'IM', nextDue: '' },
              { name: 'Meningococcal (MCV4)', schedule: '1 dose at 11–12y; booster at 16y', route: 'IM', nextDue: '' },
              { name: 'Td (Tetanus + Diphtheria)', schedule: 'Booster every 10 years', route: 'IM', nextDue: '' },
              { name: 'Tdap', schedule: 'Once (replaces 1 Td dose); 1 dose in each pregnancy', route: 'IM', nextDue: '' },
              { name: 'Tetanus Toxoid (TT)', schedule: 'Wound prophylaxis: 1–2 doses; Pregnancy: 2 doses', route: 'IM', nextDue: '' },
              { name: 'Influenza', schedule: 'Annual; children < 9y: 2 doses first time', route: 'IM', nextDue: '' },
              { name: 'COVID-19', schedule: '2 primary doses (4–8w apart) + booster', route: 'IM', nextDue: '' },
              { name: 'Rabies (post-exposure)', schedule: '4 doses: Day 0, 3, 7, 14 (+ immunoglobulin if needed)', route: 'IM', nextDue: '' },
              { name: 'Rabies (pre-exposure)', schedule: '3 doses: Day 0, 7, 28; booster after 1–3y (titre-based)', route: 'IM', nextDue: '' },
              { name: 'Typhoid Vi (Polysaccharide)', schedule: '1 dose from 2y; booster every 3y', route: 'IM', nextDue: '' },
              { name: 'Cholera (Oral)', schedule: '2 doses: 1–6 weeks apart; booster every 2y', route: 'Oral', nextDue: '' },
              { name: 'Yellow Fever', schedule: '1 dose; lifetime protection (10y certificate)', route: 'SC', nextDue: '' },
            ];
            const vaxFiltered = VAX_LIST.filter(v =>
              v.name.toLowerCase().includes(vaxSearch.toLowerCase()) ||
              v.schedule.toLowerCase().includes(vaxSearch.toLowerCase())
            );
            return (
              <div className="pt-4 space-y-3">
                {/* Inline panel trigger */}
                <button type="button"
                  onClick={() => setVaxDropOpen(o => !o)}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-sm font-medium transition-all duration-100',
                    vaxDropOpen
                      ? 'border-teal-400 bg-teal-50 text-teal-700'
                      : 'border-slate-300 bg-white text-slate-600 hover:border-teal-300 hover:bg-teal-50/40'
                  )}>
                  <span className="flex items-center gap-2">
                    <Syringe className="w-4 h-4 text-teal-500" />
                    Select vaccine to add
                  </span>
                  <ChevronDown className={cn('w-4 h-4 transition-transform duration-200', vaxDropOpen && 'rotate-180')} />
                </button>

                {/* Inline expanding panel — no absolute, no overflow-hidden conflict */}
                {vaxDropOpen && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <div className="p-2 border-b border-slate-100">
                      <input
                        autoFocus
                        value={vaxSearch}
                        onChange={e => setVaxSearch(e.target.value)}
                        placeholder="Search vaccine…"
                        className="input text-sm py-1.5 w-full"
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
                      {vaxFiltered.map(v => {
                        const already = !!vaccines.find(vx => vx.name === v.name);
                        return (
                          <button key={v.name} type="button"
                            onClick={() => {
                              if (!already) {
                                setVaccines(vs => [...vs, {
                                  id: `vax-${Date.now()}-${Math.random()}`,
                                  name: v.name,
                                  givenDate: new Date().toISOString().slice(0, 10),
                                  givenBy: user?.name ?? 'Doctor',
                                  site: v.route === 'Oral' ? 'Oral' : '',
                                }]);
                              } else {
                                setVaccines(vs => vs.filter(vx => vx.name !== v.name));
                              }
                            }}
                            className={cn(
                              'w-full text-left px-3 py-2.5 flex items-start gap-3 transition-colors',
                              already ? 'bg-teal-50/80' : 'hover:bg-slate-50'
                            )}>
                            <span className={cn('mt-0.5 w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center',
                              already ? 'bg-teal-500 border-teal-500' : 'border-slate-300')}>
                              {already && <CheckCircle2 className="w-3 h-3 text-white" />}
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-medium text-slate-800">{v.name}</span>
                              <span className="block text-xs text-slate-400 mt-0.5">{v.schedule} · {v.route}</span>
                            </span>
                          </button>
                        );
                      })}
                      {vaxFiltered.length === 0 && (
                        <div className="text-xs text-slate-400 py-4 text-center">No vaccine found</div>
                      )}
                    </div>
                    {/* Custom vaccine footer */}
                    <div className="p-2 border-t border-slate-100 flex gap-2 bg-slate-50">
                      <input value={customVaxName} onChange={e => setCustomVaxName(e.target.value)}
                        placeholder="Other vaccine (type + Enter)…" className="input text-xs py-1.5 flex-1"
                        onKeyDown={e => {
                          if (e.key === 'Enter' && customVaxName.trim()) {
                            setVaccines(vs => [...vs, { id: `vax-${Date.now()}`, name: customVaxName.trim(), givenDate: new Date().toISOString().slice(0, 10), givenBy: user?.name ?? 'Doctor' }]);
                            setCustomVaxName('');
                          }
                        }} />
                      <button type="button" onClick={() => {
                        if (customVaxName.trim()) {
                          setVaccines(vs => [...vs, { id: `vax-${Date.now()}`, name: customVaxName.trim(), givenDate: new Date().toISOString().slice(0, 10), givenBy: user?.name ?? 'Doctor' }]);
                          setCustomVaxName('');
                        }
                      }} className="btn-secondary btn-sm px-3">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => { setVaxDropOpen(false); setVaxSearch(''); }}
                        className="btn-ghost btn-sm px-2 text-xs">Done</button>
                    </div>
                  </div>
                )}

                {/* Added vaccines list */}
                {vaccines.length > 0 && (
                  <div className="space-y-2">
                    {vaccines.map(vax => (
                      <div key={vax.id} className="flex items-center gap-2 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2 flex-wrap">
                        <Syringe className="w-3.5 h-3.5 text-teal-600 flex-shrink-0" />
                        <span className="text-sm font-medium text-teal-800 flex-1 min-w-0">{vax.name}</span>
                        <input value={vax.batchNo ?? ''} onChange={e => setVaccines(vs => vs.map(v => v.id === vax.id ? { ...v, batchNo: e.target.value } : v))}
                          placeholder="Batch no." className="input text-xs w-28 py-1" />
                        <select value={vax.site ?? ''} onChange={e => setVaccines(vs => vs.map(v => v.id === vax.id ? { ...v, site: e.target.value } : v))}
                          className="input text-xs py-1 w-36">
                          <option value="">Site…</option>
                          <option>IM – Left arm</option>
                          <option>IM – Right arm</option>
                          <option>SC – Left arm</option>
                          <option>SC – Right arm</option>
                          <option>Oral</option>
                          <option>Intradermal – Left arm</option>
                        </select>
                        <input type="date" value={vax.nextDueDate ?? ''} onChange={e => setVaccines(vs => vs.map(v => v.id === vax.id ? { ...v, nextDueDate: e.target.value } : v))}
                          title="Next due date" className="input text-xs py-1 w-36" />
                        <button type="button" onClick={() => setVaccines(vs => vs.filter(v => v.id !== vax.id))}
                          className="p-1 text-red-400 hover:text-red-600 active:scale-90 transition-transform rounded-lg ml-auto">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </Section>

        {/* 10. Procedures */}
        <Section id="s-proc" title="Procedures Performed" icon={Scissors} filled={procedures.length > 0}>
          {(() => {
            const PROC_LIST = [
              { name: 'Wound Dressing', category: 'Wound Care' },
              { name: 'Suturing / Wound Closure', category: 'Wound Care' },
              { name: 'Incision & Drainage (I&D)', category: 'Wound Care' },
              { name: 'Wound Debridement', category: 'Wound Care' },
              { name: 'Wound Packing', category: 'Wound Care' },
              { name: 'IV Cannulation', category: 'Vascular Access' },
              { name: 'Blood Draw (Venepuncture)', category: 'Vascular Access' },
              { name: 'Arterial Blood Gas (ABG)', category: 'Vascular Access' },
              { name: 'Central Line Insertion', category: 'Vascular Access' },
              { name: 'Nebulization', category: 'Respiratory' },
              { name: 'Oxygen Therapy', category: 'Respiratory' },
              { name: 'Intubation / Intubation Assistance', category: 'Respiratory' },
              { name: 'Spirometry', category: 'Respiratory' },
              { name: 'ECG (12-lead)', category: 'Cardiac' },
              { name: 'Cardioversion / Defibrillation', category: 'Cardiac' },
              { name: 'Urinary Catheterisation', category: 'Urological' },
              { name: 'Bladder Irrigation', category: 'Urological' },
              { name: 'NG Tube Insertion', category: 'GI' },
              { name: 'Ryle\'s Tube Feeding', category: 'GI' },
              { name: 'Splinting / Slab Application', category: 'Orthopaedic' },
              { name: 'Plaster of Paris (POP) Cast', category: 'Orthopaedic' },
              { name: 'Joint Aspiration', category: 'Orthopaedic' },
              { name: 'Lumbar Puncture (LP)', category: 'Neurological' },
              { name: 'Circumcision', category: 'Surgical' },
              { name: 'Ear Syringing / Wax Removal', category: 'ENT' },
              { name: 'Nasal Packing', category: 'ENT' },
              { name: 'Foreign Body Removal (Ear/Nose/Eye)', category: 'ENT' },
              { name: 'Laceration Repair', category: 'Emergency' },
              { name: 'CPR', category: 'Emergency' },
              { name: 'Burn Dressing', category: 'Emergency' },
              { name: 'Reduction (Fracture/Dislocation)', category: 'Emergency' },
            ];
            const procFiltered = PROC_LIST.filter(p =>
              p.name.toLowerCase().includes(procSearch.toLowerCase()) ||
              p.category.toLowerCase().includes(procSearch.toLowerCase())
            );
            return (
              <div className="pt-4 space-y-3">
                {/* Inline panel trigger */}
                <button type="button"
                  onClick={() => setProcDropOpen(o => !o)}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-sm font-medium transition-all duration-100',
                    procDropOpen
                      ? 'border-blue-400 bg-blue-50 text-blue-700'
                      : 'border-slate-300 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/40'
                  )}>
                  <span className="flex items-center gap-2">
                    <Scissors className="w-4 h-4 text-blue-500" />
                    Select procedure to add
                  </span>
                  <ChevronDown className={cn('w-4 h-4 transition-transform duration-200', procDropOpen && 'rotate-180')} />
                </button>

                {/* Inline expanding panel */}
                {procDropOpen && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <div className="p-2 border-b border-slate-100">
                      <input
                        autoFocus
                        value={procSearch}
                        onChange={e => setProcSearch(e.target.value)}
                        placeholder="Search procedure…"
                        className="input text-sm py-1.5 w-full"
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
                      {procFiltered.map(p => {
                        const already = !!procedures.find(pr => pr.name === p.name);
                        return (
                          <button key={p.name} type="button"
                            onClick={() => {
                              if (!already) {
                                setProcedures(ps => [...ps, {
                                  id: `proc-${Date.now()}-${Math.random()}`,
                                  name: p.name, time: new Date().toISOString(),
                                  performedBy: user?.name ?? 'Doctor',
                                }]);
                              } else {
                                setProcedures(ps => ps.filter(pr => pr.name !== p.name));
                              }
                            }}
                            className={cn(
                              'w-full text-left px-3 py-2.5 flex items-start gap-3 transition-colors',
                              already ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                            )}>
                            <span className={cn('mt-0.5 w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center',
                              already ? 'bg-blue-500 border-blue-500' : 'border-slate-300')}>
                              {already && <CheckCircle2 className="w-3 h-3 text-white" />}
                            </span>
                            <span>
                              <span className="block text-sm font-medium text-slate-800">{p.name}</span>
                              <span className="block text-xs text-slate-400">{p.category}</span>
                            </span>
                          </button>
                        );
                      })}
                      {procFiltered.length === 0 && (
                        <div className="text-xs text-slate-400 py-4 text-center">No procedure found</div>
                      )}
                    </div>
                    <div className="p-2 border-t border-slate-100 flex gap-2 bg-slate-50">
                      <input value={customProcName} onChange={e => setCustomProcName(e.target.value)}
                        placeholder="Other procedure (type + Enter)…" className="input text-xs py-1.5 flex-1"
                        onKeyDown={e => {
                          if (e.key === 'Enter' && customProcName.trim()) {
                            setProcedures(ps => [...ps, { id: `proc-${Date.now()}`, name: customProcName.trim(), time: new Date().toISOString(), performedBy: user?.name ?? 'Doctor' }]);
                            setCustomProcName('');
                          }
                        }} />
                      <button type="button" onClick={() => {
                        if (customProcName.trim()) {
                          setProcedures(ps => [...ps, { id: `proc-${Date.now()}`, name: customProcName.trim(), time: new Date().toISOString(), performedBy: user?.name ?? 'Doctor' }]);
                          setCustomProcName('');
                        }
                      }} className="btn-secondary btn-sm px-3">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => { setProcDropOpen(false); setProcSearch(''); }}
                        className="btn-ghost btn-sm px-2 text-xs">Done</button>
                    </div>
                  </div>
                )}

                {/* Added procedures list */}
                {procedures.length > 0 && (
                  <div className="space-y-2">
                    {procedures.map(proc => (
                      <div key={proc.id} className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
                        <Scissors className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
                        <span className="text-sm font-medium text-blue-800 flex-1">{proc.name}</span>
                        <input value={proc.notes ?? ''} onChange={e => setProcedures(ps => ps.map(p => p.id === proc.id ? { ...p, notes: e.target.value } : p))}
                          placeholder="Notes (optional)…" className="input text-xs py-1 flex-1 max-w-48" />
                        <button type="button" onClick={() => setProcedures(ps => ps.filter(p => p.id !== proc.id))}
                          className="p-1 text-red-400 hover:text-red-600 active:scale-90 transition-transform rounded-lg">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </Section>

        {/* 11. Photos & Attachments */}
        <Section id="s-attach" title="Photos & Attachments" icon={Camera} filled={attachments.length > 0}>
          <div className="pt-4 space-y-3">
            {attachments.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {attachments.map(att => (
                  <div key={att.id} className="relative group">
                    <AttachmentThumb patientId={patient.id} a={att} />
                    <button type="button" onClick={() => setAttachments(as => as.filter(a => a.id !== att.id))} aria-label={`Remove ${att.label}`}
                      className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {uploading > 0 && (
              <div className="flex items-center gap-2 text-sm text-teal-700"><Loader2 className="w-4 h-4 animate-spin" /> Uploading {uploading} file{uploading === 1 ? '' : 's'}…</div>
            )}
            <label className="flex items-center gap-3 justify-center border-2 border-dashed border-slate-300 rounded-xl py-5 cursor-pointer hover:border-teal-400 hover:bg-teal-50 transition-all group">
              <Upload className="w-5 h-5 text-slate-400 group-hover:text-teal-500" />
              <div className="text-center">
                <div className="text-sm text-slate-600 font-medium group-hover:text-teal-700">Upload photo, X-ray or report</div>
                <div className="text-xs text-slate-400">Wound photos, X-rays, ECG strips, lab reports · saved with this consultation</div>
              </div>
              <input type="file" accept="image/*,application/pdf" multiple className="hidden"
                onChange={e => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (!files.length) return;
                  if (!isApiEnabled()) { showToast('Connect to the internet to attach photos', 'error'); return; }
                  typedRef.current = true;
                  setUploading(n => n + files.length);
                  const visitId = editVisitId ?? (sessionVisit?.patientId === patient.id ? sessionVisit.id : null);
                  for (const file of files) {
                    uploadVisitFile(patient.id, file, visitId)
                      .then(att => setAttachments(as => [...as, att]))
                      .catch(err => showToast(`${file.name}: ${err instanceof Error ? err.message : 'could not upload'}`, 'error'))
                      .finally(() => setUploading(n => n - 1));
                  }
                }} />
            </label>
          </div>
        </Section>

        {/* 12. Advice & Follow-up (OPD) / Nursing Instructions (IPD) */}
        <Section id="s-advice"
          title={isIPD ? 'Instructions & Nursing Orders' : 'Advice & Follow-up'}
          icon={ClipboardList} filled={filled.advice}>
          <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">
                {isIPD ? 'Nursing Instructions / Diet / Activity Orders' : 'Patient Advice'}
              </label>
              {isIPD && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {ROUND_ORDERS.map(o => {
                    const on = hasLine(draft.advice, o);
                    return (
                      <button key={o} type="button" aria-pressed={on}
                        onClick={() => set('advice', on
                          ? draft.advice.split('\n').filter(x => x.trim().toLowerCase() !== o.toLowerCase()).join('\n')
                          : [draft.advice.trimEnd(), o].filter(Boolean).join('\n'))}
                        className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold',
                          on ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300')}>
                        {on ? '✓ ' : '+ '}{o}
                      </button>
                    );
                  })}
                </div>
              )}
              <textarea value={draft.advice} onChange={e => set('advice', e.target.value)}
                rows={isIPD ? 4 : 3} className="input resize-none w-full text-sm"
                placeholder={isIPD
                  ? 'Nursing: monitor BP Q4H, strict I/O charting, NPO… | Diet: soft diet, IV fluids 1L NS over 8h… | Activity: bed rest, mobilise with support…'
                  : 'Diet: low salt, low sugar… | Activity: light walking… | Wound care… | Red flags to watch for…'
                } />
              {isIPD && <p className="text-[11px] text-slate-400 mt-1">Carried to the next round until you change them. When you save, the nurses get an alert for new orders and for any medicine changed.</p>}
            </div>
            {!isIPD && (
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Follow-up In</label>
                <div className="flex flex-wrap gap-1.5">
                  {FOLLOW_UPS.map(f => (
                    <button key={f} type="button" onClick={() => set('followUp', f)}
                      className={cn('px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors',
                        draft.followUp === f ? 'border-teal-500 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300')}>
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!isIPD && (
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Refer to Specialist</label>
                <button type="button" onClick={() => setShowRefer(true)}
                  className={cn('w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-sm transition-all',
                    referForm.specialty || referForm.doctorName
                      ? 'border-violet-400 bg-violet-50 text-violet-700 font-medium'
                      : 'border-dashed border-slate-300 text-slate-400 hover:border-violet-300 hover:text-violet-500')}>
                  <Share2 className="w-4 h-4 flex-shrink-0" />
                  {referForm.specialty || referForm.doctorName
                    ? `Referring to ${referForm.doctorName ? `Dr. ${bareDoctorName(referForm.doctorName)}` : referForm.specialty}`
                    : 'Add referral…'}
                </button>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-600 mb-1 block">
                Private Note <span className="text-slate-400 font-normal">(printed only if ticked in What to include)</span>
              </label>
              <textarea value={draft.privateNote} onChange={e => set('privateNote', e.target.value)}
                rows={2} className="input resize-none w-full text-sm bg-amber-50 border-amber-200"
                placeholder="Internal notes for yourself or team…" />
            </div>
          </div>
        </Section>

        {/* Action row — REMOVED from here, now a fixed bottom bar below */}

            </div>{/* space-y-3 */}
            </HiddenSectionsCtx.Provider>
            </SectionOrderCtx.Provider>
          </SortableContext>
        </DndContext>
        </div>
       </div>
      </div>

      {showFiles && <PatientFilesModal patientId={patient.id} name={patient.name} onClose={() => setShowFiles(false)} />}

      {repeatFrom && (
        <RxPicker visits={glanceEarlier.filter(v => (v.drugs ?? []).some(d => d.drug?.trim()))} startAt={repeatFrom}
          onClose={() => setRepeatFrom(null)}
          onUse={d => { bringIn(d); setRepeatFrom(null); trackEvent('rx_repeat_visit', { meds: d.length }); revealAndScroll('s-rx'); }} />
      )}

      {/* ─── Bottom action bar ─────────────────────────────────────────────── */}
      <div className="bg-white border-t border-slate-200 px-4 py-3 space-y-2">
        {/* OPD secondary actions */}
        {!isIPD && (
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => setShowPrint(true)} className="btn-secondary text-sm py-2.5">
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Print Rx</span>
              <span className="sm:hidden">Print</span>
            </button>
            <button type="button" onClick={() => { setWaIntent(true); setShowPrint(true); }} title="Send the prescription PDF on WhatsApp" className="btn-secondary text-sm text-emerald-700 border-emerald-300 hover:bg-emerald-50 py-2.5">
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">WhatsApp</span>
              <span className="sm:hidden">WA</span>
            </button>
            <button type="button" onClick={() => setShowRefer(true)}
              className={cn('text-sm py-2.5', referForm.specialty || referForm.doctorName ? 'btn-primary bg-violet-600 hover:bg-violet-700 border-violet-600' : 'btn-secondary')}>
              <Share2 className="w-4 h-4" />
              <span className="hidden sm:inline">{referForm.specialty || referForm.doctorName ? 'Edit Referral' : 'Refer Patient'}</span>
              <span className="sm:hidden">Refer</span>
            </button>
          </div>
        )}
        {/* Primary save/admit */}
        <div className="flex gap-2">
          {!isIPD && (
            <button type="button" onClick={() => { setAdmitTab('admit'); setShowAdmit(true); }}
              className="btn-secondary flex-1 text-sm border-amber-300 text-amber-700 hover:bg-amber-50 py-3">
              <BedDouble className="w-4 h-4" />
              <span className="hidden sm:inline">Admit / Refer</span>
              <span className="sm:hidden">Admit</span>
            </button>
          )}
          <button type="button" onClick={handleFinalize} disabled={saving} className="btn-primary flex-1 py-3 text-base">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving…' : isIPD ? 'Save Round Note' : editVisitId ? 'Update & Save' : 'Finalise & Save'}
          </button>
        </div>
      </div>

      {/* ─── Unified Admit / Refer to Higher Centre Modal ─────────────────── */}
      {showAdmit && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={() => setShowAdmit(false)}>
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-900">Admit / Refer — {patient.name}</div>
                <div className="text-xs text-slate-500">{patient.age}y · {draft.diagnosis || patient.diagnosis || 'Diagnosis not set'}</div>
              </div>
              <button onClick={() => setShowAdmit(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-slate-100">
              <button onClick={() => setAdmitTab('admit')}
                className={cn('flex-1 py-2.5 text-sm font-medium transition-colors flex items-center justify-center gap-2',
                  admitTab === 'admit' ? 'text-amber-700 border-b-2 border-amber-500 bg-amber-50' : 'text-slate-500 hover:text-slate-700')}>
                <BedDouble className="w-4 h-4" /> Admit to Ward
              </button>
              <button onClick={() => setAdmitTab('refer')}
                className={cn('flex-1 py-2.5 text-sm font-medium transition-colors flex items-center justify-center gap-2',
                  admitTab === 'refer' ? 'text-violet-700 border-b-2 border-violet-500 bg-violet-50' : 'text-slate-500 hover:text-slate-700')}>
                <Share2 className="w-4 h-4" /> Refer to Higher Centre
              </button>
            </div>

            {admitTab === 'admit' && (
              <div className="p-5 space-y-4">
                <div>
                  <label className="label">Admission Type</label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {(['Medical', 'Surgical', 'Day Care', 'Emergency'] as const).map(t => (
                      <button key={t} type="button" onClick={() => setAdmitForm(f => ({ ...f, type: t }))}
                        className={cn('py-2 px-3 rounded-xl border-2 text-sm font-medium transition-all',
                          admitForm.type === t
                            ? t === 'Emergency' ? 'border-red-500 bg-red-50 text-red-700'
                              : t === 'Surgical' ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-teal-500 bg-teal-50 text-teal-700'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Ward / Room *</label>
                    {activeClinic?.beds && activeClinic.beds.length > 0 ? (
                      <select value={admitForm.ward} onChange={e => setAdmitForm(f => ({ ...f, ward: e.target.value }))} className="input">
                        <option value="">Select ward…</option>
                        {[...new Set(activeClinic.beds.map(b => b.ward))].map(w => (
                          <option key={w} value={w}>{w}</option>
                        ))}
                        <option value="__custom">Other…</option>
                      </select>
                    ) : (
                      <input value={admitForm.ward} onChange={e => setAdmitForm(f => ({ ...f, ward: e.target.value }))}
                        placeholder="General Ward, ICU…" className="input" />
                    )}
                  </div>
                  <div>
                    <label className="label">Bed No.</label>
                    {activeClinic?.beds && activeClinic.beds.length > 0 ? (
                      <select value={admitForm.bed} onChange={e => setAdmitForm(f => ({ ...f, bed: e.target.value }))} className="input">
                        <option value="">Select bed…</option>
                        {/* Free beds only (occupied ones are taken by admitted patients). */}
                        {freeBeds(activeClinic, patients, admitForm.ward || undefined)
                          .map(b => (
                            <option key={b.id} value={b.id}>{b.number} — {b.ward}{b.type ? ` (${b.type})` : ''}</option>
                          ))}
                        <option value="__custom">Other…</option>
                      </select>
                    ) : (
                      <input value={admitForm.bed} onChange={e => setAdmitForm(f => ({ ...f, bed: e.target.value }))}
                        placeholder="B-12" className="input" />
                    )}
                  </div>
                </div>
                <div>
                  <label className="label">Expected Duration</label>
                  <input value={admitForm.duration} onChange={e => setAdmitForm(f => ({ ...f, duration: e.target.value }))}
                    placeholder="3 days, 1 week…" className="input" />
                </div>
                <div>
                  <label className="label">Special Instructions</label>
                  <textarea value={admitForm.instructions} onChange={e => setAdmitForm(f => ({ ...f, instructions: e.target.value }))}
                    rows={2} placeholder="NPO, hourly vitals, IV fluids…" className="input resize-none" />
                </div>
                <div className="flex gap-3 pt-1">
                  <button type="button" onClick={() => setShowAdmit(false)} className="btn-secondary flex-1">Cancel</button>
                  <button type="button" onClick={handleAdmit} className="flex-1 py-2 px-4 rounded-xl font-semibold text-sm bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center gap-2">
                    <BedDouble className="w-4 h-4" /> Confirm Admission
                  </button>
                </div>
              </div>
            )}

            {admitTab === 'refer' && (
              <div className="p-5 space-y-4">
                <div>
                  <label className="label">Urgency *</label>
                  <div className="flex gap-2 mt-1">
                    {(['Routine', 'Urgent', 'Emergency'] as const).map(u => (
                      <button key={u} type="button" onClick={() => setReferHigher(f => ({ ...f, urgency: u }))}
                        className={cn('flex-1 py-2 px-3 rounded-xl border-2 text-sm font-medium transition-all',
                          referHigher.urgency === u
                            ? u === 'Emergency' ? 'border-red-500 bg-red-50 text-red-700'
                              : u === 'Urgent' ? 'border-amber-500 bg-amber-50 text-amber-700'
                              : 'border-teal-500 bg-teal-50 text-teal-700'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="label">Hospital / Centre *</label>
                  <input value={referHigher.hospital} onChange={e => setReferHigher(f => ({ ...f, hospital: e.target.value }))}
                    placeholder="AIIMS, Apollo, SSKM…" className="input" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label">Department</label>
                    <input value={referHigher.dept} onChange={e => setReferHigher(f => ({ ...f, dept: e.target.value }))}
                      placeholder="Cardiology, ICU…" className="input" />
                  </div>
                  <div>
                    <label className="label">Doctor (optional)</label>
                    <input value={referHigher.doctor} onChange={e => setReferHigher(f => ({ ...f, doctor: e.target.value }))}
                      placeholder="Dr. Sharma" className="input" />
                  </div>
                </div>
                <div>
                  <label className="label">Reason for Referral *</label>
                  <textarea value={referHigher.reason} onChange={e => setReferHigher(f => ({ ...f, reason: e.target.value }))}
                    rows={2} placeholder="Needs ICU care, specialist intervention, advanced investigations…" className="input resize-none" />
                </div>
                <div className="flex gap-3 pt-1">
                  <button type="button" onClick={() => setShowAdmit(false)} className="btn-secondary flex-1">Cancel</button>
                  <button type="button" onClick={handleReferHigher}
                    disabled={!referHigher.hospital.trim()}
                    className="flex-1 py-2 px-4 rounded-xl font-semibold text-sm bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white flex items-center justify-center gap-2">
                    <Share2 className="w-4 h-4" /> Confirm Referral
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {vyasaRefer && (
        <SendReferralModal onClose={() => setVyasaRefer(false)}
          onSent={() => { showToast('Referral sent', 'success'); referralsApi.forPatient(patient.id).then(setReferrals).catch(() => {}); }}
          initialPatientId={patient.id} initialReason={referForm.reason || draft.diagnosis} initialNotes={referForm.notes}
          today={{
            meds: (isIPD ? roundRxRows : draft.rxRows).filter(r => r.drug.trim()).map(r => ({ drug: r.drug, dose: r.dose, frequency: r.frequency, duration: r.duration, by: user?.name ?? '' })),
            // Only vitals typed at this visit (the boxes start with the last saved reading, offered anyway).
            vitals: vitalsTouched.current && Object.values(draft.vitals).some(v => String(v).trim()) ? {
              at: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), bp: draft.vitals.bp, pulse: draft.vitals.hr, temp: draft.vitals.temp, spo2: draft.vitals.spo2, weight: draft.vitals.weight,
            } : null,
          }}
          initialDoctor={referPick?.doctor ?? null} initialInvite={referPick?.invite ? { name: referPick.invite, specialty: referForm.specialty } : null}
          initialUrgency={referForm.urgency.toLowerCase() as 'routine' | 'urgent' | 'emergency'}
          note={draft.diagnosis.trim() || draft.chiefComplaint.trim() ? {
            date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
            complaint: draft.chiefComplaint, history: draft.hopi, exam: [draft.generalExam, draft.systemicExam].filter(x => x.trim()).join('\n'),
            diagnosis: [draft.diagnosis, draft.secondaryDx].filter(x => x.trim()).join('; '), advice: draft.advice,
          } : null} />
      )}

      {/* ─── Refer to Specialist Modal (intra-visit specialist referral) ───── */}
      {showRefer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={() => setShowRefer(false)}>
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-violet-100 flex items-center justify-center">
                  <Share2 className="w-4 h-4 text-violet-600" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900">Refer to Specialist</div>
                  <div className="text-xs text-slate-500">{patient.name} · added to consultation record</div>
                </div>
              </div>
              <button onClick={() => setShowRefer(false)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4">
              {isApiEnabled() && (
                <button type="button" onClick={() => { setShowRefer(false); setVyasaRefer(true); }}
                  className="w-full text-left rounded-xl border-2 border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-2.5">
                  <div className="text-sm font-semibold text-indigo-900">Refer to a doctor on Vyasa</div>
                  <div className="text-xs text-indigo-800/80">Send today's note, medicines and chosen documents (with the patient's agreement) — their reply comes back to you.</div>
                </button>
              )}
              <div>
                <label className="label">Urgency</label>
                <div className="flex gap-2 mt-1">
                  {(['Routine', 'Urgent', 'Emergency'] as const).map(u => (
                    <button key={u} type="button" onClick={() => setReferForm(f => ({ ...f, urgency: u }))}
                      className={cn('flex-1 py-2 px-3 rounded-xl border-2 text-sm font-medium transition-all',
                        referForm.urgency === u
                          ? u === 'Emergency' ? 'border-red-500 bg-red-50 text-red-700'
                            : u === 'Urgent' ? 'border-amber-500 bg-amber-50 text-amber-700'
                            : 'border-teal-500 bg-teal-50 text-teal-700'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Specialty</label>
                  <input value={referForm.specialty} onChange={e => setReferForm(f => ({ ...f, specialty: e.target.value }))}
                    placeholder="Cardiology, Neurology…" className="input" />
                </div>
                <div>
                  <label className="label">Doctor (optional)</label>
                  {isApiEnabled() ? (
                    <DoctorPicker value={referForm.doctorName} placeholder="Dr. Sharma"
                      onText={v => { setReferForm(f => ({ ...f, doctorName: v })); setReferPick(null); }}
                      onPick={d => { setReferForm(f => ({ ...f, doctorName: `Dr. ${bareDoctorName(d.name)}`, specialty: f.specialty.trim() ? f.specialty : d.specialty })); setReferPick({ doctor: d }); }}
                      onInvite={name => { setReferForm(f => ({ ...f, doctorName: `Dr. ${bareDoctorName(name)}` })); setReferPick({ invite: bareDoctorName(name) }); }} />
                  ) : (
                    <input value={referForm.doctorName} onChange={e => setReferForm(f => ({ ...f, doctorName: e.target.value }))}
                      placeholder="Dr. Sharma" className="input" />
                  )}
                </div>
              </div>
              {referPick && (
                <div className={cn('rounded-xl border px-3 py-2 flex items-center gap-2', referPick.doctor ? 'border-indigo-200 bg-indigo-50' : 'border-emerald-200 bg-emerald-50')}>
                  <span className={cn('text-xs flex-1', referPick.doctor ? 'text-indigo-900' : 'text-emerald-900')}>
                    {referPick.doctor
                      ? `Dr. ${bareDoctorName(referPick.doctor.name)} is ${referPick.doctor.where === 'hospital' ? 'in your hospital' : 'on Vyasa'}. Next you choose what to send — note, medicines, vitals, reports, documents — and their reply comes back to you.`
                      : `Dr. ${referPick.invite} is not on Vyasa. Next you choose what to send, then send it on WhatsApp; they join free and see it.`}
                  </span>
                  <button type="button" onClick={() => { setShowRefer(false); setVyasaRefer(true); }}
                    className={cn('text-xs font-semibold rounded-lg px-2.5 py-1.5 text-white flex-shrink-0', referPick.doctor ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700')}>
                    Next: what to send
                  </button>
                </div>
              )}
              <div>
                <label className="label">Reason *</label>
                <textarea value={referForm.reason} onChange={e => setReferForm(f => ({ ...f, reason: e.target.value }))}
                  rows={2} placeholder="Echo + cardiology opinion for chest pain, ACS workup…" className="input resize-none" />
              </div>
              <div>
                <label className="label">Clinical Notes for Specialist</label>
                <textarea value={referForm.notes} onChange={e => setReferForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2} placeholder="ECG findings, history, current medications…" className="input resize-none" />
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setShowRefer(false)} className="btn-secondary flex-1">Done</button>
                <button type="button" onClick={() => { setShowRefer(false); printReferral(); }}
                  className="flex-1 py-2 px-4 rounded-xl font-semibold text-sm bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center gap-2">
                  <Printer className="w-4 h-4" /> Print Referral Letter
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Print Preview Modal ────────────────────────────────────────────── */}
      {showPrint && (
        <PrintPreview
          patient={patient} draft={{ ...draft, rxRows: roundRxRows, currentMeds: ongoingLine, referredTo: draft.referredTo || formatReferral(referForm) }} pad={pad}
          clinicName={activeClinic?.name} clinicAddress={activeClinic?.address} clinicPhone={activeClinic?.phone}
          onClose={() => { setShowPrint(false); setPrintFromSave(false); setWaIntent(false); }}
          onWhatsApp={sendWhatsApp}
          highlightWhatsApp={waIntent}
          sendVisitId={editVisitId ?? (sessionVisit && sessionVisit.patientId === patient.id ? sessionVisit.id : undefined)}
          specialtyExam={Object.keys(draft.specialtyExam).length ? draft.specialtyExam : undefined}
          doctorSpecialty={user?.specialty}
          vaccines={vaccines}
          procedures={procedures}
          revisedAt={editVisitId ? new Date().toISOString() : undefined}
          visitDate={editingVisit?.date}
          onEndConsult={printFromSave ? () => {
            const aptId = patientId?.startsWith('apt-') ? patientId.slice(4) : null;
            if (aptId) updateAppointment(aptId, { status: 'completed' });
            setShowPrint(false);
            setPrintFromSave(false);
            navigate('/app/queue');
          } : undefined}
        />
      )}

      {/* ─── Clinical Calculators ──────────────────────────────────────────── */}
      {profileOpen && patient && <PatientProfileEditor patient={patient} focusPhone={profileOpen === 'phone'} onClose={() => setProfileOpen(null)} />}
      {askingSpecialist && patient && <AskSpecialist patient={patient} onClose={() => setAskingSpecialist(false)} onDone={() => showToast('The specialist has been asked — their opinion shows on the patient page', 'success')} />}
      {showCalc && (
        <ClinicalCalculators
          onClose={() => setShowCalc(false)}
          patientAge={typeof patient.age === 'number' ? patient.age : undefined}
          patientWeight={parseFloat(draft.vitals.weight) || undefined}
          patientSex={patient.gender === 'M' ? 'M' : patient.gender === 'F' ? 'F' : undefined}
        />
      )}

      {/* ─── Mobile bottom action bar ──────────────────────────────────────── */}
      {!isIPD && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-slate-200 px-4 py-2.5 flex gap-3 safe-bottom">
          <button
            onClick={() => setShowPrint(true)}
            className="flex-1 btn-secondary py-2.5 flex items-center justify-center gap-2"
          >
            <Printer className="w-4 h-4" />
            <span className="text-sm font-semibold">Print Rx</span>
          </button>
          <button
            type="button"
            onClick={handleFinalize}
            disabled={saving}
            className="flex-1 btn-primary py-2.5 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span className="text-sm font-semibold">{saving ? 'Saving…' : editVisitId ? 'Update' : 'Save'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
