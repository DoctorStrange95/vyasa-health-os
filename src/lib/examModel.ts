// Shared model for the examination body diagram.
//
// One visit stores its examination as:
//   bodyFindings  id → quick findings picked for that part  ("Tender", "Swollen", …)
//   bodyNotes     id → what the doctor wrote about that part
//   bodySigns     general signs (pallor, icterus, …)
//   spineTests    spine tests found positive (Schober's reduced, SLR + L, …)
//
// The same ids are used by the diagram, the printed prescription and patient
// history, so they all describe a finding the same way. Ids written by the
// older coarse diagram ("chest", "l-arm", "b-lower", …) are still labelled, so
// old visits keep printing correctly.

export type ExamKind = 'joint' | 'spine' | 'si' | 'lung' | 'heart' | 'abd' | 'gb' | 'kidney' | 'bladder' | 'region';

export interface ExamData {
  generalExam?: string;    // free text, printed as "General Examination"
  systemicExam?: string;   // free text, printed as "Systemic Examination"
  bodyNotes?: Record<string, string>;
  bodyFindings?: Record<string, string[]>;
  bodySigns?: string[];
  spineTests?: string[];
}

export const CHIPS: Partial<Record<ExamKind, string[]>> = {
  joint: ['Tender', 'Swollen', 'Warm', 'Deformity', '↓ ROM', 'Crepitus'],
  spine: ['Tender', 'Paraspinal spasm', 'Step', 'Pain on percussion', '↓ ROM', 'Kyphosis', 'Scoliosis', '↓ Lordosis', 'Normal'],
  si: ['Tender', 'FABER +', 'Gaenslen +', 'Normal'],
  lung: ['Crepitations', 'Wheeze', '↓ Air entry', 'Dull', 'Normal'],
  heart: ['Murmur', 'Gallop', 'Muffled', 'Irregular', 'Normal'],
  abd: ['Tender', 'Guarding', 'Rebound', 'Mass', 'Enlarged', 'Normal'],
  gb: ["Murphy's +", 'Tender', 'Normal'],
  kidney: ['Renal angle tender', 'Ballotable', 'Normal'],
  bladder: ['Distended', 'Tender', 'Normal'],
};

// Same wording the older diagram stored, so old visits stay ticked.
export const GENERAL_SIGNS = ['Pallor', 'Icterus / Jaundice', 'Cyanosis', 'Clubbing', 'Koilonychia', 'Pitting Oedema', 'Lymphadenopathy', 'Dehydration'];
// One-tap normal lines for the systemic examination box.
export const SYSTEM_NORMALS: [string, string][] = [
  ['CVS normal', 'CVS: S1 S2 heard, no murmur.'],
  ['RS normal', 'RS: bilateral air entry equal, no added sounds.'],
  ['P/A normal', 'P/A: soft, non-tender, no organomegaly.'],
  ['CNS normal', 'CNS: conscious, oriented, no focal deficit.'],
];

/** "Conscious, oriented, afebrile. No icterus, cyanosis, …" — leaves out any sign that is ticked. */
export function normalGeneralExam(ticked: string[]): string {
  const name: Record<string, string> = { 'Icterus / Jaundice': 'icterus', 'Pitting Oedema': 'pedal oedema' };
  const absent = GENERAL_SIGNS.filter(s => !ticked.includes(s)).map(s => name[s] ?? s.toLowerCase());
  return 'Conscious, oriented, afebrile.' + (absent.length ? ` No ${absent.join(', ')}.` : '');
}

export const SPINE_TESTS = ["Schober's reduced", 'SLR + R', 'SLR + L', 'Occiput–wall gap', 'Chest expansion ↓', 'Tragus–wall ↑'];

// ── Joints ───────────────────────────────────────────────────────────────────
// Body joints: [id, label, short, frontX, frontY, dot size, shown on back view]
// on a 200×440 figure. The back view mirrors x.
export const BODY_JOINTS: [string, string, string, number, number, number, boolean][] = [
  ['r-tmj', 'R TMJ', 'TMJ', 82, 44, 20, false], ['l-tmj', 'L TMJ', 'TMJ', 118, 44, 20, false],
  ['r-sc', 'R SC', 'SC', 89, 88, 20, false], ['l-sc', 'L SC', 'SC', 111, 88, 20, false],
  ['r-ac', 'R AC', 'AC', 68, 88, 20, false], ['l-ac', 'L AC', 'AC', 132, 88, 20, false],
  ['r-shoulder', 'R shoulder', 'Sh', 54, 108, 26, true], ['l-shoulder', 'L shoulder', 'Sh', 146, 108, 26, true],
  ['r-elbow', 'R elbow', 'El', 44, 178, 26, true], ['l-elbow', 'L elbow', 'El', 156, 178, 26, true],
  ['r-wrist', 'R wrist', 'Wr', 35, 234, 26, true], ['l-wrist', 'L wrist', 'Wr', 165, 234, 26, true],
  ['r-hip', 'R hip', 'Hip', 76, 238, 26, false], ['l-hip', 'L hip', 'Hip', 124, 238, 26, false],
  ['r-knee', 'R knee', 'Kn', 81, 340, 26, true], ['l-knee', 'L knee', 'Kn', 119, 340, 26, true],
  ['r-ankle', 'R ankle', 'Ank', 82, 412, 26, true], ['l-ankle', 'L ankle', 'Ank', 118, 412, 26, true],
];

// Small joints, right side coordinates; the left side mirrors them.
// [type, number, x, y] — hand on a 160×190 box, foot on a 150×186 box.
export const HAND_JOINTS: [string, number, number, number][] = [
  ['MCP', 1, 31, 124], ['PIP', 1, 19, 104],
  ['MCP', 2, 66, 100], ['PIP', 2, 66, 62], ['DIP', 2, 66, 40],
  ['MCP', 3, 85, 100], ['PIP', 3, 85, 54], ['DIP', 3, 85, 30],
  ['MCP', 4, 104, 100], ['PIP', 4, 104, 60], ['DIP', 4, 104, 40],
  ['MCP', 5, 122, 102], ['PIP', 5, 122, 78], ['DIP', 5, 122, 58],
];
export const FOOT_JOINTS: [string, number, number, number][] = [
  ['MTP', 1, 117, 84], ['toe IP', 1, 117, 50], ['MTP', 2, 95, 86], ['toe IP', 2, 95, 56],
  ['MTP', 3, 77, 88], ['toe IP', 3, 77, 61], ['MTP', 4, 60, 90], ['toe IP', 4, 60, 67],
  ['MTP', 5, 43, 92], ['toe IP', 5, 43, 74], ['tarsus', 0, 78, 134],
];

export function smallJointId(side: 'r' | 'l', type: string, n: number): string {
  return `${side}-${type.replace('toe IP', 'toe').toLowerCase()}${n || ''}`;
}
export function smallJointShort(type: string, n: number): string {
  if (type === 'tarsus') return 'Ta';
  return ({ MCP: 'M', PIP: 'P', DIP: 'D', MTP: 'M', 'toe IP': 'I' } as Record<string, string>)[type] + n;
}

// ── Spine ────────────────────────────────────────────────────────────────────
export const SPINE_LEVELS: [string, string][] = [
  ...Array.from({ length: 7 }, (_, i) => [`sp-C${i + 1}`, `C${i + 1}`] as [string, string]),
  ...Array.from({ length: 12 }, (_, i) => [`sp-T${i + 1}`, `T${i + 1}`] as [string, string]),
  ...Array.from({ length: 5 }, (_, i) => [`sp-L${i + 1}`, `L${i + 1}`] as [string, string]),
];
export const SPINE_ORDER = [...SPINE_LEVELS.map(l => l[0]), 'sacrum', 'coccyx'];

// ── Back view, organs, abdominal regions ─────────────────────────────────────
// [id, label, x, y, kind] on the 200×440 figure (back view).
export const BACK_AREAS: [string, string, number, number, ExamKind][] = [
  ['r-lung-up', 'R upper zone', 126, 116, 'lung'], ['r-lung-base', 'R lung base', 124, 154, 'lung'],
  ['l-lung-up', 'L upper zone', 74, 116, 'lung'], ['l-lung-base', 'L lung base', 76, 154, 'lung'],
  ['r-renal', 'R renal angle', 124, 184, 'kidney'], ['l-renal', 'L renal angle', 76, 184, 'kidney'],
];
// [id, label, x, y, kind] on the 300×340 torso.
export const ORGANS: [string, string, number, number, ExamKind][] = [
  ['r-lung', 'R lung', 100, 108, 'lung'], ['l-lung', 'L lung', 210, 108, 'lung'], ['heart', 'Heart', 172, 124, 'heart'],
  ['liver', 'Liver', 98, 174, 'abd'], ['gallbladder', 'Gallbladder', 120, 206, 'gb'], ['stomach', 'Stomach', 206, 188, 'abd'],
  ['spleen', 'Spleen', 250, 154, 'abd'], ['pancreas', 'Pancreas', 168, 214, 'abd'],
  ['r-kidney', 'R kidney', 74, 240, 'kidney'], ['l-kidney', 'L kidney', 228, 240, 'kidney'],
  ['bowel', 'Bowel', 152, 266, 'abd'], ['appendix', 'Appendix', 80, 318, 'abd'], ['bladder', 'Bladder', 168, 318, 'bladder'],
];
export const ABD_REGIONS: [string, string, string][] = [
  ['rhc', 'RHC', 'R hypochondrium'], ['epi', 'Epigastric', 'Epigastric'], ['lhc', 'LHC', 'L hypochondrium'],
  ['rl', 'R lumbar', 'R lumbar'], ['umb', 'Umbilical', 'Umbilical'], ['ll', 'L lumbar', 'L lumbar'],
  ['rif', 'RIF', 'R iliac fossa'], ['sp', 'Suprapubic', 'Suprapubic'], ['lif', 'LIF', 'L iliac fossa'],
];

// Region ids written by the older coarse diagram.
const LEGACY: Record<string, string> = {
  head: 'Head / face / CNS', neck: 'Neck / throat / JVP', chest: 'Chest', abdomen: 'Abdomen', pelvis: 'Pelvis / groin',
  'l-shoulder': 'L shoulder / axilla', 'r-shoulder': 'R shoulder / axilla', 'l-arm': 'L arm / elbow', 'r-arm': 'R arm / elbow',
  'l-hand': 'L hand / wrist', 'r-hand': 'R hand / wrist', 'l-thigh': 'L thigh / hip', 'r-thigh': 'R thigh / hip',
  'l-leg': 'L leg / knee / ankle', 'r-leg': 'R leg / knee / ankle', 'l-foot': 'L foot', 'r-foot': 'R foot',
  'b-head': 'Occiput', 'b-neck': 'Nape / cervical spine', 'b-upper': 'Upper back / thoracic', 'b-lower': 'Lower back / lumbar',
  'b-sacrum': 'Sacrum / gluteal', 'b-l-scap': 'L scapula', 'b-r-scap': 'R scapula', 'b-l-arm': 'L posterior arm',
  'b-r-arm': 'R posterior arm', 'b-l-hand': 'L dorsum of hand', 'b-r-hand': 'R dorsum of hand', 'b-l-thigh': 'L posterior thigh',
  'b-r-thigh': 'R posterior thigh', 'b-l-calf': 'L calf', 'b-r-calf': 'R calf', 'b-l-heel': 'L heel', 'b-r-heel': 'R heel',
};

// ── Lookup tables ────────────────────────────────────────────────────────────
export const LABEL: Record<string, string> = {};
export const KIND: Record<string, ExamKind> = {};
const GROUP: Record<string, string> = {};   // "R MCP" — used to merge "R MCP 2, 3 tender"
const NUM: Record<string, number> = {};

BODY_JOINTS.forEach(([id, l]) => { LABEL[id] = l; KIND[id] = 'joint'; });
(['r', 'l'] as const).forEach(sd => [...HAND_JOINTS, ...FOOT_JOINTS].forEach(([t, n]) => {
  const id = smallJointId(sd, t, n);
  LABEL[id] = `${sd.toUpperCase()} ${t}${n || ''}`;
  KIND[id] = 'joint';
  if (n) { GROUP[id] = `${sd.toUpperCase()} ${t}`; NUM[id] = n; }
}));
SPINE_LEVELS.forEach(([id, l]) => { LABEL[id] = l; KIND[id] = 'spine'; });
LABEL.sacrum = 'Sacrum'; KIND.sacrum = 'spine';
LABEL.coccyx = 'Coccyx'; KIND.coccyx = 'spine';
LABEL['l-si'] = 'L SI joint'; KIND['l-si'] = 'si';
LABEL['r-si'] = 'R SI joint'; KIND['r-si'] = 'si';
BACK_AREAS.forEach(([id, l, , , k]) => { LABEL[id] = l; KIND[id] = k; });
ORGANS.forEach(([id, l, , , k]) => { LABEL[id] = l; KIND[id] = k; });
ABD_REGIONS.forEach(([id, , full]) => { LABEL[`abd-${id}`] = full; KIND[`abd-${id}`] = 'abd'; });
// Legacy ids never collide with the joint ids above except r-/l-shoulder, which
// keep the new label.
Object.entries(LEGACY).forEach(([id, l]) => { if (!LABEL[id]) { LABEL[id] = l; KIND[id] = 'region'; } });

export const ALL_JOINTS = Object.keys(KIND).filter(k => KIND[k] === 'joint');
const N5 = [1, 2, 3, 4, 5];
export const DAS28 = ['shoulder', 'elbow', 'wrist', 'knee'].flatMap(j => [`r-${j}`, `l-${j}`])
  .concat(...(['r', 'l'] as const).flatMap(sd => [N5.map(n => `${sd}-mcp${n}`), N5.map(n => `${sd}-pip${n}`)]));
const SWOLLEN_66 = ALL_JOINTS.filter(id => !id.endsWith('-hip'));

export const JOINT_GROUPS: [string, string[]][] = [
  ['All 28', DAS28],
  ['R MCPs', N5.map(n => `r-mcp${n}`)], ['L MCPs', N5.map(n => `l-mcp${n}`)],
  ['R PIPs', N5.map(n => `r-pip${n}`)], ['L PIPs', N5.map(n => `l-pip${n}`)],
  ['R DIPs', [2, 3, 4, 5].map(n => `r-dip${n}`)], ['L DIPs', [2, 3, 4, 5].map(n => `l-dip${n}`)],
  ['Wrists', ['r-wrist', 'l-wrist']], ['Knees', ['r-knee', 'l-knee']], ['Ankles', ['r-ankle', 'l-ankle']],
  ['R MTPs', N5.map(n => `r-mtp${n}`)], ['L MTPs', N5.map(n => `l-mtp${n}`)],
];

export function labelOf(id: string): string {
  return LABEL[id] ?? id.replace(/-/g, ' ');
}
export function kindOf(id: string): ExamKind {
  return KIND[id] ?? 'region';
}

// ── Counts and summary ───────────────────────────────────────────────────────
export function jointCounts(f: Record<string, string[]> = {}) {
  const has = (id: string, c: string) => (f[id] ?? []).includes(c);
  return {
    tjc: DAS28.filter(id => has(id, 'Tender')).length,
    sjc: DAS28.filter(id => has(id, 'Swollen')).length,
    tjc68: ALL_JOINTS.filter(id => has(id, 'Tender')).length,
    sjc66: SWOLLEN_66.filter(id => has(id, 'Swollen')).length,
  };
}

export function hasBodyExam(d: ExamData): boolean {
  return Object.values(d.bodyFindings ?? {}).some(v => v.length > 0)
    || Object.values(d.bodyNotes ?? {}).some(v => v?.trim())
    || (d.bodySigns?.length ?? 0) > 0
    || (d.spineTests?.length ?? 0) > 0;
}

/**
 * The examination written out as short lines, e.g.
 *   "Joints: DAS28 TJC 4/28, SJC 2/28 (full count 5/68, 2/66). R knee tender, swollen (effusion); R MCP 2, 3 tender."
 *   "Spine: L4–L5 tender; Schober's reduced."
 * Used on screen, on the printed prescription and in patient history.
 */
export function buildExamSummary(d: ExamData): string[] {
  const f = d.bodyFindings ?? {};
  const notes = d.bodyNotes ?? {};
  const fsOf = (id: string) => (f[id] ?? []).map(x => x.toLowerCase()).join(', ');
  const noteOf = (id: string) => (notes[id] ?? '').trim();
  const desc = (id: string) => labelOf(id) + (fsOf(id) ? ' ' + fsOf(id) : '') + (noteOf(id) ? ` (${noteOf(id)})` : '');
  const ids = Array.from(new Set([...Object.keys(LABEL), ...Object.keys(f), ...Object.keys(notes)]));
  const recorded = ids.filter(id => (f[id] ?? []).length || noteOf(id));
  const lines: string[] = [];

  const jr = recorded.filter(id => KIND[id] === 'joint');
  if (jr.length) {
    const c = jointCounts(f);
    const merged: { text?: string; g?: string; nums?: number[]; fs?: string }[] = [];
    const at: Record<string, number> = {};
    jr.forEach(id => {
      if (GROUP[id] && !noteOf(id)) {
        const k = GROUP[id] + '|' + fsOf(id);
        if (at[k] !== undefined) { merged[at[k]].nums!.push(NUM[id]); return; }
        at[k] = merged.length;
        merged.push({ g: GROUP[id], nums: [NUM[id]], fs: fsOf(id) });
      } else merged.push({ text: desc(id) });
    });
    const parts = merged.map(m => m.text ?? `${m.g} ${m.nums!.join(', ')}${m.fs ? ' ' + m.fs : ''}`);
    const counted = c.tjc68 + c.sjc66 > 0
      ? `DAS28 TJC ${c.tjc}/28, SJC ${c.sjc}/28 (full count ${c.tjc68}/68, ${c.sjc66}/66). ` : '';
    lines.push(`Joints: ${counted}${parts.join('; ')}.`);
  }

  // Neighbouring spine levels with the same findings read as a range: "L4–L5 tender".
  const runs: { ids: string[]; fs: string; note: string }[] = [];
  SPINE_ORDER.forEach(id => {
    if (!(f[id] ?? []).length && !noteOf(id)) return;
    const last = runs[runs.length - 1];
    const adjacent = last && SPINE_ORDER.indexOf(last.ids[last.ids.length - 1]) === SPINE_ORDER.indexOf(id) - 1;
    if (last && adjacent && id.startsWith('sp-') && last.fs === fsOf(id) && last.note === noteOf(id)) last.ids.push(id);
    else runs.push({ ids: [id], fs: fsOf(id), note: noteOf(id) });
  });
  const spine = [
    ...runs.map(r => (r.ids.length > 1 ? `${labelOf(r.ids[0])}–${labelOf(r.ids[r.ids.length - 1])}` : labelOf(r.ids[0]))
      + (r.fs ? ' ' + r.fs : '') + (r.note ? ` (${r.note})` : '')),
    ...recorded.filter(id => KIND[id] === 'si').map(desc),
    ...(d.spineTests ?? []).map(x => x.replace('+ R', '+ve (R)').replace('+ L', '+ve (L)')),
  ];
  if (spine.length) lines.push(`Spine: ${spine.join('; ')}.`);

  const chest = recorded.filter(id => KIND[id] === 'lung' || KIND[id] === 'heart');
  if (chest.length) lines.push(`Chest: ${chest.map(desc).join('; ')}.`);
  const abd = recorded.filter(id => ['abd', 'gb', 'kidney', 'bladder'].includes(KIND[id]));
  if (abd.length) lines.push(`Abdomen: ${abd.map(desc).join('; ')}.`);
  const other = recorded.filter(id => !KIND[id] || KIND[id] === 'region');
  if (other.length) lines.push(...other.map(id => `${labelOf(id)}: ${[fsOf(id), noteOf(id)].filter(Boolean).join(', ')}`));
  if (d.bodySigns?.length) lines.push(`General: ${d.bodySigns.map(x => x.toLowerCase()).join(', ')} present.`);
  return lines;
}
