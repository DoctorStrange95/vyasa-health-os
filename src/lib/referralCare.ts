import { useEffect, useState } from 'react';
import { api, isApiEnabled } from '@/lib/api';
import { isAbnormal, isResulted, normalizeLab, resultValues, withoutTestName } from '@/lib/labs';
import { drugKey, medLabel, rxFromRow, takingNow } from '@/lib/rxCourse';
import { useAuthStore } from '@/store/useAuthStore';
import { bareDoctorName, type PrescriptionIssuer, type RecordVisit } from '@/lib/portal';
import type { Referral, ReferralReply } from '@/lib/referrals';
import type { LabOrder, Medication, VisitRecord, Vitals } from '@/types';

/** Who, on the other side of a referral, wrote it: the specialist (sent back) or the referring doctor (sent along). */
export interface CareFrom {
  referralId: number; side: 'specialist' | 'referrer'; doctorName: string; specialty: string; reason: string;
  /** Specialist's visits: who follows the patient up next, as they sent it. */
  followUpBy?: ReferralReply['followUpBy'] | null;
}
export type CareVisit = VisitRecord & { fromReferral: CareFrom; record: RecordVisit };
export type CareRx = Medication & { fromReferral: CareFrom };
export type CareLab = LabOrder & { fromReferral: CareFrom };
export type CareVitals = Vitals & { fromReferral: CareFrom };

/**
 * What the other doctor did for this patient through referrals (read-only, each item marked):
 * their visits (with the printable prescription), the medicines and tests ordered in them, and the
 * vitals recorded there. Nothing of it is saved on this record.
 */
export interface ReferralCare { visits: CareVisit[]; rx: CareRx[]; labs: CareLab[]; vitals: CareVitals[]; issuers: Record<string, PrescriptionIssuer> }

const EMPTY: ReferralCare = { visits: [], rx: [], labs: [], vitals: [], issuers: {} };

/** "Dr. Vijay Reddy · via referral" — how the other doctor's items are marked. */
export const careBy = (f: CareFrom) => `Dr. ${bareDoctorName(f.doctorName)}`;

function vitalsOf(v: CareVisit): CareVitals | null {
  const s = (v.vitalsSnapshot ?? {}) as Record<string, string | undefined>;
  if (!Object.values(s).some(x => x && String(x).trim())) return null;
  const n = (x?: string) => (x && !Number.isNaN(+x) ? +x : undefined);
  return {
    // "snap-": a reading from a consultation, never deleted from here.
    id: `snap-ref-${v.id}`, patientId: v.patientId, time: v.date, recordedBy: `${careBy(v.fromReferral)} (via referral)`,
    bp: s.bp || undefined, pulse: n(s.hr), temp: n(s.temp), spo2: n(s.spo2), rr: n(s.rr), weight: n(s.weight), height: n(s.height),
    fromReferral: v.fromReferral,
  };
}

export function useReferralCare(patientId?: string): ReferralCare {
  const role = useAuthStore(s => s.user?.role);
  const [care, setCare] = useState<ReferralCare>(EMPTY);
  useEffect(() => {
    // Only doctors refer and receive referrals.
    if (!patientId || !isApiEnabled() || !['doctor', 'clinic_admin'].includes(role ?? '')) { setCare(EMPTY); return; }
    let alive = true;
    api.get<{ visits: CareVisit[]; rx: Record<string, unknown>[]; labs: Record<string, unknown>[]; issuers: Record<string, PrescriptionIssuer> }>(
      `/referrals/care/${encodeURIComponent(patientId)}`,
    ).then(r => {
      if (!alive) return;
      const visits = r.visits ?? [];
      setCare({
        visits,
        rx: (r.rx ?? []).map(row => ({ ...rxFromRow(row), fromReferral: row.from_referral as CareFrom })),
        labs: (r.labs ?? []).map(row => ({ ...normalizeLab(row), fromReferral: row.fromReferral as CareFrom })),
        vitals: visits.map(vitalsOf).filter((x): x is CareVitals => !!x),
        issuers: r.issuers ?? {},
      });
    }).catch(() => { if (alive) setCare(EMPTY); });
    return () => { alive = false; };
  }, [patientId, role]);
  return care;
}

/** The report file of a test from the other side of a referral. */
export const careLabReport = (patientId: string, labId: string) =>
  api.get<{ reportDataUrl: string }>(`/referrals/care/${encodeURIComponent(patientId)}/labs/${encodeURIComponent(labId)}/report`);

// ─── "At a glance" on the consult page ───────────────────────────────────────
/** What the other doctor shared, in the shape "At a glance" reads it; each item says whose it is. */
export interface GlanceShared {
  /** Their consultations (and a referral note sent without visits), read as past records. */
  visits: (VisitRecord & { sharedBy: string })[];
  /** What they have the patient taking now. */
  rx: { key: string; drug: string; text: string; held: boolean; by: string }[];
  /** Readings taken at their clinic. */
  vitals: { v: Vitals; by: string }[];
  /** Their test results: the values with ↑ / ↓ for high / low. */
  labs: { key: string; name: string; values: string; date: string; bad: boolean; critical: boolean; by: string }[];
}

const isoOr = (s: string | undefined, fallback: string) => {
  const t = s ? new Date(s) : null;
  return t && !Number.isNaN(t.getTime()) ? t.toISOString() : fallback;
};
const num = (x?: string) => (x && !Number.isNaN(+x) ? +x : undefined);

/**
 * Everything shared through referrals, for the doctor writing today's consultation:
 * the other doctor's visits (both ways), what they prescribed and still runs, their readings and results,
 * and, for a referral sent without past visits, its note and medicines as they were sent.
 */
export function glanceShared(care: ReferralCare, received: Referral[], patientId: string): GlanceShared {
  const visits: GlanceShared['visits'] = care.visits.map(v => ({
    ...v, sharedBy: `${careBy(v.fromReferral)} · ${v.fromReferral.side === 'referrer' ? 'before referral' : 'via referral'}`,
  }));
  const rx: GlanceShared['rx'] = takingNow(care.rx).map(m => ({
    key: `rx-${m.id}`, drug: m.drug, text: medLabel(m),
    held: m.status === 'held', by: careBy((m as CareRx).fromReferral),
  }));
  const vitals: GlanceShared['vitals'] = care.vitals.map(v => ({ v, by: careBy(v.fromReferral) }));
  const labs: GlanceShared['labs'] = care.labs.filter(l => isResulted(l)).map(l => ({
    key: `lab-${l.id}`, name: l.testName, values: resultValues(l), date: l.resultTime ?? l.orderedAt, bad: isAbnormal(l),
    critical: !!l.critical || l.status === 'critical', by: careBy(l.fromReferral),
  }));

  // A referral that came with its own note (no past visits chosen): that note is the past record.
  for (const r of received) {
    const p = r.packet;
    if (!p) continue;
    const by = `Dr. ${bareDoctorName(r.referringDoctorName)}`;
    const sentVisits = care.visits.some(v => v.fromReferral.referralId === Number(r.id) && v.fromReferral.side === 'referrer');
    if (p.note && !sentVisits && Object.values(p.note).some(x => x && String(x).trim() && x !== p.note!.date)) {
      visits.push({
        id: `ref-note-${r.id}`, patientId, date: isoOr(p.note.date, r.createdAt), doctorName: r.referringDoctorName,
        chiefComplaint: p.note.complaint ?? '', hopi: p.note.history ?? '', generalExam: p.note.exam ?? '',
        diagnosis: p.note.diagnosis ?? '', advice: p.note.advice ?? '', followUp: '',
        drugs: (p.meds ?? []).map(m => ({ drug: m.drug, dose: m.dose ?? '', route: '', frequency: m.frequency ?? '', duration: m.duration ?? '' })),
        sharedBy: `${by} · referral note`,
      } as VisitRecord & { sharedBy: string });
    }
    if (!care.rx.some(m => (m as CareRx).fromReferral.referralId === Number(r.id))) {
      (p.meds ?? []).forEach((m, i) => rx.push({
        key: `pk-${r.id}-${i}`, drug: m.drug, text: medLabel({ drug: m.drug, dose: m.dose, frequency: m.frequency }), held: false,
        by: m.by ? `Dr. ${bareDoctorName(m.by)}` : by,
      }));
    }
    if (p.vitals && [p.vitals.bp, p.vitals.pulse, p.vitals.temp, p.vitals.spo2, p.vitals.weight, p.vitals.sugar].some(Boolean)) {
      vitals.push({ by, v: {
        id: `pk-vitals-${r.id}`, patientId, time: isoOr(p.vitals.at, r.createdAt), recordedBy: by,
        bp: p.vitals.bp || undefined, pulse: num(p.vitals.pulse), temp: num(p.vitals.temp), spo2: num(p.vitals.spo2),
        weight: num(p.vitals.weight), sugar: num(p.vitals.sugar),
        ...(p.vitals.sugar && p.vitals.sugarWhen ? { sugarWhen: p.vitals.sugarWhen } : {}),
      } });
    }
    (p.labs ?? []).forEach((l, i) => {
      // As the referral sent it; older notes wrote the test's name again inside the result.
      const values = withoutTestName(l.test, l.result ?? '');
      labs.push({ key: `pk-lab-${r.id}-${i}`, name: l.test, values, date: isoOr(l.date, r.createdAt), bad: /[↑↓]/.test(values), critical: false, by });
    });
  }
  // Their medicines once each (the newest).
  const seen = new Set<string>();
  const rxOnce = rx.filter(m => { const k = drugKey(m.drug); if (!k || seen.has(k)) return false; seen.add(k); return true; });
  return { visits, rx: rxOnce, vitals, labs };
}
