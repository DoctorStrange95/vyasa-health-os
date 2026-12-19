import type { Medication } from '@/types';

/** An OPD consultation's medicines, saved together: what was written, and what the doctor chose to stop. */
export interface ConsultMedicines {
  patientId: string; visitId: string; prescribedBy: string; time: string;
  meds: { drug: string; dose: string; route: string; frequency: string; duration: string; instructions: string }[];
  stop: { id: string; note?: string }[];
}

/** What the doctor does with one running ward order on a round (no entry = continue). */
export type RoundAct =
  | { act: 'change'; dose: string; route: string; frequency: string; duration: string; instructions: string }
  | { act: 'hold' | 'stop' | 'resume'; note?: string };

/** A ward round's medicines, saved together: changes to the running orders, new ones, and the round's orders. */
export interface RoundMedicines {
  patientId: string; visitId: string; prescribedBy: string; time: string;
  actions: ({ id: string } & RoundAct)[];
  meds: ConsultMedicines['meds'];
  orders: string; ordersChanged: boolean;
}

/** One medicine, whatever way its name was typed: "Tab. Metformin" = "metformin" (same rule as the server). */
export function drugKey(drug: unknown): string {
  return String(drug ?? '').toLowerCase()
    .replace(/^\s*(tab|tabs|tablet|cap|caps|capsule|syr|syrup|susp|inj|injection|drops?|oint|ointment|cream|gel|mdi|inhaler|sachet|lotion)\b\.?\s*/, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Medicine names often carry their strength ("Tab. Metformin 500mg") and the dose box
// repeats it ("500mg"): print it once.
const AMOUNT = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|ml|iu|units?|%)(?![a-z])/gi;
const amounts = (s: string) => [...s.matchAll(AMOUNT)].map(m => `${m[1]}${m[2].toLowerCase().replace(/^units?$/, 'iu')}`);
/** The dose to print beside a medicine's name: none when it only repeats the strength in the name. */
export function doseBeside(drug: unknown, dose: unknown): string {
  const d = String(dose ?? '').trim();
  const inName = amounts(String(drug ?? ''));
  const own = amounts(d);
  return own.length && !d.replace(AMOUNT, '').replace(/[\s+,/&]+/g, '') && own.every(a => inName.includes(a)) ? '' : d;
}
/** "Tab. Metformin 500mg" + "500mg" → "Tab. Metformin 500mg"; "Tab. Metformin 500mg" + "1 tab" → both. */
export const drugWithDose = (drug: unknown, dose: unknown) =>
  [String(drug ?? '').trim(), doseBeside(drug, dose)].filter(Boolean).join(' ');

/** "Metformin 500 mg BD" — how a running medicine is named on the pad and in lists. */
export const medLabel = (m: { drug: string; dose?: string; frequency?: string }) =>
  [drugWithDose(m.drug, m.dose), String(m.frequency ?? '').trim()].filter(Boolean).join(' ');

/** A prescription row from the server, whichever shape it comes in (the patient list sends raw rows). */
export function rxFromRow(r: Record<string, unknown>): Medication {
  const s = (v: unknown) => (v == null ? '' : String(v));
  const endsOn = r.endsOn ?? r.ends_on;
  return {
    id: s(r.id), patientId: s(r.patientId ?? r.patient_id), drug: s(r.drug), dose: s(r.dose),
    route: s(r.route), frequency: s(r.frequency), duration: s(r.duration), instructions: s(r.instructions),
    status: (s(r.status) || 'active') as Medication['status'],
    time: s(r.time ?? r.prescribed_at ?? r.created_at), prescribedBy: s(r.prescribedBy ?? r.doctor_name),
    statusNote: s(r.statusNote ?? r.status_note), statusBy: s(r.statusBy ?? r.status_by),
    statusAt: (r.statusAt ?? r.status_at ?? null) as string | null, replaces: (r.replaces ?? null) as string | null,
    visitId: (r.visitId ?? r.visit_id ?? null) as string | null,
    endsOn: endsOn ? s(endsOn).slice(0, 10) : null,
    kind: (r.kind ?? null) as string | null,
  };
}

/** Running now (or held): the newest entry of each medicine. */
export function takingNow(rx: Medication[], exceptVisit?: string | null): Medication[] {
  const seen = new Set<string>();
  return [...rx]
    .filter(r => (r.status === 'active' || r.status === 'held') && (!exceptVisit || r.visitId !== exceptVisit))
    .sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''))
    .filter(r => { const k = drugKey(r.drug); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}

/** When a medicine was first started: follows "changed / written again" back to the first entry. */
export function firstStarted(r: Medication, all: Medication[]): string {
  let cur: Medication | undefined = r;
  let at = r.time;
  const seen = new Set<string>();
  while (cur?.replaces && !seen.has(cur.replaces)) {
    seen.add(cur.replaces);
    cur = all.find(x => x.id === cur!.replaces);
    if (cur?.time && cur.time < at) at = cur.time;
  }
  return at;
}
