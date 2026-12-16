// The discharge summary as printed: hospital letterhead, patient & admission
// details, final diagnosis, course in hospital, discharge medicines, follow-up
// advice and the treating doctor's signature. The same layout prints for the
// hospital and from the patient's app (it is saved whole with the summary).
import QRCode from 'qrcode';
import { api } from '@/lib/api';

/** Lab results over the stay: one row per test / parameter, one column per day. */
export interface DischargeLabs { dates: string[]; rows: { test: string; unit?: string; ref?: string; values: string[] }[] }
export interface DischargeMed { drug: string; dose: string; route: string; frequency: string; duration: string; notes?: string }
/** A medicine given during the stay — still running at discharge, or stopped earlier. */
export interface StayMed { drug: string; dose: string; route: string; frequency: string; started?: string; status: string }
export interface DischargeDoc {
  hospital: { name: string; branch?: string; address: string; phone: string; email?: string; gstin?: string; logo?: string };
  patient: { name: string; mrn: string; age: string; gender: string; phone?: string; ward?: string; bed?: string };
  admitDate: string; dischargeDate: string; dischargeType: string;
  finalDiagnosis: string; course: string; procedures?: string; investigations?: string; condition?: string;
  labs?: DischargeLabs; meds: DischargeMed[]; advice: string[]; followUp?: string; referredTo?: string;
  /** Medicines given in hospital (from the medicine chart). */
  stayMeds?: StayMed[];
  /** The treating doctor's booking page — printed as a QR to book the follow-up. */
  bookingUrl?: string;
  doctor: { name: string; degrees?: string; specialty?: string; regNumber?: string; council?: string; signature?: string };
}
export interface SavedDischarge {
  id: string; patientId: string; admitDate: string | null; dischargeDate: string; dischargeType: string;
  finalDiagnosis: string; doc: DischargeDoc | null; createdAt: string; updatedAt: string | null;
}

/** Build the table from the stay's lab orders: each test (or each parameter of a panel) by day. */
export function labsTable(labs: { testName: string; status: string; result?: string; unit?: string; refRange?: string; resultTime?: string; orderedAt: string; params?: { name: string; value: string; unit?: string; ref?: string }[] }[]): DischargeLabs {
  const done = labs.filter(l => l.status === 'resulted' && (l.result || l.params?.length));
  const dayOf = (l: typeof done[number]) => (l.resultTime || l.orderedAt || '').slice(0, 10);
  const dates = [...new Set(done.map(dayOf).filter(Boolean))].sort();
  const rows = new Map<string, { test: string; unit?: string; ref?: string; values: string[] }>();
  const put = (test: string, unit: string | undefined, ref: string | undefined, date: string, value: string) => {
    const key = `${test.toLowerCase()}|${(unit ?? '').toLowerCase()}`;
    const row = rows.get(key) ?? { test, unit, ref, values: dates.map(() => '') };
    row.values[dates.indexOf(date)] = value;
    rows.set(key, row);
  };
  for (const l of done) {
    const d = dayOf(l);
    if (l.params?.length) l.params.forEach(p => p.value && put(p.name, p.unit, p.ref, d, p.value));
    else put(l.testName, l.unit, l.refRange, d, l.result ?? '');
  }
  return { dates, rows: [...rows.values()] };
}

/** The same medicine ordered more than once (each round re-saving it) counts once. */
export function uniqueMeds<T extends { drug: string; dose?: string; frequency?: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter(m => {
    const k = [m.drug, m.dose, m.frequency].map(x => String(x ?? '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|');
    if (!m.drug.trim() || seen.has(k)) return false;
    seen.add(k); return true;
  });
}

const STATUS_WORD: Record<string, string> = { active: 'Continuing', held: 'On hold', discontinued: 'Stopped', completed: 'Course completed' };
/** Every medicine on the stay's chart, newest order first, once each — for "Treatment given in hospital". */
export function stayMedsFrom(rx: { drug: string; dose: string; route: string; frequency: string; time: string; status: string }[]): StayMed[] {
  // Started = the first order of it; status = what its latest order says.
  const key = (r: { drug: string; dose?: string; frequency?: string }) => [r.drug, r.dose, r.frequency].map(x => String(x ?? '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|');
  const first = new Map<string, string>();
  for (const r of rx) { const k = key(r); const t = first.get(k); if (!t || String(r.time) < t) first.set(k, String(r.time)); }
  const newestFirst = [...rx].sort((a, b) => String(b.time).localeCompare(String(a.time)));
  return uniqueMeds(newestFirst).map(r => ({ drug: r.drug, dose: r.dose, route: r.route, frequency: r.frequency, started: first.get(key(r)) ?? r.time, status: STATUS_WORD[r.status] ?? r.status }))
    .sort((a, b) => String(a.started).localeCompare(String(b.started)));
}

export const dischargeApi = {
  forPatient: (patientId: string) => api.get<SavedDischarge[]>(`/discharge/patient/${encodeURIComponent(patientId)}`),
};

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const day = (d: string) => {
  if (!d) return '—';
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
const lines = (t?: string) => esc(t ?? '').replace(/\n/g, '<br/>');

/** The full HTML page for printing (A4). */
export function dischargeHtml(d: DischargeDoc, qr = '', origin = ''): string {
  const T = '#0f766e';
  const section = (title: string, body: string) => body ? `<section><h3>${title}</h3><div class="b">${body}</div></section>` : '';
  const kv = (k: string, v: string) => `<div class="kv"><span>${k}</span><b>: ${esc(v || '—')}</b></div>`;
  const meds = d.meds.length ? `<table class="t"><thead><tr><th style="width:34px">S. No.</th><th>Medicine</th><th>Dose</th><th>Route</th><th>Frequency</th><th>Duration</th></tr></thead><tbody>${
    d.meds.map((m, i) => `<tr><td class="c">${i + 1}</td><td>${esc(m.drug)}${m.notes ? `<div class="n">${esc(m.notes)}</div>` : ''}</td><td class="c">${esc(m.dose)}</td><td class="c">${esc(m.route)}</td><td class="c">${esc(m.frequency)}</td><td class="c">${esc(m.duration)}</td></tr>`).join('')
  }</tbody></table>` : '';
  const stay = d.stayMeds?.length ? `<table class="t"><thead><tr><th style="width:34px">S. No.</th><th>Medicine</th><th>Dose</th><th>Route</th><th>Frequency</th><th>Started</th><th>Status</th></tr></thead><tbody>${
    d.stayMeds.map((m, i) => `<tr><td class="c">${i + 1}</td><td>${esc(m.drug)}</td><td class="c">${esc(m.dose)}</td><td class="c">${esc(m.route)}</td><td class="c">${esc(m.frequency)}</td><td class="c">${esc(m.started ? day(m.started) : '')}</td><td class="c">${esc(m.status)}</td></tr>`).join('')
  }</tbody></table>` : '';
  const advice = [...d.advice, ...(d.followUp && d.followUp !== 'No follow-up' ? [`Review after ${d.followUp}.`] : []), ...(d.referredTo ? [`Referred to: ${d.referredTo}`] : [])];
  const h = d.hospital;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Discharge summary — ${esc(d.patient.name)}</title><style>
    @page{size:A4;margin:12mm}
    @media screen{body{margin:20px auto !important;max-width:800px}}
    body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;font-size:12.5px}
    .page{border:1.5px solid ${T};padding:14px 16px}
    header{display:flex;gap:14px;align-items:center;border-bottom:2px solid ${T};padding-bottom:10px}
    header img{width:58px;height:58px;object-fit:contain}
    header h1{margin:0;color:${T};font-size:22px} header .m{color:#334155;font-size:11.5px;line-height:1.5}
    .title{text-align:center;font-weight:bold;letter-spacing:.08em;color:${T};margin:10px 0 2px;font-size:14px}
    section{border:1px solid #cbd5e1;margin-top:8px}
    section h3{margin:0;padding:5px 10px;background:#f0fdfa;color:${T};font-size:12px;letter-spacing:.04em;text-transform:uppercase;border-bottom:1px solid #cbd5e1}
    .b{padding:8px 10px;line-height:1.55}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:3px 18px} .kv{display:flex;gap:6px} .kv span{color:#475569;min-width:110px}
    .t{width:100%;border-collapse:collapse} .t th,.t td{border:1px solid #cbd5e1;padding:4px 6px;font-size:11.5px;vertical-align:top}
    .t th{background:#f8fafc;color:${T}} .c{text-align:center} .n{color:#64748b;font-size:10.5px}
    ul{margin:0;padding-left:18px} .sig{display:flex;justify-content:space-between;align-items:flex-end;gap:16px}
    .sig img{max-height:56px;max-width:180px} .line{border-top:1px solid #0f172a;width:190px;margin-top:4px;font-size:10.5px;color:#475569;padding-top:2px}
    footer{margin-top:8px;font-size:10px;color:#64748b;text-align:center}
    .qr{display:flex;gap:12px;align-items:center;border:1px solid #cbd5e1;margin-top:8px;padding:8px 10px;font-size:11.5px;line-height:1.5}
    .qr img{width:84px;height:84px;flex:none}
    .vy{display:flex;align-items:center;justify-content:center;gap:5px;margin-top:5px;color:#475569}
    .vy img{width:14px;height:14px;border-radius:3px}
  </style></head><body><div class="page">
    <header>
      ${h.logo ? `<img src="${esc(h.logo)}" alt="">` : ''}
      <div><h1>${esc(h.name)}</h1><div class="m">${h.branch ? `${esc(h.branch)}<br/>` : ''}${esc(h.address)}<br/>${[h.phone && `Tel: ${esc(h.phone)}`, h.email && `Email: ${esc(h.email)}`, h.gstin && `GSTIN: ${esc(h.gstin)}`].filter(Boolean).join(' &nbsp;|&nbsp; ')}</div></div>
    </header>
    <div class="title">DISCHARGE SUMMARY</div>
    ${section('Patient &amp; admission details', `<div class="grid">
      ${kv('Patient name', d.patient.name)}${kv('Admission date', day(d.admitDate))}
      ${kv('UHID / MRN', d.patient.mrn)}${kv('Discharge date', day(d.dischargeDate))}
      ${kv('Age / Sex', `${d.patient.age ? `${d.patient.age} Y` : '—'} / ${d.patient.gender || '—'}`)}${kv('Ward / Bed no.', [d.patient.ward, d.patient.bed].filter(Boolean).join(' / '))}
      ${kv('Discharge type', d.dischargeType)}${d.patient.phone ? kv('Phone', d.patient.phone) : ''}
    </div>`)}
    ${section('Final diagnosis', lines(d.finalDiagnosis))}
    ${section('Course in hospital', lines(d.course))}
    ${section('Procedures done', lines(d.procedures))}
    ${d.labs && d.labs.rows.length ? section('Investigations — results over the stay', `<table class="t"><thead><tr><th>Test</th>${d.labs.dates.map(x => `<th class="c">${esc(day(x))}</th>`).join('')}<th>Ref. range</th></tr></thead><tbody>${
      d.labs.rows.map(r => `<tr><td>${esc(r.test)}${r.unit ? ` <span class="n">(${esc(r.unit)})</span>` : ''}</td>${d.labs!.dates.map((_, i) => `<td class="c">${esc(r.values[i] ?? '')}</td>`).join('')}<td class="n">${esc(r.ref ?? '')}</td></tr>`).join('')
    }</tbody></table>`) : ''}
    ${section('Other investigations', lines(d.investigations))}
    ${section('Condition at discharge', lines(d.condition))}
    ${section('Treatment given in hospital', stay)}
    ${section('Discharge medications', meds)}
    ${section('Follow-up advice', advice.length ? `<ul>${advice.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : '')}
    ${section('Doctor signature &amp; reg. no.', `<div class="sig">
      <div>${d.doctor.signature ? `<img src="${esc(d.doctor.signature)}" alt="Signature">` : '<div style="height:44px"></div>'}<div class="line">Signature of treating doctor</div></div>
      <div style="text-align:right"><b style="font-size:13.5px">${esc(d.doctor.name)}</b><br/>${[d.doctor.degrees, d.doctor.specialty].filter(Boolean).map(esc).join(' · ')}${d.doctor.regNumber ? `<br/>Reg. No.: ${esc(d.doctor.regNumber)}${d.doctor.council ? ` (${esc(d.doctor.council)})` : ''}` : ''}</div>
    </div>`)}
    ${qr ? `<div class="qr"><img src="${qr}" alt="QR code to book a follow-up"><div><b>Book your follow-up</b><br/>Scan with your phone camera to book a visit with Dr. ${esc(d.doctor.name.replace(/^\s*dr\.?\s+/i, ''))}${d.followUp && d.followUp !== 'No follow-up' ? ` (review after ${esc(d.followUp)})` : ''}.<div class="n">${esc((d.bookingUrl ?? '').replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</div></div></div>` : ''}
    <footer>In an emergency, return to the hospital or call ${esc(h.phone || 'the hospital')}. · Kept in the patient's Vyasa records.
      <div class="vy">${origin ? `<img src="${esc(origin)}/logo.svg" alt="">` : ''}<span>Powered by <b>Vyasa</b> · vyasaa.com</span></div></footer>
  </div><script>window.onload=()=>{setTimeout(()=>window.print(),300)}</script></body></html>`;
}

/** Open the summary in a new window and print it. Returns false if pop-ups are blocked. */
export function printDischarge(d: DischargeDoc): boolean {
  // Opened straight from the tap (so pop-up blockers allow it); filled once the QR is drawn.
  const w = window.open('', '_blank', 'width=850,height=1000');
  if (!w) return false;
  const origin = window.location.origin;
  const write = (qr: string) => { w.document.open(); w.document.write(dischargeHtml(d, qr, origin)); w.document.close(); };
  if (!d.bookingUrl) { write(''); return true; }
  QRCode.toDataURL(d.bookingUrl, { margin: 1, width: 220, errorCorrectionLevel: 'M', color: { dark: '#0a1628', light: '#ffffff' } })
    .then(write).catch(() => write(''));
  return true;
}
