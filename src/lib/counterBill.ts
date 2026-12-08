import { api } from '@/lib/api';
import type { PartnerInfo } from '@/lib/portal';

// Pharmacy counter billing (walk-in sales, GST invoices). Not the clinic's
// patient billing (lib/billing.ts).

export type PayMode = 'cash' | 'upi' | 'card' | 'credit';
export const PAY_MODES: [PayMode, string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['credit', 'Credit']];
export const GST_RATES = [0, 5, 12, 18, 28];

export interface BillSettings { scheme: 'regular' | 'composition'; defaultGst: number; prefix: string; paper: '80' | '58' | 'a5'; footer: string; autoPrint: boolean }
export interface BillLine {
  itemId: string | null; batchId: string | null; name: string; hsn: string; batchNo: string; expiry: string;
  qty: number; rate: number; discountPct: number; gstPct: number; amount: number; taxable: number; tax: number;
}
export interface Bill {
  id: string; number: string; scheme: 'regular' | 'composition'; createdAt: string;
  customerName: string; customerPhone: string; doctorName: string; lines: BillLine[];
  gross: number; discount: number; taxable: number; cgst: number; sgst: number; roundOff: number; total: number;
  paymentMode: PayMode; received: number | null; voidedAt: string | null; voidReason: string;
}
/** What the counter sends: a stock item (the server picks batches, earliest expiry first) or a medicine by name. */
export interface DraftLine { key: string; itemId: string | null; name: string; qty: number; rate: number | null; discountPct: number; gstPct: number | null; hsn: string }

export const counterApi = {
  settings: () => api.get<BillSettings>('/portal/partner/bill/settings'),
  saveSettings: (s: BillSettings) => api.put<BillSettings>('/portal/partner/bill/settings', s),
  create: (b: { lines: Omit<DraftLine, 'key'>[]; customerName: string; customerPhone: string; doctorName: string; paymentMode: PayMode; received: number | null }) =>
    api.post<Bill>('/portal/partner/bills', b),
  list: (q: { date?: string; q?: string }) => {
    const p = new URLSearchParams();
    if (q.date) p.set('date', q.date);
    if (q.q) p.set('q', q.q);
    return api.get<Bill[]>(`/portal/partner/bills?${p.toString()}`);
  },
  void: (id: string, reason: string) => api.post<Bill>(`/portal/partner/bills/${encodeURIComponent(id)}/void`, { reason }),
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The same sums the server makes (MRP includes GST), for the live preview at the counter. */
export function previewTotals(lines: { qty: number; rate: number; discountPct: number; gstPct: number }[], composition: boolean) {
  let gross = 0, net = 0, taxable = 0;
  for (const l of lines) {
    const amount = r2(l.qty * l.rate * (1 - l.discountPct / 100));
    gross += l.qty * l.rate; net += amount;
    taxable += composition ? amount : r2(amount / (1 + l.gstPct / 100));
  }
  gross = r2(gross); net = r2(net); taxable = r2(taxable);
  const tax = r2(net - taxable), cgst = r2(tax / 2), sgst = r2(tax - cgst);
  const total = Math.round(net);
  return { gross, discount: r2(gross - net), taxable, cgst, sgst, roundOff: r2(total - net), total };
}

/** GST summary by rate (what a tax invoice must show). */
export function gstSummary(lines: BillLine[]) {
  const by = new Map<number, { taxable: number; tax: number }>();
  for (const l of lines) {
    const g = by.get(l.gstPct) ?? { taxable: 0, tax: 0 };
    g.taxable = r2(g.taxable + l.taxable); g.tax = r2(g.tax + l.tax);
    by.set(l.gstPct, g);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ rate, taxable: v.taxable, cgst: r2(v.tax / 2), sgst: r2(v.tax - r2(v.tax / 2)) }));
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function below1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const t = r < 20 ? ONES[r] : `${TENS[Math.floor(r / 10)]}${r % 10 ? ` ${ONES[r % 10]}` : ''}`;
  return [h ? `${ONES[h]} Hundred` : '', t].filter(Boolean).join(' ');
}
/** 1234 → "Rupees One Thousand Two Hundred Thirty Four Only" (Indian grouping: lakh, crore). */
export function rupeesInWords(n: number): string {
  n = Math.round(n);
  if (n === 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  const cr = Math.floor(n / 1e7); n %= 1e7;
  const lk = Math.floor(n / 1e5); n %= 1e5;
  const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push(`${below1000(cr)} Crore`);
  if (lk) parts.push(`${below1000(lk)} Lakh`);
  if (th) parts.push(`${below1000(th)} Thousand`);
  if (n) parts.push(below1000(n));
  return `Rupees ${parts.join(' ')} Only`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const exp = (e: string) => (e ? `${e.slice(5, 7)}/${e.slice(2, 4)}` : '');
const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const MODE_LABEL: Record<PayMode, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', credit: 'Credit (to be paid)' };

/** The invoice as a printable page — 80 mm / 58 mm thermal roll, or A5 paper. */
export function billHtml(bill: Bill, shop: PartnerInfo | null, s: BillSettings): string {
  const tax = bill.scheme === 'regular';
  const title = bill.voidedAt ? 'CANCELLED' : tax ? 'TAX INVOICE' : 'BILL OF SUPPLY';
  const addr = [shop?.address, shop?.city, shop?.state && `${shop.state}${shop.pincode ? ` ${shop.pincode}` : ''}`].filter(Boolean).join(', ');
  const ids = [shop?.phone && `Ph ${shop.phone}`, shop?.gstin && `GSTIN ${shop.gstin}`, shop?.licenceNo && `DL ${shop.licenceNo}`].filter(Boolean);
  const sum = gstSummary(bill.lines);
  const change = bill.paymentMode === 'cash' && bill.received != null && bill.received > bill.total ? bill.received - bill.total : 0;
  const head = `
    <div class="c"><b class="big">${esc(shop?.name ?? 'Pharmacy')}</b></div>
    ${addr ? `<div class="c sm">${esc(addr)}</div>` : ''}
    ${ids.length ? `<div class="c sm">${esc(ids.join(' · '))}</div>` : ''}
    <div class="c title">${title}</div>
    <div class="row sm"><span>Bill <b>${esc(bill.number)}</b></span><span>${esc(when(bill.createdAt))}</span></div>
    ${bill.customerName || bill.customerPhone ? `<div class="sm">To: ${esc([bill.customerName, bill.customerPhone].filter(Boolean).join(' · '))}</div>` : ''}
    ${bill.doctorName ? `<div class="sm">Prescribed by: ${esc(bill.doctorName)}</div>` : ''}`;
  const totals = `
    <div class="row"><span>Gross</span><span>${money(bill.gross)}</span></div>
    ${bill.discount ? `<div class="row"><span>Discount</span><span>−${money(bill.discount)}</span></div>` : ''}
    ${tax ? `<div class="row"><span>Taxable value</span><span>${money(bill.taxable)}</span></div>
             <div class="row"><span>CGST</span><span>${money(bill.cgst)}</span></div>
             <div class="row"><span>SGST</span><span>${money(bill.sgst)}</span></div>` : ''}
    ${bill.roundOff ? `<div class="row"><span>Round off</span><span>${bill.roundOff > 0 ? '+' : '−'}${money(Math.abs(bill.roundOff))}</span></div>` : ''}
    <div class="row total"><span>TOTAL ₹</span><span>${money(bill.total)}</span></div>
    <div class="sm">${esc(rupeesInWords(bill.total))}</div>
    <div class="sm">Paid by ${MODE_LABEL[bill.paymentMode]}</div>
    ${change ? `<div class="row sm"><span>Received ${money(bill.received!)}</span><span>Change ${money(change)}</span></div>` : ''}
    ${tax && sum.length ? `<table class="gst"><tr><th>GST%</th><th>Taxable</th><th>CGST</th><th>SGST</th></tr>${sum.map(g => `<tr><td>${g.rate}%</td><td>${money(g.taxable)}</td><td>${money(g.cgst)}</td><td>${money(g.sgst)}</td></tr>`).join('')}</table>` : ''}
    ${!tax ? '<div class="sm">Composition taxable person, not eligible to collect tax on supplies.</div>' : ''}
    ${bill.voidedAt ? `<div class="c title">CANCELLED — ${esc(bill.voidReason)}</div>` : ''}
    ${s.footer ? `<div class="c sm foot">${esc(s.footer)}</div>` : ''}
    <div class="c xs">Billed on Vyasa</div>`;

  if (s.paper === 'a5') {
    const rows = bill.lines.map((l, k) => `<tr><td>${k + 1}</td><td>${esc(l.name)}</td><td>${esc(l.hsn)}</td><td>${esc(l.batchNo)}</td><td>${exp(l.expiry)}</td>
      <td class="n">${l.qty}</td><td class="n">${money(l.rate)}</td><td class="n">${l.discountPct ? `${l.discountPct}%` : ''}</td>${tax ? `<td class="n">${l.gstPct}%</td>` : ''}<td class="n">${money(l.amount)}</td></tr>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(bill.number)}</title><style>
      @page{size:A5;margin:9mm} body{font-family:Inter,Arial,sans-serif;font-size:11px;color:#000;margin:0}
      .c{text-align:center}.big{font-size:17px}.sm{font-size:10.5px}.xs{font-size:9px;color:#555;margin-top:6px}
      .title{font-weight:700;letter-spacing:.06em;margin:6px 0 4px;border-top:1px solid #000;border-bottom:1px solid #000;padding:3px 0}
      .row{display:flex;justify-content:space-between;gap:8px} .total{font-size:14px;font-weight:800;border-top:1px solid #000;margin-top:3px;padding-top:3px}
      table{width:100%;border-collapse:collapse;margin:6px 0} th,td{border:1px solid #999;padding:3px 4px;text-align:left;font-size:10px} th{background:#eee}
      td.n,th.n{text-align:right} .gst{width:70%;margin-left:auto} .foot{margin-top:8px}
      .tot{width:55%;margin-left:auto}
    </style></head><body>${head}
      <table><tr><th>#</th><th>Medicine</th><th>HSN</th><th>Batch</th><th>Exp</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Disc</th>${tax ? '<th class="n">GST</th>' : ''}<th class="n">Amount</th></tr>${rows}</table>
      <div class="tot">${totals}</div>
    </body></html>`;
  }

  const w = s.paper === '58' ? 48 : 72; // printable width of a 58 / 80 mm roll
  const rows = bill.lines.map(l => `
    <div class="item"><b>${esc(l.name)}</b>
      <div class="xs2">${[l.hsn && `HSN ${esc(l.hsn)}`, l.batchNo && `B ${esc(l.batchNo)}`, l.expiry && `Exp ${exp(l.expiry)}`, tax && `GST ${l.gstPct}%`].filter(Boolean).join(' · ')}</div>
      <div class="row"><span>${l.qty} × ${money(l.rate)}${l.discountPct ? ` −${l.discountPct}%` : ''}</span><span>${money(l.amount)}</span></div></div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(bill.number)}</title><style>
    @page{size:${s.paper === '58' ? 58 : 80}mm auto;margin:0}
    body{font-family:'Courier New',ui-monospace,monospace;font-size:${s.paper === '58' ? 10.5 : 12}px;color:#000;width:${w}mm;margin:0 auto;padding:2mm 0 6mm}
    .c{text-align:center}.big{font-size:1.35em}.sm{font-size:.92em}.xs{font-size:.8em;margin-top:6px}.xs2{font-size:.82em}
    .title{font-weight:700;margin:5px 0 3px;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:2px 0}
    .row{display:flex;justify-content:space-between;gap:6px}
    .item{padding:3px 0;border-bottom:1px dotted #999}
    .total{font-size:1.25em;font-weight:800;border-top:1px dashed #000;margin-top:3px;padding-top:3px}
    table{width:100%;border-collapse:collapse;margin-top:5px;font-size:.85em} th,td{text-align:right;padding:1px 0} th:first-child,td:first-child{text-align:left}
    .foot{margin-top:7px}
  </style></head><body>${head}<div style="border-top:1px dashed #000;margin-top:3px"></div>${rows}${totals}</body></html>`;
}

/** Print through the device's print dialog (any printer connected to this computer or phone). */
export function printBill(bill: Bill, shop: PartnerInfo | null, s: BillSettings) {
  const frame = document.createElement('iframe');
  // Off-screen but laid out (a hidden or zero-size frame can print blank in some browsers).
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;height:800px;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) { frame.remove(); return; }
  doc.open(); doc.write(billHtml(bill, shop, s)); doc.close();
  const go = () => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } finally { setTimeout(() => frame.remove(), 60_000); }
  };
  // Let fonts and layout settle before the dialog opens.
  if (doc.readyState === 'complete') setTimeout(go, 150); else frame.onload = () => setTimeout(go, 150);
}
