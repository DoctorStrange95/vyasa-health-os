import { useEffect, useState } from 'react';
import { api, isApiEnabled } from '@/lib/api';
import { normalizeLab } from '@/lib/labs';
import { rxFromRow } from '@/lib/rxCourse';
import { useAuthStore } from '@/store/useAuthStore';
import { bareDoctorName, type PrescriptionIssuer, type RecordVisit } from '@/lib/portal';
import type { ReferralReply } from '@/lib/referrals';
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
