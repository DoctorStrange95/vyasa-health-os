import { api } from '@/lib/api';

// Home readings a patient (or family member) records: BP, sugar, weight, SpO₂.

export type SugarWhen = 'fasting' | 'pp' | 'random';
export interface Reading {
  id: string; profileId: string; kind: 'bp' | 'sugar' | 'weight' | 'spo2'; takenAt: string; note: string;
  systolic?: number; diastolic?: number; pulse?: number | null; value?: number; sugarWhen?: SugarWhen;
  /** Shown to the doctor: taken at home (the patient's app) or measured at the clinic. */
  source?: 'home' | 'clinic';
}
export interface SharingClinic { patientId: string; name: string; live: boolean }

export const SUGAR_LABEL: Record<SugarWhen, string> = { fasting: 'Fasting', pp: 'After food (2 h)', random: 'Random' };

export const readingsApi = {
  list: (profileId: string, days = 90) => api.get<{ readings: Reading[]; sharing: SharingClinic[] }>(`/portal/readings?profileId=${encodeURIComponent(profileId)}&days=${days}`),
  add: (b: Record<string, unknown>) => api.post<{ id: string }>('/portal/readings', b),
  remove: (id: string) => api.del<{ ok: true }>(`/portal/readings/${encodeURIComponent(id)}`),
  share: (profileId: string, patientId: string, live: boolean) => api.put<{ ok: true; live: boolean }>('/portal/readings/share', { profileId, patientId, live }),
  summary: (profileId: string, days: number) => api.post<{ url: string; days: number }>('/portal/readings/summary', { profileId, days }),
  /** For the clinic: readings the patient shares live with it. */
  forPatient: (patientId: string) => api.get<{ shared: boolean; onVyasa: boolean; readings: Reading[] }>(`/patients/${encodeURIComponent(patientId)}/home-readings`),
  /** A summary link someone shared (no sign-in). */
  publicSummary: (token: string) => api.get<{ name: string; age: number | null; sex: string; days: number; sharedAt: string; readings: Reading[] }>(`/public/readings/${encodeURIComponent(token)}`),
};

/** good / warning / serious / critical — always shown with words, never colour alone. */
export type Level = 'good' | 'warning' | 'serious' | 'critical';
/** `dir`: which way it is off (up: high, down: low); none when normal. */
export interface Verdict { level: Level; words: string; dir?: 'up' | 'down' }

/**
 * Plain-word check of one reading against general adult ranges. Doctors may set
 * different targets for a person — the screens say so.
 */
export function verdict(r: Reading): Verdict | null {
  if (r.kind === 'bp' && r.systolic != null && r.diastolic != null) {
    const s = r.systolic, d = r.diastolic;
    if (s >= 180 || d >= 120) return { level: 'critical', words: 'Very high — contact your doctor today', dir: 'up' };
    if (s >= 140 || d >= 90) return { level: 'serious', words: 'High', dir: 'up' };
    if (s < 90 || d < 60) return { level: 'warning', words: 'Low', dir: 'down' };
    if (s >= 130 || d >= 80) return { level: 'warning', words: 'A little high', dir: 'up' };
    return { level: 'good', words: 'Normal' };
  }
  if (r.kind === 'sugar' && r.value != null) {
    const v = r.value;
    if (v < 54) return { level: 'critical', words: 'Very low — take sugar now and call your doctor', dir: 'down' };
    if (v < 70) return { level: 'serious', words: 'Low', dir: 'down' };
    if (v >= 300) return { level: 'critical', words: 'Very high — contact your doctor today', dir: 'up' };
    if (r.sugarWhen === 'fasting') return v >= 126 ? { level: 'serious', words: 'High', dir: 'up' } : v >= 100 ? { level: 'warning', words: 'A little high', dir: 'up' } : { level: 'good', words: 'Normal' };
    return v >= 200 ? { level: 'serious', words: 'High', dir: 'up' } : v >= 140 ? { level: 'warning', words: 'A little high', dir: 'up' } : { level: 'good', words: 'Normal' };
  }
  if (r.kind === 'spo2' && r.value != null) {
    const v = r.value;
    if (v < 88) return { level: 'critical', words: 'Very low — get medical help now', dir: 'down' };
    if (v < 92) return { level: 'serious', words: 'Low', dir: 'down' };
    if (v < 95) return { level: 'warning', words: 'A little low', dir: 'down' };
    return { level: 'good', words: 'Normal' };
  }
  return null;
}

/** Status chip colours (fixed status palette) with text in ink. */
export const LEVEL_STYLE: Record<Level, { dot: string; chip: string; icon: string }> = {
  good: { dot: '#0aac23', chip: 'bg-emerald-50 text-emerald-900 border-emerald-200', icon: '✓' },
  warning: { dot: '#fbb315', chip: 'bg-amber-50 text-amber-900 border-amber-200', icon: '!' },
  serious: { dot: '#f18a59', chip: 'bg-orange-50 text-orange-900 border-orange-200', icon: '!!' },
  critical: { dot: '#dc3c3d', chip: 'bg-red-50 text-red-900 border-red-200', icon: '⚠' },
};

export const readingText = (r: Reading): string =>
  r.kind === 'bp' ? `${r.systolic}/${r.diastolic} mmHg${r.pulse ? ` · pulse ${r.pulse}` : ''}`
    : r.kind === 'sugar' ? `${r.value} mg/dL · ${SUGAR_LABEL[r.sugarWhen ?? 'random']}`
      : r.kind === 'weight' ? `${r.value} kg` : `SpO₂ ${r.value}%`;

export const whenText = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const KIND_TITLE: Record<Reading['kind'], string> = { bp: 'Blood pressure', sugar: 'Blood sugar', weight: 'Weight', spo2: 'Oxygen (SpO₂)' };
