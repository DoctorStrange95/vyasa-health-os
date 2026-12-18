// The lab's own workspace: its work list, the values it enters (kept with the
// lab until approved), its report settings and saved test formats, and the
// printed lab report — on the lab's letterhead ("Powered by Vyasa") or on its
// own printed pad.
import { api } from '@/lib/api';
import { flagOf, templateFor } from '@/lib/labs';

export interface LabRow { name: string; value: string; unit: string; ref: string; flag?: '' | 'H' | 'L' }
export interface FormatParam { name: string; unit: string; ref: string }
export interface LabFormat { name: string; params: FormatParam[] }
export interface BenchSettings {
  name: string; tagline: string; address: string; phone: string; email: string; nabl: string; licence: string;
  logoUrl: string; pathologist: string; qualification: string; regNo: string; signatureUrl: string; technician: string;
  footer: string; padTopMm: number; padBottomMm: number; format: 'vyasa' | 'pad';
}
export interface Bench { key: string; kind: 'partner' | 'clinic'; header: BenchSettings; settings: BenchSettings; formats: Record<string, LabFormat> }

export type BenchStatus = 'ordered' | 'collected' | 'processing' | 'resulted' | 'critical';
export interface BenchOrder {
  id: string; patientId: string; testName: string; panel: string; orderedBy: string; orderedAt: string;
  status: BenchStatus; urgency: 'routine' | 'urgent' | 'stat'; critical: boolean;
  sampleId: string; collectedAt: string; collectedBy: string; processingAt: string;
  values: LabRow[]; notes: string; releasedAt: string; releasedBy: string; reportNo: string; amendedAt: string;
  /** Written in a consultation: "Ordered" until the patient comes or the doctor sends it to the lab (sentAt). */
  fromConsult: boolean; sentAt: string;
  patient: { name: string; age: number | null; gender: string; mrn: string; healthId?: string; status: string; ward: string; bed: string };
}

export interface ReportTest {
  id: string; testName: string; values: LabRow[]; notes: string; orderedBy: string; orderedAt: string;
  sampleId: string; collectedAt: string; releasedAt: string; releasedBy: string; amendedAt: string; critical: boolean;
}
export interface LabReport {
  header: BenchSettings; reportNo: string;
  patient: { name: string; age: number | null; gender: string; mrn: string; ward: string; bed: string };
  tests: ReportTest[];
}

export const benchApi = {
  load: (days = 7) => api.get<{ bench: Bench; orders: BenchOrder[] }>(`/lab-bench?days=${days}`),
  saveSettings: (s: BenchSettings) => api.put<{ ok: true; settings: BenchSettings; header: BenchSettings }>('/lab-bench/settings', s),
  saveFormat: (testName: string, params: FormatParam[]) => api.put<{ ok: true; formats: Record<string, LabFormat> }>('/lab-bench/formats', { testName, params }),
  collect: (ids: string[]) => api.post<{ ok: true; orders: BenchOrder[] }>('/lab-bench/collect', { ids }),
  processing: (ids: string[]) => api.post<{ ok: true; orders: BenchOrder[] }>('/lab-bench/processing', { ids }),
  saveValues: (id: string, values: LabRow[], notes: string, saveFormat: boolean) =>
    api.put<{ ok: true; order: BenchOrder }>(`/lab-bench/orders/${encodeURIComponent(id)}/values`, { values, notes, saveFormat }),
  release: (ids: string[], critical: string[]) => api.post<{ ok: true; orders: BenchOrder[] }>('/lab-bench/release', { ids, critical }),
  /** For doctors: does the clinic have its own lab, and its name. */
  hasLab: () => api.get<{ lab: boolean; name: string }>('/lab-bench/has-lab'),
  /** For doctors: send a consultation's tests to the clinic's lab (they move to "To collect"). */
  send: (visitId: string, urgent = false) => api.post<{ ok: true; sent: number }>('/lab-bench/send', { visitId, urgent }),
  report: (q: { lab: string } | { order: string }) =>
    api.get<LabReport>(`/lab-bench/report?${'lab' in q ? `lab=${encodeURIComponent(q.lab)}` : `order=${encodeURIComponent(q.order)}`}`),
};

export const formatKey = (testName: string) => testName.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);

/** Rows to fill for a test: the lab's saved format, else a common panel, else one row named after the test. */
export function rowsFor(testName: string, formats: Record<string, LabFormat>): LabRow[] {
  const saved = formats[formatKey(testName)];
  if (saved?.params.length) return saved.params.map(p => ({ name: p.name, value: '', unit: p.unit, ref: p.ref }));
  const tpl = templateFor(testName);
  if (tpl) return tpl.map(p => ({ name: p.name, value: '', unit: p.unit ?? '', ref: p.ref ?? '' }));
  return [{ name: testName, value: '', unit: '', ref: '' }];
}

/** Whether the parameters / units / ranges differ from what the lab has saved for this test. */
export function formatChanged(testName: string, rows: LabRow[], formats: Record<string, LabFormat>): boolean {
  const saved = formats[formatKey(testName)]?.params ?? [];
  const now = rows.filter(r => r.name.trim()).map(r => [r.name.trim(), r.unit.trim(), r.ref.trim()].join('|'));
  return now.join('\n') !== saved.map(p => [p.name, p.unit, p.ref].join('|')).join('\n');
}

/** H / L for each row from its value and normal range (a flag typed by the lab wins). */
export const withFlags = (rows: LabRow[]): LabRow[] => rows.map(r => ({ ...r, flag: r.flag || flagOf(r.value, r.ref) || '' }));

// ─── The printed report ──────────────────────────────────────────────────────

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const when = (d?: string) => {
  if (!d) return '';
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const sexOf = (g: string) => ({ M: 'Male', F: 'Female', O: 'Other' }[g] ?? g);

/**
 * A standard lab report as a full HTML page. 'vyasa': the lab's letterhead with
 * its logo, "Powered by Vyasa" and a footer. 'pad': no header or footer, with
 * blank space top and bottom for the lab's own printed pad. The header and
 * patient details repeat on every page.
 */
export function labReportHtml(r: LabReport, format: 'vyasa' | 'pad'): string {
  const h = r.header;
  const pad = format === 'pad';
  const T = '#0f766e';
  const collected = r.tests.map(t => t.collectedAt).filter(Boolean).sort()[0] ?? '';
  const reported = r.tests.map(t => t.releasedAt).filter(Boolean).sort().slice(-1)[0] ?? '';
  const samples = [...new Set(r.tests.map(t => t.sampleId).filter(Boolean))].join(', ');
  const doctors = [...new Set(r.tests.map(t => t.orderedBy).filter(Boolean))].join(', ');
  const amended = r.tests.some(t => t.amendedAt);
  const by = [...new Set(r.tests.map(t => t.releasedBy).filter(Boolean))].join(', ');
  const p = r.patient;
  const kv = (k: string, v: string) => `<div class="kv"><span>${k}</span><b>${esc(v || '—')}</b></div>`;

  const letterhead = pad ? '' : `
    <div class="lh">
      ${h.logoUrl ? `<img src="${esc(h.logoUrl)}" alt="">` : ''}
      <div class="lh-main">
        <div class="lab">${esc(h.name)}</div>
        ${h.tagline ? `<div class="tag">${esc(h.tagline)}</div>` : ''}
        <div class="m">${esc([h.address, h.phone && `Ph ${h.phone}`, h.email].filter(Boolean).join(' · '))}</div>
        ${h.nabl || h.licence ? `<div class="m">${esc([h.nabl && `NABL ${h.nabl}`, h.licence && `Licence ${h.licence}`].filter(Boolean).join(' · '))}</div>` : ''}
      </div>
      <div class="pw">Powered by<br><b>Vyasa</b></div>
    </div>`;

  const patient = `
    <div class="title">${amended ? 'LABORATORY REPORT — AMENDED' : 'LABORATORY REPORT'}</div>
    <div class="pt">
      ${kv('Patient', p.name)}
      ${kv('Age / Sex', [p.age != null ? `${p.age} yrs` : '', sexOf(p.gender)].filter(Boolean).join(' / '))}
      ${kv('Patient ID', p.mrn)}
      ${kv('Report no.', r.reportNo)}
      ${kv('Referred by', doctors)}
      ${kv('Sample no.', samples)}
      ${kv('Collected', when(collected))}
      ${kv('Reported', when(reported))}
      ${p.ward || p.bed ? kv('Ward / Bed', [p.ward, p.bed].filter(Boolean).join(' · ')) : ''}
    </div>`;

  const tests = r.tests.map(t => {
    const rows = withFlags(t.values).filter(v => v.value);
    return `<section class="test">
      <h2>${esc(t.testName)}${t.critical ? ' <span class="crit">CRITICAL</span>' : ''}</h2>
      <table class="res">
        <thead><tr><th>Investigation</th><th>Result</th><th>Unit</th><th>Biological reference interval</th></tr></thead>
        <tbody>${rows.map(v => `<tr${v.flag ? ' class="ab"' : ''}><td>${esc(v.name)}</td><td class="val">${esc(v.value)}${v.flag ? ` <span class="fl">${v.flag}</span>` : ''}</td><td>${esc(v.unit)}</td><td>${esc(v.ref)}</td></tr>`).join('')}</tbody>
      </table>
      ${t.notes ? `<div class="note"><b>Comments:</b> ${esc(t.notes)}</div>` : ''}
    </section>`;
  }).join('');

  const signs = `
    <div class="end">*** End of report ***</div>
    <div class="sg">
      <div><div class="line"></div>${esc(h.technician || by || 'Lab technician')}<div class="m">Lab technician</div></div>
      <div class="r">${h.signatureUrl ? `<img src="${esc(h.signatureUrl)}" alt="">` : '<div class="line"></div>'}
        ${h.pathologist ? esc(h.pathologist) : 'Pathologist'}${h.qualification ? `<div class="m">${esc(h.qualification)}</div>` : ''}${h.regNo ? `<div class="m">Reg. no. ${esc(h.regNo)}</div>` : ''}</div>
    </div>
    ${h.footer ? `<div class="foot">${esc(h.footer)}</div>` : ''}
    <div class="m small">Results relate only to the sample tested. ${'Values marked H / L are outside the reference interval.'}</div>
    ${pad ? '' : '<div class="vy">Report made on Vyasa · vyasaa.com</div>'}`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.reportNo || 'Lab report')} — ${esc(p.name)}</title><style>
    @page{size:A4;margin:${pad ? `${h.padTopMm}mm 12mm ${h.padBottomMm}mm 12mm` : '10mm 12mm 12mm 12mm'}}
    body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;font-size:12px}
    @media screen{body{margin:20px auto;max-width:800px}}
    .wrap{width:100%;border-collapse:collapse} .wrap>thead>tr>td,.wrap>tbody>tr>td{padding:0}
    .lh{display:flex;gap:12px;align-items:center;border-bottom:2px solid ${T};padding-bottom:8px}
    .lh img{width:64px;height:64px;object-fit:contain} .lh-main{flex:1;min-width:0}
    .lab{font-size:22px;font-weight:800;color:${T};line-height:1.15} .tag{font-size:12px;color:#334155;margin-top:1px}
    .m{color:#475569;font-size:11px;line-height:1.45} .small{font-size:10px;margin-top:4px}
    .pw{font-size:9px;color:#64748b;text-align:right;line-height:1.2;white-space:nowrap} .pw b{color:${T};font-size:12px}
    .title{text-align:center;font-weight:800;letter-spacing:.12em;font-size:13px;margin:10px 0 6px;color:#0f172a}
    .pt{border:1px solid #94a3b8;padding:6px 10px;display:grid;grid-template-columns:1fr 1fr;gap:3px 18px;margin-bottom:8px}
    .kv{display:flex;gap:6px} .kv span{color:#475569;min-width:84px} .kv b{font-weight:700}
    .test{margin-top:10px;break-inside:avoid} h2{font-size:13px;margin:0 0 4px;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #cbd5e1;padding-bottom:3px}
    .crit{color:#b91c1c;font-size:10px;border:1px solid #b91c1c;border-radius:3px;padding:0 4px;margin-left:6px}
    table.res{width:100%;border-collapse:collapse} .res th{text-align:left;font-size:10.5px;color:#334155;border-bottom:1px solid #94a3b8;padding:4px 6px}
    .res td{padding:4px 6px;border-bottom:1px dotted #e2e8f0;vertical-align:top} .res td:first-child{width:38%}
    .val{font-weight:600} tr.ab .val{font-weight:800} .fl{font-size:10px;font-weight:800;color:#b91c1c}
    .note{margin-top:4px;font-size:11px;color:#334155}
    .end{text-align:center;color:#475569;font-size:11px;margin:16px 0 26px}
    .sg{display:flex;justify-content:space-between;gap:20px;font-weight:700;break-inside:avoid} .sg>div{min-width:180px} .sg .r{text-align:right}
    .sg img{height:42px;max-width:160px;object-fit:contain;display:block;margin-left:auto} .line{border-top:1px solid #0f172a;margin:34px 0 3px;width:180px}
    .sg .r .line{margin-left:auto}
    .foot{margin-top:10px;font-size:10.5px;color:#334155;border-top:1px solid #e2e8f0;padding-top:5px}
    .vy{margin-top:6px;font-size:9px;color:#94a3b8;text-align:center}
  </style></head><body>
    <table class="wrap"><thead><tr><td>${letterhead}${patient}</td></tr></thead>
    <tbody><tr><td>${tests}${signs}</td></tr></tbody></table>
    <script>window.onload=()=>{setTimeout(()=>window.print(),300)}</script></body></html>`;
}

/** Open the report in a new window and print it. False if the browser blocked the window. */
export function printLabReport(r: LabReport, format: 'vyasa' | 'pad'): boolean {
  const w = window.open('', '_blank', 'width=850,height=1000');
  if (!w) return false;
  w.document.write(labReportHtml(r, format)); w.document.close();
  return true;
}

/**
 * Print a report fetched from the server. The window opens straight away (so the
 * browser does not block it as a pop-up) and fills in when the report arrives.
 */
export async function printReportFrom(load: () => Promise<LabReport>, format: 'vyasa' | 'pad'): Promise<string | null> {
  const w = window.open('', '_blank', 'width=850,height=1000');
  if (!w) return 'Your browser blocked the print window. Allow pop-ups for Vyasa and try again.';
  w.document.write('<p style="font-family:Arial;padding:24px;color:#475569">Preparing the report…</p>');
  try {
    const r = await load();
    w.document.open(); w.document.write(labReportHtml(r, format)); w.document.close();
    return null;
  } catch (e) {
    w.close();
    return e instanceof Error ? e.message : 'Could not open the report';
  }
}

/** A sample report, to check the letterhead or line up the lab's own pad before real reports. */
export function sampleReport(header: BenchSettings): LabReport {
  const now = new Date().toISOString();
  return {
    header, reportNo: 'R0000-0000',
    patient: { name: 'Sample Patient', age: 40, gender: 'F', mrn: 'MRN-000', ward: '', bed: '' },
    tests: [{
      id: 'sample', testName: 'Complete Blood Count (CBC)', notes: 'This is a sample to check the layout.', orderedBy: 'Dr. Sample',
      orderedAt: now, sampleId: 'S0000-0000', collectedAt: now, releasedAt: now, releasedBy: '', amendedAt: '', critical: false,
      values: (templateFor('CBC') ?? []).map((v, i) => ({ name: v.name, unit: v.unit ?? '', ref: v.ref ?? '', value: ['13.2', '7800', '62', '30', '3', '2.6', '4.6', '40', '88', '12'][i] ?? '' })),
    }],
  };
}

// One request per page for the lab's settings and formats, shared by every order card.
let benchOnce: Promise<Bench> | null = null;
export function loadBenchOnce(): Promise<Bench> {
  benchOnce ??= benchApi.load(1).then(r => r.bench).catch(e => { benchOnce = null; throw e; });
  return benchOnce;
}
/** After the lab saves a format, later cards start from the new one. */
export function forgetBenchCache() { benchOnce = null; }
