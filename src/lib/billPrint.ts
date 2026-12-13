// The printed bill: hospital header with GSTIN, patient & admission details,
// insurance, charges day by day (with daily totals) and a summary by type,
// GST, what the insurer and the patient pay, payments and signatures.
import { CATEGORIES, CATEGORY_LABEL, billTotals, lineTotal, paidTill, rupees, type Bill, type ChargeCategory } from '@/lib/billing';

export interface BillPrintHeader {
  name: string; branch?: string; address: string; phone?: string; email?: string; gstin?: string; logo?: string;
}
export interface BillPrintPatient { age?: string | number; gender?: string; phone?: string; admitDate?: string; dischargeDate?: string; ward?: string; bed?: string; doctor?: string }

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const day = (d?: string) => {
  if (!d) return '';
  const t = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** The calendar day after yyyy-mm-dd (local, so no time-zone shift). */
function nextDay(d: string): string {
  const t = new Date(`${d}T00:00:00`); t.setDate(t.getDate() + 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

export interface BillPrintOptions { /** Interim bill: only charges after this day; earlier ones are brought forward. */ since?: string }

export function billHtml(b: Bill, h: BillPrintHeader, p: BillPrintPatient = {}, opt: BillPrintOptions = {}): string {
  const all = b.items;
  const since = opt.since;
  // An interim bill lists only the new days; what came before is one line, brought forward.
  b = since ? { ...b, items: all.filter(i => !i.date || i.date.slice(0, 10) > since) } : b;
  const before = since ? Math.round(all.filter(i => i.date && i.date.slice(0, 10) <= since).reduce((s, i) => s + lineTotal(i), 0) * 100) / 100 : 0;
  const T = '#0f766e';
  const t = billTotals(b.items, b.discount);
  const ipd = !!p.admitDate;
  // Insurance set row by row: show what the insurer and the patient pay for each line.
  const insRows = b.items.some(i => (i.ins ?? 0) > 0);
  const cols = insRows ? 8 : 6;
  // Day by day: items with a date grouped under it, undated last.
  const dates = [...new Set(b.items.map(i => i.date?.slice(0, 10) ?? ''))].sort((a, c) => (a === '' ? 1 : c === '' ? -1 : a.localeCompare(c)));
  let n = 0;
  const rows = dates.map(d => {
    const its = b.items.filter(i => (i.date?.slice(0, 10) ?? '') === d)
      .sort((a, c) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(c.category));
    const sum = its.reduce((s, i) => s + i.qty * i.rate, 0);
    return `<tr class="d"><td colspan="5">${d ? esc(day(d)) : 'Other charges'}</td><td class="r">${rupees(sum)}</td>${insRows ? '<td></td><td></td>' : ''}</tr>` +
      its.map(i => `<tr><td class="c">${++n}</td><td>${esc(i.name)}<div class="k">${esc(CATEGORY_LABEL[i.category as ChargeCategory] ?? '')}</div></td><td class="c">${i.qty}</td><td class="r">${rupees(i.rate)}</td><td class="c">${i.gst ? `${i.gst}%` : '—'}</td><td class="r">${rupees(i.qty * i.rate)}</td>${insRows ? `<td class="r">${rupees(i.ins ?? 0)}</td><td class="r">${rupees(lineTotal(i) - (i.ins ?? 0))}</td>` : ''}</tr>`).join('');
  }).join('');
  const byCat = CATEGORIES.map(c => ({ c, sum: b.items.filter(i => i.category === c).reduce((s, i) => s + i.qty * i.rate, 0) })).filter(x => x.sum > 0);
  const ins = b.insurance;
  const insPaid = b.payments.filter(x => x.mode === 'insurance').reduce((s, x) => s + x.amount, 0);
  const pays = b.payments.map(x => `<tr><td>${esc(new Date(x.at).toLocaleString('en-IN'))}</td><td>${esc(x.mode.toUpperCase())}${x.ref ? ` · ${esc(x.ref)}` : ''}</td><td>${esc(x.by ?? '')}</td><td class="r">${rupees(x.amount)}</td></tr>`).join('');
  const kv = (k: string, v?: string) => (v ? `<div><span>${k}</span> ${esc(v)}</div>` : '');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(b.billNo)} — ${esc(b.patientName)}</title><style>
    @page{size:A4;margin:12mm} body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;font-size:12px} @media screen{body{margin:20px auto;max-width:800px}}
    header{display:flex;gap:12px;align-items:center;border-bottom:2px solid ${T};padding-bottom:8px}
    header img{width:52px;height:52px;object-fit:contain} h1{margin:0;color:${T};font-size:20px} .m{color:#334155;font-size:11px;line-height:1.5}
    .title{display:flex;justify-content:space-between;align-items:baseline;margin:10px 0 6px} .title b{font-size:15px;letter-spacing:.06em;color:${T}}
    .box{border:1px solid #cbd5e1;padding:8px 10px;display:grid;grid-template-columns:1fr 1fr;gap:3px 16px}
    .box span{color:#475569;display:inline-block;min-width:104px}
    table{width:100%;border-collapse:collapse;margin-top:8px} th,td{border:1px solid #cbd5e1;padding:4px 6px;vertical-align:top}
    th{background:#f0fdfa;color:${T};font-size:11px;text-align:left} .r{text-align:right} .c{text-align:center} .k{font-size:9.5px;color:#64748b}
    tr.d td{background:#f8fafc;font-weight:bold}
    .tot{width:52%;margin-left:auto} .tot td{border:none;padding:3px 6px} .tot .g td{border-top:1.5px solid #0f172a;font-weight:bold;font-size:13.5px}
    h3{font-size:12px;color:${T};margin:12px 0 0;text-transform:uppercase;letter-spacing:.04em}
    .sig{display:flex;justify-content:space-between;margin-top:42px} .sig div{border-top:1px solid #0f172a;width:200px;text-align:center;padding-top:3px;font-size:11px;color:#475569}
    footer{margin-top:10px;font-size:10px;color:#64748b;text-align:center}
  </style></head><body>
    <header>${h.logo ? `<img src="${esc(h.logo)}" alt="">` : ''}<div><h1>${esc(h.name)}</h1><div class="m">${h.branch ? `${esc(h.branch)}<br/>` : ''}${esc(h.address)}<br/>${[h.phone && `Tel: ${esc(h.phone)}`, h.email && `Email: ${esc(h.email)}`, h.gstin && `GSTIN: ${esc(h.gstin)}`].filter(Boolean).join(' &nbsp;|&nbsp; ')}</div></div></header>
    <div class="title"><b>${since ? 'INTERIM BILL' : ipd ? 'IN-PATIENT BILL' : 'BILL'}${b.status === 'paid' ? ' — PAID' : b.status === 'cancelled' ? ' — CANCELLED' : ''}</b><span>Bill no. <b>${esc(b.billNo)}</b> · ${esc(day(b.createdAt))}</span></div>
    <div class="box">
      ${kv('Patient', b.patientName)}${kv('UHID / MRN', b.mrn || '—')}
      ${kv('Age / Sex', [p.age ? `${p.age} Y` : '', p.gender ?? ''].filter(Boolean).join(' / '))}${kv('Phone', p.phone)}
      ${kv('Admitted', day(p.admitDate))}${kv('Discharged', day(p.dischargeDate))}
      ${kv('Ward / Bed', [p.ward, p.bed].filter(Boolean).join(' / '))}${kv('Doctor', p.doctor)}
      ${ins ? `${kv('Insurance', [ins.company, ins.tpa && `TPA: ${ins.tpa}`].filter(Boolean).join(' · '))}${kv('Policy / Claim', [ins.policyNo, ins.claimNo].filter(Boolean).join(' / '))}` : ''}
    </div>
    <table><thead><tr><th class="c" style="width:28px">#</th><th>Particulars</th><th class="c" style="width:40px">Qty</th><th class="r" style="width:74px">Rate</th><th class="c" style="width:40px">GST</th><th class="r" style="width:84px">Amount</th>${insRows ? '<th class="r" style="width:80px">Insurance</th><th class="r" style="width:80px">Patient</th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="${cols}" class="c">No charges</td></tr>`}</tbody></table>
    ${byCat.length > 1 ? `<h3>Summary</h3><table class="tot" style="width:60%;margin-left:0">${byCat.map(x => `<tr><td>${esc(CATEGORY_LABEL[x.c])}</td><td class="r">${rupees(x.sum)}</td></tr>`).join('')}</table>` : ''}
    ${since ? `<table class="tot" style="width:100%;margin-top:10px;border:1px solid #cbd5e1">
      <tr><td>Charges up to ${esc(day(since))} (billed earlier)</td><td class="r">${rupees(before)}</td></tr>
      <tr><td>Charges from ${esc(day(nextDay(since)))} (this bill)</td><td class="r">${rupees(Math.max(0, b.total - before))}</td></tr>
      <tr><td>Paid so far</td><td class="r">${rupees(b.paid)}</td></tr>
      <tr class="g"><td>Balance due now</td><td class="r">${rupees(b.balance)}</td></tr>
    </table>` : ''}
    <table class="tot" ${since ? 'style="display:none"' : ''}>
      <tr><td>Gross amount</td><td class="r">${rupees(t.subtotal)}</td></tr>
      ${t.discount ? `<tr><td>Discount</td><td class="r">− ${rupees(t.discount)}</td></tr>` : ''}
      ${t.tax ? `<tr><td>CGST</td><td class="r">${rupees(t.tax / 2)}</td></tr><tr><td>SGST</td><td class="r">${rupees(t.tax / 2)}</td></tr>` : ''}
      <tr class="g"><td>Net amount</td><td class="r">${rupees(b.total)}</td></tr>
      ${(b.insuranceApproved ?? ins?.approved) ? `<tr><td>Approved by insurer</td><td class="r">${rupees(b.insuranceApproved ?? Math.min(ins?.approved ?? 0, b.total))}</td></tr><tr><td>Received from insurer</td><td class="r">${rupees(insPaid)}</td></tr><tr><td><b>Payable by patient</b></td><td class="r"><b>${rupees(b.patientShare)}</b></td></tr>` : ''}
      <tr><td>Paid${(b.insuranceApproved ?? ins?.approved) ? ' by patient' : ''}</td><td class="r">${rupees((b.insuranceApproved ?? ins?.approved) ? b.patientPaid : b.paid)}</td></tr>
      ${(b.insuranceApproved ?? ins?.approved) && b.patientPaid > b.patientShare + 0.5 ? `<tr><td><b>Refund due to patient</b></td><td class="r"><b>${rupees(b.patientPaid - b.patientShare)}</b></td></tr>` : ''}
      <tr class="g"><td>Balance due${(b.insuranceApproved ?? ins?.approved) ? ' from patient' : ''}</td><td class="r">${rupees((b.insuranceApproved ?? ins?.approved) ? b.patientDue : b.balance)}</td></tr>
    </table>
    ${(() => { const pt = paidTill(all, b.paid); return pt && b.balance > 0 ? `<p class="m" style="margin-top:6px"><b>Paid till ${esc(day(pt.date))}.</b> Charges after that are due.</p>` : ''; })()}
    ${pays ? `<h3>Payments received</h3><table><thead><tr><th>Date</th><th>Mode / ref</th><th>Received by</th><th class="r">Amount</th></tr></thead><tbody>${pays}</tbody></table>` : ''}
    ${b.notes ? `<p class="m" style="margin-top:8px">Note: ${esc(b.notes)}</p>` : ''}
    <div class="sig"><div>Patient / attendant</div><div>Authorised signatory (cashier)</div></div>
    <footer>Computer-generated bill · ${esc(h.name)}${h.gstin ? ` · GSTIN ${esc(h.gstin)}` : ''} · Powered by Vyasa</footer>
    <script>window.onload=()=>{setTimeout(()=>window.print(),300)}</script></body></html>`;
}

export function printBill(b: Bill, h: BillPrintHeader, p: BillPrintPatient = {}, opt: BillPrintOptions = {}): boolean {
  const w = window.open('', '_blank', 'width=850,height=1000');
  if (!w) return false;
  w.document.write(billHtml(b, h, p, opt)); w.document.close();
  return true;
}
