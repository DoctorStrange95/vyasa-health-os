import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Patient, Alert, Vitals, Medication, LabOrder, NursingNote, ChatMessage, MAREntry, QueueEntry, Bed, Staff, Bill, VisitRecord, DoctorAvailability, AppointmentEntry, NursingPhoto, BookingSlot } from '@/types';
import { localDate } from '@/lib/utils';
import { drugKey, rxFromRow, type ConsultMedicines, type RoundMedicines } from '@/lib/rxCourse';

interface AppState {
  // Data
  patients: Patient[];
  todayAvailability: DoctorAvailability | null;
  alerts: Alert[];
  vitals: Record<string, Vitals[]>;
  prescriptions: Record<string, Medication[]>;
  labOrders: Record<string, LabOrder[]>;
  nursingNotes: Record<string, NursingNote[]>;
  chatMessages: Record<string, ChatMessage[]>;
  marEntries: Record<string, MAREntry[]>;
  queue: QueueEntry[];
  beds: Bed[];
  staff: Staff[];
  bills: Bill[];
  visits: Record<string, VisitRecord[]>; // patient visit history
  /** Visits the author marked as duplicates — kept on record, shown only in Visit History. */
  voidedVisits: Record<string, VisitRecord[]>;
  appointments: AppointmentEntry[];
  nursingPhotos: Record<string, NursingPhoto[]>;
  bookingSlots: BookingSlot[];

  // UI state
  activePatientId: string | null;
  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  quickRegisterOpen: boolean;
  quickRxModalOpen: boolean;
  toasts: Toast[];

  // Actions
  setPatients: (p: Patient[]) => void;
  upsertPatient: (p: Patient) => void;
  setAlerts: (a: Alert[]) => void;
  addAlert: (a: Alert) => void;
  acknowledgeAlert: (id: string) => void;
  setVitals: (patientId: string, v: Vitals[]) => void;
  /** Delete a reading entered by mistake (within 24 hours). Resolves with an error message, or null. */
  removeVitals: (patientId: string, id: string) => Promise<string | null>;
  addVitals: (v: Vitals) => void;
  setPrescriptions: (patientId: string, rx: Medication[]) => void;
  addPrescription: (rx: Medication) => void;
  /** An OPD consultation's medicines, saved together (see POST /prescriptions/consult). */
  saveConsultMedicines: (c: ConsultMedicines) => void;
  saveRoundMedicines: (c: RoundMedicines) => void;
  setLabOrders: (patientId: string, labs: LabOrder[]) => void;
  addLabOrder: (lab: LabOrder) => void;
  updateLabResult: (id: string, patientId: string, patch: Partial<Pick<LabOrder, 'result' | 'unit' | 'refRange' | 'critical' | 'resultTime' | 'reportDataUrl' | 'status'>>) => void;
  /** Save a result (values, report, notes). Creates the order first if the server has never seen it,
   *  e.g. a test written in a consultation's Investigations box. */
  saveLabResult: (lab: LabOrder, patch: Partial<LabOrder>) => void;
  /** A test ordered by mistake that nobody has started: off the list (and out of its consultation's Investigations). */
  removeLabOrder: (lab: LabOrder) => Promise<void>;
  setNursingNotes: (patientId: string, notes: NursingNote[]) => void;
  addNursingNote: (note: NursingNote) => void;
  setChatMessages: (patientId: string, msgs: ChatMessage[]) => void;
  addChatMessage: (msg: ChatMessage) => void;
  setMAREntries: (patientId: string, entries: MAREntry[]) => void;
  /** Records one dose (given / held / refused) for the whole care team. */
  addMAREntry: (entry: MAREntry) => void;
  loadClinicMAR: () => Promise<void>;
  setQueue: (q: QueueEntry[]) => void;
  setBeds: (b: Bed[]) => void;
  setStaff: (s: Staff[]) => void;
  setBills: (b: Bill[]) => void;
  setActivePatient: (id: string | null) => void;
  toggleSidebar: () => void;
  toggleMobileSidebar: () => void;
  closeMobileSidebar: () => void;
  openQuickRegister: () => void;
  closeQuickRegister: () => void;
  openQuickRxModal: () => void;
  closeQuickRxModal: () => void;
  showToast: (msg: string, type?: Toast['type']) => void;
  removeToast: (id: string) => void;
  addVisit: (v: VisitRecord) => void;
  setPatientVisits: (patientId: string, visitList: VisitRecord[]) => void;
  /** Mark a visit saved twice as a duplicate (or undo it). Never deletes. */
  setVisitDuplicate: (visit: VisitRecord, duplicate: boolean) => Promise<void>;
  updateVisit: (id: string, patch: Partial<VisitRecord>) => void;
  /** Copies server-owned fields (createdAt, editCount, addenda) onto the local visit. */
  mergeVisitMeta: (saved: VisitRecord) => void;
  addVisitAddendum: (visitId: string, patientId: string, text: string, by: string) => void;
  addAppointment: (a: AppointmentEntry) => void;
  updateAppointment: (id: string, patch: Partial<AppointmentEntry>) => void;
  /** Doctor confirms a phone/video consult was paid (or waives it): releases the prescription to the patient. */
  settleConsultPayment: (id: string, action: 'received' | 'waive') => Promise<void>;
  setTodayAvailability: (a: DoctorAvailability | null) => void;
  assignNurse: (patientId: string, nurseId: number, nurseName: string) => void;
  addNursingPhoto: (photo: NursingPhoto) => void;
  addBookingSlot: (slot: BookingSlot) => void;
  updateBookingSlot: (id: string, patch: Partial<BookingSlot>) => void;
  loadDemo: (doctorName?: string, doctorId?: number) => void;
  resetStore: () => void;
  /** Pull the clinic's lists from the server. Skipped when the server says nothing changed, unless forced. */
  syncFromBackend: (opts?: { force?: boolean }) => Promise<void>;
  refreshAppointments: () => Promise<void>;
  outbox: OutboxOp[];
  enqueueOutbox: (op: Omit<OutboxOp, 'failedAt'>) => void;
  flushOutbox: () => Promise<void>;
  recoverable: OutboxOp[];
  recoverUnsynced: () => Promise<void>;
  dismissRecoverable: () => void;
  forgetPatient: (id: string) => void;
}

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

// A write that never reached the server. Persisted, so it survives a reload
// and is retried on the next successful sync. Only genuinely-failed writes go
// in here — we never re-push records the server simply doesn't have, since
// that would resurrect anything deleted from another device.
export interface OutboxOp {
  key: string;                   // stable record identity, e.g. "prescription:RX123"
  method: 'post' | 'patch';
  path: string;
  body: unknown;
  label: string;
  failedAt: string;
}

const now = () => new Date().toISOString();
const id = () => Math.random().toString(36).slice(2, 9);

const DEMO_PATIENTS: Patient[] = [
  { id: 'P001', name: 'Ramesh Kumar', age: 62, gender: 'M', mrn: 'MRN-001', phone: '9876543210', bloodGroup: 'A+', status: 'IPD', ward: 'Cardiology', bed: 'C-04', admitDate: '2026-06-01', diagnosis: 'Hypertensive Urgency, IHD', attendingDoctor: 'Dr. Arjun Mehta', attendingDoctorId: 1, priority: 'Critical', allergies: ['Penicillin'], insurance: 'Star Health' },
  { id: 'P002', name: 'Sunita Devi', age: 45, gender: 'F', mrn: 'MRN-002', phone: '9123456780', bloodGroup: 'B+', status: 'IPD', ward: 'Medicine', bed: 'M-07', admitDate: '2026-06-02', diagnosis: 'Diabetic Ketoacidosis', attendingDoctor: 'Dr. Arjun Mehta', attendingDoctorId: 1, priority: 'High', allergies: [], insurance: 'CGHS' },
  { id: 'P003', name: 'Vikram Singh', age: 35, gender: 'M', mrn: 'MRN-003', status: 'OPD', diagnosis: 'Fever with chills, R/O Malaria', attendingDoctor: 'Dr. Arjun Mehta', attendingDoctorId: 1, priority: 'Medium', allergies: [] },
  { id: 'P004', name: 'Meena Patel', age: 55, gender: 'F', mrn: 'MRN-004', bloodGroup: 'O+', status: 'IPD', ward: 'ICU', bed: 'ICU-02', admitDate: '2026-05-30', diagnosis: 'Septic Shock, Post-op', attendingDoctor: 'Dr. Arjun Mehta', attendingDoctorId: 1, priority: 'Critical', allergies: ['Sulfa'], insurance: 'Mediclaim' },
  { id: 'P005', name: 'Arun Joshi', age: 28, gender: 'M', mrn: 'MRN-005', status: 'OPD', diagnosis: 'Acute Gastroenteritis', attendingDoctor: 'Dr. Arjun Mehta', attendingDoctorId: 1, priority: 'Stable', allergies: [] },
  { id: 'P006', name: 'Kavitha Rao', age: 70, gender: 'F', mrn: 'MRN-006', bloodGroup: 'AB+', status: 'OPD', admitDate: '2026-05-25', diagnosis: 'COPD Exacerbation', attendingDoctor: 'Dr. Arjun Mehta', attendingDoctorId: 1, priority: 'Stable', allergies: [] },
];

const DEMO_VITALS: Record<string, Vitals[]> = {
  P001: [
    { id: 'V1', patientId: 'P001', time: '2026-06-04T08:00:00', recordedBy: 'Priya Sharma', bp: '178/105', pulse: 98, temp: 98.6, spo2: 96, rr: 18, alert: true },
    { id: 'V2', patientId: 'P001', time: '2026-06-04T12:00:00', recordedBy: 'Priya Sharma', bp: '162/98', pulse: 88, temp: 98.8, spo2: 97, rr: 16 },
    { id: 'V3', patientId: 'P001', time: '2026-06-04T16:00:00', recordedBy: 'Priya Sharma', bp: '148/92', pulse: 82, temp: 98.4, spo2: 98, rr: 16 },
  ],
  P002: [
    { id: 'V4', patientId: 'P002', time: '2026-06-04T08:00:00', recordedBy: 'Priya Sharma', bp: '110/70', pulse: 112, temp: 100.2, spo2: 95, rr: 22, sugar: 450, alert: true },
    { id: 'V5', patientId: 'P002', time: '2026-06-04T12:00:00', recordedBy: 'Priya Sharma', bp: '118/74', pulse: 102, temp: 99.4, spo2: 97, rr: 18, sugar: 310 },
  ],
  P004: [
    { id: 'V6', patientId: 'P004', time: '2026-06-04T08:00:00', recordedBy: 'Priya Sharma', bp: '90/60', pulse: 122, temp: 103.2, spo2: 91, rr: 28, gcs: 12, alert: true },
  ],
};

const DEMO_RX: Record<string, Medication[]> = {
  P001: [
    { id: 'RX1', drug: 'Tab. Amlodipine', dose: '5mg', route: 'Oral', frequency: 'OD', duration: 'Continued', instructions: 'With food', prescribedBy: 'Dr. Arjun Mehta', time: '2026-06-01T08:15:00', status: 'active' },
    { id: 'RX2', drug: 'Tab. Metoprolol', dose: '50mg', route: 'Oral', frequency: 'BD', duration: 'Continued', instructions: 'With food', prescribedBy: 'Dr. Arjun Mehta', time: '2026-06-01T08:15:00', status: 'active' },
    { id: 'RX3', drug: 'Tab. Aspirin', dose: '75mg', route: 'Oral', frequency: 'OD', duration: 'Continued', instructions: 'After food', prescribedBy: 'Dr. Arjun Mehta', time: '2026-06-01T08:15:00', status: 'active' },
    { id: 'RX4', drug: 'Inj. Lasix', dose: '40mg', route: 'IV', frequency: 'BD', duration: '3 days', prescribedBy: 'Dr. Arjun Mehta', time: '2026-06-01T08:15:00', status: 'active' },
  ],
  P002: [
    { id: 'RX5', drug: 'Inj. Actrapid', dose: '4 units', route: 'SC', frequency: 'Per sliding scale', duration: '24h', prescribedBy: 'Dr. Arjun Mehta', time: '2026-06-02T09:00:00', status: 'active' },
    { id: 'RX6', drug: 'IV Fluids NS', dose: '500ml', route: 'IV', frequency: 'Q8H', duration: '24h', prescribedBy: 'Dr. Arjun Mehta', time: '2026-06-02T09:00:00', status: 'active' },
  ],
};

const DEMO_LABS: Record<string, LabOrder[]> = {
  P001: [
    { id: 'L1', patientId: 'P001', testName: 'CBC', orderedBy: 'Dr. Arjun Mehta', orderedAt: '2026-06-01T08:30:00', status: 'resulted', result: 'WBC 11.2, Hb 11.4, Plt 220', refRange: 'Normal', unit: 'g/dL' },
    { id: 'L2', patientId: 'P001', testName: 'Lipid Profile', orderedBy: 'Dr. Arjun Mehta', orderedAt: '2026-06-01T08:30:00', status: 'resulted', result: 'LDL 142, HDL 38, TG 198', critical: true },
    { id: 'L3', patientId: 'P001', testName: 'ECG', orderedBy: 'Dr. Arjun Mehta', orderedAt: '2026-06-04T10:00:00', status: 'ordered' },
  ],
  P002: [
    { id: 'L4', patientId: 'P002', testName: 'Blood Sugar', orderedBy: 'Dr. Arjun Mehta', orderedAt: '2026-06-02T09:00:00', status: 'resulted', result: '450', unit: 'mg/dL', refRange: '70-140', critical: true },
    { id: 'L5', patientId: 'P002', testName: 'ABG', orderedBy: 'Dr. Arjun Mehta', orderedAt: '2026-06-02T09:00:00', status: 'processing' },
  ],
};

const DEMO_NOTES: Record<string, NursingNote[]> = {
  P001: [
    { id: 'N1', patientId: 'P001', time: '2026-06-04T08:15:00', by: 'Priya Sharma', type: 'Assessment', note: 'Patient alert, oriented x3. BP elevated. IV access patent. Foley in situ, draining clear urine.' },
    { id: 'N2', patientId: 'P001', time: '2026-06-04T12:20:00', by: 'Priya Sharma', type: 'Medication', note: 'IV Lasix 40mg given as ordered. Urine output 200ml in 2h post-dose.' },
  ],
  P004: [
    { id: 'N3', patientId: 'P004', time: '2026-06-04T08:05:00', by: 'Priya Sharma', type: 'Critical', note: 'Pt desaturating. O2 increased to 10L/min. Dr. Mehta informed. On Noradrenaline 0.3 mcg/kg/min.' },
  ],
};

const DEMO_CHAT: Record<string, ChatMessage[]> = {
  P001: [
    { id: 'C1', patientId: 'P001', senderId: 2, senderName: 'Priya Sharma', senderRole: 'nurse', message: 'BP still 178/105. IV Labetalol PRN order needed?', time: '2026-06-04T09:10:00' },
    { id: 'C2', patientId: 'P001', senderId: 1, senderName: 'Dr. Arjun Mehta', senderRole: 'doctor', message: 'Yes. Give Inj. Labetalol 20mg IV slow over 2 min. Repeat Q15m if BP > 170. Max 3 doses.', time: '2026-06-04T09:15:00', type: 'order' },
    { id: 'C3', patientId: 'P001', senderId: 2, senderName: 'Priya Sharma', senderRole: 'nurse', message: '1st dose given at 09:18. BP now 162/98 at 09:30. Continuing monitoring.', time: '2026-06-04T09:32:00' },
  ],
};

const DEMO_QUEUE: QueueEntry[] = [
  { id: 'Q1', patientId: 'Q-P1', patientName: 'Rohan Shah', token: 1, reason: 'Fever for 3 days', status: 'completed', registeredAt: '2026-06-04T09:00:00', assignedDoctor: 'Dr. Arjun Mehta' },
  { id: 'Q2', patientId: 'Q-P2', patientName: 'Deepa Nair', token: 2, reason: 'Follow-up HTN', status: 'in-progress', registeredAt: '2026-06-04T09:15:00', assignedDoctor: 'Dr. Arjun Mehta', waitMins: 35 },
  { id: 'Q3', patientId: 'Q-P3', patientName: 'Manish Verma', token: 3, reason: 'Back pain', status: 'waiting', registeredAt: '2026-06-04T09:45:00', waitMins: 20 },
  { id: 'Q4', patientId: 'Q-P4', patientName: 'Lalita Gupta', token: 4, reason: 'Diabetes review', status: 'waiting', registeredAt: '2026-06-04T10:00:00', waitMins: 5 },
  { id: 'Q5', patientId: 'Q-P5', patientName: 'Suresh Pillai', token: 5, reason: 'Chest pain — urgent', status: 'waiting', registeredAt: '2026-06-04T10:20:00', waitMins: 2 },
];

const DEMO_BEDS: Bed[] = [
  { id: 'B1', number: 'C-01', ward: 'Cardiology', type: 'General', status: 'occupied', patientId: 'P-X', patientName: 'Other Patient' },
  { id: 'B2', number: 'C-02', ward: 'Cardiology', type: 'General', status: 'available' },
  { id: 'B3', number: 'C-03', ward: 'Cardiology', type: 'Private', status: 'available' },
  { id: 'B4', number: 'C-04', ward: 'Cardiology', type: 'General', status: 'occupied', patientId: 'P001', patientName: 'Ramesh Kumar' },
  { id: 'B5', number: 'ICU-01', ward: 'ICU', type: 'ICU', status: 'occupied' },
  { id: 'B6', number: 'ICU-02', ward: 'ICU', type: 'ICU', status: 'occupied', patientId: 'P004', patientName: 'Meena Patel' },
  { id: 'B7', number: 'ICU-03', ward: 'ICU', type: 'ICU', status: 'available' },
  { id: 'B8', number: 'M-07', ward: 'Medicine', type: 'Semi-Private', status: 'occupied', patientId: 'P002', patientName: 'Sunita Devi' },
];

const DEMO_STAFF: Staff[] = [
  { id: 1, name: 'Dr. Arjun Mehta', role: 'doctor', email: 'arjun@vyasa.health', phone: '9876500001', department: 'Medicine', specialty: 'Internal Medicine', shift: 'Day', status: 'active' },
  { id: 2, name: 'Priya Sharma', role: 'nurse', email: 'priya@vyasa.health', phone: '9876500002', department: 'ICU', shift: 'Day', status: 'active' },
  { id: 3, name: 'Ravi Kumar', role: 'pharmacist', email: 'ravi@vyasa.health', phone: '9876500003', department: 'Pharmacy', shift: 'Day', status: 'active' },
  { id: 4, name: 'Sunita Rao', role: 'labtech', email: 'sunita@vyasa.health', phone: '9876500004', department: 'Laboratory', shift: 'Day', status: 'active' },
  { id: 5, name: 'Dr. Preethi Nair', role: 'doctor', email: 'preethi@vyasa.health', phone: '9876500005', department: 'Surgery', specialty: 'General Surgery', shift: 'Night', status: 'active' },
  { id: 6, name: 'Anand Kumar', role: 'nurse', email: 'anand@vyasa.health', phone: '9876500006', department: 'Medicine', shift: 'Night', status: 'off-duty' },
];

const EMPTY_STATE = {
  patients: [] as Patient[],
  alerts: [] as Alert[],
  vitals: {} as Record<string, Vitals[]>,
  prescriptions: {} as Record<string, Medication[]>,
  labOrders: {} as Record<string, LabOrder[]>,
  nursingNotes: {} as Record<string, NursingNote[]>,
  chatMessages: {} as Record<string, ChatMessage[]>,
  marEntries: {} as Record<string, MAREntry[]>,
  queue: [] as QueueEntry[],
  beds: [] as Bed[],
  staff: [] as Staff[],
  bills: [] as Bill[],
  visits: {} as Record<string, VisitRecord[]>,
  voidedVisits: {} as Record<string, VisitRecord[]>,
  appointments: [] as AppointmentEntry[],
  nursingPhotos: {} as Record<string, NursingPhoto[]>,
  bookingSlots: [] as BookingSlot[],
  todayAvailability: null as DoctorAvailability | null,
  activePatientId: null as string | null,
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  quickRegisterOpen: false,
  quickRxModalOpen: false,
  toasts: [] as Toast[],
  outbox: [] as OutboxOp[],
  recoverable: [] as OutboxOp[],
};

// ─── Saving to the server ─────────────────────────────────────────────────────
// Every clinical write goes through here. It is sent now if possible; if the
// network or the server is down, or the session has expired, it is queued on
// this device (outbox) and sent again on the next sync. Only a write the
// server deliberately refuses is not queued — and that is said out loud.
type StoreGet = () => AppState;
function persistWrite(get: StoreGet, op: Omit<OutboxOp, 'failedAt'>, onSaved?: (res: unknown) => void) {
  void (async () => {
    const { isApiEnabled, api, withRetry } = await import('@/lib/api');
    if (!isApiEnabled()) {
      // Signed out or session expired: keep it for the next sign-in (demo data never leaves the device).
      const { useAuthStore } = await import('@/store/useAuthStore');
      if (!useAuthStore.getState().isDemo) get().enqueueOutbox(op);
      return;
    }
    withRetry(async () => {
      const res = op.method === 'patch' ? await api.patch(op.path, op.body) : await api.post(op.path, op.body);
      onSaved?.(res);
    }, op.label, () => get().enqueueOutbox(op),
    (e) => get().showToast(`${op.label} was not saved on the server: ${e instanceof Error ? e.message : 'refused'}`, 'error'));
  })();
}

/** Fields of an appointment the server decides (token, queue times, MRN …). */
function pickServer(a: Partial<AppointmentEntry>): Partial<AppointmentEntry> {
  const out: Partial<AppointmentEntry> = {};
  for (const k of ['status', 'token', 'checkedInAt', 'startedAt', 'completedAt', 'mrn', 'clinicId', 'clinicName', 'doctorId', 'paymentStatus', 'paymentRef', 'amountPaid', 'payFirstAmount', 'patientPhone'] as const) {
    if (a[k] !== undefined && a[k] !== null) (out as Record<string, unknown>)[k] = a[k];
  }
  return out;
}

function patientSnapshot(get: StoreGet, patientId: string) {
  const p = get().patients.find(x => x.id === patientId);
  return p ? { id: p.id, name: p.name, age: p.age, gender: p.gender, mrn: p.mrn, phone: p.phone } : undefined;
}

/** Signed in as a pharmacy / lab / patient (e.g. a doctor who switched into their clinic pharmacy). */
async function inPartnerWorkspace(): Promise<boolean> {
  const { useAuthStore } = await import('@/store/useAuthStore');
  const { isPortalRole } = await import('@/lib/portal');
  return isPortalRole(useAuthStore.getState().user?.role);
}

/** Fingerprint of the server lists this tab last pulled in full ('' = pull next time). */
let lastStamp = '';

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
  ...EMPTY_STATE,

  setPatients: (p) => set({ patients: p }),
  upsertPatient: (p) => {
    set(s => ({
      patients: s.patients.find(x => x.id === p.id)
        ? s.patients.map(x => x.id === p.id ? p : x)
        : [...s.patients, p]
    }));
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      withRetry(
        async () => {
          // The server issues the MRN for a new patient; take its copy.
          const saved = await api.post<Patient>('/patients', p);
          if (saved?.mrn && saved.mrn !== p.mrn) {
            set(s => ({ patients: s.patients.map(x => x.id === p.id ? { ...x, mrn: saved.mrn } : x) }));
          }
          // Admitted without a bed: the server gives the first free one — show it here too.
          if (saved?.bed && !p.bed) {
            set(s => ({ patients: s.patients.map(x => x.id === p.id ? { ...x, bed: saved.bed, ward: saved.ward ?? x.ward } : x) }));
            get().showToast(`${p.name} was given ${saved.ward ? `${saved.ward}, ` : ''}a free bed`, 'success');
          }
        },
        'patient',
        () => get().enqueueOutbox({ key: `patient:${p.id}`, method: 'post', path: '/patients', body: p, label: 'Patient' }),
        (e) => {
          // 410: someone deleted this patient. Don't resurrect it locally either.
          if ((e as { status?: number })?.status === 410) get().forgetPatient(p.id);
          else get().showToast(`Patient not saved: ${e instanceof Error ? e.message : 'rejected by server'}`, 'error');
        },
      );
    });
  },
  setAlerts: (a) => set({ alerts: a }),
  addAlert: (a) => set(s => ({ alerts: [a, ...s.alerts] })),
  acknowledgeAlert: (id) => set(s => ({
    alerts: s.alerts.map(a => a.id === id ? { ...a, acknowledged: true } : a)
  })),
  setVitals: (pid, v) => set(s => ({ vitals: { ...s.vitals, [pid]: v } })),
  removeVitals: async (pid, id) => {
    const before = get().vitals[pid] ?? [];
    const queued = get().outbox.some(o => o.key === `vitals:${id}`);
    set(s => ({ vitals: { ...s.vitals, [pid]: before.filter(v => v.id !== id) }, outbox: s.outbox.filter(o => o.key !== `vitals:${id}`) }));
    if (queued) return null; // never reached the server: dropping it here is enough
    try {
      const { api } = await import('@/lib/api');
      await api.del(`/vitals/${encodeURIComponent(id)}`);
      return null;
    } catch (e) {
      set(s => ({ vitals: { ...s.vitals, [pid]: before } }));
      return e instanceof Error ? e.message : 'Could not delete the reading';
    }
  },
  addVitals: (v) => {
    // Entered now (the server keeps its own time); lets a mistake be deleted straight away.
    const earlier = (get().vitals[v.patientId] ?? []).find(x => x.id === v.id);
    v = { ...v, createdAt: v.createdAt ?? earlier?.createdAt ?? new Date().toISOString() };
    set(s => ({
      // The same reading saved again (a consultation re-saved) replaces itself.
      vitals: { ...s.vitals, [v.patientId]: [v, ...(s.vitals[v.patientId] || []).filter(x => x.id !== v.id)] }
    }));
    persistWrite(get, { key: `vitals:${v.id}`, method: 'post', path: '/vitals', body: v, label: 'Vitals' });
    import('@/lib/socket').then(({ emitVitalsUpdate }) => emitVitalsUpdate(v)).catch(() => {});
  },
  setPrescriptions: (pid, rx) => set(s => ({ prescriptions: { ...s.prescriptions, [pid]: rx } })),
  addPrescription: (rx) => {
    // Silently drop prescriptions with no patientId — they can never be displayed
    if (!rx.patientId) { console.warn('[addPrescription] missing patientId, skipping'); return; }
    set(s => ({
      prescriptions: { ...s.prescriptions, [rx.patientId!]: [rx, ...(s.prescriptions[rx.patientId!] || [])] }
    }));
    const body = { ...rx, patient: patientSnapshot(get, rx.patientId!) };
    persistWrite(get, { key: `prescription:${rx.id}`, method: 'post', path: '/prescriptions', body, label: 'Prescription' });
  },
  saveConsultMedicines: (c) => {
    // Shown at once; the server's answer (real ids, what it replaced) takes over when it arrives.
    const at = c.time;
    const written = new Set(c.meds.map(m => drugKey(m.drug)));
    const stop = new Set(c.stop.map(x => x.id));
    const list = (get().prescriptions[c.patientId] ?? []).map(r => {
      const running = r.status === 'active' || r.status === 'held';
      if (!running) return r;
      const k = drugKey(r.drug);
      if (r.visitId === c.visitId) return written.has(k) ? r : { ...r, status: 'discontinued' as const, statusNote: 'Taken off when the consultation was edited', statusAt: at };
      if (written.has(k)) return { ...r, status: 'discontinued' as const, statusNote: 'Changed at consultation', statusBy: c.prescribedBy, statusAt: at };
      if (stop.has(r.id)) return { ...r, status: 'discontinued' as const, statusNote: c.stop.find(x => x.id === r.id)?.note || 'Stopped at consultation', statusBy: c.prescribedBy, statusAt: at };
      return r;
    });
    const mine = new Set(list.filter(r => r.visitId === c.visitId && r.status === 'active').map(r => drugKey(r.drug)));
    const added: Medication[] = c.meds.filter(m => !mine.has(drugKey(m.drug))).map((m, i) => ({
      id: `pending-${c.visitId}-${i}`, patientId: c.patientId, visitId: c.visitId, kind: 'opd', ...m,
      prescribedBy: c.prescribedBy, time: at, status: 'active',
    }));
    set(s => ({ prescriptions: { ...s.prescriptions, [c.patientId]: [...added, ...list] } }));
    persistWrite(get, {
      key: `consult-rx:${c.visitId}`, method: 'post', path: '/prescriptions/consult', label: 'Prescription',
      body: { ...c, patient: patientSnapshot(get, c.patientId) },
    }, res => {
      if (Array.isArray(res)) set(s => ({ prescriptions: { ...s.prescriptions, [c.patientId]: res.map(r => rxFromRow(r as Record<string, unknown>)) } }));
    });
  },
  saveRoundMedicines: (c) => {
    // The chart changes on screen at once (same rules as the server); the server's list takes over when it answers.
    const at = c.time;
    const by = c.prescribedBy;
    const acts = new Map(c.actions.map(a => [a.id, a]));
    const added: Medication[] = [];
    let list = (get().prescriptions[c.patientId] ?? []).map(r => {
      const a = acts.get(r.id);
      if (!a || !(r.status === 'active' || r.status === 'held')) return r;
      if (a.act === 'hold') return r.status === 'active' ? { ...r, status: 'held' as const, statusNote: a.note ?? '', statusBy: by, statusAt: at } : r;
      if (a.act === 'resume') return r.status === 'held' ? { ...r, status: 'active' as const, statusNote: a.note || 'Resumed', statusBy: by, statusAt: at } : r;
      if (a.act === 'stop') return { ...r, status: 'discontinued' as const, statusNote: a.note || 'Stopped on the round', statusBy: by, statusAt: at };
      if (a.act !== 'change') return r;
      added.push({ ...r, id: `pending-${c.visitId}-c-${r.id}`, visitId: c.visitId, kind: 'ipd', dose: a.dose, route: a.route, frequency: a.frequency, duration: a.duration, instructions: a.instructions, prescribedBy: by, time: at, status: 'active', statusNote: '', statusBy: '', statusAt: null, replaces: r.id, endsOn: null });
      return { ...r, status: 'discontinued' as const, statusNote: `Changed to ${[a.dose, a.frequency].filter(Boolean).join(' ')}`, statusBy: by, statusAt: at };
    });
    c.meds.forEach((m, i) => {
      const k = drugKey(m.drug);
      const running = [...added, ...list].find(r => (r.status === 'active' || r.status === 'held') && drugKey(r.drug) === k);
      if (running && running.dose.toLowerCase() === m.dose.toLowerCase() && (running.frequency ?? '').toLowerCase() === m.frequency.toLowerCase()) return;
      if (running) list = list.map(r => (r.id === running.id ? { ...r, status: 'discontinued' as const, statusNote: `Changed to ${[m.dose, m.frequency].filter(Boolean).join(' ')}`, statusBy: by, statusAt: at } : r));
      added.push({ id: `pending-${c.visitId}-n-${i}`, patientId: c.patientId, visitId: c.visitId, kind: 'ipd', ...m, prescribedBy: by, time: at, status: 'active', replaces: running?.id ?? null });
    });
    set(s => ({ prescriptions: { ...s.prescriptions, [c.patientId]: [...added, ...list] } }));
    persistWrite(get, {
      key: `round-rx:${c.visitId}`, method: 'post', path: '/prescriptions/round', label: 'Ward round medicines',
      body: { ...c, patient: patientSnapshot(get, c.patientId) },
    }, res => {
      const rows = (res as { prescriptions?: unknown } | null)?.prescriptions;
      if (Array.isArray(rows)) set(s => ({ prescriptions: { ...s.prescriptions, [c.patientId]: rows.map(r => rxFromRow(r as Record<string, unknown>)) } }));
    });
  },
  setLabOrders: (pid, labs) => set(s => ({ labOrders: { ...s.labOrders, [pid]: labs } })),
  addLabOrder: (lab) => {
    set(s => ({ labOrders: { ...s.labOrders, [lab.patientId]: [lab, ...(s.labOrders[lab.patientId] || [])] } }));
    persistWrite(get, { key: `lab:${lab.id}`, method: 'post', path: '/labs', body: lab, label: 'Lab order' });
  },
  updateLabResult: (id, patientId, patch) => {
    set(s => ({
      labOrders: {
        ...s.labOrders,
        [patientId]: (s.labOrders[patientId] || []).map(l => l.id === id ? { ...l, ...patch } : l),
      },
    }));
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      withRetry(() => api.patch(`/labs/${id}/result`, {
        result: patch.result,
        unit: patch.unit,
        refRange: patch.refRange,
        critical: patch.critical,
        resultTime: patch.resultTime,
        reportDataUrl: patch.reportDataUrl,
        status: patch.status ?? 'resulted',
      }), 'lab result', () =>
        get().enqueueOutbox({ key: `labresult:${id}`, method: 'patch', path: `/labs/${id}/result`, body: {
          result: patch.result, unit: patch.unit, refRange: patch.refRange,
          critical: patch.critical, resultTime: patch.resultTime,
          reportDataUrl: patch.reportDataUrl, status: patch.status ?? 'resulted',
        }, label: 'Lab result' })
      );
    });
  },
  removeLabOrder: async (lab) => {
    const waiting = get().outbox.some(o => o.key === `lab:${lab.id}`);
    let visitId: string | null = null, investigation: string | undefined;
    // Never reached the server: dropping it here is enough.
    if (!waiting) {
      const { api } = await import('@/lib/api');
      const r = await api.del<{ ok: true; visitId: string | null; investigation?: string }>(`/labs/${encodeURIComponent(lab.id)}`);
      visitId = r.visitId; investigation = r.investigation;
    }
    set(s => ({
      labOrders: { ...s.labOrders, [lab.patientId]: (s.labOrders[lab.patientId] ?? []).filter(l => l.id !== lab.id) },
      outbox: s.outbox.filter(o => o.key !== `lab:${lab.id}` && o.key !== `labresult:${lab.id}`),
      // The consultation's Investigations as the server now has them.
      visits: visitId && investigation !== undefined
        ? { ...s.visits, [lab.patientId]: (s.visits[lab.patientId] ?? []).map(v => v.id === visitId ? { ...v, investigation } : v) }
        : s.visits,
    }));
  },
  saveLabResult: (lab, patch) => {
    const known = (get().labOrders[lab.patientId] || []).some(l => l.id === lab.id);
    // The report file stays out of the persisted store; the list only needs to know one exists.
    const { reportDataUrl, ...rest } = patch;
    if (reportDataUrl) import('@/lib/labs').then(m => m.cacheReport(lab.id, reportDataUrl));
    const localPatch: Partial<LabOrder> = { ...rest, ...(reportDataUrl !== undefined ? { hasReport: !!reportDataUrl } : {}) };
    set(s => {
      const list = s.labOrders[lab.patientId] || [];
      const next = known
        ? list.map(l => l.id === lab.id ? { ...l, ...localPatch, reportDataUrl: undefined } : l)
        : [{ ...lab, ...localPatch, reportDataUrl: undefined }, ...list];
      return { labOrders: { ...s.labOrders, [lab.patientId]: next } };
    });
    // Only fields actually being changed are sent, so the server keeps the rest (e.g. an earlier report).
    const body: Record<string, unknown> = {};
    for (const k of ['result', 'unit', 'refRange', 'critical', 'params', 'notes', 'labName', 'reportDate', 'reportDataUrl', 'resultTime', 'status'] as const) {
      if (k in patch) body[k] = patch[k as keyof LabOrder] ?? null;
    }
    body.status = patch.status ?? 'resulted';
    body.resultTime = patch.resultTime ?? new Date().toISOString();
    const order = { id: lab.id, patientId: lab.patientId, testName: lab.testName, panel: lab.panel, orderedBy: lab.orderedBy,
      orderedAt: lab.orderedAt, status: 'ordered', urgency: lab.urgency };
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      withRetry(async () => {
        // Creating is a no-op if the order already exists, so a missing order can never swallow the result.
        await api.post('/labs', order);
        await api.patch(`/labs/${lab.id}/result`, body);
      }, 'lab result', () => {
        get().enqueueOutbox({ key: `lab:${lab.id}`, method: 'post', path: '/labs', body: order, label: 'Lab order' });
        get().enqueueOutbox({ key: `labresult:${lab.id}`, method: 'patch', path: `/labs/${lab.id}/result`, body, label: 'Lab result' });
      }, () => get().showToast(`Could not save the ${lab.testName} result. Please try again.`, 'error'));
    });
  },
  setNursingNotes: (pid, notes) => set(s => ({ nursingNotes: { ...s.nursingNotes, [pid]: notes } })),
  addNursingNote: (note) => {
    set(s => ({
      nursingNotes: { ...s.nursingNotes, [note.patientId]: [note, ...(s.nursingNotes[note.patientId] || [])] }
    }));
    persistWrite(get, { key: `note:${note.id}`, method: 'post', path: '/nursing-notes', body: note, label: 'Nursing note' });
  },
  addMAREntry: (entry) => {
    set(s => ({ marEntries: { ...s.marEntries, [entry.patientId]: [entry, ...(s.marEntries[entry.patientId] || [])] } }));
    persistWrite(get, { key: `mar:${entry.id}`, method: 'post', path: '/mar', body: entry, label: 'Medication record' });
  },
  loadClinicMAR: async () => {
    const { isApiEnabled, api } = await import('@/lib/api');
    if (!isApiEnabled()) return;
    try {
      const rows = await api.get<MAREntry[]>('/mar/clinic');
      const byPatient: Record<string, MAREntry[]> = {};
      for (const r of rows) (byPatient[r.patientId] ??= []).push(r);
      // Keep doses recorded on this device that have not reached the server yet.
      const pending = new Set(get().outbox.filter(o => o.key.startsWith('mar:')).map(o => o.key.slice(4)));
      for (const [pid, list] of Object.entries(get().marEntries)) {
        const local = list.filter(m => pending.has(m.id));
        if (local.length) byPatient[pid] = [...local, ...(byPatient[pid] ?? [])];
      }
      set(s => ({ marEntries: { ...s.marEntries, ...byPatient } }));
    } catch { /* keep what we have */ }
  },
  setChatMessages: (pid, msgs) => set(s => ({ chatMessages: { ...s.chatMessages, [pid]: msgs } })),
  addChatMessage: (msg) => set(s => ({
    chatMessages: { ...s.chatMessages, [msg.patientId]: [...(s.chatMessages[msg.patientId] || []), msg] }
  })),
  setMAREntries: (pid, entries) => set(s => ({ marEntries: { ...s.marEntries, [pid]: entries } })),
  setQueue: (q) => set({ queue: q }),
  setBeds: (b) => set({ beds: b }),
  setStaff: (s2) => set({ staff: s2 }),
  setBills: (b) => set({ bills: b }),
  setActivePatient: (id) => set({ activePatientId: id }),
  toggleSidebar: () => set(s => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleMobileSidebar: () => set(s => ({ mobileSidebarOpen: !s.mobileSidebarOpen })),
  closeMobileSidebar: () => set({ mobileSidebarOpen: false }),
  openQuickRegister: () => set({ quickRegisterOpen: true, mobileSidebarOpen: false }),
  closeQuickRegister: () => set({ quickRegisterOpen: false }),
  openQuickRxModal: () => set({ quickRxModalOpen: true, mobileSidebarOpen: false }),
  closeQuickRxModal: () => set({ quickRxModalOpen: false }),

  showToast: (message, type = 'info') => {
    const toastId = id();
    set(s => ({ toasts: [...s.toasts, { id: toastId, message, type }] }));
    setTimeout(() => get().removeToast(toastId), 4000);
  },
  removeToast: (toastId) => set(s => ({ toasts: s.toasts.filter(t => t.id !== toastId) })),

  addAppointment: (a) => {
    set(s => ({ appointments: [...s.appointments, a] }));
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      // The server issues the token and may correct the clinic/doctor: take its copy.
      withRetry(async () => {
        const saved = await api.post<Partial<AppointmentEntry>>('/appointments', a);
        if (saved?.id) set(s => ({ appointments: s.appointments.map(x => x.id === a.id ? { ...x, ...pickServer(saved) } : x) }));
      }, 'appointment', () =>
        get().enqueueOutbox({ key: `appointment:${a.id}`, method: 'post', path: '/appointments', body: a, label: 'Appointment' })
      );
    });
  },
  updateAppointment: (id, patch) => {
    set(s => ({ appointments: s.appointments.map(a => a.id === id ? { ...a, ...patch } : a) }));
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      withRetry(async () => {
        const saved = await api.patch<Partial<AppointmentEntry>>(`/appointments/${id}`, patch);
        if (saved?.id) set(s => ({ appointments: s.appointments.map(x => x.id === id ? { ...x, ...pickServer(saved) } : x) }));
      }, 'appointment update', () =>
        get().enqueueOutbox({ key: `appointment-update:${id}`, method: 'patch', path: `/appointments/${id}`, body: patch, label: 'Appointment update' })
      );
    });
  },
  settleConsultPayment: async (id, action) => {
    const { api } = await import('@/lib/api');
    const saved = await api.post<Partial<AppointmentEntry>>(`/appointments/${encodeURIComponent(id)}/payment`, { action });
    set(s => ({ appointments: s.appointments.map(a => a.id === id ? { ...a, ...pickServer(saved) } : a) }));
  },
  refreshAppointments: async () => {
    const { isApiEnabled, api } = await import('@/lib/api');
    if (!isApiEnabled()) return;
    try {
      const { localDate } = await import('@/lib/utils');
      const today = localDate();

      const [apts, rawBookings] = await Promise.all([
        api.get<AppointmentEntry[]>('/appointments'),
        api.get<Array<{
          id: number; patient_name: string; patient_age: number | null;
          patient_phone: string | null; patient_gender: string | null;
          preferred_date: string | null; preferred_time: string | null;
          reason: string | null; clinic_id: string | null; clinic_name?: string | null;
          created_at: string;
        }>>('/booking-requests?status=pending').catch(() => [] as never[]),
      ]);

      // Today's pending bookings → shown as scheduled appointments so doctor can Confirm immediately
      type AppStatus = AppointmentEntry['status'];
      const confirmedNums = new Set(apts.filter(a => a.id.startsWith('BOOK-')).map(a => a.id.split('-')[1]));
      const bookingApts: AppointmentEntry[] = rawBookings
        .filter(b => b.preferred_date === today && !confirmedNums.has(String(b.id)))
        .map(b => ({
          id: `BR-${b.id}`,
          patientId: '' as string,
          patientName: b.patient_name,
          patientAge: b.patient_age ?? undefined,
          patientGender: b.patient_gender ?? 'M',
          patientPhone: b.patient_phone ?? undefined,
          clinicId: b.clinic_id ?? '',
          clinicName: b.clinic_name ?? undefined,
          date: today,
          time: b.preferred_time ?? '09:00',
          reason: b.reason ?? 'Booking Request',
          status: 'scheduled' as AppStatus,
          createdAt: b.created_at,
          doctorName: undefined,
        }));

      set({ appointments: [...apts, ...bookingApts] });
    } catch { /* silently ignore — stale data is acceptable */ }
  },
  setPatientVisits: (patientId, visitList) =>
    set(s => ({
      visits: { ...s.visits, [patientId]: visitList.filter(v => !v.voidedAt) },
      voidedVisits: { ...s.voidedVisits, [patientId]: visitList.filter(v => v.voidedAt) },
    })),

  setVisitDuplicate: async (visit, duplicate) => {
    const pid = visit.patientId;
    const move = (dup: boolean, v: VisitRecord) => set(s => {
      const rest = (l?: VisitRecord[]) => (l ?? []).filter(x => x.id !== v.id);
      return dup
        ? { visits: { ...s.visits, [pid]: rest(s.visits[pid]) }, voidedVisits: { ...s.voidedVisits, [pid]: [v, ...rest(s.voidedVisits[pid])] } }
        : { voidedVisits: { ...s.voidedVisits, [pid]: rest(s.voidedVisits[pid]) }, visits: { ...s.visits, [pid]: [v, ...rest(s.visits[pid])].sort((a, b) => b.date.localeCompare(a.date)) } };
    });
    const { api } = await import('@/lib/api');
    move(duplicate, { ...visit, voidedAt: duplicate ? new Date().toISOString() : null });
    try {
      const saved = await api.post<VisitRecord>(`/visits/${encodeURIComponent(visit.id)}/${duplicate ? 'void' : 'unvoid'}`, { reason: 'duplicate' });
      move(duplicate, { ...visit, voidedAt: saved?.voidedAt ?? null, voidedByName: saved?.voidedByName, voidedReason: saved?.voidedReason });
    } catch (e) {
      move(!duplicate, visit); // put it back as it was
      get().showToast(e instanceof Error ? e.message : 'Could not update the visit', 'error');
    }
  },

  addVisit: (v) => {
    // A saved consultation finishes this patient's visit in today's OPD — here
    // at once, and on the server (so every device) when the visit is saved.
    const today = localDate();
    const OPEN = ['scheduled', 'confirmed', 'checked-in', 'in-consult'];
    set(s => ({
      visits: { ...s.visits, [v.patientId]: [{ ...v, createdAt: v.createdAt ?? new Date().toISOString() }, ...(s.visits[v.patientId] ?? [])] },
      appointments: s.appointments.map(a => (a.patientId === v.patientId || a.id === v.patientId.replace(/^apt-/, '')) && a.date === today && OPEN.includes(a.status)
        ? { ...a, status: 'completed' as const } : a),
    }));
    // The patient travels with the consultation, so the server can create
    // them if their own upload never arrived — no consultation without a patient.
    const body = { ...v, patient: patientSnapshot(get, v.patientId) };
    persistWrite(get, { key: `visit:${v.id}`, method: 'post', path: '/visits', body, label: 'Consultation' },
      saved => {
        if ((saved as VisitRecord)?.id) get().mergeVisitMeta(saved as VisitRecord);
        // Phone / video consult with a fee: the patient was asked to pay; the prescription reaches them once paid.
        const pay = (saved as { paymentRequested?: { amount: number } | null })?.paymentRequested;
        if (pay) {
          get().showToast(`Payment request of ₹${pay.amount} sent to the patient — the prescription reaches them once you confirm payment`, 'info');
          void get().refreshAppointments();
        }
      });
  },
  updateVisit: (id, patch) => {
    let merged: VisitRecord | undefined;
    set(s => ({
      visits: Object.fromEntries(
        Object.entries(s.visits).map(([pid, list]) => [
          pid,
          list.map(v => {
            if (v.id !== id) return v;
            // An edit never moves the visit to a new date or resets its edit window.
            merged = { ...v, ...patch, date: v.date, createdAt: v.createdAt, doctorId: v.doctorId, doctorName: v.doctorName };
            return merged;
          }),
        ])
      ),
    }));
    if (!merged) return;
    // The whole visit is sent; the server keeps the previous version and
    // refuses edits by anyone but the author or after 24 hours (keeping the
    // refused text in the visit's history).
    const body = { ...merged, patient: patientSnapshot(get, merged.patientId) };
    persistWrite(get, { key: `visit:${id}`, method: 'post', path: '/visits', body, label: 'Consultation update' },
      saved => { if ((saved as VisitRecord)?.id) get().mergeVisitMeta(saved as VisitRecord); });
  },
  mergeVisitMeta: (saved) => set(s => {
    const list = s.visits[saved.patientId];
    if (!list) return {};
    return {
      visits: {
        ...s.visits,
        [saved.patientId]: list.map(v => v.id === saved.id
          ? { ...v, createdAt: saved.createdAt ?? v.createdAt, updatedAt: saved.updatedAt, editCount: saved.editCount, addenda: saved.addenda ?? v.addenda }
          : v),
      },
    };
  }),
  addVisitAddendum: (visitId, patientId, text, by) => {
    const entry = { id: `add-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, at: new Date().toISOString(), by };
    set(s => ({
      visits: { ...s.visits, [patientId]: (s.visits[patientId] ?? []).map(v => v.id === visitId ? { ...v, addenda: [...(v.addenda ?? []), entry] } : v) },
    }));
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      withRetry(() => api.post(`/visits/${visitId}/addenda`, entry), 'addendum', () =>
        get().enqueueOutbox({ key: `addendum:${entry.id}`, method: 'post', path: `/visits/${visitId}/addenda`, body: entry, label: 'Addendum' }),
      (e) => get().showToast(e instanceof Error ? e.message : 'Could not add the addendum.', 'error'));
    });
  },
  setTodayAvailability: (a) => set({ todayAvailability: a }),
  assignNurse: (patientId, nurseId, nurseName) => {
    set(s => ({
      patients: s.patients.map(p => p.id === patientId ? { ...p, assignedNurseId: nurseId, assignedNurseName: nurseName } : p),
      queue: s.queue.map(q => q.patientId === patientId ? { ...q, assignedNurse: nurseName } : q),
    }));
    import('@/lib/api').then(({ isApiEnabled, api, withRetry }) => {
      if (!isApiEnabled()) return;
      withRetry(() => api.patch(`/patients/${patientId}`, { assignedNurseId: nurseId, assignedNurseName: nurseName }), 'nurse assign', () =>
        get().enqueueOutbox({ key: `nurse-assign:${patientId}`, method: 'patch', path: `/patients/${patientId}`, body: { assignedNurseId: nurseId, assignedNurseName: nurseName }, label: 'Nurse assignment' })
      );
    });
  },

  addNursingPhoto: (photo) => set(s => ({
    nursingPhotos: { ...s.nursingPhotos, [photo.patientId]: [photo, ...(s.nursingPhotos[photo.patientId] ?? [])] },
  })),
  addBookingSlot: (slot) => set(s => ({ bookingSlots: [...s.bookingSlots, slot] })),
  updateBookingSlot: (id, patch) => set(s => ({ bookingSlots: s.bookingSlots.map(sl => sl.id === id ? { ...sl, ...patch } : sl) })),

  loadDemo: (doctorName?: string, doctorId?: number) => {
    const doc = doctorName || 'Dr. Arjun Mehta';
    const docId = doctorId ?? 1;
    const patients = DEMO_PATIENTS.map(p => ({ ...p, attendingDoctor: doc, attendingDoctorId: docId }));
    const prescriptions: Record<string, Medication[]> = {};
    for (const [pid, rxList] of Object.entries(DEMO_RX)) {
      prescriptions[pid] = rxList.map(rx => ({ ...rx, prescribedBy: doc }));
    }
    const queue = DEMO_QUEUE.map(q => ({
      ...q,
      assignedDoctor: q.assignedDoctor ? doc : q.assignedDoctor,
    }));
    // Build appointments relative to today (only OPD patients: P003, P005)
    const d = (n: number) => { const dt = new Date(); dt.setDate(dt.getDate() + n); return dt.toISOString().slice(0, 10); };
    const appointments: AppointmentEntry[] = [
      { id: 'APT001', patientId: 'P003', patientName: 'Vikram Singh', patientAge: 35, date: d(0), time: '09:00', reason: 'Fever with chills, R/O Malaria', status: 'scheduled', doctorId: docId, doctorName: doc, clinicId: 'C1', clinicName: 'Roy Clinic', createdAt: now(), token: 1, consultationFee: 500, amountPaid: 500, paymentMode: 'cash' },
      { id: 'APT002', patientId: 'P005', patientName: 'Arun Joshi', patientAge: 28, date: d(0), time: '11:00', reason: 'Acute Gastroenteritis', status: 'scheduled', doctorId: docId, doctorName: doc, clinicId: 'C1', clinicName: 'Roy Clinic', createdAt: now(), token: 2, consultationFee: 500, amountPaid: 500, paymentMode: 'upi' },
      { id: 'APT003', patientId: 'P003', patientName: 'Vikram Singh', patientAge: 35, date: d(2), time: '10:00', reason: 'Fever follow-up', status: 'scheduled', doctorId: docId, doctorName: doc, clinicId: 'C1', clinicName: 'Roy Clinic', createdAt: now(), token: 1, consultationFee: 500, amountPaid: 500, paymentMode: 'cash' },
      { id: 'APT004', patientId: 'P005', patientName: 'Arun Joshi', patientAge: 28, date: d(3), time: '09:30', reason: 'Gastro follow-up', status: 'scheduled', doctorId: docId, doctorName: doc, clinicId: 'C2', clinicName: 'City Nursing Home OPD', createdAt: now(), token: 1, consultationFee: 300, amountPaid: 300, paymentMode: 'cash' },
      { id: 'APT005', patientId: 'P006', patientName: 'Kavitha Rao', patientAge: 70, date: d(5), time: '10:00', reason: 'COPD post-discharge review', status: 'scheduled', doctorId: docId, doctorName: doc, clinicId: 'C1', clinicName: 'Roy Clinic', createdAt: now(), token: 1, consultationFee: 500, amountPaid: 500, paymentMode: 'insurance' },
    ];
    return set({
      patients,
      prescriptions,
      vitals: DEMO_VITALS,
      labOrders: DEMO_LABS,
      nursingNotes: DEMO_NOTES,
      chatMessages: DEMO_CHAT,
      queue,
      beds: DEMO_BEDS,
      staff: DEMO_STAFF,
      appointments,
      // Set today's clinic to Roy Clinic to match today's demo appointments (APT001, APT002)
      todayAvailability: { date: d(0), clinicId: 'C1', clinicName: 'Roy Clinic', isOpen: true, startTime: '09:00', endTime: '13:00', maxPatients: 15 },
      alerts: [
        { id: 'A1', patientId: 'P001', patientName: 'Ramesh Kumar', type: 'BP Alert', message: 'BP 178/105 — Hypertensive Urgency', severity: 'critical', time: '2026-06-04T08:00:00', acknowledged: false },
        { id: 'A2', patientId: 'P002', patientName: 'Sunita Devi', type: 'Sugar Alert', message: 'Blood sugar 450 mg/dL — Critical', severity: 'critical', time: '2026-06-04T08:00:00', acknowledged: false },
        { id: 'A3', patientId: 'P004', patientName: 'Meena Patel', type: 'SpO2 Alert', message: 'SpO2 91% — Desaturation', severity: 'critical', time: '2026-06-04T08:00:00', acknowledged: false },
      ],
    });
  },

  resetStore: () => { lastStamp = ''; set({ ...EMPTY_STATE }); },

  enqueueOutbox: (op) => {
    set(s => ({
      outbox: [...s.outbox.filter(o => o.key !== op.key), { ...op, failedAt: now() }],
    }));
    get().showToast(`${op.label} saved on this device — will sync automatically`, 'warning');
  },

  // Retries every write that previously failed. Runs before each pull.
  flushOutbox: async () => {
    const { isApiEnabled, api } = await import('@/lib/api');
    if (!isApiEnabled()) return;
    if (await inPartnerWorkspace()) return; // never send this device's clinic work as the pharmacy / lab
    const queue = get().outbox;
    if (!queue.length) return;

    const { isPermanentFailure, isSessionFailure } = await import('@/lib/api');
    const stillFailing: OutboxOp[] = [];
    const forget: string[] = [];
    const refused: string[] = [];
    for (let i = 0; i < queue.length; i++) {
      const op = queue[i];
      try {
        if (op.method === 'patch') await api.patch(op.path, op.body);
        else await api.post(op.path, op.body);
      } catch (e) {
        // Session ended mid-flush: keep this and everything after it for the next sign-in.
        if (isSessionFailure(e)) { stillFailing.push(...queue.slice(i)); break; }
        // Decide by HTTP status, not by searching the message: server messages
        // are plain English ("Patient not found"), so the old text match kept
        // rejected writes in the queue forever.
        if (!isPermanentFailure(e)) { stillFailing.push(op); continue; }
        if ((e as { status?: number }).status === 410 && op.key.startsWith('patient:')) {
          forget.push(op.key.slice('patient:'.length));
        } else {
          refused.push(`${op.label}: ${e instanceof Error ? e.message : 'refused'}`);
        }
      }
    }
    // Writes added while this flush ran must not be wiped by it.
    const flushed = new Set(queue.map(o => o.key));
    set(s => ({ outbox: [...stillFailing, ...s.outbox.filter(o => !flushed.has(o.key))] }));
    if (refused.length) get().showToast(`Not saved on the server — ${refused.slice(0, 2).join('; ')}`, 'error');
    for (const pid of forget) get().forgetPatient(pid);
    const sent = queue.length - stillFailing.length;
    if (sent > 0) get().showToast(`${sent} offline record${sent > 1 ? 's' : ''} synced to your account`, 'success');
  },

  // Uploads records this device holds that the server has never seen. Only
  // ever runs on explicit user confirmation, because a record missing from the
  // server might have been deleted from another device rather than lost.
  recoverUnsynced: async () => {
    const list = get().recoverable;
    if (!list.length) return;
    set(s => ({ outbox: [...s.outbox, ...list], recoverable: [] }));
    await get().flushOutbox();
  },

  dismissRecoverable: () => set({ recoverable: [] }),

  // Drop a deleted patient from this device, together with every queued save
  // that would otherwise re-create it or attach records to it.
  forgetPatient: (pid) => set(s => {
    const touches = (o: OutboxOp) =>
      o.key === `patient:${pid}` || (o.body as { patientId?: string } | null)?.patientId === pid;
    return {
      patients: s.patients.filter(p => p.id !== pid),
      outbox: s.outbox.filter(o => !touches(o)),
      recoverable: s.recoverable.filter(o => !touches(o)),
    };
  }),

  syncFromBackend: async (opts) => {
    const { isApiEnabled, api } = await import('@/lib/api');
    if (!isApiEnabled()) return;
    if (await inPartnerWorkspace()) return; // the clinic's lists stay as they are until "Back to my account"

    // Ask the server for a short fingerprint of the lists first, and pull them
    // only when it has changed. Pulling everything every 30 s used up the
    // database's whole monthly data allowance.
    const who = (await import('@/store/useAuthStore')).useAuthStore.getState().user?.id ?? '';
    const stamp = await api.get<{ stamp: string }>('/sync/stamp').then(r => `${who}:${r.stamp}`).catch(() => '');
    if (!opts?.force && stamp && stamp === lastStamp && get().outbox.length === 0) {
      if ((await import('@/store/useAuthStore')).useAuthStore.getState().user?.role !== 'labtech') void get().loadClinicMAR();
      return;
    }

    // Apply deletions made on other devices first, so the flush below cannot
    // replay a queued save that would re-create a patient someone deleted.
    try {
      const deleted = await api.get<string[]>('/patients/deleted');
      const local = new Set(get().patients.map(p => p.id));
      const queued = new Set(get().outbox.map(o => o.key));
      for (const pid of deleted) {
        if (local.has(pid) || queued.has(`patient:${pid}`)) get().forgetPatient(pid);
      }
    } catch { /* older backend without the endpoint — the 410 on replay still protects */ }

    // Flush anything that previously failed to reach the server before pulling,
    // so the pull below reflects those records too.
    await get().flushOutbox();

    // A lab tech works from the lab's work list. This device keeps only who the
    // patients with tests are and their test orders — never consultations,
    // prescriptions, nursing or bills (the server refuses those to lab staff),
    // and anything an earlier session left on this device is cleared.
    if (who && (await import('@/store/useAuthStore')).useAuthStore.getState().user?.role === 'labtech') {
      const [pts, labs] = await Promise.allSettled([api.get<Patient[]>('/patients'), api.get<LabOrder[]>('/labs/clinic')]);
      const labMap: Record<string, LabOrder[]> = {};
      if (labs.status === 'fulfilled') for (const l of labs.value) if (l.patientId) (labMap[l.patientId] ??= []).push(l);
      set({
        patients: pts.status === 'fulfilled' ? pts.value : [],
        labOrders: labs.status === 'fulfilled' ? labMap : get().labOrders,
        visits: {}, voidedVisits: {}, prescriptions: {}, vitals: {}, nursingNotes: {}, marEntries: {}, nursingPhotos: {},
        appointments: [], bills: [], queue: [], beds: [], recoverable: [],
      });
      lastStamp = pts.status === 'fulfilled' && labs.status === 'fulfilled' ? stamp : '';
      return;
    }

    // Fetch each independently so one failure doesn't wipe everything
    const [patientsResult, visitsResult, appointmentsResult, prescriptionsResult, labsResult, staffResult] = await Promise.allSettled([
      api.get<Patient[]>('/patients'),
      api.get<VisitRecord[]>('/visits/clinic'),
      api.get<AppointmentEntry[]>('/appointments'),
      api.get<Medication[]>('/prescriptions/clinic'),
      api.get<LabOrder[]>('/labs/clinic'),
      api.get<Staff[]>('/staff/active'),
    ]);

    const update: Partial<typeof EMPTY_STATE> = {};
    // Records this device holds that the server has never seen. Surfaced to
    // the user for confirmation rather than uploaded automatically.
    const found: OutboxOp[] = [];
    const queued = new Set(get().outbox.map(o => o.key));

    if (patientsResult.status === 'fulfilled') {
      const backendIds = new Set(patientsResult.value.map(p => p.id));
      const local = get().patients;
      // Keep any locally-created patients whose POST hasn't landed on the backend
      // yet (cold-start race, network blip). Backend patients always win on conflict.
      const localOnly = local.filter(p => !backendIds.has(p.id));
      for (const p of localOnly) {
        if (!queued.has(`patient:${p.id}`)) found.push({ key: `patient:${p.id}`, method: 'post', path: '/patients', body: p, label: 'Patient', failedAt: now() });
      }
      update.patients = [...patientsResult.value, ...localOnly];
    } else {
      console.warn('[vyasa] patients sync failed:', patientsResult.reason);
    }

    const autoUpload: OutboxOp[] = [];
    const me = (await import('@/store/useAuthStore')).useAuthStore.getState().user;
    const isMine = (v: VisitRecord) => !!me && (v.doctorId != null ? v.doctorId === me.id : v.doctorName === me.name);
    const visitsCutoff = visitsResult.status === 'fulfilled' && visitsResult.value.length >= 1000
      ? Math.min(...visitsResult.value.map(v => new Date(v.date).getTime()).filter(Number.isFinite))
      : 0;
    if (visitsResult.status === 'fulfilled') {
      const visitsMap: Record<string, VisitRecord[]> = {};
      const voidedMap: Record<string, VisitRecord[]> = {};
      for (const v of visitsResult.value) {
        // Duplicates live apart, so no screen counts or shows them by accident.
        const into = v.voidedAt ? voidedMap : visitsMap;
        (into[v.patientId] ??= []).push(v);
      }
      update.voidedVisits = voidedMap;
      // Merge: keep local visits not yet on backend (same race-condition protection)
      const localVisits = get().visits;
      for (const [pid, list] of Object.entries(localVisits)) {
        const backendVisitIds = new Set([...(visitsMap[pid] ?? []), ...(voidedMap[pid] ?? [])].map(v => v.id));
        const localOnly = list.filter(v => !backendVisitIds.has(v.id));
        for (const v of localOnly) {
          if (queued.has(`visit:${v.id}`)) continue;
          // When the server list hit its size limit, an older visit missing
          // from it is not evidence that the server lacks it.
          if (visitsCutoff && new Date(v.date).getTime() < visitsCutoff) continue;
          const op = { key: `visit:${v.id}`, method: 'post' as const, path: '/visits', body: { ...v, patient: patientSnapshot(get, v.patientId) }, label: 'Consultation', failedAt: now() };
          // A consultation this doctor wrote is uploaded without asking: the
          // server never lets it overwrite a newer or someone else's record.
          if (isMine(v)) autoUpload.push(op); else found.push(op);
        }
        if (localOnly.length) visitsMap[pid] = [...(visitsMap[pid] ?? []), ...localOnly];
      }
      update.visits = visitsMap;
    } else {
      console.warn('[vyasa] visits sync failed:', visitsResult.reason);
    }

    if (appointmentsResult.status === 'fulfilled') {
      const backendAptIds = new Set(appointmentsResult.value.map(a => a.id));
      const localApts = get().appointments;
      // BR-* ids are server-side booking requests rendered as appointments,
      // not local creations — uploading them would create phantom rows.
      const localOnly = localApts.filter(a => !backendAptIds.has(a.id));
      for (const a of localOnly) {
        if (!a.id.startsWith('BR-') && !queued.has(`appointment:${a.id}`)) found.push({ key: `appointment:${a.id}`, method: 'post', path: '/appointments', body: a, label: 'Appointment', failedAt: now() });
      }
      update.appointments = [...appointmentsResult.value, ...localOnly];
    } else {
      console.warn('[vyasa] appointments sync failed:', appointmentsResult.reason);
    }

    if (prescriptionsResult.status === 'fulfilled') {
      const rxMap: Record<string, Medication[]> = {};
      for (const rx of prescriptionsResult.value) {
        const pid = rx.patientId ?? '';
        if (!pid) continue;
        if (!rxMap[pid]) rxMap[pid] = [];
        rxMap[pid].push(rx);
      }
      // Keep any locally-created prescriptions whose POST hasn't landed on the
      // backend yet (cold-start race, network blip) — same protection as
      // patients/visits/appointments above. Without this, a prescription
      // created just before a failed sync gets silently erased on the next pull.
      const localRx = get().prescriptions;
      for (const [pid, list] of Object.entries(localRx)) {
        const backendIds = new Set((rxMap[pid] ?? []).map(r => r.id));
        // A consultation's medicines not yet on the server stay while their save is queued;
        // the server gives them their real ids, so they are never offered for upload one by one.
        const localOnly = list.filter(r => !backendIds.has(r.id) && (!r.id.startsWith('pending-') || queued.has(`consult-rx:${r.visitId ?? ''}`) || queued.has(`round-rx:${r.visitId ?? ''}`)));
        for (const r of localOnly) {
          if (r.id.startsWith('pending-')) continue;
          if (!queued.has(`prescription:${r.id}`)) found.push({ key: `prescription:${r.id}`, method: 'post', path: '/prescriptions', body: { ...r, patientId: pid }, label: 'Prescription', failedAt: now() });
        }
        if (localOnly.length) rxMap[pid] = [...(rxMap[pid] ?? []), ...localOnly];
      }
      update.prescriptions = rxMap;
    } else {
      console.warn('[vyasa] prescriptions sync failed:', prescriptionsResult.reason);
    }

    if (labsResult.status === 'fulfilled') {
      const labMap: Record<string, LabOrder[]> = {};
      for (const lab of labsResult.value) {
        if (!lab.patientId) continue;
        if (!labMap[lab.patientId]) labMap[lab.patientId] = [];
        labMap[lab.patientId].push(lab);
      }
      // Same local-only protection as prescriptions above.
      const localLabs = get().labOrders;
      for (const [pid, list] of Object.entries(localLabs)) {
        const backendIds = new Set((labMap[pid] ?? []).map(l => l.id));
        // A consultation's tests (vlab-…) are made and removed by the server from its Investigations box:
        // one missing from the server was taken out of the consultation, not waiting to be uploaded.
        const localOnly = list.filter(l => !backendIds.has(l.id) && !l.id.startsWith('vlab-'));
        for (const l of localOnly) {
          if (!queued.has(`lab:${l.id}`)) found.push({ key: `lab:${l.id}`, method: 'post', path: '/labs', body: l, label: 'Lab order', failedAt: now() });
        }
        if (localOnly.length) labMap[pid] = [...(labMap[pid] ?? []), ...localOnly];
      }
      update.labOrders = labMap;
    } else {
      console.warn('[vyasa] labs sync failed:', labsResult.reason);
    }

    if (staffResult.status === 'fulfilled') {
      update.staff = staffResult.value.map(u => ({ ...u, id: Number(u.id), status: 'active' as const }));
    } else {
      console.warn('[vyasa] staff sync failed:', staffResult.reason);
    }

    if (Object.keys(update).length > 0) set(update);

    // Only trust this list when the relevant pulls actually succeeded —
    // otherwise "server unreachable" looks identical to "server has nothing".
    const pullsOk = patientsResult.status === 'fulfilled'
      && visitsResult.status === 'fulfilled'
      && prescriptionsResult.status === 'fulfilled'
      && labsResult.status === 'fulfilled'
      && appointmentsResult.status === 'fulfilled';
    set({ recoverable: pullsOk ? found : [] });
    // Remember what we now hold, so the next check can skip an identical pull.
    lastStamp = pullsOk && staffResult.status === 'fulfilled' ? stamp : '';
    // Doses given by any nurse of the clinic (last 36 h) for MAR and nurse lists.
    void get().loadClinicMAR();
    if (pullsOk && autoUpload.length) {
      set(s => ({ outbox: [...s.outbox.filter(o => !autoUpload.some(a => a.key === o.key)), ...autoUpload] }));
      void get().flushOutbox();
    }
  },
    }),
    {
      name: 'vyasa-app',
      partialize: (s) => ({
        patients: s.patients,
        visits: s.visits,
        vitals: s.vitals,
        prescriptions: s.prescriptions,
        labOrders: s.labOrders,
        nursingNotes: s.nursingNotes,
        appointments: s.appointments,
        alerts: s.alerts,
        beds: s.beds,
        staff: s.staff,
        bills: s.bills,
        todayAvailability: s.todayAvailability,
        nursingPhotos: s.nursingPhotos,
        bookingSlots: s.bookingSlots,
        sidebarCollapsed: s.sidebarCollapsed,
        // Must survive a reload, or a write that failed just before the tab
        // was closed would never be retried.
        outbox: s.outbox,
      }),
      // Today's OPD is the server's appointment list. The old list kept on this device
      // (saved by earlier versions) is never restored: it never ended, so patients
      // stayed "Consulting" on that device for days.
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<AppState>), queue: current.queue }),
    }
  )
);

// helper used across the app
export function ts() { return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }); }
export function nowIso() { return now(); }
export function uid() { return id(); }
