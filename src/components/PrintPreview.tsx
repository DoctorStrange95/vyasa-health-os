import { useRef, useState, useEffect } from 'react';
import { joinVyasaLine } from '@/lib/patientLink';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore, orgAddress, padHeadings, padNoteLines, DEFAULT_PAD, DEFAULT_NOTE_LINES, type OrgInfo } from '@/store/usePadStore';
import { specialtyPrintRows, specialtyModulesWritten } from '@/lib/specialtyPrint';
import { api, trackEvent } from '@/lib/api';
import { Printer, Send, X, ChevronDown, Settings2, Share2, Handshake } from 'lucide-react';
import { createPortal } from 'react-dom';
import { SendToPartner } from '@/components/partners/SendToPartner';
import { doctorPartnersApi, sentLine, type VisitSend } from '@/lib/doctorPartners';
import { cn, tempUnit } from '@/lib/utils';
import type { VaccineEntry, ProcedureEntry } from '@/types';
import { buildExamSummary } from '@/lib/examModel';
import { showMrn } from '@/lib/mrn';
import QRCode from 'qrcode';

const AYUR_FORMS = ['Vati', 'Churna', 'Kashaya', 'Arishta', 'Taila', 'Ghrita', 'Avaleha', 'Bhasma'];
/** "Cap. ", "Syr. " before the medicine; Ayurveda forms as a word, and not at all when the name already says it. */
function rxFormPrefix(form: string | undefined, drug: string): string {
  if (!form || form === 'Tab') return '';
  if (!AYUR_FORMS.includes(form)) return `${form}. `;
  return new RegExp(form.slice(0, 4), 'i').test(drug) ? '' : `${form} `;
}

const THEME_COLORS: Record<string, string> = {
  teal: '#0d9488', navy: '#0a1628', maroon: '#7f1d1d', dark: '#1e293b',
};

interface PrintSections {
  complaint: boolean;
  hopi: boolean;
  vitalsRow: boolean;
  specialtyExam: boolean;
  diagnosis: boolean;
  rx: boolean;
  investigation: boolean;
  advice: boolean;
  followup: boolean;
  vaccines: boolean;
  procedures: boolean;
  referral: boolean;
  examSection: boolean;
  /** Known conditions and past medical / surgical / family / social history. */
  pastHistory: boolean;
  /** Patient's age and sex under the name. */
  ageSex: boolean;
  /** The "Ongoing Medication" line. */
  ongoing: boolean;
  /** The "Drug Allergies" line. */
  allergies: boolean;
  /** "Substitution Instruction" under the medicines. */
  substitution: boolean;
  /** The note lines at the bottom (from the pad settings). */
  notes: boolean;
  /** The psychiatry exam — off unless the doctor ticks it. */
  psychNotes: boolean;
  /** The consult page's private note — off unless the doctor ticks it. */
  privateNote: boolean;
}

/** What the doctor chose to leave out — the WhatsApp message follows the same choice as the PDF. */
export interface ShareChoice { hiddenRx: string[]; diagnosis: boolean; rx: boolean; advice: boolean; followup: boolean }

const USUAL_KEY = 'vyasa-print-sections';
const ALL_ON: PrintSections = {
  complaint: true, hopi: true, pastHistory: true, vitalsRow: true, specialtyExam: true, examSection: true, diagnosis: true, rx: true,
  investigation: true, advice: true, followup: true, vaccines: true, procedures: true, referral: true, ageSex: true, ongoing: true,
  allergies: true, substitution: true, notes: true,
  // Kept for the doctor unless chosen: a patient's copy and older saved choices leave them off.
  psychNotes: false, privateNote: false,
};
function usualSections(): PrintSections {
  try {
    const saved = JSON.parse(localStorage.getItem(USUAL_KEY) ?? '{}') as Partial<PrintSections> & { v?: number };
    // Saved before version 2, "History (HOPI)" came along switched off (it was off for everyone
    // then), not by the doctor's choice: what is written now prints.
    if (saved.v !== 2) delete saved.hopi;
    delete saved.v;
    return { ...ALL_ON, ...saved };
  } catch { return ALL_ON; }
}

interface ConsultDraft {
  /** The doctor's own note — printed only when ticked in What to include. */
  privateNote?: string;
  chiefComplaint: string;
  hopi: string;
  diagnosis: string;
  icdCode: string;
  secondaryDx: string;
  rxRows: Array<{ id: string; form: string; drug: string; dose: string; strength: string; puffs: string; route: string; frequency: string; duration: string; instructions: string }>;
  vitals: { bp: string; hr: string; temp: string; spo2: string; weight: string; height: string; rr: string };
  investigation: string;
  advice: string;
  followUp: string;
  referredTo: string;
  // Optional — present from the live consult; may be absent when printing an old visit.
  generalExam?: string;
  systemicExam?: string;
  specialtyExam?: Record<string, string>;
  bodyNotes?: Record<string, string>;
  bodySigns?: string[];
  bodyFindings?: Record<string, string[]>;
  spineTests?: string[];
  comorbidities?: string[];
  pastMedical?: string;
  pastSurgical?: string;
  familyHistory?: string;
  socialHistory?: string;
  allergiesNote?: string;
  currentMeds?: string;
  /** Ward round differentials (DDs). */
  differentials?: string;
  consultationType?: 'offline' | 'video' | 'phone';
}

interface PrintPreviewProps {
  patient: any;
  draft: ConsultDraft;
  pad: any;
  clinicName?: string;
  clinicAddress?: string;
  clinicPhone?: string;
  onClose: () => void;
  /** Send on WhatsApp; makePdf builds the prescription PDF (named Prescription_<patient>_<date>.pdf). */
  onWhatsApp?: (makePdf: () => Promise<File | null>, choice?: ShareChoice) => void;
  /** Opened from a WhatsApp button: make the WhatsApp button stand out. */
  highlightWhatsApp?: boolean;
  /** A saved visit: shows “Send to pharmacy / lab” (the doctor's partners). */
  sendVisitId?: string;
  onEndConsult?: () => void;
  specialtyExam?: Record<string, string>;
  doctorSpecialty?: string;
  vaccines?: VaccineEntry[];
  procedures?: ProcedureEntry[];
  /** Set when an already-saved consultation was edited: the print says "Revised". */
  revisedAt?: string;
  /** Date of the consultation being printed; defaults to today for a new one. */
  visitDate?: string;
  /** Render only the paper (no toolbar), e.g. as a live preview in pad settings. */
  embedded?: boolean;
  /**
   * The doctor who wrote the prescription, when it is not the signed-in user
   * (the patient's own copy): their clinic letterhead, signature and booking
   * link. Without it, the signed-in doctor's are used.
   */
  issuer?: { org: OrgInfo | null; eSignUrl: string; bookingUrl: string };
  /**
   * The saved consultation being printed and who wrote it. When someone else
   * prints it (reception, a colleague), the writing doctor's own pad,
   * letterhead, signature and QR are used — the same paper the doctor gives.
   */
  printVisit?: { id: string; doctorId?: number | string | null };
  /** Patient's copy: print exactly as issued, without the doctor's section switches. */
  patientCopy?: boolean;
}

// Strip stale form prefixes so drug name never double-prints (e.g. "Syr. Tab. Metronidazole" → "Syr. Metronidazole")
const cleanDrug = (name: string) =>
  name.replace(/^(tab\.?|cap\.?|syr\.?|syrup|mdi\.?|drops?\.?|cream\.?|inj\.?|injection\.?|sachet\.?)\s+/i, '').trim();

// Strip embedded concentration (e.g. "Amoxicillin 228.5mg/5ml" → "Amoxicillin") so (strength) doesn't duplicate it
const CONC_RE = /\s*\d+(?:\.\d+)?\s*(?:mg|mcg|IU|g)\s*\/\s*\d+(?:\.\d+)?\s*(?:mL|ml|L|g)\b/gi;
const stripConc = (name: string) => name.replace(CONC_RE, '').replace(/\s+/g, ' ').trim();
// When a dose is written, drop the strength baked into the picked name ("Paracetamol 500mg" + 650mg → "Paracetamol 650mg", not "500mg 650mg").
const stripStrength = (name: string, dose?: string) => dose ? name.replace(/\s+\d+(?:\.\d+)?\s*(?:mg|mcg|g|IU|ml)\.?$/i, '') : name;

// "5 days" -> "5 days", "1 d" -> "1 day"; anything else is left as written.
// The old regex /(day|days|d)/ matched "day" inside "days" and left the
// trailing "s", printing "5 day(s)s".
export function formatDuration(d?: string): string {
  const t = (d ?? '').trim();
  const m = /^(\d+)\s*(d|day|days)$/i.exec(t);
  if (!m) return t;
  const n = Number(m[1]);
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}

// One line for the printed Referral section, built from the consult page's
// referral form (or a saved visit's referral). The printout only reads
// draft.referredTo, which the consult page never filled — so a referral
// recorded during the consult never reached the paper.
export function formatReferral(r?: { specialty?: string; doctorName?: string; reason?: string; urgency?: string } | null): string {
  if (!r) return '';
  const who = [r.doctorName?.trim() ? `Dr. ${r.doctorName.trim().replace(/^dr\.?\s*/i, '')}` : '', r.specialty?.trim() ?? '']
    .filter(Boolean).join(' — ');
  if (!who && !r.reason?.trim()) return '';
  const urgency = r.urgency && r.urgency !== 'Routine' ? ` (${r.urgency})` : '';
  const reason = r.reason?.trim() ? ` — ${r.reason.trim()}` : '';
  return `${who || 'Specialist'}${urgency}${reason}`;
}

/**
 * A prescription longer than one A4 page (794 × 1123 px), laid out in A4 pages for the printer
 * and the PDF alike. The clinic footer is fixed to the foot of every page, so anything that would
 * reach into its place moves to the top of the next page — a whole line, medicine row or
 * side-by-side row, never part of one — and the footer only ever covers blank paper. Each page is
 * numbered, and pages after the first name the patient, so a loose page still says whose it is.
 * One page or less: nothing is touched, and null comes back.
 */
function layOutA4Pages(idoc: Document, win: Window, who: string): { footer: HTMLElement; footH: number; pageCount: number } | null {
  const PAGE = 1123;
  const kids = Array.from(idoc.body.children) as HTMLElement[];
  const footer = kids.find(el => win.getComputedStyle(el).position === 'fixed');
  if (!footer) return null;
  const footH = Math.ceil(footer.getBoundingClientRect().height);
  const contentEnd = () => Math.ceil(Math.max(0, ...kids.filter(el => el !== footer).map(el => el.getBoundingClientRect().bottom)));
  if (contentEnd() + footH + 12 <= PAGE) return null;

  // A printer repeats a table's heading row at the top of every page, right over the patient
  // line there; the pages are laid out here, so the heading stays once, as in the PDF.
  idoc.querySelectorAll<HTMLElement>('thead').forEach(t => { t.style.display = 'table-row-group'; });
  const TOP_GAP = 46;               // room for the patient line on pages after the first
  const usable = PAGE - footH - 32; // room for the page number above the footer
  const isFlow = (el: Element) => /^(flex|inline-flex|grid|inline-grid)$/.test(win.getComputedStyle(el).display);
  const unitOf = (el: HTMLElement): HTMLElement => {
    let unit: HTMLElement = el.closest('tr') ?? el;
    // Side by side (complaints | diagnosis, the name | date row…): the whole row moves.
    for (let a = unit.parentElement; a && a !== idoc.body; a = a.parentElement) if (isFlow(a)) unit = a;
    // A bold word inside a line: the line moves — but a heading set above other blocks (a
    // <span> title over its rows) is a line of its own, not its whole block.
    const inline = (e: Element) => /^inline/.test(win.getComputedStyle(e).display);
    while (unit.tagName !== 'TR' && unit.parentElement && unit.parentElement !== idoc.body && inline(unit)
      && !Array.from(unit.parentElement.children).some(c => !inline(c))) unit = unit.parentElement;
    return unit;
  };
  const units: HTMLElement[] = [];
  idoc.body.querySelectorAll<HTMLElement>('*').forEach(el => {
    if (footer.contains(el)) return;
    const solid = /^(IMG|SVG|CANVAS|TR)$/i.test(el.tagName)
      || Array.from(el.childNodes).some(n => n.nodeType === 3 && (n.textContent ?? '').trim());
    if (!solid) return;
    const u = unitOf(el);
    if (!units.includes(u)) units.push(u);
  });
  // A block before the lines inside it: moved whole when it fits on a page; if it is taller than
  // a page it runs on, and its own lines are then each kept whole.
  units.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  for (const u of units) {
    const r = u.getBoundingClientRect();
    if (r.height <= 0 || r.height > usable - TOP_GAP) continue; // taller than a page: it runs on
    const page = Math.floor(r.top / PAGE);
    const pageTop = page * PAGE + (page ? TOP_GAP : 0);
    const push = r.bottom > page * PAGE + usable ? (page + 1) * PAGE + TOP_GAP - r.top
      : r.top < pageTop ? pageTop - r.top : 0;
    if (push <= 0) continue;
    if (u.tagName === 'TR') {
      const gap = idoc.createElement('tr');
      gap.innerHTML = `<td colspan="50" style="height:${push}px;padding:0;border:0;"></td>`;
      u.parentElement!.insertBefore(gap, u);
    } else {
      const gap = idoc.createElement('div');
      gap.style.height = `${push}px`;
      u.parentElement!.insertBefore(gap, u);
    }
  }
  const pageCount = Math.max(1, Math.ceil(contentEnd() / PAGE));
  for (let i = 0; i < pageCount; i++) {
    const num = idoc.createElement('div');
    num.textContent = `Page ${i + 1} of ${pageCount}`;
    num.style.cssText = `position:absolute;right:20px;top:${i * PAGE + PAGE - footH - 26}px;font-size:11px;color:#64748b;`;
    idoc.body.appendChild(num);
    if (i && who) {
      const head = idoc.createElement('div');
      head.textContent = who;
      head.style.cssText = `position:absolute;left:20px;right:20px;top:${i * PAGE + 16}px;font-size:11px;color:#64748b;padding-bottom:6px;border-bottom:1px solid #e2e8f0;`;
      idoc.body.appendChild(head);
    }
  }
  return { footer, footH, pageCount };
}

export function PrintPreview({ patient, draft: draftIn, pad, clinicName, clinicAddress, clinicPhone, onClose, onWhatsApp, highlightWhatsApp, sendVisitId, onEndConsult, specialtyExam: _specialtyExam, vaccines = [], procedures = [], revisedAt, visitDate, embedded, issuer: issuerProp, patientCopy, printVisit }: PrintPreviewProps) {
  const me = useAuthStore(s => s.user?.id);
  let draft = draftIn;
  const otherDoctor = !issuerProp && !!printVisit?.id && String(printVisit.doctorId ?? '') !== String(me);
  const [fetched, setFetched] = useState<{ pad: Record<string, unknown>; org: OrgInfo | null; eSignUrl: string; bookingUrl: string } | null | 'none'>(null);
  useEffect(() => {
    if (!otherDoctor || !printVisit) return;
    let alive = true;
    api.get<{ pad: Record<string, unknown>; org: OrgInfo | null; eSignUrl: string; bookingUrl: string } | null>(`/visits/${encodeURIComponent(printVisit.id)}/issuer`)
      .then(r => { if (alive) setFetched(r ?? 'none'); }).catch(() => { if (alive) setFetched('none'); });
    return () => { alive = false; };
  }, [otherDoctor, printVisit]);
  const got = fetched && fetched !== 'none' ? fetched : null;
  // Older consultations saved the same ongoing medicine twice: print each once.
  if (draft.currentMeds) {
    const meds = draft.currentMeds.split(/,\s*/).filter((m, i, all) => m && all.findIndex(x => x.trim().toLowerCase() === m.trim().toLowerCase()) === i);
    draft = { ...draft, currentMeds: meds.join(', ') };
  }
  const loadingIssuer = otherDoctor && fetched === null; // wait for the doctor's letterhead before printing
  const issuer = issuerProp ?? (got ? { org: got.org, eSignUrl: got.eSignUrl, bookingUrl: got.bookingUrl } : undefined);
  if (got) pad = { ...DEFAULT_PAD, ...(got.pad as Partial<typeof pad>) } as typeof pad;
  const printDate = visitDate && !isNaN(new Date(visitDate).getTime()) ? new Date(visitDate) : new Date();
  const revisedLabel = revisedAt
    ? `Revised ${new Date(revisedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}`
    : '';
  const printRef = useRef<HTMLDivElement>(null);
  const padStore = usePadStore();
  const eSignUrl = issuer ? issuer.eSignUrl : padStore.eSignUrl;
  const org = issuer ? issuer.org : padStore.org;
  const H = padHeadings(pad as { headings?: Record<string, string> });
  // The ready-made "provisional … an in-person visit is advised" line belongs on a phone / video
  // consult only — on an in-person visit it contradicts itself. A doctor's own wording stays.
  const teleconsult = draftIn.consultationType === 'video' || draftIn.consultationType === 'phone';
  const noteLines = padNoteLines(pad as { noteLines?: string[] })
    .filter(l => teleconsult || l !== DEFAULT_NOTE_LINES[1]);
  const padX = pad as { quote?: string; showQuote?: boolean; timings?: string; showTimings?: boolean; customFields?: { label: string; value: string }[] };
  const quote = padX.showQuote !== false && padX.quote?.trim() ? padX.quote.trim() : '';
  const timings = padX.showTimings !== false && padX.timings?.trim() ? padX.timings.trim() : '';
  const extraFields = (padX.customFields ?? []).filter(f => f.label?.trim() && f.value?.trim());
  // A doctor in a clinic/hospital prints on the clinic's letterhead. Only the
  // clinic manager changes it, so the clinic's details win over anything in a
  // doctor's own pad (or a single-clinic selection) when they are set.
  if (org) {
    // The clinic passed in is one of the organisation's own clinics (never the
    // doctor's personal pad), so its address and phone come first.
    const branch = clinicName && clinicName !== org.name ? clinicName : '';
    clinicName = org.name ? (branch ? `${org.name} — ${branch}` : org.name) : (clinicName || pad.clinicName);
    clinicAddress = clinicAddress || orgAddress(org) || pad.address;
    clinicPhone = clinicPhone || org.phone || pad.phone;
    if (org.logo_url) pad = { ...pad, logoUrl: org.logo_url };
  }
  const theme = THEME_COLORS[pad.theme] ?? THEME_COLORS.teal;
  const patientAge = typeof patient.age === 'number' ? patient.age : '';
  const today = printDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const _wKg = parseFloat(draft.vitals.weight || '');
  const _hCm = parseFloat(draft.vitals.height || '');
  const bmiVal = _wKg > 0 && _hCm > 0 ? (_wKg / ((_hCm / 100) ** 2)).toFixed(1) : '';

  // The doctor's usual choice (kept on this device); a patient's copy prints everything as issued.
  const [ps, setPs] = useState<PrintSections>(() => (patientCopy ? ALL_ON : usualSections()));
  // Medicines left off this copy (by row) — e.g. one not relevant to whoever receives it.
  const [hiddenRx, setHiddenRx] = useState<Set<string>>(new Set());
  const [savedUsual, setSavedUsual] = useState(false);
  if (hiddenRx.size) draft = { ...draft, rxRows: (draft.rxRows ?? []).filter(r => !hiddenRx.has(r.id)) };
  // Past history as written on the consult page — the known conditions ticked there say "printed on Rx".
  // Parts of a section left off this copy (a past-history line, the systemic exam, one specialty
  // exam…) — like a medicine, for this prescription only. The paper, the PDF and the preview all
  // read the parts below, so what is ticked is what prints.
  const [hiddenParts, setHiddenParts] = useState<Set<string>>(new Set());
  const shown = (part: string) => !hiddenParts.has(part);
  const togglePart = (part: string) => setHiddenParts(h => { const n = new Set(h); if (n.has(part)) n.delete(part); else n.add(part); return n; });
  const pastAll = ([
    ['Known conditions', (draft.comorbidities ?? []).join(', ')],
    ['Medical', draft.pastMedical ?? ''],
    ['Surgical', draft.pastSurgical ?? ''],
    ['Family', draft.familyHistory ?? ''],
    ['Social', draft.socialHistory ?? ''],
  ] as [string, string][]).map(([k, v]) => [k, v.trim()] as [string, string]).filter(([, v]) => v);
  const pastLines = ps.pastHistory ? pastAll.filter(([k]) => shown(`past:${k}`)) : [];
  // Examination: the general signs from the body chart ("General: pallor present.") go under
  // General Examination; the rest of the body chart is written out on its own lines.
  const examLines = buildExamSummary(draft);
  const signsLine = examLines.find(l => l.startsWith('General: ')) ?? '';
  const examAll = {
    general: [draft.generalExam?.trim(), signsLine.replace(/^General: (.)/, (_, c: string) => c.toUpperCase())].filter(Boolean).join('\n'),
    systemic: draft.systemicExam?.trim() ?? '',
    body: examLines.filter(l => l !== signsLine),
  };
  const examParts = ([['general', 'General examination'], ['systemic', 'Systemic examination'], ['body', 'Body chart findings']] as const)
    .filter(([k]) => examAll[k].length > 0);
  const onExam = (k: keyof typeof examAll) => ps.examSection && shown(`exam:${k}`);
  const generalText = onExam('general') ? examAll.general : '';
  const systemicText = onExam('systemic') ? examAll.systemic : '';
  const bodyLines = onExam('body') ? examAll.body : [];
  // Psychiatry has its own tick (off unless chosen), so it is not among the specialty sub-ticks.
  const specModules = specialtyModulesWritten(draft.specialtyExam).filter(([m]) => m !== 'psychiatry');
  const specPrint = ps.specialtyExam || ps.psychNotes
    ? specialtyPrintRows(draft.specialtyExam, new Set([
      ...(ps.specialtyExam ? specModules.map(([m]) => m).filter(m => !shown(`spec:${m}`)) : specModules.map(([m]) => m).concat('other')),
      ...(ps.psychNotes ? [] : ['psychiatry']),
    ])) : [];
  const privateNote = ps.privateNote ? draft.privateNote?.trim() ?? '' : '';
  const printedNotes = ps.notes ? noteLines : [];
  const allRx = (draftIn.rxRows ?? []).filter(r => r.drug?.trim());
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [sendingTo, setSendingTo] = useState(false);
  // Where this prescription's medicines / tests were sent — printed on it for the patient.
  const [sends, setSends] = useState<VisitSend[]>([]);
  const loadSends = () => { if (sendVisitId) doctorPartnersApi.forVisit(sendVisitId).then(r => setSends(r.filter(x => !['declined', 'cancelled'].includes(x.status)))).catch(() => {}); };
  useEffect(() => { loadSends(); }, [sendVisitId]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasDrugs = (draft.rxRows ?? []).some(r => r.drug?.trim());
  const hasTests = !!draft.investigation?.trim();

  // A five-column medicine table can't fit a phone: names wrap to three lines
  // and 'After food' splits in half. Below this width the on-screen preview
  // lists each medicine on two lines instead; the printed A4 page keeps the table.
  const NARROW = '(max-width: 520px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  function togglePs(key: keyof PrintSections) {
    setPs(s => ({ ...s, [key]: !s[key] }));
  }

  const SECTION_LABELS: { key: keyof PrintSections; label: string }[] = [
    { key: 'complaint', label: 'Chief Complaint' },
    { key: 'hopi', label: 'History (HOPI)' },
    { key: 'pastHistory', label: 'Past History' },
    { key: 'vitalsRow', label: 'Vitals Row' },
    { key: 'examSection', label: 'Examination' },
    { key: 'specialtyExam', label: 'Specialty Exam' },
    { key: 'diagnosis', label: 'Diagnosis' },
    { key: 'rx', label: 'Prescription (Rx)' },
    { key: 'investigation', label: 'Investigations' },
    { key: 'advice', label: 'Advice' },
    { key: 'followup', label: 'Follow-up' },
    { key: 'vaccines', label: 'Vaccines Given' },
    { key: 'procedures', label: 'Procedures Done' },
    { key: 'referral', label: 'Referral' },
    { key: 'ongoing', label: 'Ongoing Medication' },
    { key: 'ageSex', label: 'Age & sex' },
    { key: 'allergies', label: 'Drug Allergies' },
    { key: 'substitution', label: 'Substitution Instruction' },
    { key: 'notes', label: 'Note lines' },
    { key: 'psychNotes', label: 'Psychiatry notes' },
    { key: 'privateNote', label: 'Private note' },
  ];

  // Build a fully self-contained HTML doc with INLINE styles so it prints
  // identically on mobile + desktop (matches the on-screen preview exactly).
  function buildPrintHtml(): string {
    const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const activeDrugs = draft.rxRows.filter(r => r.drug.trim());

    const doctorName = pad.doctorName || 'Doctor';
    const cName  = clinicName  || pad.clinicName  || '';
    const cAddr  = clinicAddress || pad.address   || '';
    const cPhone = clinicPhone  || pad.phone      || '';
    const logoUrl  = (pad as { logoUrl?: string }).logoUrl  || '';
    const stampUrl = (pad as { stampUrl?: string }).stampUrl || '';

    // ── HEADER ─────────────────────────────────────────────────────────────
    const rxBadge = logoUrl
      ? `<div style="width:52px;height:52px;flex-shrink:0;display:flex;align-items:center;justify-content:center;">
           <img src="${esc(logoUrl)}" alt="Logo" style="max-width:52px;max-height:52px;object-fit:contain;border-radius:6px;" />
         </div>`
      : `<div style="width:44px;height:44px;background:#f59e0b;border-radius:8px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
           <span style="color:white;font-size:22px;font-weight:900;font-family:serif;line-height:1;">℞</span>
         </div>`;

    const doctorBlock = `
      <div style="flex:1;min-width:0;padding-left:12px;">
        <div style="font-size:16px;font-weight:800;color:#0f172a;">${esc(doctorName)}</div>
        ${pad.specialty || pad.degrees ? `<div style="font-size:12px;color:#475569;margin-top:1px;">${[pad.specialty,pad.degrees].filter(Boolean).map(esc).join(', ')}</div>` : ''}
        ${pad.regNumber ? `<div style="font-size:12px;color:#475569;margin-top:1px;">Reg. No: ${esc(pad.regNumber)}</div>` : ''}
        ${quote ? `<div style="font-size:11px;font-style:italic;color:${theme};margin-top:2px;">"${esc(quote)}"</div>` : ''}
      </div>`;

    const qrBlock = qrSrc
      ? `<div style="text-align:center;flex-shrink:0;">
           <img src="${esc(qrSrc)}" width="60" height="60" alt="QR" style="border-radius:4px;border:1px solid #e2e8f0;display:block;" />
           <div style="font-size:8px;line-height:1.2;color:#475569;margin-top:2px;font-weight:600;">Scan to book<br/>your next visit</div>
         </div>`
      : '';

    const headerHtml = `
      <div style="display:flex;align-items:center;gap:0;padding:12px 20px 10px;border-bottom:2px solid #e2e8f0;">
        ${rxBadge}
        ${doctorBlock}
        ${qrBlock}
      </div>`;

    // ── PATIENT INFO ────────────────────────────────────────────────────────
    const dateStr = printDate.toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
    const ptName = esc(patient.name || '');
    const ptAgeGender = [patientAge ? `${patientAge} Yrs` : '', patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : patient.gender || ''].filter(Boolean).join(', ');
    // Empty means nobody asked — print that, not 'None'. On a signed
    // prescription 'None' asserts the patient has no allergies.
    const allergies = esc(draft.allergiesNote || patient.allergies?.join(', ') || 'Not recorded');
    const currentMeds = esc(draft.currentMeds || 'Not recorded');
    // Only a phone / video consult is named on the paper (those come through Vyasa, so they can
    // be shown to be so); an in-person visit carries no label.
    const consultTypeLabel = draft.consultationType === 'video' ? 'Teleconsultation · Video' : draft.consultationType === 'phone' ? 'Teleconsultation · Phone' : '';

    const patientHtml = `
      <div style="padding:12px 20px 8px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div style="flex:1;min-width:0;">
          <div style="font-size:14px;font-weight:700;color:#0f172a;">${ptName}</div>
          ${ps.ageSex ? `<div style="font-size:12px;color:#64748b;margin-top:1px;">${esc(ptAgeGender)}</div>` : ''}
          ${consultTypeLabel ? `<div style="font-size:11px;color:#0d9488;margin-top:3px;font-weight:600;">◉ ${esc(consultTypeLabel)}</div>` : ''}
          ${ps.allergies ? `<div style="font-size:12px;color:#475569;margin-top:8px;"><strong>Drug Allergies</strong> • ${allergies}</div>` : ''}
          ${ps.ongoing ? `<div style="font-size:12px;color:#475569;margin-top:${ps.allergies ? 2 : 8}px;"><strong>Ongoing Medication</strong> • ${currentMeds}</div>` : ''}
        </div>
        <div style="text-align:right;font-size:12px;color:#475569;flex-shrink:0;white-space:nowrap;">
          <strong>Date : ${esc(dateStr)}</strong>
          ${revisedLabel ? `<div style="color:#b45309;font-size:11px;font-weight:700;margin-top:2px;">${esc(revisedLabel)}</div>` : ''}
          ${patient.mrn ? `<div style="color:#94a3b8;font-size:11px;margin-top:2px;">MRN: ${esc(patient.mrn)}</div>` : ''}
          ${patient.healthId ? `<div style="color:#94a3b8;font-size:11px;margin-top:1px;">Vyasa ID: ${esc(patient.healthId)}</div>` : ''}
        </div>
      </div>
      <div style="border-top:1px solid #e2e8f0;margin:0 20px;"></div>`;

    // ── VITALS ──────────────────────────────────────────────────────────────
    const vitalsItems = [
      ps.vitalsRow && draft.vitals.bp     ? `BP: <b>${esc(draft.vitals.bp)}</b>` : '',
      ps.vitalsRow && draft.vitals.hr     ? `Pulse: <b>${esc(draft.vitals.hr)}/min</b>` : '',
      ps.vitalsRow && draft.vitals.temp   ? `Temp: <b>${esc(draft.vitals.temp)}${tempUnit(draft.vitals.temp)}</b>` : '',
      ps.vitalsRow && draft.vitals.spo2   ? `SpO₂: <b>${esc(draft.vitals.spo2)}%</b>` : '',
      ps.vitalsRow && draft.vitals.rr     ? `RR: <b>${esc(draft.vitals.rr)}/min</b>` : '',
      ps.vitalsRow && draft.vitals.weight ? `Wt: <b>${esc(draft.vitals.weight)} kg</b>` : '',
      ps.vitalsRow && draft.vitals.height ? `Ht: <b>${esc(draft.vitals.height)} cm</b>` : '',
      ps.vitalsRow && bmiVal              ? `BMI: <b>${esc(bmiVal)}</b>` : '',
    ].filter(Boolean);
    const vitalsHtml = vitalsItems.length ? `
      <div style="padding:8px 20px;font-size:12px;color:#475569;display:flex;flex-wrap:wrap;gap:12px;background:#f8fafc;">
        ${vitalsItems.join(' &nbsp;·&nbsp; ')}
      </div>
      <div style="border-top:1px solid #e2e8f0;margin:0 20px;"></div>` : '';

    // ── COMPLAINTS + DIAGNOSIS ──────────────────────────────────────────────
    // Each column stands on its own. The diagnosis used to live inside the
    // complaint block, so with no chief complaint typed — or the complaint
    // section switched off — the diagnosis never printed at all.
    const showCC = ps.complaint && !!draft.chiefComplaint?.trim();
    const showHopi = ps.hopi && !!draft.hopi?.trim();
    const showComplaint = showCC || showHopi; // HOPI may print without a complaint
    const showDx = ps.diagnosis && !!draft.diagnosis?.trim();
    const complaintHtml = (showComplaint || showDx) ? `
      <div style="padding:12px 20px 0;">
        <div style="display:grid;grid-template-columns:${showComplaint && showDx ? '1fr 1fr' : '1fr'};gap:20px;">
          ${showComplaint ? `
          <div>
            ${showCC ? `<div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">${esc(H.cc)}</div>
            ${draft.chiefComplaint.split(/\n|,/).map(c => c.trim()).filter(Boolean).map(c =>
              `<div style="font-size:12px;color:#374151;margin-bottom:3px;">${esc(c)}</div>`
            ).join('')}` : ''}
            ${showHopi ? `${showCC ? '' : '<div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">History</div>'}<div style="font-size:12px;color:#64748b;margin-top:4px;">${esc(draft.hopi)}</div>` : ''}
          </div>` : ''}
          ${showDx ? `
          <div>
            <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">${esc(H.dx)}</div>
            <div style="font-size:12px;color:#374151;">${esc(draft.diagnosis)}${draft.icdCode ? ` (${esc(draft.icdCode)})` : ''}</div>
            ${draft.secondaryDx ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${esc(draft.secondaryDx)}</div>` : ''}
            ${draft.differentials?.trim() ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">DDs: ${esc(draft.differentials.trim())}</div>` : ''}
          </div>` : ''}
        </div>
      </div>
      <div style="border-top:1px solid #e2e8f0;margin:12px 20px 0;"></div>` : '';

    // ── MEDICATION TABLE ────────────────────────────────────────────────────
    const rxHtml = (ps.rx && activeDrugs.length > 0) ? (() => {
      const rows = activeDrugs.map((r, i) => {
        const formLabel = rxFormPrefix(r.form, r.drug);
        const drugName = `${formLabel}${stripStrength(stripConc(cleanDrug(r.drug)), r.dose)}${r.dose ? ` ${r.dose}` : ''}${r.strength ? ` (${r.strength})` : ''}`;
        const timing = r.frequency || '';
        const durationStr = formatDuration(r.duration);
        const dosage = [r.route !== 'Oral' && r.route ? r.route : '', r.instructions].filter(Boolean).join(' · ');
        return `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:8px 8px 8px 0;font-size:12px;color:#64748b;width:40px;">${i + 1}</td>
            <td style="padding:8px 8px 8px 0;font-size:13px;">
              <div style="font-weight:600;color:#0f172a;">${esc(drugName)}</div>
            </td>
            <td style="padding:8px 8px 8px 0;font-size:12px;color:#374151;">${esc(timing)}</td>
            <td style="padding:8px 8px 8px 0;font-size:12px;color:#374151;">${esc(durationStr)}</td>
            <td style="padding:8px 0 8px 0;font-size:12px;color:#374151;">${esc(dosage)}</td>
          </tr>`;
      }).join('');
      return `
        <div style="padding:14px 20px 0;">
          <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:8px;">${esc(H.rx)}</div>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="border-bottom:1.5px solid #e2e8f0;background:#f8fafc;">
                <th style="text-align:left;padding:6px 8px 6px 0;font-size:11px;font-weight:600;color:#64748b;width:40px;">S.No.</th>
                <th style="text-align:left;padding:6px 8px 6px 0;font-size:11px;font-weight:600;color:#64748b;">Medicine name</th>
                <th style="text-align:left;padding:6px 8px 6px 0;font-size:11px;font-weight:600;color:#64748b;">Timing</th>
                <th style="text-align:left;padding:6px 8px 6px 0;font-size:11px;font-weight:600;color:#64748b;">Duration</th>
                <th style="text-align:left;padding:6px 0 6px 0;font-size:11px;font-weight:600;color:#64748b;">Dosage</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${ps.substitution ? `<div style="padding:8px 20px 0;font-size:12px;color:#475569;">
          <strong>Substitution Instruction</strong><br/>Apply the generic equivalent wherever applicable
        </div>` : ''}
        <div style="border-top:1px solid #e2e8f0;margin:12px 20px 0;"></div>`;
    })() : '';

    // ── INVESTIGATIONS + ADVICE + FOLLOW-UP ─────────────────────────────────
    let extraBody = '';
    if (ps.investigation && draft.investigation) {
      extraBody += `<div style="padding:8px 20px 0;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:4px;">${esc(H.inv)}</div><div style="font-size:12px;color:#374151;">${esc(draft.investigation)}</div></div>`;
    }
    if (ps.advice && draft.advice) {
      extraBody += `<div style="padding:8px 20px 0;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:4px;">${esc(H.advice)}</div><div style="font-size:12px;color:#374151;">${esc(draft.advice)}</div></div>`;
    }
    if (ps.followup && draft.followUp && draft.followUp !== 'No follow-up') {
      extraBody += `<div style="padding:8px 20px 0;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:4px;">${esc(H.followup)}</div><div style="font-size:12px;color:#374151;">After <strong>${esc(draft.followUp)}</strong></div></div>`;
    }
    if (sends.length) {
      extraBody += `<div style="padding:8px 20px 0;"><div style="font-size:12px;color:#0f766e;border:1px dashed #5eead4;border-radius:8px;padding:6px 10px;">${sends.map(x => esc(sentLine(x))).join('<br/>')}</div></div>`;
    }
    if (ps.referral && draft.referredTo) {
      extraBody += `<div style="padding:8px 20px 0;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:4px;">Referral</div><div style="font-size:12px;color:#374151;">Referred to: <strong>${esc(draft.referredTo)}</strong></div></div>`;
    }
    if (privateNote) {
      extraBody += `<div style="padding:8px 20px 0;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:4px;">Doctor's Note</div><div style="font-size:12px;color:#374151;white-space:pre-line;">${esc(privateNote)}</div></div>`;
    }
    if (extraBody) extraBody += `<div style="border-top:1px solid #e2e8f0;margin:12px 20px 0;"></div>`;

    // ── PAST HISTORY ────────────────────────────────────────────────────────
    const pastHtml = pastLines.length ? `
      <div style="padding:10px 20px 0;">
        <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">Past History</div>
        ${pastLines.map(([k, v]) => `<div style="margin-bottom:3px;font-size:12px;color:#374151;white-space:pre-line;"><strong style="color:#475569;">${esc(k)}:</strong> ${esc(v)}</div>`).join('')}
      </div>
      <div style="border-top:1px solid #e2e8f0;margin:10px 20px 0;"></div>` : '';

    // ── EXAMINATION ─────────────────────────────────────────────────────────
    let examHtml = '';
    const hasSysExam = !!systemicText;
    const hasSpecExam = specPrint.length > 0;
    if (generalText || hasSysExam || hasSpecExam || bodyLines.length) {
      examHtml += `<div style="padding:10px 20px 0;"><div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">${esc(H.exam)}</div>`;
      if (generalText) examHtml += `<div style="margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.04em;">General Examination</span><div style="font-size:12px;color:#374151;margin-top:2px;white-space:pre-line;">${esc(generalText)}</div></div>`;
      if (hasSysExam) examHtml += `<div style="margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.04em;">Systemic Examination</span><div style="font-size:12px;color:#374151;margin-top:2px;white-space:pre-line;">${esc(systemicText)}</div></div>`;
      if (bodyLines.length) examHtml += `<div style="margin-bottom:4px;">${bodyLines.map(l => `<div style="font-size:12px;color:#374151;margin-top:2px;">${esc(l)}</div>`).join('')}</div>`;
      if (hasSpecExam) {
        const specRows = specPrint.map(([k, v]) =>
          `<div style="margin-bottom:3px;font-size:12px;color:#374151;"><strong style="color:#475569;">${esc(k)}:</strong> ${esc(v)}</div>`
        ).join('');
        if (specRows) examHtml += `<div><span style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.04em;">Specialty Findings</span><div style="margin-top:2px;">${specRows}</div></div>`;
      }
      examHtml += `</div><div style="border-top:1px solid #e2e8f0;margin:10px 20px 0;"></div>`;
    }

    // ── VACCINES ─────────────────────────────────────────────────────────────
    let vaccinesHtml = '';
    if (ps.vaccines && vaccines.length > 0) {
      const vaxRows = vaccines.map((v, i) => `
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:6px 8px 6px 0;font-size:12px;color:#64748b;width:32px;">${i + 1}</td>
          <td style="padding:6px 8px 6px 0;font-size:12px;font-weight:600;color:#0f172a;">${esc(v.name)}</td>
          <td style="padding:6px 8px 6px 0;font-size:12px;color:#374151;">${esc(v.batchNo || '—')}</td>
          <td style="padding:6px 0 6px 0;font-size:12px;color:#374151;">${esc(v.site || '')}</td>
        </tr>`).join('');
      vaccinesHtml = `
        <div style="padding:10px 20px 0;">
          <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">${esc(H.vaccines)}</div>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="border-bottom:1.5px solid #e2e8f0;background:#f8fafc;">
                <th style="text-align:left;padding:5px 8px 5px 0;font-size:11px;font-weight:600;color:#64748b;width:32px;">#</th>
                <th style="text-align:left;padding:5px 8px 5px 0;font-size:11px;font-weight:600;color:#64748b;">Vaccine</th>
                <th style="text-align:left;padding:5px 8px 5px 0;font-size:11px;font-weight:600;color:#64748b;">Batch No.</th>
                <th style="text-align:left;padding:5px 0 5px 0;font-size:11px;font-weight:600;color:#64748b;">Site</th>
              </tr>
            </thead>
            <tbody>${vaxRows}</tbody>
          </table>
        </div>
        <div style="border-top:1px solid #e2e8f0;margin:10px 20px 0;"></div>`;
    }

    // ── PROCEDURES ───────────────────────────────────────────────────────────
    let proceduresHtml = '';
    if (ps.procedures && procedures.length > 0) {
      const procRows = procedures.map((p, i) => `
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:6px 8px 6px 0;font-size:12px;color:#64748b;width:32px;">${i + 1}</td>
          <td style="padding:6px 8px 6px 0;font-size:12px;font-weight:600;color:#0f172a;">${esc(p.name)}</td>
          <td style="padding:6px 0 6px 0;font-size:12px;color:#374151;">${esc(p.notes || '')}</td>
        </tr>`).join('');
      proceduresHtml = `
        <div style="padding:10px 20px 0;">
          <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">${esc(H.procedures)}</div>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="border-bottom:1.5px solid #e2e8f0;background:#f8fafc;">
                <th style="text-align:left;padding:5px 8px 5px 0;font-size:11px;font-weight:600;color:#64748b;width:32px;">#</th>
                <th style="text-align:left;padding:5px 8px 5px 0;font-size:11px;font-weight:600;color:#64748b;">Procedure</th>
                <th style="text-align:left;padding:5px 0 5px 0;font-size:11px;font-weight:600;color:#64748b;">Notes</th>
              </tr>
            </thead>
            <tbody>${procRows}</tbody>
          </table>
        </div>
        <div style="border-top:1px solid #e2e8f0;margin:10px 20px 0;"></div>`;
    }

    // ── SIGNATURE BLOCK ─────────────────────────────────────────────────────
    const signatureHtml = `
      <div style="padding:16px 20px 8px;">
        ${eSignUrl ? `<img src="${esc(eSignUrl)}" alt="Signature" style="max-height:48px;max-width:140px;object-fit:contain;display:block;margin-bottom:6px;" />` : '<div style="height:48px;"></div>'}
        <div style="font-size:13px;font-weight:700;color:#0f172a;">${esc(doctorName)}</div>
        ${pad.specialty || pad.degrees ? `<div style="font-size:12px;color:#475569;">${[pad.specialty,pad.degrees].filter(Boolean).map(esc).join(', ')}</div>` : ''}
        ${pad.regNumber ? `<div style="font-size:12px;color:#475569;">Reg. No: ${esc(pad.regNumber)}</div>` : ''}
        ${stampUrl ? `<img src="${esc(stampUrl)}" alt="Stamp" style="max-height:64px;max-width:120px;object-fit:contain;display:block;margin-top:6px;opacity:0.9;" />` : ''}
      </div>
      <div style="border-top:1.5px solid #e2e8f0;margin:8px 20px;"></div>`;

    // ── DISCLAIMER NOTES ────────────────────────────────────────────────────
    const noteHtml = printedNotes.length ? `
      <div style="padding:8px 20px;">
        <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:4px;">${esc(H.note)}</div>
        ${printedNotes.map((n, i) => `<div style="font-size:11px;color:#64748b;margin-bottom:3px;">${printedNotes.length > 1 ? `${i + 1}. ` : ''}${esc(n)}</div>`).join('')}
      </div>` : '';

    // ── CLINIC FOOTER ───────────────────────────────────────────────────────
    const footerHtml = `
      <div style="position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:3px solid ${theme};padding:6px 20px 18px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="font-size:10px;color:#475569;flex:1;">
          ${cName ? `<div style="font-weight:600;color:#374151;">${esc(cName)}</div>` : ''}
          ${pad.email ? `<div>Email: <span style="color:${theme};">${esc(pad.email)}</span></div>` : ''}
          ${cAddr ? `<div>Address: ${esc(cAddr)}</div>` : ''}
          ${cPhone ? `<div>Phone: ${esc(cPhone)}</div>` : ''}
          ${timings ? `<div>Timings: ${esc(timings)}</div>` : ''}
          ${extraFields.map(f => `<div>${esc(f.label)}: ${esc(f.value)}</div>`).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <img src="${window.location.origin}/logos/vyasa-logo.svg" width="14" height="14" alt="Vyasa" style="border-radius:3px;" />
          <span style="font-size:9px;color:#94a3b8;">Powered by <strong style="color:#64748b;">Vyasa</strong></span>
        </div>
      </div>`;

    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Prescription – ${esc(patient.name)}</title>
      <style>
        @page { size: A4; margin: 0; }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0 0 60px; }
      </style></head>
      <body>
        ${headerHtml}
        ${patientHtml}
        ${vitalsHtml}
        ${complaintHtml}
        ${pastHtml}
        ${examHtml}
        ${rxHtml}
        ${vaccinesHtml}
        ${proceduresHtml}
        ${extraBody}
        ${signatureHtml}
        ${noteHtml}
        ${footerHtml}
      </body></html>`;
  }

  function doPrint() {
    trackEvent('rx_printed', { rx_count: draft.rxRows.filter(r => r.drug.trim()).length });
    const html = buildPrintHtml();
    // Render into an off-screen iframe sized like an A4 page, then open the
    // system print dialog for it (printer, Save as PDF, AirPrint on iPhone).
    // Earlier version: a 0x0 frame, print() fired twice (onload and a timer),
    // and the frame removed 2s later — while a phone's print sheet was still
    // open — which gave blank or failed prints. Now: print exactly once, after
    // the logo/QR images load, and remove the frame only after printing ends.
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    Object.assign(iframe.style, {
      position: 'fixed', left: '-10000px', top: '0', width: '794px', height: '1123px', border: '0',
    });
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    const doc = win?.document;
    if (!win || !doc) { iframe.remove(); return; }
    doc.open();
    doc.write(html);
    doc.close();

    let printed = false;
    const remove = () => { try { iframe.remove(); } catch { /* already gone */ } };
    const go = () => {
      if (printed) return;
      printed = true;
      // Longer than a page: A4 pages, so nothing prints under the footer (it used to hide
      // the last medicines or lines of a page). One page: printed as it always was.
      try { layOutA4Pages(doc, win, [patient.name, patient.mrn].filter(Boolean).join(' · ')); } catch { /* print it as it is */ }
      win.addEventListener('afterprint', () => setTimeout(remove, 500));
      win.focus();
      win.print();
    };
    const pending = Array.from(doc.images).filter(img => !img.complete);
    if (pending.length === 0) go();
    else {
      Promise.all(pending.map(img => new Promise(res => { img.onload = img.onerror = res; }))).then(go);
      setTimeout(go, 3000); // don't let one slow image block printing
    }
    // Last-resort cleanup if afterprint never fires.
    setTimeout(remove, 120000);
  }

  /** The prescription as a PDF file — the same paper as the print. */
  async function makePdfFile(): Promise<File> {
    const html = buildPrintHtml();
    // Render into a hidden iframe to get a DOM element we can canvas-ify
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;height:1123px;border:0;';
    document.body.appendChild(iframe);
    try {
      const idoc = iframe.contentWindow?.document;
      if (!idoc) throw new Error('no frame');
      idoc.open(); idoc.write(html); idoc.close();
      // Wait for iframe content (images) to load
      await new Promise<void>(resolve => {
        if (iframe.contentWindow?.document.readyState === 'complete') { resolve(); return; }
        iframe.contentWindow!.onload = () => resolve();
        setTimeout(resolve, 2000);
      });
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
      const fileName = `Prescription_${(patient.name || 'Patient').replace(/[^\w]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
      const opts = { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff', width: 794, windowWidth: 794 };

      // One page or less: drawn as it always was. Longer: A4 pages (see layOutA4Pages), each
      // drawn with the footer at its foot — as the printed paper.
      const PAGE = 1123;
      const laid = layOutA4Pages(idoc, iframe.contentWindow!, [patient.name, patient.mrn].filter(Boolean).join(' · '));
      if (!laid) {
        const canvas = await html2canvas(idoc.body, opts);
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [794, canvas.height / 2] });
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 794, canvas.height / 2);
        return new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
      }
      const { footer, footH, pageCount } = laid;
      const fullH = pageCount * PAGE;
      const others = (Array.from(idoc.body.children) as HTMLElement[]).filter(el => el !== footer);

      // The footer, drawn exactly as on a one-page prescription (the rest hidden).
      others.forEach(el => { el.style.visibility = 'hidden'; });
      const footShot = await html2canvas(idoc.body, { ...opts, windowHeight: PAGE, height: PAGE });
      others.forEach(el => { el.style.visibility = ''; });
      // The pages without the footer, the full height of all of them.
      footer.style.display = 'none';
      idoc.body.style.minHeight = `${fullH}px`;
      iframe.style.height = `${fullH}px`;
      const body = await html2canvas(idoc.body, { ...opts, windowHeight: fullH, height: fullH });

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [794, PAGE] });
      const sheet = document.createElement('canvas');
      sheet.width = 794 * 2; sheet.height = PAGE * 2;
      const ctx = sheet.getContext('2d')!;
      const footTop = (PAGE - footH) * 2;
      for (let i = 0; i < pageCount; i++) {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, sheet.width, sheet.height);
        ctx.drawImage(body, 0, i * PAGE * 2, body.width, PAGE * 2, 0, 0, body.width, PAGE * 2);
        ctx.fillRect(0, footTop - 6, sheet.width, sheet.height - footTop + 6);
        ctx.drawImage(footShot, 0, footTop, footShot.width, footH * 2, 0, footTop, footShot.width, footH * 2);
        if (i) pdf.addPage([794, PAGE], 'portrait');
        pdf.addImage(sheet.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 794, PAGE);
      }
      return new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
    } finally {
      iframe.remove();
    }
  }

  // A phone or tablet that can hand a PDF file to another app (WhatsApp, email…).
  const canShareFile = () => {
    try {
      return typeof navigator !== 'undefined' && !!navigator.canShare && window.matchMedia('(pointer: coarse)').matches
        && navigator.canShare({ files: [new File(['%PDF'], 'check.pdf', { type: 'application/pdf' })] });
    } catch { return false; }
  };
  const [preparing, setPreparing] = useState<'share' | 'whatsapp' | null>(null);

  // WhatsApp: on a phone the PDF file itself goes, as with Share (WhatsApp links can't carry a
  // file). On a computer, or if the phone can't hand over files, WhatsApp opens at the
  // patient's chat with the written prescription and a link to the PDF.
  function doWhatsApp() {
    const choice: ShareChoice = { hiddenRx: [...hiddenRx], diagnosis: ps.diagnosis, rx: ps.rx, advice: ps.advice, followup: ps.followup };
    const viaLink = () => { onWhatsApp?.(makePdfFile, choice); onClose(); };
    if (!canShareFile()) { viaLink(); return; }
    void doSharePdf('whatsapp', viaLink);
  }

  // Share the PDF file itself through the phone's share sheet (WhatsApp, email…), with the
  // "join Vyasa" line as the caption. Desktop: download. Anything fails: the print dialog
  // (from the WhatsApp button: the WhatsApp message with the PDF link instead).
  async function doSharePdf(via: 'share' | 'whatsapp' = 'share', onFail?: () => void) {
    if (preparing) return; // already getting one ready — a second tap would open a second sheet
    trackEvent('rx_shared_pdf', { rx_count: draft.rxRows.filter(r => r.drug.trim()).length, ...(via === 'whatsapp' ? { via } : {}) });
    setPreparing(via);
    try {
      // The patient's own sign-in link goes with the PDF: everything about them opens in Vyasa,
      // and they can set up their profile — made while the PDF is drawn, so no extra wait.
      const canLink = !patientCopy && !issuerProp && !!patient.id;
      const [file, join, login] = await Promise.all([
        makePdfFile(), joinVyasaLine(),
        canLink ? api.post<{ url: string }>(`/patients/${encodeURIComponent(patient.id)}/login-link`, {}).then(r => r.url).catch(() => '') : Promise.resolve(''),
      ]);
      const title = `Prescription – ${patient.name || 'Patient'}`;
      const text = [
        title,
        login && `📱 *Your prescriptions, reports and profile on Vyasa* — tap to open, no form to fill:\n${login}`,
        join,
      ].filter(Boolean).join('\n\n');
      // Some phones drop the caption when a file is shared — keep the message ready to paste.
      try { await navigator.clipboard.writeText(text); } catch { /* not allowed here */ }
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        if (via === 'whatsapp') onClose();
      } else if (onFail) {
        onFail();
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url; a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return; // they closed the share sheet
      console.warn('[vyasa] PDF share failed, falling back:', err);
      if (onFail) onFail(); else doPrint();
    } finally {
      setPreparing(null);
    }
  }

  const doctorDisplayName = pad.doctorName || 'Dr. ';

  const user = useAuthStore(s => s.user);
  const [bookingUrl, setBookingUrl] = useState('');
  useEffect(() => {
    if (issuer) return; // the issuing doctor's link comes with the prescription
    api.get<{ profile_slug?: string; ref_code?: string }>('/auth/me/public-profile').then(p => {
      const slug = p?.profile_slug
        ?? (user?.name ?? '').toLowerCase().replace(/^dr\.?\s+/i, '').replace(/[^a-z0-9\s]/g, '').trim().replace(/\s+/g, '-');
      if (!slug) return;
      const base = window.location.hostname === 'localhost'
        ? `${window.location.protocol}//${window.location.host}`
        : 'https://vyasaa.com';
      // ?r=…&src=rx: patients who scan and sign up are credited to this doctor.
      setBookingUrl(`${base}/dr/${slug}${p?.ref_code ? `?r=${encodeURIComponent(p.ref_code)}&src=rx` : ''}`);
    }).catch(() => {});
  }, [user?.name, issuer]);
  const qrUrl = issuer ? issuer.bookingUrl : bookingUrl;
  // Drawn here (not by an outside website), so it's always on the print — even offline.
  const [qr, setQr] = useState<{ url: string; img: string } | null>(null);
  useEffect(() => {
    if (!qrUrl) return;
    let alive = true;
    QRCode.toDataURL(qrUrl, { margin: 1, width: 200, errorCorrectionLevel: 'M', color: { dark: '#0a1628', light: '#ffffff' } })
      .then(img => { if (alive) setQr({ url: qrUrl, img }); }).catch(() => {});
    return () => { alive = false; };
  }, [qrUrl]);
  const qrSrc = qr && qr.url === qrUrl ? qr.img : '';

  // The paper itself — the same element the print and the Rx Pad Settings preview use.
  const paper = (
    <div ref={printRef} className="bg-white mx-auto shadow-xl"
      style={{ maxWidth: '595px', minHeight: '700px', fontFamily: 'Arial, sans-serif', fontSize: '13px' }}>

      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 0, padding: '14px 20px 12px', borderBottom: `2px solid #e2e8f0` }}>
        {/* Logo (if uploaded) or ℞ badge fallback */}
        {(pad as { logoUrl?: string }).logoUrl ? (
          <div style={{ width: 52, height: 52, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src={(pad as { logoUrl?: string }).logoUrl} alt="Logo" style={{ maxWidth: 52, maxHeight: 52, objectFit: 'contain', borderRadius: 6 }} />
          </div>
        ) : (
          <div style={{ width: 44, height: 44, background: '#f59e0b', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span style={{ color: 'white', fontSize: 22, fontWeight: 900, fontFamily: 'serif', lineHeight: 1 }}>℞</span>
          </div>
        )}
        <div style={{ flex: 1, paddingLeft: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>{doctorDisplayName}</div>
          {(pad.specialty || pad.degrees) && <div style={{ fontSize: 12, color: '#475569', marginTop: 1 }}>{[pad.specialty, pad.degrees].filter(Boolean).join(', ')}</div>}
          {pad.regNumber && <div style={{ fontSize: 12, color: '#475569', marginTop: 1 }}>Reg. No: {pad.regNumber}</div>}
          {quote && <div style={{ fontSize: 11, fontStyle: 'italic', color: theme, marginTop: 2 }}>"{quote}"</div>}
        </div>
        {qrSrc && (
          <div style={{ textAlign: 'center', flexShrink: 0 }}>
            <img src={qrSrc} width={56} height={56} alt="QR" style={{ borderRadius: 4, border: '1px solid #e2e8f0', display: 'block' }} />
            <div style={{ fontSize: 8, lineHeight: 1.2, color: '#475569', marginTop: 2, fontWeight: 600 }}>Scan to book<br />your next visit</div>
          </div>
        )}
      </div>

      {/* ── Patient Info ── */}
      <div style={{ padding: '12px 20px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        {/* Details may wrap; the date column keeps its natural width so it
            isn't squeezed to one word per line on a phone. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{patient.name}</div>
          {ps.ageSex && <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>
            {[patientAge ? `${patientAge} Yrs` : '', patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : patient.gender || ''].filter(Boolean).join(', ')}
          </div>}
          {(draft.consultationType === 'video' || draft.consultationType === 'phone') && (
            <div style={{ fontSize: 11, color: '#0d9488', marginTop: 3, fontWeight: 600 }}>
              ◉ {draft.consultationType === 'video' ? 'Teleconsultation · Video' : 'Teleconsultation · Phone'}
            </div>
          )}
          {ps.allergies && <div style={{ fontSize: 12, color: '#475569', marginTop: 8 }}>
            <strong>Drug Allergies</strong> • {draft.allergiesNote || (patient.allergies?.join(', ')) || 'Not recorded'}
          </div>}
          {ps.ongoing && <div style={{ fontSize: 12, color: '#475569', marginTop: ps.allergies ? 2 : 8 }}>
            <strong>Ongoing Medication</strong> • {draft.currentMeds || 'Not recorded'}
          </div>}
        </div>
        <div style={{ textAlign: 'right', fontSize: 12, color: '#475569', flexShrink: 0, whiteSpace: 'nowrap' }}>
          <strong>Date : {today}</strong>
          {revisedLabel && <div style={{ color: '#b45309', fontSize: 11, fontWeight: 700, marginTop: 2 }}>{revisedLabel}</div>}
          {patient.mrn && <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 2 }}>MRN: {showMrn(patient.mrn)}</div>}
          {patient.healthId && <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 1 }}>Vyasa ID: {patient.healthId}</div>}
        </div>
      </div>
      <hr style={{ margin: '0 20px', border: 'none', borderTop: '1px solid #e2e8f0' }} />

      {/* ── Vitals ── */}
      {ps.vitalsRow && (draft.vitals.bp || draft.vitals.hr || draft.vitals.temp || draft.vitals.spo2 || draft.vitals.rr || draft.vitals.weight || draft.vitals.height) && (
        <>
          <div style={{ padding: '8px 20px', fontSize: 12, color: '#475569', display: 'flex', flexWrap: 'wrap' as const, gap: '0 14px', background: '#f8fafc' }}>
            {draft.vitals.bp && <span>BP: <strong>{draft.vitals.bp}</strong></span>}
            {draft.vitals.hr && <span>Pulse: <strong>{draft.vitals.hr}/min</strong></span>}
            {draft.vitals.temp && <span>Temp: <strong>{draft.vitals.temp}{tempUnit(draft.vitals.temp)}</strong></span>}
            {draft.vitals.spo2 && <span>SpO₂: <strong>{draft.vitals.spo2}%</strong></span>}
            {draft.vitals.rr && <span>RR: <strong>{draft.vitals.rr}/min</strong></span>}
            {draft.vitals.weight && <span>Wt: <strong>{draft.vitals.weight} kg</strong></span>}
            {draft.vitals.height && <span>Ht: <strong>{draft.vitals.height} cm</strong></span>}
            {bmiVal && <span>BMI: <strong>{bmiVal}</strong></span>}
          </div>
          <hr style={{ margin: '0 20px', border: 'none', borderTop: '1px solid #e2e8f0' }} />
        </>
      )}

      {/* ── Complaints + Diagnosis — each shown on its own (see print HTML) ── */}
      {(() => {
        const showCC = ps.complaint && !!draft.chiefComplaint?.trim();
        const showHopi = ps.hopi && !!draft.hopi?.trim();
        const showComplaint = showCC || showHopi;
        const showDx = ps.diagnosis && !!draft.diagnosis?.trim();
        if (!showComplaint && !showDx) return null;
        return (
          <>
            <div style={{ padding: '12px 20px 0', display: 'grid', gridTemplateColumns: showComplaint && showDx ? '1fr 1fr' : '1fr', gap: 20 }}>
              {showComplaint && (
                <div>
                  {showCC && <>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>{H.cc}</div>
                    {draft.chiefComplaint.split(/\n|,/).map(c => c.trim()).filter(Boolean).map((c, i) => (
                      <div key={i} style={{ fontSize: 12, color: '#374151', marginBottom: 3 }}>{c}</div>
                    ))}
                  </>}
                  {showHopi && <>
                    {!showCC && <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>History</div>}
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{draft.hopi}</div>
                  </>}
                </div>
              )}
              {showDx && (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>{H.dx}</div>
                  <div style={{ fontSize: 12, color: '#374151' }}>{draft.diagnosis}{draft.icdCode ? ` (${draft.icdCode})` : ''}</div>
                  {draft.secondaryDx && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{draft.secondaryDx}</div>}
                  {draft.differentials?.trim() && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>DDs: {draft.differentials.trim()}</div>}
                </div>
              )}
            </div>
            <hr style={{ margin: '12px 20px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
          </>
        );
      })()}

      {/* ── Past history ── */}
      {pastLines.length > 0 && (
        <>
          <div style={{ padding: '10px 20px 0' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>Past History</div>
            {pastLines.map(([k, v]) => (
              <div key={k} style={{ fontSize: 12, color: '#374151', marginBottom: 3, whiteSpace: 'pre-line' }}><strong style={{ color: '#475569' }}>{k}:</strong> {v}</div>
            ))}
          </div>
          <hr style={{ margin: '10px 20px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
        </>
      )}

      {/* ── Medication table ── */}
      {ps.rx && draft.rxRows.filter(r => r.drug.trim()).length > 0 && (
        <div style={{ padding: '14px 20px 0' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>{H.rx}</div>
          {narrow ? (
            <div>
              {draft.rxRows.filter(r => r.drug.trim()).map((r, i) => {
                const formLabel = rxFormPrefix(r.form, r.drug);
                const drugName = `${formLabel}${stripStrength(stripConc(cleanDrug(r.drug)), r.dose)}${r.dose ? ` ${r.dose}` : ''}${r.strength ? ` (${r.strength})` : ''}`;
                const details = [
                  r.frequency,
                  formatDuration(r.duration),
                  r.route !== 'Oral' && r.route ? r.route : '',
                  r.instructions,
                ].filter(Boolean).join(' · ');
                return (
                  <div key={r.id} style={{ display: 'flex', gap: 10, padding: '9px 0', borderTop: i === 0 ? '1.5px solid #e2e8f0' : '1px solid #f1f5f9' }}>
                    <div style={{ fontSize: 12, color: '#94a3b8', width: 16, flexShrink: 0, paddingTop: 1 }}>{i + 1}.</div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#0f172a', lineHeight: 1.35 }}>{drugName}</div>
                      {details && <div style={{ fontSize: 12.5, color: '#475569', marginTop: 2, lineHeight: 1.4 }}>{details}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' as const }}>
            <thead>
              <tr style={{ borderBottom: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
                {['S.No.', 'Medicine name', 'Timing', 'Duration', 'Dosage'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '6px 8px 6px 0', fontSize: 11, fontWeight: 600, color: '#64748b' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {draft.rxRows.filter(r => r.drug.trim()).map((r, i) => {
                const formLabel = rxFormPrefix(r.form, r.drug);
                const drugName = `${formLabel}${stripStrength(stripConc(cleanDrug(r.drug)), r.dose)}${r.dose ? ` ${r.dose}` : ''}${r.strength ? ` (${r.strength})` : ''}`;
                const dosage = [r.route !== 'Oral' && r.route ? r.route : '', r.instructions].filter(Boolean).join(' · ');
                const durationDisplay = formatDuration(r.duration);
                return (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '8px 8px 8px 0', fontSize: 12, color: '#64748b', width: 40 }}>{i + 1}</td>
                    <td style={{ padding: '8px 8px 8px 0', fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{drugName}</td>
                    <td style={{ padding: '8px 8px 8px 0', fontSize: 12, color: '#374151' }}>{r.frequency}</td>
                    <td style={{ padding: '8px 8px 8px 0', fontSize: 12, color: '#374151' }}>{durationDisplay}</td>
                    <td style={{ padding: '8px 0 8px 0', fontSize: 12, color: '#374151' }}>{dosage}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}
          {ps.substitution && <div style={{ marginTop: 10, fontSize: 11.5, color: '#64748b' }}>
            <strong style={{ color: '#475569' }}>Substitution:</strong> apply the generic equivalent wherever applicable
          </div>}
        </div>
      )}

      {/* ── Investigations / Advice / Follow-up ── */}
      {ps.investigation && draft.investigation && (
        <div style={{ padding: '12px 20px 0' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>{H.inv}</div>
          <div style={{ fontSize: 12, color: '#374151' }}>{draft.investigation}</div>
        </div>
      )}
      {ps.advice && draft.advice && (
        <div style={{ padding: '8px 20px 0' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>{H.advice}</div>
          <div style={{ fontSize: 12, color: '#374151' }}>{draft.advice}</div>
        </div>
      )}
      {ps.followup && draft.followUp && draft.followUp !== 'No follow-up' && (
        <div style={{ padding: '8px 20px 0' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>{H.followup}</div>
          <div style={{ fontSize: 12, color: '#374151' }}>After <strong>{draft.followUp}</strong></div>
        </div>
      )}
      {sends.length > 0 && (
        <div style={{ padding: '8px 20px 0' }}>
          <div style={{ fontSize: 12, color: '#0f766e', border: '1px dashed #5eead4', borderRadius: 8, padding: '6px 10px' }}>
            {sends.map(x => <div key={x.id}>{sentLine(x)}</div>)}
          </div>
        </div>
      )}
      {ps.referral && draft.referredTo && (
        <div style={{ padding: '8px 20px 0' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>Referral</div>
          <div style={{ fontSize: 12, color: '#374151' }}>Referred to: <strong>{draft.referredTo}</strong></div>
        </div>
      )}
      {privateNote && (
        <div style={{ padding: '8px 20px 0' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>Doctor's Note</div>
          <div style={{ fontSize: 12, color: '#374151', whiteSpace: 'pre-line' }}>{privateNote}</div>
        </div>
      )}

      <hr style={{ margin: '14px 20px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />

      {/* ── Examination ── */}
      {(() => {
        const specRows = specPrint;
        if (!generalText && !systemicText && !bodyLines.length && !specRows.length) return null;
        return (
        <>
          <div style={{ padding: '10px 20px 0' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>{H.exam}</div>
            {generalText && (
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>General Examination</div>
                <div style={{ fontSize: 12, color: '#374151', marginTop: 2, whiteSpace: 'pre-line' }}>{generalText}</div>
              </div>
            )}
            {systemicText && (
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Systemic Examination</div>
                <div style={{ fontSize: 12, color: '#374151', marginTop: 2, whiteSpace: 'pre-line' }}>{systemicText}</div>
              </div>
            )}
            {bodyLines.length > 0 && (
              <div style={{ marginBottom: 4 }}>
                {bodyLines.map((l, i) => <div key={i} style={{ fontSize: 12, color: '#374151', marginTop: 2 }}>{l}</div>)}
              </div>
            )}
            {specRows.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Specialty Findings</div>
                <div style={{ marginTop: 2 }}>
                  {specRows.map(([k, v]) => (
                    <div key={k} style={{ fontSize: 12, color: '#374151', marginBottom: 2 }}><strong style={{ color: '#475569' }}>{k}:</strong> {v}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <hr style={{ margin: '10px 20px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
        </>
        );
      })()}

      {/* ── Vaccines ── */}
      {ps.vaccines && vaccines.length > 0 && (
        <>
          <div style={{ padding: '10px 20px 0' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>{H.vaccines}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' as const }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
                  {['#', 'Vaccine', 'Batch No.', 'Site'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '5px 8px 5px 0', fontSize: 11, fontWeight: 600, color: '#64748b' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vaccines.map((v, i) => (
                  <tr key={v.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '6px 8px 6px 0', fontSize: 12, color: '#64748b', width: 32 }}>{i + 1}</td>
                    <td style={{ padding: '6px 8px 6px 0', fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{v.name}</td>
                    <td style={{ padding: '6px 8px 6px 0', fontSize: 12, color: '#374151' }}>{v.batchNo || '—'}</td>
                    <td style={{ padding: '6px 0', fontSize: 12, color: '#374151' }}>{v.site || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <hr style={{ margin: '10px 20px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
        </>
      )}

      {/* ── Procedures ── */}
      {ps.procedures && procedures.length > 0 && (
        <>
          <div style={{ padding: '10px 20px 0' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>{H.procedures}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' as const }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
                  {['#', 'Procedure', 'Notes'].map(h => (
                    <th key={h} style={{ textAlign: 'left', padding: '5px 8px 5px 0', fontSize: 11, fontWeight: 600, color: '#64748b' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {procedures.map((p, i) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '6px 8px 6px 0', fontSize: 12, color: '#64748b', width: 32 }}>{i + 1}</td>
                    <td style={{ padding: '6px 8px 6px 0', fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{p.name}</td>
                    <td style={{ padding: '6px 0', fontSize: 12, color: '#374151' }}>{p.notes || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <hr style={{ margin: '10px 20px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
        </>
      )}

      {/* ── Signature ── */}
      <div style={{ padding: '16px 20px 8px' }}>
        {eSignUrl && <img src={eSignUrl} alt="Signature" style={{ maxHeight: 48, maxWidth: 140, objectFit: 'contain', display: 'block', marginBottom: 6 }} />}
        {!eSignUrl && <div style={{ height: 48 }} />}
        {(pad as { stampUrl?: string }).stampUrl && (
          <img src={(pad as { stampUrl?: string }).stampUrl} alt="Stamp" style={{ maxHeight: 56, maxWidth: 110, objectFit: 'contain', display: 'block', marginBottom: 6, opacity: 0.9 }} />
        )}
        <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{doctorDisplayName}</div>
        {(pad.specialty || pad.degrees) && <div style={{ fontSize: 12, color: '#475569' }}>{[pad.specialty, pad.degrees].filter(Boolean).join(', ')}</div>}
        {pad.regNumber && <div style={{ fontSize: 12, color: '#475569' }}>Reg. No: {pad.regNumber}</div>}
      </div>

      <hr style={{ margin: '8px 20px', border: 'none', borderTop: '1.5px solid #e2e8f0' }} />

      {/* ── Disclaimer ── */}
      {printedNotes.length > 0 && (
        <div style={{ padding: '8px 20px 16px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>{H.note}</div>
          {printedNotes.map((n, i) => (
            <div key={i} style={{ fontSize: 11, color: '#64748b', marginBottom: 3 }}>{printedNotes.length > 1 ? `${i + 1}. ` : ''}{n}</div>
          ))}
        </div>
      )}

      {/* ── Clinic footer ── */}
      <div style={{ borderTop: `3px solid ${theme}`, padding: '8px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontSize: 10, color: '#475569', flex: 1 }}>
          {(clinicName || pad.clinicName) && <div style={{ fontWeight: 600, color: '#374151' }}>{clinicName || pad.clinicName}</div>}
          {pad.email && <div>Email: <span style={{ color: theme }}>{pad.email}</span></div>}
          {(clinicAddress || pad.address) && <div>Address: {clinicAddress || pad.address}</div>}
          {(clinicPhone || pad.phone) && <div>Phone: {clinicPhone || pad.phone}</div>}
          {timings && <div>Timings: {timings}</div>}
          {extraFields.map((f, i) => <div key={i}>{f.label}: {f.value}</div>)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <img src={`${window.location.origin}/logos/vyasa-logo.svg`} width={14} height={14} alt="Vyasa" style={{ borderRadius: 3 }} />
          <span style={{ fontSize: 9, color: '#94a3b8' }}>Powered by <strong style={{ color: '#64748b' }}>Vyasa</strong></span>
        </div>
      </div>
    </div>
  );

  // Settings pages show the real template, so what you set up is what prints.
  if (embedded) return paper;

  return (
    <div className="rx-print-modal fixed inset-0 z-50 flex bg-black/60" onClick={onClose}>
      <div className="ml-auto w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl flex flex-col"
        onClick={e => e.stopPropagation()}>
        {/* Preview toolbar — two rows so it fits a phone: title + close, then
            the actions sharing the width equally. One row used to overflow. */}
        <div className="sticky top-0 bg-white border-b px-4 py-3 z-10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">{patientCopy ? 'Prescription' : 'Prescription Preview'}</span>
            <div className="flex items-center gap-1.5">
              {onEndConsult && (
                <button onClick={onEndConsult} className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white flex items-center gap-1.5 whitespace-nowrap transition-colors">
                  End Consultation
                </button>
              )}
              <button onClick={onClose} aria-label="Close preview" className="btn-ghost p-1.5 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={doPrint} disabled={loadingIssuer} className="btn-primary btn-sm flex-1 justify-center whitespace-nowrap">
              <Printer className="w-3.5 h-3.5" /> {loadingIssuer ? 'Loading…' : 'Print'}
            </button>
            <button onClick={() => void doSharePdf()} disabled={loadingIssuer || !!preparing} className="btn-secondary btn-sm flex-1 justify-center whitespace-nowrap text-indigo-700 border-indigo-300 hover:bg-indigo-50">
              <Share2 className="w-3.5 h-3.5" /> {preparing === 'share' ? 'Preparing…' : 'Share PDF'}
            </button>
            {onWhatsApp && (
              <button onClick={doWhatsApp} disabled={!!preparing} title={patient.phone ? `Opens WhatsApp for ${patient.phone} with the prescription PDF, their login link and the join-Vyasa link` : 'Opens WhatsApp with the prescription PDF, their login link and the join-Vyasa link'}
                className={highlightWhatsApp
                  ? 'btn-primary btn-sm flex-1 justify-center whitespace-nowrap !bg-emerald-600 !border-emerald-600 hover:!bg-emerald-700 ring-2 ring-emerald-300 animate-pulse'
                  : 'btn-secondary btn-sm flex-1 justify-center whitespace-nowrap text-emerald-700 border-emerald-300 hover:bg-emerald-50'}>
                <Send className="w-3.5 h-3.5" /> {preparing === 'whatsapp' ? 'Preparing…' : 'WhatsApp'}
              </button>
            )}
          </div>
          {sendVisitId && !patientCopy && (hasDrugs || hasTests) && (
            <button onClick={() => setSendingTo(true)} className="mt-2 w-full btn-secondary btn-sm justify-center text-teal-800 border-teal-300 bg-teal-50 hover:bg-teal-100">
              <Handshake className="w-3.5 h-3.5" /> Send to pharmacy / lab
            </button>
          )}
          {sendingTo && sendVisitId && createPortal(
            <SendToPartner visitId={sendVisitId} hasDrugs={hasDrugs} hasTests={hasTests} patientName={patient?.name ?? ''}
              patientPhone={patient?.phone ?? ''} onClose={() => setSendingTo(false)} onSent={loadSends} />, document.body)}
        </div>

        {/* Section toggles — dropdown (the doctor's choice; a patient's copy prints as issued) */}
        {!patientCopy && <div className="bg-slate-50 border-b border-slate-200 px-4 py-2">
          <div className="relative">
            <button type="button" onClick={() => setSectionsOpen(o => !o)}
              className={cn(
                'flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-100 active:scale-[0.97]',
                sectionsOpen
                  ? 'bg-teal-500 border-teal-500 text-white shadow-sm'
                  : 'bg-white border-slate-300 text-slate-600 hover:border-teal-400 hover:text-teal-600'
              )}>
              <Settings2 className="w-3.5 h-3.5" />
              What to include
              <span className="ml-1 bg-white/20 rounded px-1 text-[10px]">
                {SECTION_LABELS.filter(l => ps[l.key]).length}/{SECTION_LABELS.length}
              </span>
              <ChevronDown className={cn('w-3 h-3 transition-transform duration-200', sectionsOpen && 'rotate-180')} />
            </button>

            {sectionsOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setSectionsOpen(false)} />
                <div className="absolute left-0 top-full mt-1 z-20 bg-white border border-slate-200 rounded-xl shadow-xl w-72 max-w-[calc(100vw-2rem)] py-1 max-h-[70vh] overflow-y-auto">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400 border-b border-slate-100">
                    On the print, PDF and WhatsApp
                  </div>
                  {SECTION_LABELS.map(({ key, label }) => (
                    <button key={key} type="button" onClick={() => togglePs(key)}
                      className={cn(
                        'w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors duration-75 active:scale-[0.99]',
                        ps[key] ? 'text-slate-800 hover:bg-slate-50' : 'text-slate-400 hover:bg-slate-50'
                      )}>
                      <span className={cn('w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors',
                        ps[key] ? 'bg-teal-500 border-teal-500' : 'border-slate-300')}>
                        {ps[key] && (
                          <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
                            <path d="M1 3.5L3.5 6L8 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </span>
                      <span className={cn('flex-1 text-left', !ps[key] && 'line-through')}>{label}</span>
                    </button>
                  )).flatMap((el, i) => {
                    const key = SECTION_LABELS[i].key;
                    if (key === 'rx' && ps.rx && allRx.length > 1) return [el, (
                    <div key="rx-each" className="ml-9 mr-3 mb-1 border-l border-slate-200 pl-2">
                      {allRx.map(r => (
                        <label key={r.id} className="flex items-center gap-2 py-0.5 text-xs text-slate-600 cursor-pointer">
                          <input type="checkbox" checked={!hiddenRx.has(r.id)} onChange={() => setHiddenRx(h => { const n = new Set(h); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} />
                          <span className={cn('truncate', hiddenRx.has(r.id) && 'line-through text-slate-400')}>{r.drug} {r.dose || r.strength}</span>
                        </label>
                      ))}
                    </div>
                    )];
                    // The parts of a section, when more than one is written: each can be left off.
                    const parts: [string, string][] =
                      key === 'pastHistory' && ps.pastHistory ? pastAll.map(([k]) => [`past:${k}`, k])
                      : key === 'examSection' && ps.examSection ? examParts.map(([k, label]) => [`exam:${k}`, label])
                      : key === 'specialtyExam' && ps.specialtyExam ? specModules.map(([m, name]) => [`spec:${m}`, name])
                      : [];
                    if (parts.length < 2) return [el];
                    return [el, (
                    <div key={`${key}-each`} className="ml-9 mr-3 mb-1 border-l border-slate-200 pl-2">
                      {parts.map(([part, label]) => (
                        <label key={part} className="flex items-center gap-2 py-0.5 text-xs text-slate-600 cursor-pointer">
                          <input type="checkbox" checked={shown(part)} onChange={() => togglePart(part)} />
                          <span className={cn('truncate', !shown(part) && 'line-through text-slate-400')}>{label}</span>
                        </label>
                      ))}
                    </div>
                    )];
                  })}
                  <div className="px-3 py-1.5 text-[11px] text-slate-400 border-t border-slate-100 flex items-center gap-1">Psychiatry notes and the private note print only when ticked.</div>
                  <button type="button" onClick={() => { localStorage.setItem(USUAL_KEY, JSON.stringify({ ...ps, v: 2 })); setSavedUsual(true); setTimeout(() => setSavedUsual(false), 1800); }}
                    className="w-full text-left px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50 border-t border-slate-100">
                    {savedUsual ? '✓ Kept as your usual' : 'Keep these sections as my usual'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>}

        {/* A4 paper preview — mirrors the print layout */}
        <div className="flex-1 p-4 bg-slate-100 overflow-y-auto">
          {paper}
        </div>

      </div>
    </div>
  );
}
