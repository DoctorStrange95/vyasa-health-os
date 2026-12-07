import type { PartnerInfo } from '@/lib/portal';
import type { Indent } from '@/lib/stock';

const dateLabel = (d: string | null) => new Date(d ?? Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** The indent as a WhatsApp message the supplier can read at a glance. */
export function indentText(indent: Indent, shop: PartnerInfo | null): string {
  const lines = indent.lines.map((l, k) => `${k + 1}. ${l.name}${l.unit ? ` (${l.unit})` : ''} — ${l.qtyOrdered}`);
  return [
    `*Indent ${indent.number}*${shop?.name ? ` — ${shop.name}` : ''}`,
    `Date: ${dateLabel(indent.sentAt ?? indent.createdAt)}`,
    '',
    ...lines,
    '',
    indent.note ? `Note: ${indent.note}` : '',
    'Please confirm availability and rates. Thank you.',
    shop?.phone ? `${shop.name} · ${shop.phone}` : '',
  ].filter((x, i, a) => x !== '' || (a[i - 1] ?? '') !== '').join('\n').trim();
}

/** wa.me link to the supplier (Indian numbers get 91 in front), or to "choose a chat". */
export function indentWhatsApp(indent: Indent, shop: PartnerInfo | null): string {
  const digits = (indent.supplier?.phone ?? '').replace(/\D/g, '');
  const to = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits.replace(/^0+/, '') : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(indentText(indent, shop))}`;
}

/** A printable indent (print it, or "Save as PDF" from the print dialog). */
export function printIndent(indent: Indent, shop: PartnerInfo | null) {
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) { window.alert('Allow pop-ups for this site to print the indent.'); return; }
  const rows = indent.lines.map((l, k) =>
    `<tr><td>${k + 1}</td><td>${esc(l.name)}</td><td>${esc(l.unit)}</td><td class="n">${l.qtyOrdered}</td><td class="n">${l.qtyReceived || ''}</td></tr>`).join('');
  const s = indent.supplier;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(indent.number)}</title>
<style>
  body{font-family:Inter,Arial,sans-serif;color:#0f172a;margin:32px;font-size:13px}
  h1{font-size:20px;margin:0} .muted{color:#64748b} .row{display:flex;justify-content:space-between;gap:24px;margin:18px 0}
  table{width:100%;border-collapse:collapse;margin-top:8px} th,td{border:1px solid #cbd5e1;padding:7px 8px;text-align:left} th{background:#f1f5f9;font-size:12px}
  td.n,th.n{text-align:right;width:80px} .sign{margin-top:48px;display:flex;justify-content:flex-end} .sign div{border-top:1px solid #94a3b8;padding-top:4px;width:220px;text-align:center}
  @media print{body{margin:16mm}}
</style></head><body>
  <div class="row"><div><h1>${esc(shop?.name ?? 'Pharmacy')}</h1>
    <div class="muted">${esc([shop?.address, shop?.city, shop?.state, shop?.pincode].filter(Boolean).join(', '))}</div>
    <div class="muted">${esc([shop?.phone && `Ph ${shop.phone}`, shop?.licenceNo && `DL ${shop.licenceNo}`, shop?.gstin && `GSTIN ${shop.gstin}`].filter(Boolean).join(' · '))}</div></div>
    <div style="text-align:right"><h1>INDENT</h1><div><b>${esc(indent.number)}</b></div><div class="muted">${esc(dateLabel(indent.sentAt ?? indent.createdAt))}</div></div></div>
  <div><b>To:</b> ${esc(s?.name ?? '—')}<div class="muted">${esc([s?.address, s?.phone, s?.gstin && `GSTIN ${s.gstin}`].filter(Boolean).join(' · '))}</div></div>
  <table><thead><tr><th style="width:40px">#</th><th>Medicine</th><th>Pack</th><th class="n">Qty</th><th class="n">Recd.</th></tr></thead><tbody>${rows}</tbody></table>
  ${indent.note ? `<p><b>Note:</b> ${esc(indent.note)}</p>` : ''}
  <div class="sign"><div>Authorised signatory</div></div>
  <script>window.onload=()=>{window.print()}</script>
</body></html>`);
  w.document.close();
}
