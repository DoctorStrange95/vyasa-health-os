// One way to turn a saved consultation back into what the prescription pad
// prints. The doctor's reprint, the receptionist's copy and the patient's own
// copy all use it, so every copy matches the prescription the doctor issued.
import { formatReferral } from '@/components/PrintPreview';
import type { ProcedureEntry, VaccineEntry, VisitRecord } from '@/types';

type SavedVisit = Partial<VisitRecord>;

export function visitToPrintDraft(visit: SavedVisit | null | undefined) {
  const v: SavedVisit = visit ?? {};
  const vs = (v.vitalsSnapshot ?? {}) as Record<string, string | undefined>;
  return {
    chiefComplaint: v.chiefComplaint ?? '',
    hopi: v.hopi ?? '',
    diagnosis: v.diagnosis ?? '',
    icdCode: v.icdCode ?? '',
    secondaryDx: v.secondaryDx ?? '',
    rxRows: (v.drugs ?? []).map((d, i) => ({
      id: String(i),
      form: d.form ?? 'Tab',
      drug: d.drug ?? '',
      dose: d.dose ?? '',
      strength: d.strength ?? '',
      puffs: d.puffs ?? '',
      route: d.route ?? 'Oral',
      frequency: d.frequency ?? '',
      duration: d.duration ?? '',
      instructions: d.instructions ?? '',
    })),
    vitals: {
      bp: vs.bp ?? '', hr: vs.hr ?? '', temp: vs.temp ?? '', spo2: vs.spo2 ?? '',
      weight: vs.weight ?? '', height: vs.height ?? '', rr: vs.rr ?? '',
    },
    investigation: v.investigation ?? '',
    advice: v.advice ?? '',
    followUp: v.followUp ?? '',
    referredTo: formatReferral(v.referral),
    // Everything the live consultation prints, when it was recorded
    generalExam: v.generalExam,
    systemicExam: v.systemicExam,
    specialtyExam: v.specialtyExam,
    bodyNotes: v.bodyNotes,
    bodySigns: v.bodySigns,
    bodyFindings: v.bodyFindings,
    spineTests: v.spineTests,
    comorbidities: v.comorbidities,
    pastMedical: v.pastMedical,
    pastSurgical: v.pastSurgical,
    familyHistory: v.familyHistory,
    socialHistory: v.socialHistory,
    allergiesNote: v.allergiesNote,
    currentMeds: v.currentMeds,
    differentials: v.differentials,
    privateNote: v.privateNote,
    consultationType: v.consultationType,
  };
}

export const visitVaccines = (v?: SavedVisit | null): VaccineEntry[] => (v?.vaccines ?? []);
export const visitProcedures = (v?: SavedVisit | null): ProcedureEntry[] => (v?.procedures ?? []);
