import { useParams, Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useClinicLocations } from '@/lib/useClinicLocations';
import { buildExamSummary, hasBodyExam } from '@/lib/examModel';
import { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Activity, Pill, FlaskConical, MessageSquare, ClipboardList, FileText, Info, Send, Plus, AlertTriangle, Printer, History, Syringe, Scissors, Camera, Skull, Calendar, MoreVertical, Trash2, Receipt, FolderOpen } from 'lucide-react';
import { useAppStore, uid, nowIso } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { api, isApiEnabled } from '@/lib/api';
import { connectSocket, joinPatientRoom, leavePatientRoom, emitChatMessage } from '@/lib/socket';
import { usePadStore } from '@/store/usePadStore';
import { PrintPreview, formatReferral } from '@/components/PrintPreview';
import { PriorityBadge, StatusBadge } from '@/components/ui/Badge';
import { ScheduleModal } from '@/components/ScheduleModal';
import { PatientOverview } from '@/components/patient/PatientOverview';
import { LabsPanel } from '@/components/patient/LabsPanel';
import { VisitEditBar, VisitAddenda } from '@/components/patient/VisitEditPanel';
import { normalizeLab, cacheReport } from '@/lib/labs';
import { Modal } from '@/components/ui/Modal';
import { cn, formatDateTime, tempUnit } from '@/lib/utils';
import type { AppointmentEntry, AttachmentEntry, LabOrder, VisitRecord, Vitals } from '@/types';
import { AttachmentThumb } from '@/components/patient/AttachmentThumb';
import { PatientDocuments } from '@/components/patient/PatientDocuments';
import { isAuthor } from '@/lib/visitEdit';
import { showMrn } from '@/lib/mrn';
import { visitToPrintDraft, visitVaccines, visitProcedures } from '@/lib/printDraft';
import { PatientDocsTab } from '@/components/patient/PatientDocsTab';
import { IpdCarePanel } from '@/components/ipd/IpdCarePanel';
import { DeskOverview } from '@/components/patient/DeskOverview';
import { useBedLabel } from '@/lib/useClinicLocations';
import { WardSuppliesCard } from '@/components/ipd/WardSupplies';
import { canTreat } from '@/lib/ipd';
import { MedicationChart } from '@/components/ipd/MedicationChart';
import { formAndDrug, notedElsewhere, rxFromRow } from '@/lib/rxCourse';
import { LabChart } from '@/components/ipd/LabChart';
import { PatientContactLine } from '@/components/patient/PatientProfileEditor';
import { HomeReadingsCard } from '@/components/readings/HomeReadingsCard';
import { VitalsFields } from '@/components/vitals/VitalsForm';
import { draftToVitals, emptyVitals, type VitalsDraft } from '@/lib/vitals';
import { VitalsTable } from '@/components/vitals/VitalsTable';
import { bareDoctorName } from '@/lib/portal';
import { referralsApi, type Referral, type ReferralReply } from '@/lib/referrals';
import { FOLLOW_UP_BY, ReplyView } from '@/components/referrals/ReferralParts';
import { IssuedPrescription } from '@/components/portal/PatientActivity';
import { useReferralCare, type ReferralCare } from '@/lib/referralCare';
import { ReferralLabsList, ReferralRxList } from '@/components/referrals/CareLists';
import { HealthIdConnect } from '@/components/patient/HealthIdConnect';

type Tab = 'overview' | 'vitals' | 'prescriptions' | 'labs' | 'files' | 'notes' | 'chat' | 'history' | 'appointments' | 'docs';

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { patients, vitals, prescriptions, labOrders, nursingNotes, chatMessages, visits, voidedVisits, appointments, nursingPhotos, addVitals, setChatMessages, addNursingPhoto, upsertPatient, updateAppointment, showToast, setVitals, setPrescriptions, setLabOrders, setPatientVisits, setNursingNotes, setMAREntries } = useAppStore();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>((searchParams.get('tab') as Tab) || 'overview');
  // An alert's link (…?tab=prescriptions) opens that tab even when this page is already open.
  const tabParam = searchParams.get('tab') as Tab | null;
  useEffect(() => { if (tabParam) setTab(tabParam); }, [tabParam, id]);
  const bedOf = useBedLabel();
  const [billNow, setBillNow] = useState(0); // the Bill button: open the bill on this page
  const [chatInput, setChatInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deathModal, setDeathModal] = useState(false);
  const [deathDate, setDeathDate] = useState(new Date().toISOString().slice(0, 16));
  const [deathCause, setDeathCause] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [ipdMenuOpen, setIpdMenuOpen] = useState(false);
  const [showTopPrint, setShowTopPrint] = useState(false);
  const [connectHid, setConnectHid] = useState(false);
  const { settings: padTop } = usePadStore();

  const patient = patients.find(p => p.id === id);
  // What the other doctor did for this patient through a referral: shown in each tab, read-only.
  const care = useReferralCare(id);

  // Fetch patient-specific clinical data from backend on mount (vitals/rx/labs are not part of syncFromBackend)
  useEffect(() => {
    if (!id || !isApiEnabled()) return;
    api.get<any[]>(`/vitals/patient/${id}`).then(rows => {
      // The server's list wins (a reading deleted on another device goes here too);
      // readings this device has not sent yet stay.
      const { outbox, vitals: held } = useAppStore.getState();
      const unsent = (held[id] ?? []).filter(v => outbox.some(o => o.key === `vitals:${v.id}`) && !rows.some(r => r.id === v.id));
      setVitals(id, [...unsent, ...rows]);
    }).catch(() => {});
    api.get<any[]>(`/prescriptions/patient/${id}`).then(rows => {
      if (rows.length > 0) setPrescriptions(id, rows.map(rxFromRow));
    }).catch(() => {});
    api.get<any[]>(`/labs/patient/${id}`).then(rows => {
      // The server's list wins (a test taken out of a consultation goes here too);
      // tests this device has not sent yet stay.
      const { outbox, labOrders: held } = useAppStore.getState();
      const mine = held[id] ?? [];
      const unsent = mine.filter(l => outbox.some(o => o.key === `lab:${l.id}`) && !rows.some(r => r.id === l.id));
      // A result typed here that is still on its way: this device's copy, not the server's older one.
      const typing = new Map(mine.filter(l => outbox.some(o => o.key === `labresult:${l.id}`)).map(l => [l.id, l]));
      // Report files are kept in memory, not in the persisted store.
      setLabOrders(id, [...unsent, ...rows.map(r => {
        const local = typing.get(r.id);
        if (local) return local;
        const l = normalizeLab(r);
        if (l.reportDataUrl) { cacheReport(l.id, l.reportDataUrl); l.reportDataUrl = undefined; }
        return l;
      })]);
    }).catch(() => {});
    // Visits for this patient — includes orphaned visits saved with empty clinic_id (solo practice)
    api.get<any[]>(`/visits/patient/${id}`).then(rows => {
      if (rows.length > 0) setPatientVisits(id, rows as any);
    }).catch(() => {});
    // Nursing notes and doses given, recorded by any nurse of the clinic
    api.get<any[]>(`/nursing-notes/patient/${id}`).then(rows => {
      if (rows.length > 0) setNursingNotes(id, rows as any);
    }).catch(() => {});
    api.get<any[]>(`/mar/patient/${id}`).then(rows => {
      if (rows.length > 0) setMAREntries(id, rows as any);
    }).catch(() => {});
    // Care-team chat history for this patient
    api.get<any[]>(`/chat/${id}`).then(rows => {
      if (rows.length > 0) setChatMessages(id, rows as any);
    }).catch(() => {});
    // Live updates: join this patient's real-time room (chat + vitals from other staff)
    connectSocket();
    joinPatientRoom(id);
    return () => { leavePatientRoom(id); };
  }, [id]);

  // While the Care Team Chat tab is open, poll so messages/notes from other
  // devices appear without a manual refresh. Merge by id so a just-sent
  // optimistic message is never dropped before it's persisted.
  useEffect(() => {
    if (tab !== 'chat' || !id || !isApiEnabled()) return;
    const iv = setInterval(() => {
      api.get<any[]>(`/chat/${id}`).then(rows => {
        const cur = useAppStore.getState().chatMessages[id] ?? [];
        const serverIds = new Set(rows.map(r => r.id));
        const localOnly = cur.filter(m => !serverIds.has(m.id));
        const merged = [...rows, ...localOnly].sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
        setChatMessages(id, merged as any);
      }).catch(() => {});
    }, 5000);
    return () => clearInterval(iv);
  }, [id, tab]);

  if (!patient) return (
    <div className="flex flex-col items-center justify-center h-64 text-slate-400">
      <AlertTriangle className="w-10 h-10 mb-3" />
      <p>Patient not found</p>
      <Link to="/app/patients" className="btn-secondary btn-sm mt-4">← Back to patients</Link>
    </div>
  );

  const ptVisits = visits[id!] || [];

  // Merge vitals from visit snapshots (handles cross-device / missing addVitals calls)
  const rawVitals = vitals[id!] || [];
  const snapshotVitals = ptVisits
    .filter(v => v.vitalsSnapshot && Object.values(v.vitalsSnapshot as Record<string, string>).some(Boolean))
    .map(v => {
      const vs = v.vitalsSnapshot as Record<string, string>;
      return {
        id: `snap-${v.id}`, patientId: id!, time: v.date, recordedBy: v.doctorName ?? 'Doctor',
        bp: vs.bp || '', pulse: vs.hr ? +vs.hr : undefined, temp: vs.temp ? +vs.temp : undefined,
        spo2: vs.spo2 ? +vs.spo2 : undefined, rr: vs.rr ? +vs.rr : undefined, weight: vs.weight ? +vs.weight : undefined,
        height: vs.height ? +vs.height : undefined,
      };
    })
    .filter(s => {
      const visitId = s.id.slice('snap-'.length);
      const snapMs = new Date(s.time).getTime();
      // The consultation's own reading (v-<visit>), or one with the same BP within 10 minutes.
      if (rawVitals.some((r: any) => r.id === `v-${visitId}` || (r.bp === s.bp && Math.abs(new Date(r.time).getTime() - snapMs) < 10 * 60 * 1000))) return false;
      // The vitals boxes start with the last reading: a consultation that only carried it
      // forward did not measure anything new.
      const before = rawVitals.filter((r: any) => new Date(r.time).getTime() <= snapMs)
        .sort((a: any, b: any) => new Date(b.time).getTime() - new Date(a.time).getTime())[0];
      if (before && before.bp === s.bp && (before.pulse ?? undefined) === s.pulse) return false;
      return true;
    })
    // The same consultation saved again carries the same snapshot: show it once.
    .filter((s, i, all) => all.findIndex(o => o.bp === s.bp && o.pulse === s.pulse && Math.abs(new Date(o.time).getTime() - new Date(s.time).getTime()) < 60 * 60 * 1000) === i);
  const ptVitals = [...rawVitals, ...snapshotVitals]
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

  // Merge drugs from visits into Rx tab
  const rawRx = prescriptions[id!] || [];
  const rawRxIds = new Set(rawRx.map((r: any) => r.id));
  const visitDrugs = ptVisits.flatMap(v =>
    (v.drugs ?? []).map((d: any, i: number) => ({
      id: `visit-${v.id}-${i}`, patientId: id!, time: v.date, status: 'active',
      drug: d.drug || '',
      form: d.form || 'Tab',
      dose: d.dose || '', route: d.route || 'Oral', frequency: d.frequency || '',
      duration: d.duration || '', instructions: d.instructions || '',
      prescribedBy: v.doctorName ?? 'Doctor',
    }))
  ).filter(d => !rawRxIds.has(d.id));
  // Medicines written in OPD consultations (the ward chart has the in-patient orders).
  const consultRx = [...visitDrugs].sort((a: any, b: any) => new Date(b.time).getTime() - new Date(a.time).getTime());

  // Merge investigation text from visits into Labs tab
  const rawLabs = labOrders[id!] || [];
  const rawLabIds = new Set(rawLabs.map((l: any) => l.id));
  // Consultation tests the server already turned into lab orders (vlab-<visit>-…) are listed from those.
  const visitsWithOrders = new Set(rawLabs.map((l: any) => l.visitId).filter(Boolean));
  const visitLabs = ptVisits
    .filter(v => v.investigation?.trim() && !visitsWithOrders.has(v.id))
    .flatMap(v =>
      String(v.investigation).split(/[,\n]+/).map((t: string) => t.trim()).filter(Boolean).map((t: string, i: number) => ({
        id: `visit-lab-${v.id}-${i}`, patientId: id!, testName: t, panel: '',
        orderedBy: v.doctorName ?? 'Doctor', orderedAt: v.date, status: 'ordered' as const, urgency: 'routine' as const,
      }))
    )
    .filter(l => !rawLabIds.has(l.id));
  const ptLabs = [...rawLabs, ...visitLabs]
    .sort((a: any, b: any) => new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime());
  // With the other doctor's (referral) items, for the overview and the vitals list.
  // Medicines from elsewhere noted at this clinic's last consultation (not on the chart).
  const noted = notedElsewhere(ptVisits, prescriptions[id!] ?? []);
  const allVisits = [...ptVisits, ...care.visits.filter(v => !ptVisits.some(o => o.id === v.id))];
  const allVitals = [...ptVitals, ...care.vitals].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
  const ptNotes = nursingNotes[id!] || [];
  const ptChat = chatMessages[id!] || [];

  const isIPD = patient.status === 'IPD' || patient.status === 'Critical';
  // Nurses are vitals + "given" only — no consult / prescribe / print / discharge.
  const isNurse = user?.role === 'nurse';
  // Only doctors examine, prescribe, take rounds, discharge or certify death; the admin and desk staff view.
  const treats = canTreat(user?.role);

  const ALL_TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }>; ipdOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: Info },
    { id: 'history', label: 'Visit History', icon: History },
    { id: 'vitals', label: 'Vitals', icon: Activity },
    { id: 'prescriptions', label: 'Rx', icon: Pill },
    { id: 'labs', label: 'Labs', icon: FlaskConical },
    { id: 'files', label: 'Documents', icon: FolderOpen },
    { id: 'appointments', label: 'Appointments', icon: Calendar },
    { id: 'docs', label: 'Bills & discharge', icon: Receipt },
    { id: 'notes', label: 'Notes', icon: ClipboardList, ipdOnly: true },
    { id: 'chat', label: 'Care Team Chat', icon: MessageSquare, ipdOnly: true },
  ];
  // The front desk sees what it works with — details, visits booked, bills — not the medical record.
  const desk = user?.role === 'receptionist' || user?.role === 'billing';
  const DESK_TABS: Tab[] = user?.role === 'billing' ? ['overview', 'docs'] : ['overview', 'appointments', 'docs'];
  const TABS = ALL_TABS.filter(t => (!t.ipdOnly || isIPD) && (!desk || DESK_TABS.includes(t.id)));
  const shownTab: Tab = TABS.some(t => t.id === tab) ? tab : 'overview';

  function confirmDeath() {
    upsertPatient({ ...patient!, status: 'Deceased', deathDate: deathDate.replace('T', ' '), deathCause });
    setDeathModal(false);
    showToast('Patient record updated', 'success');
  }

  async function deletePatient() {
    if (!id) return;
    setDeleting(true);
    try {
      if (isApiEnabled()) await api.del(`/patients/${id}`);
      // forgetPatient also clears queued saves for this patient — leaving one
      // behind is what re-created deleted patients from the outbox.
      useAppStore.getState().forgetPatient(id);
      showToast('Patient deleted', 'success');
      navigate('/app/patients');
    } catch (e) {
      showToast(`Could not delete: ${e instanceof Error ? e.message : 'error'}`, 'error');
      setDeleting(false);
    }
  }

  function sendChat() {
    if (!chatInput.trim() || !user) return;
    // Send over the socket — the backend persists it and echoes to the whole
    // care team (including us), which adds it to the store with a stable id.
    emitChatMessage(id!, chatInput.trim());
    setChatInput('');
  }

  return (
    <div>
      {/* Header — actions drop below the name on phones instead of squeezing it */}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3 mb-5">
        <Link to="/app/patients" className="btn-ghost btn-sm mt-0.5" aria-label="Back to patients">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="flex-1 min-w-[220px]">
          <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap">
            <h1 className="text-xl font-bold text-slate-900">{patient.name}</h1>
            <StatusBadge status={patient.status} />
            <PriorityBadge priority={patient.priority} />
            {patient.allergies && patient.allergies.length > 0 && (
              <span className="badge bg-red-100 text-red-700">
                ⚠ Allergy: {patient.allergies.join(', ')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-4 mt-1 text-xs text-slate-500 flex-wrap">
            <span>{patient.age}y · {patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : 'Other'}</span>
            <span>MRN: {showMrn(patient.mrn)}</span>
            {patient.healthId
              ? <span className="whitespace-nowrap" title="Vyasa Health ID — the same at every doctor on Vyasa">Vyasa ID: <b className="font-mono text-teal-700">{patient.healthId}</b></span>
              : !isNurse && user?.role !== 'billing' && patient.status !== 'Deceased' && (
                <button type="button" className="text-teal-700 font-semibold hover:underline" onClick={() => setConnectHid(true)}>+ Vyasa Health ID</button>
              )}
            <PatientContactLine patient={patient} />
            {patient.locality && <span>{patient.locality}</span>}
            {patient.email && <span>{patient.email}</span>}
            {patient.bloodGroup && <span>Blood: {patient.bloodGroup}</span>}
            {isIPD && (patient.ward || patient.bed) && <span>{bedOf(patient)}</span>}
            {isIPD && patient.admitDate && <span>Admitted: {patient.admitDate}</span>}
            {patient.status === 'Deceased' && patient.deathDate && <span className="text-red-500">Deceased: {patient.deathDate}</span>}
            {patient.status === 'Deceased' && patient.deathCause && <span className="text-slate-600">Cause: {patient.deathCause}</span>}
            {patient.insurance && <span>Insurance: {patient.insurance}</span>}
          </div>
        </div>
        {!isNurse && (
        <div className="flex gap-2 flex-shrink-0 flex-wrap justify-end ml-auto">
          {user?.role !== 'billing' && <button onClick={() => setShowTopPrint(true)} className="btn-secondary btn-sm hidden sm:flex">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>}
          {patient.status !== 'Deceased' && user?.role !== 'billing' && (
            <button onClick={() => setShowSchedule(true)} className="btn-secondary btn-sm" aria-label="Schedule a visit">
              <Calendar className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Schedule</span>
            </button>
          )}
          {treats && patient.status !== 'Deceased' && patient.status !== 'Discharged' && (
            <Link to={`/app/consult/${id}`} className="btn-primary btn-sm">
              <FileText className="w-3.5 h-3.5" /> Consult
            </Link>
          )}
          <button type="button" onClick={() => { setTab('docs'); setBillNow(n => n + 1); }} className="btn-secondary btn-sm" title="Bill this patient" aria-label="Bill this patient">
            <Receipt className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Bill</span>
          </button>
          {/* Desktop: show buttons inline */}
          {treats && isIPD && (
            <Link to={`/app/discharge?pid=${id}`} className="btn-secondary btn-sm hidden sm:flex">
              <FileText className="w-3.5 h-3.5" /> Discharge
            </Link>
          )}
          {treats && patient.status !== 'Deceased' && (
            <button onClick={() => setDeathModal(true)} aria-label="Record death" title="Record death" className="btn-sm bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-600 border border-slate-200 hover:border-red-200 transition-colors hidden sm:flex">
              <Skull className="w-3.5 h-3.5" />
            </button>
          )}
          {!desk && <button onClick={() => setConfirmDelete(true)} title="Delete record" className="btn-sm bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-600 border border-slate-200 hover:border-red-200 transition-colors hidden sm:flex">
            <Trash2 className="w-3.5 h-3.5" />
          </button>}
          {/* Mobile: 3-dot kebab */}
          <div className="relative sm:hidden">
            <button onClick={() => setIpdMenuOpen(o => !o)} aria-label="More actions"
              className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors">
              <MoreVertical className="w-4 h-4" />
            </button>
            {ipdMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIpdMenuOpen(false)} />
                <div className="absolute right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden w-48">
                  {user?.role !== 'billing' && <button onClick={() => { setShowTopPrint(true); setIpdMenuOpen(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-slate-700 hover:bg-slate-50">
                    <Printer className="w-4 h-4 text-slate-400" />
                    Print Prescription
                  </button>}
                  {treats && isIPD && (
                    <Link to={`/app/discharge?pid=${id}`}
                      onClick={() => setIpdMenuOpen(false)}
                      className="flex items-center gap-3 px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 border-t border-slate-100">
                      <FileText className="w-4 h-4 text-slate-400" />
                      Discharge Patient
                    </Link>
                  )}
                  {treats && patient.status !== 'Deceased' && (
                    <button onClick={() => { setDeathModal(true); setIpdMenuOpen(false); }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-sm text-red-600 hover:bg-red-50 border-t border-slate-100">
                      <Skull className="w-4 h-4" />
                      Record Death
                    </button>
                  )}
{!desk && (
                  <button onClick={() => { setConfirmDelete(true); setIpdMenuOpen(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-red-600 hover:bg-red-50 border-t border-slate-100">
                    <Trash2 className="w-4 h-4" />
                    Delete Record
                  </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        )}
      </div>

      {/* Tabs */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm -mx-4 md:-mx-5 px-3 md:px-4 mb-5 border-b border-slate-100 shadow-[0_1px_8px_rgba(0,0,0,0.06)]">
        <div className="flex gap-0.5 overflow-x-auto scrollbar-hide py-2">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setBillNow(0); }}
              className={cn(
                'flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all duration-200 cursor-pointer min-h-[40px]',
                shownTab === t.id
                  ? 'bg-teal-500 text-white shadow-sm shadow-teal-200 font-semibold'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100'
              )}>
              <t.icon className="w-3.5 h-3.5 flex-shrink-0" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      {shownTab === 'overview' && desk && <DeskOverview patient={patient} appointments={appointments.filter(a => a.patientId === id)} billing={user?.role === 'billing'} onBill={() => { setTab('docs'); setBillNow(n => n + 1); }} />}
      {shownTab === 'overview' && !desk && <div className="mb-4"><IpdCarePanel patient={patient} /></div>}
      {shownTab === 'overview' && !desk && isIPD && <div className="mb-4"><WardSuppliesCard patientId={patient.id} patientName={patient.name} /></div>}
      {shownTab === 'overview' && !desk && <HomeReadingsCard patientId={patient.id} className="mb-4" />}
      {shownTab === 'overview' && !desk && (
        <PatientOverview
          patient={patient}
          rx={[...(prescriptions[id!] ?? []), ...care.rx]}
          elsewhere={noted}
          visits={allVisits}
          vitals={allVitals}
          labs={[...(ptLabs as LabOrder[]), ...care.labs]}
          appointments={appointments.filter(a => a.patientId === id)}
          canConsult={treats}
          onOpenTab={t => setTab(t)}
          onSchedule={() => setShowSchedule(true)}
        />
      )}
      {shownTab === 'docs' && <PatientDocsTab patient={patient} canBill={!isNurse} openBill={billNow} />}
      {shownTab === 'history' && <VisitsTab visits={visits[id!] ?? []} duplicates={voidedVisits[id!] ?? []} patient={patient} care={care} />}
      {shownTab === 'vitals' && <VitalsTab vitals={allVitals} patientId={id!} onAdd={addVitals} showToast={showToast} admitted={isIPD} />}
      {shownTab === 'prescriptions' && <div className="card p-4 space-y-4"><MedicationChart patientId={id!} elsewhere={noted} />
        {consultRx.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Prescribed in consultations</h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {consultRx.map((d: any) => (
                <li key={d.id} className="py-1.5 flex flex-wrap gap-x-2"><b className="text-slate-800">{formAndDrug(d.form, d.drug)}</b><span className="text-slate-600">{[d.dose, d.route, d.frequency, d.duration].filter(Boolean).join(' · ')}</span><span className="text-xs text-slate-400 ml-auto">{new Date(d.time).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {d.prescribedBy}</span></li>
              ))}
            </ul>
          </div>
        )}
        <ReferralRxList rx={care.rx} />
      </div>}
      {shownTab === 'labs' && <div className="card p-4 mb-4"><LabChart patientId={id!} /></div>}
      {shownTab === 'labs' && <ReferralLabsList labs={care.labs} patientId={id!} />}
      {shownTab === 'labs' && <LabsPanel labs={ptLabs as LabOrder[]} patientId={id!} doctorName={user?.name || ''} readOnly={isNurse} />}
      {shownTab === 'files' && <PatientDocuments patientId={id!} />}
      {shownTab === 'appointments' && (
        <AppointmentsTab
          appointments={appointments.filter(a => a.patientId === id)}
          onCancel={aptId => updateAppointment(aptId, { status: 'cancelled' })}
          onSchedule={() => setShowSchedule(true)}
        />
      )}
      {shownTab === 'notes' && <NotesTab notes={ptNotes} patientId={id!} nursePhotos={nursingPhotos[id!] ?? []} onAddPhoto={addNursingPhoto} nurseUser={user} />}
      {shownTab === 'chat' && (
        <ChatTab
          messages={ptChat}
          currentUser={user!}
          input={chatInput}
          onInputChange={setChatInput}
          onSend={sendChat}
        />
      )}

      {showSchedule && (
        <ScheduleModal
          patientId={id!}
          patientName={patient.name}
          patientAge={patient.age}
          defaultReason={(visits[id!] ?? [])[0]?.chiefComplaint ?? ''}
          onClose={() => setShowSchedule(false)}
        />
      )}

      {/* Delete patient confirm */}
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete Record"
        footer={
          <>
            <button onClick={() => setConfirmDelete(false)} className="btn-secondary" disabled={deleting}>Cancel</button>
            <button onClick={deletePatient} disabled={deleting} className="btn-sm bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg">
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </>
        }
      >
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          This permanently deletes <strong>{patient.name}</strong> and removes the entry from your patient list. This cannot be undone.
        </div>
      </Modal>

      {/* Mark Deceased modal */}
      <Modal
        open={deathModal}
        onClose={() => setDeathModal(false)}
        title="Record Death"
        footer={
          <>
            <button onClick={() => setDeathModal(false)} className="btn-secondary">Cancel</button>
            <button onClick={confirmDeath} className="btn-sm bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg">Confirm</button>
          </>
        }
      >
        <div className="space-y-4 py-1">
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            This will mark <strong>{patient.name}</strong> as deceased. This action updates the patient record permanently.
          </div>
          <div>
            <label className="label">Date &amp; Time of Death</label>
            <input type="datetime-local" value={deathDate} onChange={e => setDeathDate(e.target.value)} className="input" />
          </div>
          <div>
            <label className="label">Cause of Death</label>
            <input type="text" value={deathCause} onChange={e => setDeathCause(e.target.value)} placeholder="e.g. Cardiac arrest, Sepsis…" className="input" />
          </div>
        </div>
      </Modal>

      {/* Top-level Print button → latest visit on customised PAD */}
      {connectHid && (
        <HealthIdConnect patient={patient} onClose={() => setConnectHid(false)}
          onDone={p => { setConnectHid(false); if (p.id !== patient.id) navigate(`/app/patients/${p.id}`); }} />
      )}
      {showTopPrint && (() => {
        const ptVisits = visits[id!] ?? [];
        const latest = [...ptVisits].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
        const vs = latest?.vitalsSnapshot ?? {};
        const draft = {
          chiefComplaint: latest?.chiefComplaint ?? '',
          hopi: latest?.hopi ?? '',
          diagnosis: latest?.diagnosis ?? '',
          icdCode: latest?.icdCode ?? '',
          secondaryDx: latest?.secondaryDx ?? '',
          rxRows: (latest?.drugs ?? []).map((d: any, i: number) => ({
            id: String(i), form: d.form ?? 'Tab', drug: d.drug ?? '',
            dose: d.dose ?? '', strength: d.strength ?? '', puffs: d.puffs ?? '',
            route: d.route ?? 'Oral', frequency: d.frequency ?? '',
            duration: d.duration ?? '', instructions: d.instructions ?? '',
          })),
          vitals: { bp: vs.bp ?? '', hr: vs.hr ?? '', temp: vs.temp ?? '',
            spo2: vs.spo2 ?? '', weight: vs.weight ?? '', height: vs.height ?? '', rr: vs.rr ?? '' },
          investigation: latest?.investigation ?? '',
          advice: latest?.advice ?? '',
          followUp: latest?.followUp ?? '',
          referredTo: formatReferral(latest?.referral),
        };
        return (
          <PrintPreview
            pad={padTop}
            patient={patient}
            draft={draft}
            printVisit={latest ? { id: latest.id, doctorId: latest.doctorId } : undefined}
            onClose={() => setShowTopPrint(false)}
          />
        );
      })()}
    </div>
  );
}

// ─── Tab: Visit History ───────────────────────────────────────────────────────


/** Visits marked as duplicates: folded away, with Undo for the author. */
function DuplicateVisits({ list }: { list: VisitRecord[] }) {
  const { user } = useAuthStore();
  const setVisitDuplicate = useAppStore(s => s.setVisitDuplicate);
  if (!list.length) return null;
  return (
    <details className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2">
      <summary className="cursor-pointer text-xs font-semibold text-slate-500">Marked as duplicate ({list.length}) — kept on record, hidden from the timeline</summary>
      <div className="mt-2 divide-y divide-slate-200">
        {list.map(v => (
          <div key={v.id} className="flex items-center gap-3 py-2 text-sm">
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-slate-700 truncate line-through decoration-slate-400">{v.diagnosis || v.chiefComplaint || 'Consultation'}</div>
              <div className="text-xs text-slate-500">
                {new Date(v.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} · {v.doctorName}
                {v.voidedAt ? ` · marked ${new Date(v.voidedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${v.voidedByName ? ` by ${v.voidedByName}` : ''}` : ''}
              </div>
            </div>
            {isAuthor(v, user) && (
              <button type="button" className="text-xs font-semibold text-teal-700 flex-none" onClick={() => void setVisitDuplicate(v, false)}>Undo</button>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}

/** A specialist's visit for a patient this doctor referred: their note, sent back through the referral. */
interface SpecialistVisit { kind: 'specialist'; id: string; date: string; diagnosis?: string; drugs: ReferralReply['meds']; referral: Referral; reply: ReferralReply }

function VisitsTab({ visits, duplicates, patient, care }: { visits: any[]; duplicates: VisitRecord[]; patient: any; care: ReferralCare }) {
  // Patients this doctor referred: each visit the specialist sent back sits in the history too,
  // in date order, marked as theirs. (Same hospital: their visits are already on this record.)
  const user = useAuthStore(s => s.user);
  const me = user?.id;
  const [refs, setRefs] = useState<Referral[]>([]);
  useEffect(() => {
    if (!isApiEnabled() || !patient?.id) return;
    let alive = true;
    referralsApi.forPatient(patient.id).then(list => { if (alive) setRefs(list); }).catch(() => { /* history still shows our own visits */ });
    return () => { alive = false; };
  }, [patient?.id]);
  // The other doctor's visits through a referral (the specialist's, sent back; or the referring
  // doctor's, sent along): read-only, marked, with their own printable prescription.
  const ownIds = new Set(visits.map(v => v.id));
  const careIds = new Set(care.visits.map(v => v.id));
  const fromOthers = care.visits.filter(v => !ownIds.has(v.id));
  const specialistVisits: SpecialistVisit[] = refs
    .filter(r => r.referringDoctorId === me && r.status === 'accepted')
    .flatMap(r => (r.replies?.length ? r.replies : r.reply ? [{ ...r.reply, at: r.repliedAt ?? undefined }] : [])
      .filter(x => !x.visitId || (!ownIds.has(x.visitId) && !careIds.has(x.visitId)))
      .map((x, i) => ({ kind: 'specialist' as const, id: `sp-${r.id}-${i}`, date: x.at ?? r.repliedAt ?? r.acceptedAt ?? r.createdAt, diagnosis: x.diagnosis, drugs: x.meds ?? [], referral: r, reply: x })));
  const sorted: any[] = [...visits, ...specialistVisits, ...fromOthers].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const [selected, setSelected] = useState<string>(sorted[0]?.id ?? '');
  const picked = sorted.find(v => v.id === selected) ?? sorted[0];
  const visit = picked?.kind === 'specialist' ? undefined : picked;
  const specialist: SpecialistVisit | undefined = picked?.kind === 'specialist' ? picked : undefined;
  const { settings: pad, clinics } = usePadStore();
  const [showPrint, setShowPrint] = useState(false);
  const [showIssued, setShowIssued] = useState(false);
  // Reprints use the clinic the visit happened at (organisations with several clinics).
  const places = useClinicLocations();
  const visitClinic = places.find(c => c.id === visit?.atClinicId) ?? (places.length === 1 ? places[0] : undefined) ?? clinics[0];


  if (sorted.length === 0) {
    return (
      <div className="space-y-3">
        <div className="text-center py-16">
          <History className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">No visit records yet</p>
          <p className="text-slate-400 text-sm mt-1">Consult the patient to record their first visit.</p>
        </div>
        <DuplicateVisits list={duplicates} />
      </div>
    );
  }

  const vDate = (v: any) => new Date(v.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const vTime = (v: any) => new Date(v.date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const vs = visit?.vitalsSnapshot;
  const hasVitals = vs && Object.values(vs).some(Boolean);

  const hasHistory = visit && (visit.hopi || visit.pastMedical || visit.pastSurgical || visit.familyHistory || visit.socialHistory || visit.allergiesNote || visit.currentMeds);
  const hasExam = visit && (visit.generalExam || visit.systemicExam || visit.investigation
    || hasBodyExam(visit));

  /* ── shared label style ── */
  const SectionLabel = ({ children }: { children: React.ReactNode }) => (
    <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">{children}</div>
  );

  return (
    <div className="space-y-3">
    <div className="flex flex-col sm:flex-row sm:gap-4 sm:items-start gap-3">

      {/* ── Visit timeline ──────────────────────────────────────────── */}
      {/* Mobile: horizontal scroll chips */}
      <div className="sm:hidden">
        <div className="text-xs font-semibold text-slate-400 mb-2 px-0.5">{sorted.length} visit{sorted.length !== 1 ? 's' : ''}</div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-0.5 px-0.5 scrollbar-hide">
          {sorted.map((v, idx) => {
            const isSelected = v.id === picked?.id;
            const isLatest = idx === 0;
            return (
              <button key={v.id} onClick={() => setSelected(v.id)}
                className={cn(
                  'flex-shrink-0 rounded-2xl px-4 py-2.5 transition-all border text-left min-w-[130px] cursor-pointer',
                  isSelected
                    ? 'bg-teal-500 border-teal-500 shadow-md shadow-teal-100'
                    : v.kind === 'specialist' || v.fromReferral ? 'bg-indigo-50 border-indigo-200 hover:border-indigo-300' : 'bg-white border-slate-200 hover:border-teal-300'
                )}>
                <div className={cn('text-xs font-bold', isSelected ? 'text-white' : 'text-slate-800')}>{vDate(v)}</div>
                {v.kind === 'specialist' && <div className={cn('text-[10px] font-bold truncate', isSelected ? 'text-white' : 'text-indigo-700')}>Dr. {bareDoctorName(v.referral.receivingDoctorName)}</div>}
                {v.fromReferral && <div className={cn('text-[10px] font-bold truncate', isSelected ? 'text-white' : 'text-indigo-700')}>Dr. {bareDoctorName(v.doctorName)} · {v.fromReferral.side === 'specialist' ? 'via referral' : 'before referral'}</div>}
                <div className={cn('text-[10px] mt-0.5 truncate', isSelected ? 'text-teal-100' : 'text-slate-400')}>
                  {v.diagnosis || v.chiefComplaint || 'Consultation'}
                </div>
                <div className="flex items-center gap-1.5 mt-1.5">
                  {isLatest && (
                    <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full', isSelected ? 'bg-white/25 text-white' : 'bg-teal-100 text-teal-700')}>
                      LATEST
                    </span>
                  )}
                  {v.drugs?.length > 0 && (
                    <span className={cn('text-[10px] flex items-center gap-0.5', isSelected ? 'text-teal-100' : 'text-slate-400')}>
                      <Pill className="w-2.5 h-2.5" />{v.drugs.length}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop: vertical sidebar */}
      <div className="hidden sm:block w-52 flex-shrink-0 space-y-1.5">
        <div className="text-xs font-semibold text-slate-400 px-1 mb-2">{sorted.length} visit{sorted.length !== 1 ? 's' : ''}</div>
        {sorted.map((v, idx) => {
          const isSelected = v.id === picked?.id;
          const isLatest = idx === 0;
          return (
            <button key={v.id} onClick={() => setSelected(v.id)}
              className={cn('w-full text-left rounded-xl px-3 py-2.5 transition-all border cursor-pointer',
                isSelected
                  ? 'bg-teal-500 text-white border-teal-500 shadow-sm shadow-teal-100'
                  : v.kind === 'specialist' || v.fromReferral ? 'bg-indigo-50 border-indigo-200 hover:border-indigo-300' : 'bg-white border-slate-200 hover:border-teal-300 hover:bg-teal-50'
              )}>
              <div className={cn('text-xs font-bold', isSelected ? 'text-white' : 'text-slate-800')}>{vDate(v)}</div>
              {v.kind === 'specialist' && <div className={cn('text-[11px] font-bold truncate', isSelected ? 'text-white' : 'text-indigo-700')}>Dr. {bareDoctorName(v.referral.receivingDoctorName)} · via referral</div>}
              {v.fromReferral && <div className={cn('text-[11px] font-bold truncate', isSelected ? 'text-white' : 'text-indigo-700')}>Dr. {bareDoctorName(v.doctorName)} · {v.fromReferral.side === 'specialist' ? 'via referral' : 'before referral'}</div>}
              <div className={cn('text-[11px] mt-0.5 truncate', isSelected ? 'text-teal-100' : 'text-slate-400')}>
                {v.diagnosis || v.chiefComplaint || 'Consultation'}
              </div>
              <div className="flex items-center gap-2 mt-1.5">
                {isLatest && (
                  <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-full', isSelected ? 'bg-white/25 text-white' : 'bg-teal-100 text-teal-700')}>
                    LATEST
                  </span>
                )}
                {v.drugs?.length > 0 && (
                  <span className={cn('text-[10px] flex items-center gap-0.5', isSelected ? 'text-teal-100' : 'text-slate-400')}>
                    <Pill className="w-2.5 h-2.5" />{v.drugs.length}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* ── Consultation sheet ──────────────────────────────────────── */}
      {visit && (
        <div className="flex-1 min-w-0 rounded-2xl border border-slate-200 overflow-hidden shadow-sm">

          {/* Header */}
          <div className={cn('px-5 py-4 text-white', visit.fromReferral ? 'bg-gradient-to-br from-indigo-600 to-indigo-500' : 'bg-gradient-to-br from-[#0a7b6e] to-[#0d9488]')}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-widest text-teal-200/80 mb-1">
                  {!visit.fromReferral ? 'Consultation Sheet'
                    : visit.fromReferral.side === 'specialist' ? `Seen by the doctor you referred to${visit.fromReferral.specialty ? ` · ${visit.fromReferral.specialty}` : ''}`
                    : 'Sent with the referral'}
                </div>
                <div className="text-base font-bold leading-tight">{vDate(visit)}</div>
                <div className="text-xs text-teal-200 mt-0.5">{vTime(visit)} &nbsp;·&nbsp; {/^dr\.?\s/i.test(visit.doctorName ?? '') ? visit.doctorName : `Dr. ${visit.doctorName}`}</div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {visit.fromReferral && (
                  <button onClick={() => setShowIssued(true)}
                    className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer">
                    <Printer className="w-3.5 h-3.5" /> Prescription
                  </button>
                )}
                {visit.drugs?.length > 0 && !visit.fromReferral && (
                  <button onClick={() => setShowPrint(true)}
                    className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer">
                    <Printer className="w-3.5 h-3.5" /> Print Rx
                  </button>
                )}
                {visit.admitted && (
                  <span className="text-[10px] font-semibold bg-white/15 border border-white/20 text-white px-2.5 py-1 rounded-xl">Admitted</span>
                )}
              </div>
            </div>
            {visit.fromReferral
              ? <div className="mt-2 text-[11px] text-indigo-100">
                  {visit.fromReferral.side === 'specialist'
                    ? <>Their record, read-only · referred for {visit.fromReferral.reason || 'consultation'} · changes they make show here</>
                    : <>Their record, read-only · written before they referred the patient to you</>}
                  {visit.fromReferral.followUpBy && (
                    <div className="mt-1 font-semibold text-white">Next: {FOLLOW_UP_BY[visit.fromReferral.followUpBy as ReferralReply['followUpBy']](`Dr. ${bareDoctorName(user?.name ?? '')}`, `Dr. ${bareDoctorName(visit.doctorName)}`)}{visit.followUp && visit.followUp !== 'No follow-up' ? ` · in ${visit.followUp}` : ''}</div>
                  )}
                </div>
              : <div className="mt-3"><VisitEditBar visit={visit} /></div>}
          </div>

          <div className="p-4 space-y-4 bg-white">

            {/* Chief Complaint */}
            {visit.chiefComplaint && (
              <div className="bg-slate-50 rounded-xl px-4 py-3">
                <SectionLabel>Chief Complaint</SectionLabel>
                <p className="text-sm text-slate-800 font-medium leading-relaxed">{visit.chiefComplaint}</p>
              </div>
            )}

            {/* Diagnosis */}
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3">
              <SectionLabel>Diagnosis</SectionLabel>
              <div className="text-sm font-bold text-slate-900 leading-snug">{visit.diagnosis || '—'}</div>
              {visit.icdCode && <div className="text-xs text-slate-400 mt-1">ICD-10: {visit.icdCode}</div>}
              {visit.secondaryDx && <div className="text-xs text-slate-500 mt-1 pt-1 border-t border-emerald-100">Secondary: {visit.secondaryDx}</div>}
              {visit.differentials && <div className="text-xs text-indigo-700 mt-1">Differentials: {visit.differentials}</div>}
            </div>

            {/* Vitals */}
            {hasVitals && (
              <div>
                <SectionLabel>Vitals</SectionLabel>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    { label: 'BP', value: vs.bp, unit: 'mmHg' },
                    { label: 'Pulse', value: vs.hr, unit: 'bpm' },
                    { label: 'Temp', value: vs.temp, unit: tempUnit(vs.temp) },
                    { label: 'SpO₂', value: vs.spo2, unit: '%' },
                    { label: 'RR', value: vs.rr, unit: '/min' },
                    { label: 'Weight', value: vs.weight, unit: 'kg' },
                  ].filter(i => i.value).map(i => (
                    <div key={i.label} className="bg-slate-50 border border-slate-100 rounded-xl px-2 py-2 text-center">
                      <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wide">{i.label}</div>
                      <div className="text-sm font-bold text-slate-800 mt-0.5">{i.value}</div>
                      <div className="text-[9px] text-slate-400">{i.unit}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Ward round: what changed on the medicine chart */}
            {(visit.rxChanges?.length ?? 0) > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
                <SectionLabel>Changed on this round</SectionLabel>
                <ul className="text-sm text-slate-700 space-y-0.5">{visit.rxChanges!.map((c: string, i: number) => <li key={i}>{c}</li>)}</ul>
              </div>
            )}

            {/* Prescription */}
            {visit.drugs?.length > 0 && (
              <div>
                <SectionLabel>Prescription</SectionLabel>
                <div className="space-y-2">
                  {visit.drugs.map((d: any, i: number) => (
                    <div key={i} className="flex items-start gap-3 bg-teal-50 border border-teal-100 rounded-xl px-3 py-2.5">
                      <div className="w-5 h-5 rounded-full bg-teal-500 text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-900 text-sm leading-snug">
                          {formAndDrug(d.form ?? 'Tab', d.drug)}
                          {d.dose && <span className="font-normal text-slate-600"> · {d.dose}</span>}
                          {(d as any).strength && <span className="text-xs text-slate-400"> ({(d as any).strength})</span>}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {d.frequency}{d.duration ? ` · ${d.duration}` : ''}
                          {d.instructions && <span className="text-slate-400 italic"> · {d.instructions}</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Investigations */}
            {visit.investigation && (
              <div className="bg-slate-50 rounded-xl px-4 py-3">
                <SectionLabel>Investigations</SectionLabel>
                <p className="text-sm text-slate-700 leading-relaxed">{visit.investigation}</p>
              </div>
            )}

            {/* History */}
            {hasHistory && (
              <div className="border border-slate-100 rounded-xl px-4 py-3 space-y-2">
                <SectionLabel>History</SectionLabel>
                {visit.hopi && <p className="text-xs text-slate-600 leading-relaxed"><span className="font-semibold text-slate-500">HoPi: </span>{visit.hopi}</p>}
                {visit.pastMedical && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">Past Medical: </span>{visit.pastMedical}</p>}
                {visit.pastSurgical && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">Surgical: </span>{visit.pastSurgical}</p>}
                {visit.familyHistory && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">Family: </span>{visit.familyHistory}</p>}
                {visit.socialHistory && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">Social: </span>{visit.socialHistory}</p>}
                {visit.currentMeds && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">Current Meds: </span>{visit.currentMeds}</p>}
                {visit.allergiesNote && <p className="text-xs text-red-600 font-medium bg-red-50 rounded-lg px-2 py-1"><span className="font-bold">Allergies: </span>{visit.allergiesNote}</p>}
              </div>
            )}

            {/* Examination */}
            {hasExam && (
              <div className="border border-slate-100 rounded-xl px-4 py-3 space-y-2">
                <SectionLabel>Examination</SectionLabel>
                {visit.generalExam && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">General: </span>{visit.generalExam}</p>}
                {visit.systemicExam && <p className="text-xs text-slate-600"><span className="font-semibold text-slate-500">Systemic: </span>{visit.systemicExam}</p>}
                {buildExamSummary(visit).map((l, i) => (
                  <p key={i} className="text-xs text-slate-600">{l}</p>
                ))}
              </div>
            )}

            {/* Advice & Follow-up */}
            {(visit.advice || visit.followUp) && (
              <div className="space-y-2">
                {visit.advice && (
                  <div className="bg-slate-50 rounded-xl px-4 py-3">
                    <SectionLabel>{(visit.rxChanges !== undefined || visit.differentials !== undefined) ? 'Orders for nurses' : 'Advice'}</SectionLabel>
                    <p className="text-sm text-slate-700 leading-relaxed">{visit.advice}</p>
                  </div>
                )}
                {visit.followUp && (
                  <div className="flex items-center gap-2 text-xs text-teal-700 bg-teal-50 border border-teal-100 rounded-xl px-4 py-2.5">
                    <Activity className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>Follow-up: <span className="font-bold">{visit.followUp}</span></span>
                  </div>
                )}
              </div>
            )}

            {/* Vaccines */}
            {visit.vaccines?.length > 0 && (
              <div>
                <SectionLabel>Vaccines</SectionLabel>
                <div className="flex flex-wrap gap-2">
                  {visit.vaccines.map((v: any) => (
                    <span key={v.id} className="inline-flex items-center gap-1.5 text-xs bg-teal-50 text-teal-700 border border-teal-200 px-3 py-1.5 rounded-full">
                      <Syringe className="w-3 h-3" />
                      {v.name}{v.site ? ` (${v.site})` : ''}{v.nextDueDate ? ` · Next: ${v.nextDueDate}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Procedures */}
            {visit.procedures?.length > 0 && (
              <div>
                <SectionLabel>Procedures</SectionLabel>
                <div className="flex flex-wrap gap-2">
                  {visit.procedures.map((p: any) => (
                    <span key={p.id} className="inline-flex items-center gap-1.5 text-xs bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-full">
                      <Scissors className="w-3 h-3" />
                      {p.name}{p.notes ? ` · ${p.notes}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Referral */}
            {visit.referral?.specialty && (
              <div className="bg-violet-50 border border-violet-100 rounded-xl px-4 py-3">
                <SectionLabel>Referral</SectionLabel>
                <div className="text-sm font-semibold text-violet-900">
                  {visit.referral.doctorName ? `Dr. ${bareDoctorName(visit.referral.doctorName)}, ` : ''}{visit.referral.specialty}
                </div>
                {visit.referral.reason && <div className="text-xs text-violet-600 mt-1">{visit.referral.reason}</div>}
                {visit.referral.urgency && (
                  <span className="text-[10px] font-bold bg-violet-200 text-violet-700 px-2 py-0.5 rounded-full mt-1.5 inline-block">{visit.referral.urgency}</span>
                )}
              </div>
            )}

            {/* Attachments */}
            {visit.attachments?.length > 0 && (
              <div>
                <SectionLabel>Attachments</SectionLabel>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {visit.attachments.map((a: AttachmentEntry) => (
                    <AttachmentThumb key={a.id} patientId={visit.patientId} a={a} />
                  ))}
                </div>
              </div>
            )}

            {/* Private note */}
            {visit.privateNote && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
                <SectionLabel>Private Note</SectionLabel>
                <p className="text-sm text-amber-900 leading-relaxed">{visit.privateNote}</p>
              </div>
            )}

            <VisitAddenda visit={visit} readOnly={!!visit.fromReferral} />
          </div>
        </div>
      )}

      {/* A specialist's visit, sent back through the referral: read-only here. */}
      {specialist && (
        <div className="flex-1 min-w-0 rounded-2xl border border-indigo-200 overflow-hidden shadow-sm">
          <div className="bg-gradient-to-br from-indigo-600 to-indigo-500 px-5 py-4 text-white">
            <div className="text-xs font-semibold text-indigo-100 uppercase tracking-wide">Seen by the doctor you referred to</div>
            <div className="text-lg font-bold mt-0.5">Dr. {bareDoctorName(specialist.referral.receivingDoctorName)}
              {specialist.referral.receivingDoctorSpecialty && <span className="font-normal text-indigo-100"> · {specialist.referral.receivingDoctorSpecialty}</span>}
            </div>
            <div className="text-xs text-indigo-100 mt-0.5">{vDate(specialist)} · {vTime(specialist)} · referred for {specialist.referral.reason || 'consultation'}</div>
          </div>
          <div className="p-4 space-y-2">
            <ReplyView referral={{ ...specialist.referral, repliedAt: specialist.date }} reply={specialist.reply} />
            <p className="text-[11px] text-slate-500">Written by Dr. {bareDoctorName(specialist.referral.receivingDoctorName)} on their own record and sent back to you through the referral. If they change it, you see the change here.</p>
          </div>
        </div>
      )}

      {/* The other doctor's prescription, on their own letterhead (as the patient has it). */}
      {showIssued && visit?.fromReferral && (
        <IssuedPrescription visit={visit.record} issuer={visit.doctorId != null ? care.issuers[String(visit.doctorId)] : undefined} onClose={() => setShowIssued(false)}
          fallbackPatient={{ name: patient.name, age: patient.age ?? null, gender: patient.gender ?? '', mrn: '', allergies: patient.allergies ?? [] }} />
      )}

      {/* Customised PAD print preview for this visit */}
      {showPrint && visit && (
        <PrintPreview
          patient={patient}
          draft={visitToPrintDraft(visit)}
          pad={pad}
          vaccines={visitVaccines(visit)}
          procedures={visitProcedures(visit)}
          visitDate={visit.date}
          revisedAt={visit.editCount ? visit.updatedAt : undefined}
          clinicName={visitClinic?.name}
          clinicAddress={visitClinic?.address}
          clinicPhone={visitClinic?.phone}
          sendVisitId={visit.id}
          printVisit={{ id: visit.id, doctorId: visit.doctorId }}
          onClose={() => setShowPrint(false)}
        />
      )}
    </div>
    <DuplicateVisits list={duplicates} />
    </div>
  );
}

// ─── Tab: Appointments ───────────────────────────────────────────────────────

const APT_STATUS_COLORS: Record<string, string> = {
  scheduled: 'bg-teal-50 text-teal-700 border-teal-200',
  confirmed: 'bg-blue-50 text-blue-700 border-blue-200',
  completed: 'bg-green-50 text-green-700 border-green-200',
  cancelled: 'bg-slate-100 text-slate-400 border-slate-200',
  'no-show': 'bg-rose-50 text-rose-700 border-rose-200',
};

function AppointmentsTab({ appointments, onCancel, onSchedule }: {
  appointments: AppointmentEntry[];
  onCancel: (id: string) => void;
  onSchedule: () => void;
}) {
  const sorted = [...appointments].sort((a, b) => (a.date + a.time) > (b.date + b.time) ? -1 : 1);

  return (
    <div className="space-y-4 pt-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">Appointments</h3>
          <p className="text-xs text-slate-400">{appointments.length} total</p>
        </div>
        <button onClick={onSchedule} className="btn-primary btn-sm flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" /> Schedule Visit
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-12 text-slate-400">
          <Calendar className="w-8 h-8 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No appointments scheduled</p>
          <button onClick={onSchedule} className="btn-secondary btn-sm mt-3">Schedule first visit</button>
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map(apt => {
            const upcoming = apt.status === 'scheduled' || apt.status === 'confirmed';
            return (
              <div key={apt.id} className={cn('border rounded-xl px-4 py-3 flex items-start justify-between gap-4', APT_STATUS_COLORS[apt.status] || 'bg-slate-50 border-slate-200')}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">
                      {apt.date} · {apt.time}
                    </span>
                    <span className={cn('text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border', APT_STATUS_COLORS[apt.status])}>
                      {apt.status}
                    </span>
                  </div>
                  <div className="text-sm text-slate-700">{apt.reason}</div>
                  {apt.clinicName && (
                    <div className="text-xs text-slate-500">{apt.clinicName}</div>
                  )}
                  {apt.notes && (
                    <div className="text-xs text-slate-400 italic">{apt.notes}</div>
                  )}
                </div>
                {upcoming && (
                  <button
                    onClick={() => onCancel(apt.id)}
                    className="flex-shrink-0 text-xs text-rose-500 hover:text-rose-700 font-medium"
                  >
                    Cancel
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Tab: Overview ────────────────────────────────────────────────────────────

// ─── Tab: Vitals ─────────────────────────────────────────────────────────────

function VitalsTab({ vitals, patientId, onAdd, showToast, admitted }: { vitals: Vitals[]; patientId: string; onAdd: (v: Vitals) => void; showToast: (m: string, t?: 'success' | 'error' | 'info') => void; admitted?: boolean }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuthStore();
  const [draft, setDraft] = useState<VitalsDraft>(emptyVitals);
  const [err, setErr] = useState('');

  function submit() {
    const v = draftToVitals(draft, { id: uid(), patientId, time: nowIso(), recordedBy: user?.name || 'Staff' });
    if (typeof v === 'string') { setErr(v); return; }
    onAdd(v);
    showToast('Vitals recorded', 'success');
    setOpen(false); setErr('');
    setDraft(emptyVitals());
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-xs text-slate-400">{vitals.length} reading{vitals.length !== 1 ? 's' : ''} recorded at the clinic</p>
        <button onClick={() => setOpen(true)} className="btn-primary btn-sm">
          <Plus className="w-4 h-4" /> Record Vitals
        </button>
      </div>
      <VitalsTable vitals={vitals} patientId={patientId} />
      <Modal open={open} onClose={() => setOpen(false)} title="Record Vitals"
        footer={<><button onClick={() => setOpen(false)} className="btn-secondary">Cancel</button><button onClick={submit} className="btn-primary">Save</button></>}>
        <VitalsFields draft={draft} setDraft={setDraft} admitted={admitted} />
        {err && <p className="text-sm text-red-600 mt-3" role="alert">{err}</p>}
      </Modal>
    </div>
  );
}

// ─── Tab: Prescriptions ───────────────────────────────────────────────────────

function NoteComposer({ patientId }: { patientId: string }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const { addNursingNote } = useAppStore();
  const me = useAuthStore(s => s.user);
  function add() {
    if (!text.trim()) return;
    addNursingNote({ id: uid(), patientId, time: nowIso(), by: me?.name ?? 'Staff', type: 'note', note: text.trim() });
    emitChatMessage(patientId, `📝 ${text.trim()}`);
    setText('');
    setSent(true);
    setTimeout(() => setSent(false), 2500);
  }
  return (
    <div className="card p-4">
      <h4 className="font-semibold text-slate-700 text-sm flex items-center gap-2 mb-2">
        <ClipboardList className="w-4 h-4 text-teal-500" /> Add Nursing Note
      </h4>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={3}
        className="input resize-none"
        placeholder="Patient resting comfortably, vitals stable, took oral feeds, no fresh complaints…" />
      <div className="flex items-center justify-end gap-2 mt-2">
        {sent && <span className="text-xs text-emerald-600 font-medium">Sent to care team ✓</span>}
        <button onClick={add} disabled={!text.trim()} className="btn-primary btn-sm">Add Note</button>
      </div>
    </div>
  );
}

function NotesTab({ notes, patientId, nursePhotos, onAddPhoto, nurseUser }: {
  notes: any[];
  patientId: string;
  nursePhotos: any[];
  onAddPhoto: (p: any) => void;
  nurseUser: any;
}) {
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onAddPhoto({
        id: `np-${Date.now()}`,
        patientId,
        dataUrl: reader.result as string,
        caption: file.name,
        takenAt: new Date().toISOString(),
        takenBy: nurseUser?.name ?? 'Nurse',
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Add a text nursing note — reaches the whole care team (persists via chat) */}
      <NoteComposer patientId={patientId} />

      {/* Photo upload section */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-semibold text-slate-700 text-sm flex items-center gap-2">
            <Camera className="w-4 h-4 text-teal-500" /> Nursing Photos
          </h4>
          <label className="btn-secondary btn-sm cursor-pointer flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5" />
            Add Photo
            <input type="file" accept="image/*" capture="environment" onChange={handlePhotoChange} style={{ display: 'none' }} />
          </label>
        </div>
        {nursePhotos.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">No photos uploaded. Use a mobile device to capture wound/condition photos.</p>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {nursePhotos.map((ph: any) => (
              <div key={ph.id} className="group relative">
                <img src={ph.dataUrl} alt={ph.caption} className="w-full h-24 object-cover rounded-lg border border-slate-200" />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-end p-1.5">
                  <span className="text-white text-[10px] truncate">{ph.caption}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Nursing notes */}
      {notes.map(n => (
        <div key={n.id} className="card p-4">
          <div className="flex items-center gap-2 mb-2">
            <span className="badge bg-teal-100 text-teal-700">{n.type}</span>
            <span className="text-xs text-slate-500">{formatDateTime(n.time)}</span>
            <span className="text-xs text-slate-400">by {n.by}</span>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">{n.note}</p>
        </div>
      ))}
      {notes.length === 0 && <div className="text-center py-4 text-slate-400 text-sm">No nursing notes</div>}
    </div>
  );
}

// ─── Tab: Chat ────────────────────────────────────────────────────────────────

function ChatTab({ messages, currentUser, input, onInputChange, onSend }: { messages: any[]; currentUser: any; input: string; onInputChange: (v: string) => void; onSend: () => void }) {
  const chatScrollRef = useRef<HTMLDivElement>(null);
  // WhatsApp style: oldest at top, newest at bottom, auto-scroll to newest.
  useEffect(() => {
    if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
  }, [messages]);
  return (
    <div className="flex flex-col h-[500px] card overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50">
        <MessageSquare className="w-4 h-4 text-teal-500" />
        <span className="font-semibold text-slate-900 text-sm">Care Team Chat</span>
        <span className="badge bg-emerald-100 text-emerald-700 ml-auto">Live</span>
      </div>
      <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.map(m => {
          const isMe = m.senderId === currentUser?.id;
          return (
            <div key={m.id} className={cn('flex gap-3', isMe && 'flex-row-reverse')}>
              <div className="w-7 h-7 rounded-full bg-teal-500/20 flex items-center justify-center text-teal-700 text-xs font-bold flex-shrink-0">
                {m.senderName.split(' ').map((w: string) => w[0]).join('').slice(0, 2)}
              </div>
              <div className={cn('max-w-[75%]', isMe && 'items-end flex flex-col')}>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold text-slate-700">{m.senderName}</span>
                  <span className="badge bg-slate-100 text-slate-500 text-[10px] capitalize">{m.senderRole}</span>
                </div>
                <div className={cn('px-3 py-2 rounded-2xl text-sm', isMe ? 'bg-teal-500 text-white rounded-tr-sm' : m.type === 'order' ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-800 rounded-tl-sm')}>
                  {m.type === 'order' && <div className="text-[10px] font-bold text-teal-400 mb-1 uppercase tracking-wide">⚡ Doctor Order</div>}
                  {m.message}
                </div>
                <span className="text-[10px] text-slate-400 mt-1">{formatDateTime(m.time)}</span>
              </div>
            </div>
          );
        })}
        {messages.length === 0 && <div className="text-center py-8 text-slate-400 text-sm">No messages yet. Start the conversation.</div>}
      </div>
      <div className="px-4 py-3 border-t border-slate-200 flex gap-2">
        <input
          type="text"
          value={input}
          onChange={e => onInputChange(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && onSend()}
          placeholder="Type a message or order…"
          className="input flex-1"
        />
        <button onClick={onSend} disabled={!input.trim()} className="btn-primary">
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
