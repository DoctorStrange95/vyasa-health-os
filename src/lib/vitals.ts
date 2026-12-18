import type { Vitals } from '@/types';

/** What is typed in "Record vitals" — all text until saved. */
export interface VitalsDraft {
  bp: string; pulse: string; temp: string; spo2: string; rr: string; sugar: string; sugarWhen: 'fasting' | 'pp' | 'random';
  weight: string; height: string;
  intakeOral: string; intakeIv: string; urineOutput: string; drainOutput: string;
  notes: string;
}
export const emptyVitals = (): VitalsDraft => ({
  bp: '', pulse: '', temp: '', spo2: '', rr: '', sugar: '', sugarWhen: 'random', weight: '', height: '',
  intakeOral: '', intakeIv: '', urineOutput: '', drainOutput: '', notes: '',
});

/** Body-mass index from kg and cm, one decimal (null when either is missing). */
export function bmiOf(weightKg?: number | null, heightCm?: number | null): number | null {
  if (!weightKg || !heightCm || heightCm < 30) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

const NUM: { key: keyof VitalsDraft; label: string; min: number; max: number }[] = [
  { key: 'pulse', label: 'Pulse', min: 20, max: 250 },
  { key: 'temp', label: 'Temperature', min: 90, max: 110 },
  { key: 'spo2', label: 'SpO₂', min: 50, max: 100 },
  { key: 'rr', label: 'Resp. rate', min: 4, max: 80 },
  { key: 'sugar', label: 'Blood sugar', min: 20, max: 900 },
  { key: 'weight', label: 'Weight', min: 0.5, max: 400 },
  { key: 'height', label: 'Height', min: 30, max: 250 },
  { key: 'intakeOral', label: 'Oral intake', min: 0, max: 10000 },
  { key: 'intakeIv', label: 'IV fluids', min: 0, max: 10000 },
  { key: 'urineOutput', label: 'Urine', min: 0, max: 10000 },
  { key: 'drainOutput', label: 'Drain', min: 0, max: 10000 },
];

/**
 * The typed values as a vitals entry, or a plain message saying what to fix.
 * Blank boxes are left out (never saved as 0).
 */
export function draftToVitals(d: VitalsDraft, base: { id: string; patientId: string; time: string; recordedBy: string }): Vitals | string {
  const out: Vitals = { ...base };
  const bp = d.bp.trim().replace(/\s+/g, '');
  if (bp) {
    const m = bp.match(/^(\d{2,3})\/(\d{2,3})$/);
    if (!m) return 'Write the blood pressure as top/bottom, e.g. 120/80';
    out.bp = `${m[1]}/${m[2]}`;
  }
  for (const f of NUM) {
    const raw = d[f.key].trim();
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < f.min || n > f.max) return `Check ${f.label.toLowerCase()}: ${raw}`;
    (out as unknown as Record<string, number>)[f.key] = n;
  }
  if (out.sugar != null) out.sugarWhen = d.sugarWhen || 'random';
  if (d.notes.trim()) out.notes = d.notes.trim();
  const filled = Object.keys(out).filter(k => !['id', 'patientId', 'time', 'recordedBy'].includes(k));
  if (!filled.length) return 'Enter at least one value';
  return out;
}

