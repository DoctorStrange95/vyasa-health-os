// Lab results: parameter templates, normal-range flags and report files.
import type { LabOrder, LabParam } from '@/types';
import { api, isApiEnabled } from '@/lib/api';

// ── Parameter templates ──────────────────────────────────────────────────────
// Common Indian OPD panels with adult reference ranges. Doctors can edit the
// range per report; these only prefill the form.
type Tpl = [name: string, unit: string, ref: string];
const PANELS: { match: RegExp; params: Tpl[] }[] = [
  { match: /\bcbc\b|complete blood|haemogram|hemogram/i, params: [
    // In the order a lab report lists them (PCV is the haematocrit, HCT; TLC the WBC count).
    ['Haemoglobin', 'g/dL', '12–16'], ['RBC count', 'million/µL', '4.0–5.5'], ['PCV', '%', '36–46'],
    ['MCV', 'fL', '80–100'], ['MCH', 'pg', '27–32'], ['MCHC', 'g/dL', '32–36'], ['RDW', '%', '11.5–14.5'],
    ['TLC', '/µL', '4000–11000'], ['Neutrophils', '%', '40–75'], ['Lymphocytes', '%', '20–45'],
    ['Monocytes', '%', '2–10'], ['Eosinophils', '%', '1–6'], ['Basophils', '%', '0–1'],
    ['Platelets', 'lakh/µL', '1.5–4.5'], ['ESR', 'mm/hr', '0–20'],
  ] },
  { match: /\blft\b|liver function/i, params: [
    ['Bilirubin total', 'mg/dL', '0.3–1.2'], ['Bilirubin direct', 'mg/dL', '0–0.3'], ['SGOT (AST)', 'U/L', '0–40'],
    ['SGPT (ALT)', 'U/L', '0–40'], ['ALP', 'U/L', '40–130'], ['Total protein', 'g/dL', '6–8.3'], ['Albumin', 'g/dL', '3.5–5'],
  ] },
  { match: /\b(rft|kft)\b|renal function|kidney function/i, params: [
    ['Urea', 'mg/dL', '15–45'], ['Creatinine', 'mg/dL', '0.6–1.2'], ['Uric acid', 'mg/dL', '3.5–7.2'],
    ['Sodium', 'mmol/L', '135–145'], ['Potassium', 'mmol/L', '3.5–5.1'], ['Chloride', 'mmol/L', '98–107'],
  ] },
  { match: /electrolyte/i, params: [
    ['Sodium', 'mmol/L', '135–145'], ['Potassium', 'mmol/L', '3.5–5.1'], ['Chloride', 'mmol/L', '98–107'],
  ] },
  { match: /\babg\b|arterial blood gas/i, params: [
    ['pH', '', '7.35–7.45'], ['pCO₂', 'mmHg', '35–45'], ['pO₂', 'mmHg', '80–100'], ['HCO₃', 'mmol/L', '22–26'],
    ['Base excess', 'mmol/L', '-2–2'], ['Lactate', 'mmol/L', '0.5–2'],
  ] },
  { match: /\bpt\b.*inr|prothrombin|\binr\b/i, params: [['PT', 'sec', '11–13.5'], ['INR', '', '0.8–1.2']] },
  { match: /lipid/i, params: [
    ['Total cholesterol', 'mg/dL', '<200'], ['Triglycerides', 'mg/dL', '<150'], ['HDL', 'mg/dL', '>40'],
    ['LDL', 'mg/dL', '<100'], ['VLDL', 'mg/dL', '<30'],
  ] },
  { match: /thyroid|\btsh\b|t3|t4/i, params: [
    ['T3', 'ng/dL', '80–200'], ['T4', 'µg/dL', '5.1–14.1'], ['TSH', 'µIU/mL', '0.4–4.5'],
  ] },
  { match: /sugar|glucose|\bfbs\b|\bppbs\b|\brbs\b/i, params: [
    ['Fasting', 'mg/dL', '70–100'], ['Post-prandial', 'mg/dL', '<140'], ['Random', 'mg/dL', '<140'],
  ] },
  { match: /hba1c/i, params: [['HbA1c', '%', '<5.7']] },
  { match: /urine\s*(r\/?m|routine)/i, params: [
    ['Colour', '', ''], ['pH', '', '4.5–8'], ['Specific gravity', '', '1.005–1.030'], ['Protein', '', 'Nil'],
    ['Sugar', '', 'Nil'], ['Pus cells', '/hpf', '0–5'], ['RBC', '/hpf', '0–2'], ['Epithelial cells', '/hpf', '0–5'],
  ] },
  { match: /vit(amin)?\.?\s*d/i, params: [['25-OH Vitamin D', 'ng/mL', '30–100']] },
  { match: /b12/i, params: [['Vitamin B12', 'pg/mL', '200–900']] },
];

export function templateFor(testName: string): LabParam[] | null {
  const p = PANELS.find(x => x.match.test(testName));
  return p ? p.params.map(([name, unit, ref]) => ({ name, value: '', unit, ref })) : null;
}

// Tests that are panels of several values (a CBC is Hb, TLC, platelets…, not one number).
// A single test that only shares words with a panel (RBS, T3) stays a single value.
const PANEL_NAMES = [/\bcbc\b|complete blood|ha?emogram/i, /\blft\b|liver function/i, /\b(rft|kft)\b|renal function|kidney function/i,
  /lipid/i, /thyroid (profile|function)|\btft\b/i, /urine\s*(r\/?m|routine)/i, /electrolyte/i, /\babg\b|arterial blood gas/i, /\bpt\b.*inr|prothrombin/i];
/** The values a panel test is made of, or null for a test that is one value. */
export function panelParts(testName: string): LabParam[] | null {
  return PANEL_NAMES.some(r => r.test(testName)) ? templateFor(testName) : null;
}

export const COMMON_TESTS = ['CBC', 'LFT', 'KFT', 'Blood Sugar (F/PP)', 'HbA1c', 'Lipid Profile', 'Thyroid (T3/T4/TSH)',
  'Urine R/M', 'S. Vitamin B12', 'S. Vitamin D', 'ESR', 'CRP', 'Blood Culture', 'ECG', 'Chest X-Ray', 'USG Abdomen', '2D Echo'];

// ── Flags ────────────────────────────────────────────────────────────────────
const num = (s: string) => parseFloat(s.replace(/,/g, ''));

/** 'H' / 'L' when a numeric value falls outside a range like "12–16", "<200" or ">40". */
export function flagOf(value?: string, ref?: string): 'H' | 'L' | null {
  if (!value || !ref) return null;
  const v = num(value);
  if (isNaN(v)) return null;
  const r = ref.replace(/\s/g, '');
  let m = /^(-?[\d.,]+)[-–to]+(-?[\d.,]+)/i.exec(r);
  if (m) return v < num(m[1]) ? 'L' : v > num(m[2]) ? 'H' : null;
  m = /^(<|≤|<=|upto)([\d.,]+)/i.exec(r);
  if (m) return v > num(m[2]) ? 'H' : null;
  m = /^(>|≥|>=)([\d.,]+)/.exec(r);
  if (m) return v < num(m[2]) ? 'L' : null;
  return null;
}

export function isResulted(l: LabOrder): boolean {
  return !!(l.result?.trim() || l.params?.some(p => p.value?.trim()) || l.hasReport || l.reportDataUrl
    || l.status === 'resulted' || l.status === 'critical');
}

/** Values outside range, e.g. ["Hb 9.2 L", "TLC 13400 H"]. */
export function abnormalValues(l: LabOrder): string[] {
  const out: string[] = [];
  const f = flagOf(l.result, l.refRange);
  if (f) out.push(`${l.result}${l.unit ? ' ' + l.unit : ''} ${f}`);
  for (const p of l.params ?? []) {
    const pf = flagOf(p.value, p.ref);
    if (pf) out.push(`${p.name} ${p.value} ${pf}`);
  }
  return out;
}

export function isAbnormal(l: LabOrder): boolean {
  return !!l.critical || l.status === 'critical' || abnormalValues(l).length > 0;
}

// ── A result in one line ─────────────────────────────────────────────────────
const tkey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const arrow = (f: 'H' | 'L' | null) => (f === 'H' ? ' ↑' : f === 'L' ? ' ↓' : '');
const withUnit = (value: string, unit?: string) => {
  const v = value.trim(); const u = (unit ?? '').trim();
  return u && !v.toLowerCase().endsWith(u.toLowerCase()) ? `${v} ${u}` : v;
};

/** A one-value test whose only value carries the test's name (HbA1c → HbA1c 7.1 %): that value. */
export function soleParam(l: Pick<LabOrder, 'testName' | 'params'>): LabParam | null {
  const p = l.params ?? [];
  return p.length === 1 && tkey(p[0].name) === tkey(l.testName) ? p[0] : null;
}

/**
 * The values of a result, high ones with ↑ and low ones with ↓:
 * "7.1 % ↑" for a one-value test; for a panel, "LDL 162 ↑, HDL 38 ↓" (only the
 * out-of-range values, unless `all`). Empty when there is nothing to show.
 */
export function resultValues(l: LabOrder, all = false): string {
  const sole = soleParam(l);
  if (sole) return sole.value?.trim() ? withUnit(sole.value, sole.unit) + arrow(flagOf(sole.value, sole.ref)) : '';
  const params = (l.params ?? []).filter(p => p.value?.trim());
  if (params.length) {
    const shown = params.map(p => ({ p, f: flagOf(p.value, p.ref) })).filter(x => all || x.f);
    const text = shown.slice(0, all ? 60 : 3).map(({ p, f }) => `${p.name} ${withUnit(p.value, p.unit)}${arrow(f)}`);
    return text.join(', ') + (shown.length > text.length ? ` +${shown.length - text.length} more` : '');
  }
  const r = withoutTestName(l.testName, l.result ?? '');
  if (!r || r.length > 40) return '';
  return withUnit(r, l.unit) + arrow(flagOf(r, l.refRange));
}

/** "HbA1c 7.1 %" written for the test "HbA1c" → "7.1 %" (the name is already beside it). */
export function withoutTestName(test: string, result: string): string {
  const r = result.trim(); const t = test.trim();
  if (!t || r.toLowerCase().indexOf(t.toLowerCase()) !== 0) return r;
  const rest = r.slice(t.length);
  return /^[\s:–-]/.test(rest) ? rest.replace(/^[\s:–-]+/, '') : r;
}

/**
 * Orders still waiting although the same test has a result from after they were
 * placed — the result came as a record of its own (a report from an outside lab,
 * or one typed separately). They are done; nothing is awaited from them.
 */
export function supersededOrders(labs: LabOrder[]): Set<string> {
  const out = new Set<string>();
  const covers = (r: LabOrder, k: string) => tkey(r.testName) === k || r.testName.split(/[,;+]/).some(t => tkey(t) === k)
    || (r.params ?? []).some(p => p.value?.trim() && tkey(p.name) === k);
  const results = labs.filter(isResulted);
  for (const o of labs) {
    if (o.status !== 'ordered' || isResulted(o)) continue;
    const k = tkey(o.testName);
    const placed = new Date(o.orderedAt).getTime();
    if (k && results.some(r => r.id !== o.id && covers(r, k) && new Date(r.resultTime || r.orderedAt).getTime() >= placed)) out.add(o.id);
  }
  return out;
}

/** Older result of the same test (or same parameter) for a trend hint. */
export function previousValue(labs: LabOrder[], current: LabOrder, paramName?: string): { value: string; date: string } | null {
  const key = current.testName.trim().toLowerCase();
  const before = labs
    .filter(l => l.id !== current.id && new Date(l.orderedAt) < new Date(current.orderedAt))
    .sort((a, b) => new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime());
  for (const l of before) {
    if (paramName) {
      const p = l.params?.find(x => x.name.toLowerCase() === paramName.toLowerCase() && x.value?.trim());
      if (p) return { value: p.value, date: l.reportDate || l.orderedAt };
    } else if (l.testName.trim().toLowerCase() === key && l.result?.trim()) {
      return { value: l.result, date: l.reportDate || l.orderedAt };
    }
  }
  return null;
}

/** Normalises a lab row from either the old (snake_case) or new API. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- API rows come in two shapes
export function normalizeLab(r: Record<string, any>): LabOrder {
  return {
    id: r.id, patientId: r.patientId ?? r.patient_id, testName: r.testName ?? r.test_name, panel: r.panel ?? '',
    orderedBy: r.orderedBy ?? r.ordered_by ?? '', orderedAt: r.orderedAt ?? r.ordered_at ?? r.created_at,
    status: r.status ?? 'ordered', urgency: r.urgency ?? 'routine',
    result: r.result ?? '', unit: r.unit ?? '', refRange: r.refRange ?? r.ref_range ?? '',
    critical: r.critical ?? false, resultTime: r.resultTime ?? r.result_time ?? '',
    reportDataUrl: r.reportDataUrl ?? r.report_data_url ?? undefined,
    hasReport: r.hasReport ?? !!(r.reportDataUrl ?? r.report_data_url),
    params: r.params ?? undefined, notes: r.notes ?? undefined, labName: r.labName ?? r.lab_name ?? undefined,
    reportDate: r.reportDate ?? r.report_date ?? undefined,
    // Approved by a lab on Vyasa (locks the values), and the consultation the test was written in
    // (its written tests are then not listed a second time).
    releasedAt: r.releasedAt ?? r.released_at ?? undefined, reportNo: r.reportNo ?? r.report_no ?? undefined,
    sampleId: r.sampleId ?? r.sample_id ?? undefined, collectedAt: r.collectedAt ?? r.collected_at ?? undefined,
    visitId: r.visitId ?? r.visit_id ?? undefined, sentAt: r.sentAt ?? r.sent_at ?? undefined,
  };
}

// ── Report files ─────────────────────────────────────────────────────────────
// Kept in memory only: report images are large and must not go into the
// persisted store (phone storage is a few MB).
const reportCache = new Map<string, string>();
export const cacheReport = (id: string, dataUrl: string) => reportCache.set(id, dataUrl);

export async function loadReport(l: LabOrder): Promise<string | null> {
  const cached = reportCache.get(l.id) ?? l.reportDataUrl;
  if (cached) return cached;
  if (!isApiEnabled()) return null;
  const { reportDataUrl } = await api.get<{ reportDataUrl: string }>(`/labs/${l.id}/report`);
  if (reportDataUrl) reportCache.set(l.id, reportDataUrl);
  return reportDataUrl ?? null;
}

/** Browsers refuse to open data: URLs in a new tab, so hand them a blob URL. */
export function dataUrlToObjectUrl(dataUrl: string): string {
  const [head, body] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

const MAX_PDF_BYTES = 6 * 1024 * 1024;

/** Reads a report file. Photos are scaled down (phone photos are 3–8 MB). */
export async function readReportFile(file: File): Promise<string> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) throw new Error('PDF is larger than 6 MB. Please upload a smaller file or a photo of the report.');
    return fileToDataUrl(file);
  }
  if (!file.type.startsWith('image/')) throw new Error('Please choose a photo or a PDF.');
  const src = await fileToDataUrl(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read this image.')); i.src = src;
  });
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}
