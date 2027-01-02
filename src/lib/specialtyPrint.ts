/**
 * The specialty exam (Eye, Ortho, Skin, OBG, Paediatrics, Surgery, Dental, General) as it goes on
 * the printed prescription and its PDF: each box under the name the doctor sees on the consult
 * page — never the stored key ("iop_re") — in the order of the screen, with dates written out.
 *
 * Psychiatry notes print only when the doctor ticks "Psychiatry notes" in What to include (off
 * unless chosen): the prescription view leaves the 'psychiatry' exam out otherwise.
 */

const LABELS: Record<string, string> = {
  // General medicine
  gm_built: 'Built', gm_pallor: 'Pallor', gm_icterus: 'Icterus', gm_cyanosis: 'Cyanosis',
  gm_clubbing: 'Clubbing', gm_oedema: 'Oedema', gm_lymph: 'Lymph nodes', gm_jvp: 'JVP',
  // Ophthalmology
  va_re_ucva: 'Visual acuity RE — UCVA (unaided)', va_re_bcva: 'Visual acuity RE — BCVA (aided)',
  va_le_ucva: 'Visual acuity LE — UCVA (unaided)', va_le_bcva: 'Visual acuity LE — BCVA (aided)',
  iop_re: 'IOP RE (mmHg)', iop_le: 'IOP LE (mmHg)',
  refx_re_sph: 'Refraction RE — Sph', refx_re_cyl: 'Refraction RE — Cyl', refx_re_axis: 'Refraction RE — Axis',
  refx_le_sph: 'Refraction LE — Sph', refx_le_cyl: 'Refraction LE — Cyl', refx_le_axis: 'Refraction LE — Axis',
  add_power: 'Add (presbyopia)',
  ant_re: 'Anterior segment — RE', ant_le: 'Anterior segment — LE',
  post_re: 'Posterior segment — RE', post_le: 'Posterior segment — LE',
  // Orthopaedics
  orth_region: 'Affected Region', orth_laterality: 'Laterality', orth_mechanism: 'Mechanism of Injury',
  orth_xray: 'X-ray Findings', orth_mri_ct: 'MRI / CT Findings', orth_fracture_type: 'Fracture Type', orth_implant: 'Implant',
  // Dermatology
  derm_primary_lesion: 'Primary Lesion', derm_secondary_lesion: 'Secondary Lesion', derm_distribution: 'Distribution',
  derm_biopsy: 'Biopsy', derm_site: 'Site Description', derm_dermoscopy: 'Dermatoscopy Findings', derm_treatment: 'Treatment Approach',
  // OBG
  obg_lmp: 'LMP', obg_edd: 'EDD', obg_ga_weeks: 'GA (weeks)', obg_gravida: 'Gravida', obg_para: 'Para',
  obg_live: 'Live', obg_abortion: 'Abortion', obg_ga_source: 'GA Source', obg_presentation: 'Presentation',
  obg_pv_findings: 'P/V / Speculum Findings', obg_usg: 'USG Report Summary',
  // Paediatrics
  paed_apgar_1: 'APGAR @ 1 min', paed_apgar_5: 'APGAR @ 5 min', paed_birth_wt: 'Birth weight (kg)',
  paed_ga_birth: 'GA at birth (wk)', paed_dev_motor: 'Social / Gross motor', paed_dev_language: 'Language / Fine motor',
  paed_immunisation: 'Immunisation Status', paed_notes: 'Additional Notes',
  // Surgery
  surg_procedure_name: 'Procedure Name', surg_pre_op_dx: 'Pre-op Diagnosis', surg_post_op_dx: 'Post-op Diagnosis',
  surg_anaesthesia: 'Anaesthesia', surg_duration_min: 'Duration (min)', surg_blood_loss_ml: 'Blood Loss (ml)',
  surg_implant: 'Implant Used', surg_intraop: 'Intraoperative Findings', surg_postop: 'Post-op Instructions',
  // Dentistry
  dent_tooth_fdi: 'Tooth No. (FDI)', dent_diagnosis: 'Dental Diagnosis', dent_procedure: 'Procedure Done',
  dent_material: 'Material Used', dent_local_anaesthetic: 'Local Anaesthetic', dent_xray_type: 'Radiograph Type',
  dent_ohi_score: 'OHI Score', dent_xray_findings: 'Radiographic Findings', dent_post_op: 'Post-op Instructions',
  // Psychiatry (printed only when the doctor chooses)
  psych_mse: 'Mental Status Examination (MSE)', psych_scale_name: 'Assessment Scale', psych_scale_score: 'Score',
  psych_dsm5_dx: 'DSM-5 Diagnosis', psych_suicidal_ideation: 'Suicidal Ideation', psych_risk_level: 'Risk Level',
  psych_safety_plan: 'Safety Plan', psych_therapy_goal: 'Psychotherapy / Next Session Goal',
};
const ORDER = Object.keys(LABELS);
const DATES = new Set(['obg_lmp', 'obg_edd']);

/** A key from an older version, not in the list: "orth_rom" → "Orth rom". */
const plain = (key: string) => { const s = key.replace(/_/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

const writtenDate = (v: string) => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : v;
};

/** Which exam a box belongs to, by the start of its key, under the name of its chip on the consult page. */
const MODULES: [string, string, string[]][] = [
  ['general_medicine', 'General', ['gm_']],
  ['ophthalmology', 'Eye Exam', ['va_', 'iop_', 'refx_', 'add_', 'ant_', 'post_']],
  ['orthopaedics', 'Ortho', ['orth_']],
  ['dermatology', 'Derma', ['derm_']],
  ['obg', 'OBG', ['obg_']],
  ['paediatrics', 'Paediatrics', ['paed_']],
  ['surgery', 'Surgery', ['surg_']],
  ['dentistry', 'Dental', ['dent_']],
  ['psychiatry', 'Psych', ['psych_']],
];
export const specialtyModuleOf = (key: string) => MODULES.find(([, , pre]) => pre.some(p => key.startsWith(p)))?.[0] ?? 'other';

const written = (data?: Record<string, string>) => Object.entries(data ?? {})
  .filter(([, v]) => typeof v === 'string' && v.trim());

/** The exams with something written in them, in screen order, as [module, name]. */
export function specialtyModulesWritten(data?: Record<string, string>): [string, string][] {
  const have = new Set(written(data).map(([k]) => specialtyModuleOf(k)));
  const list = MODULES.filter(([m]) => have.has(m)).map(([m, name]) => [m, name] as [string, string]);
  return have.has('other') ? [...list, ['other', 'Other findings']] : list;
}

/** The specialty findings to print, as [name, value] in screen order — leaving out any exam the
 *  doctor left off this copy. */
export function specialtyPrintRows(data?: Record<string, string>, leaveOut?: Set<string>): [string, string][] {
  if (!data) return [];
  const rank = (k: string) => { const i = ORDER.indexOf(k); return i < 0 ? ORDER.length : i; };
  return written(data)
    .filter(([k]) => !leaveOut?.has(specialtyModuleOf(k)))
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([k, v]) => [LABELS[k] ?? plain(k), DATES.has(k) ? writtenDate(v.trim()) : v.trim()]);
}
