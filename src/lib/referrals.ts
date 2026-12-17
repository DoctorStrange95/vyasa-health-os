import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { takingNow } from '@/lib/rxCourse';

/** What the referring doctor sent along (only what they ticked, with the patient's agreement). */
export interface ReferralPacket {
  note?: { date?: string; complaint?: string; history?: string; exam?: string; diagnosis?: string; advice?: string };
  meds?: { drug: string; dose?: string; frequency?: string; duration?: string; by?: string }[];
  vitals?: { at?: string; bp?: string; pulse?: string; temp?: string; spo2?: string; weight?: string; sugar?: string };
  labs?: { test: string; result?: string; date?: string }[];
  files?: { id: string; title: string; kind?: string; mime: string; date?: string }[];
}

/** The specialist's reply: what they found and changed, and who follows the patient up next. */
export interface ReferralReply {
  visitId?: string; diagnosis?: string; summary?: string; advice?: string; tests?: string; followUp?: string;
  followUpBy: 'back' | 'me' | 'both';
  meds: { drug: string; dose?: string; route?: string; frequency?: string; duration?: string; instructions?: string }[];
}

export interface Referral {
  id: number;
  referringDoctorId: number; referringDoctorName: string; referringDoctorSpecialty: string; referringDoctorPhoto: string;
  receivingDoctorId: number; receivingDoctorName: string; receivingDoctorSpecialty: string; receivingDoctorPhoto: string;
  /** This doctor's own record of the patient (the specialist gets theirs on accepting). */
  patientId: string | null; patientName: string; patientAge: number | null; patientGender: string; patientPhone: string;
  reason: string; notes: string; clinicalInfo: string;
  urgency: 'routine' | 'urgent' | 'emergency';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  declinedReason: string;
  createdAt: string; acceptedAt: string | null; declinedAt: string | null;
  consent?: boolean;
  packet?: ReferralPacket | null;
  sentAlong?: { note: boolean; meds: number; vitals: boolean; labs: number; files: number } | null;
  reply?: ReferralReply | null; repliedAt?: string | null;
}

export const referralsApi = {
  forPatient: (patientId: string) => api.get<Referral[]>(`/referrals/for-patient/${encodeURIComponent(patientId)}`),
  fileLink: (id: number, fileId: string) => api.get<{ url: string }>(`/referrals/${id}/files/${encodeURIComponent(fileId)}/link`),
  reply: (id: number, body: ReferralReply) => api.post<{ ok: true }>(`/referrals/${id}/reply`, body),
};

/** What can be sent along for a patient of this clinic, from what the app already holds. */
export function packetSources(patientId: string) {
  const s = useAppStore.getState();
  const visits = [...(s.visits[patientId] ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const last = visits[0];
  const meds = takingNow(s.prescriptions[patientId] ?? []);
  const vit = [...(s.vitals[patientId] ?? [])].sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''))[0];
  const labs = (s.labOrders[patientId] ?? []).filter(l => l.result?.trim()).slice(0, 15);
  const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  return {
    note: last ? {
      date: day(last.date), complaint: last.chiefComplaint ?? '', history: last.hopi ?? '',
      exam: [last.generalExam, last.systemicExam].filter(x => x?.trim()).join('\n'), diagnosis: [last.diagnosis, last.secondaryDx].filter(x => x?.trim()).join('; '),
      advice: last.advice ?? '',
    } : null,
    meds: meds.map(m => ({ drug: m.drug, dose: m.dose, frequency: m.frequency, duration: m.duration, by: m.prescribedBy })),
    vitals: vit ? {
      at: day(vit.time), bp: vit.bp ?? '', pulse: vit.pulse ? String(vit.pulse) : '', temp: vit.temp ? String(vit.temp) : '',
      spo2: vit.spo2 ? String(vit.spo2) : '', weight: vit.weight ? String(vit.weight) : '', sugar: vit.sugar ? String(vit.sugar) : '',
    } : null,
    labs: labs.map(l => ({ test: l.testName, result: [l.result, l.unit].filter(Boolean).join(' '), date: day(l.resultTime ?? l.orderedAt) })),
  };
}
