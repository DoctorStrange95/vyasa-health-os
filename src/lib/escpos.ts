import { gstSummary, rupeesInWords, type Bill } from '@/lib/counterBill';
import type { PartnerInfo } from '@/lib/portal';

// A bill as ESC/POS bytes — the command language of receipt printers
// (Xprinter, Rugtek, Epson TM, most "58 mm / 80 mm thermal" printers).
// Plain ASCII only: receipt printers don't have ₹, × or · in their fonts.

const ESC = 0x1b, GS = 0x1d;
const enc = new TextEncoder();
const ascii = (s: string) => s
  .replace(/₹/g, 'Rs.').replace(/[×✕]/g, 'x').replace(/[−–—]/g, '-').replace(/[·•]/g, '|').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  .normalize('NFKD').replace(/[^\x20-\x7e]/g, '');
const m2 = (n: number) => n.toFixed(2);

function wrap(text: string, w: number): string[] {
  const out: string[] = [];
  for (const para of ascii(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!line) line = word;
      else if ((line + ' ' + word).length <= w) line += ' ' + word;
      else { out.push(line); line = word; }
      while (line.length > w) { out.push(line.slice(0, w)); line = line.slice(w); }
    }
    out.push(line);
  }
  return out;
}
const row = (left: string, right: string, w: number) => {
  const l = ascii(left), r = ascii(right);
  const room = Math.max(1, w - r.length - 1);
  return (l.length > room ? l.slice(0, room) : l).padEnd(w - r.length) + r;
};

/** The receipt. width: characters per line — 32 on a 58 mm roll, 48 on 80 mm. */
export function billEscPos(bill: Bill, shop: PartnerInfo | null, footer: string, width: 32 | 48): Uint8Array {
  const parts: number[] = [];
  const raw = (...b: number[]) => parts.push(...b);
  const text = (s: string) => parts.push(...enc.encode(ascii(s) + '\n'));
  const center = (on: boolean) => raw(ESC, 0x61, on ? 1 : 0);
  const bold = (on: boolean) => raw(ESC, 0x45, on ? 1 : 0);
  const big = (on: boolean) => raw(GS, 0x21, on ? 0x11 : 0x00); // double width + height
  const small = (on: boolean) => raw(ESC, 0x4d, on ? 1 : 0);   // font B
  const rule = () => text('-'.repeat(width));
  const tax = bill.scheme === 'regular';

  raw(ESC, 0x40); // reset
  center(true); bold(true);
  for (const l of wrap(shop?.name ?? 'Pharmacy', width)) text(l);
  bold(false);
  const addr = [shop?.address, shop?.city, shop?.state && `${shop.state}${shop.pincode ? ` ${shop.pincode}` : ''}`].filter(Boolean).join(', ');
  if (addr) wrap(addr, width).forEach(text);
  const ids = [shop?.phone && `Ph ${shop.phone}`, shop?.gstin && `GSTIN ${shop.gstin}`, shop?.licenceNo && `DL ${shop.licenceNo}`].filter(Boolean).join(' | ');
  if (ids) wrap(ids, width).forEach(text);
  rule(); bold(true);
  text(bill.voidedAt ? 'CANCELLED' : tax ? 'TAX INVOICE' : 'BILL OF SUPPLY');
  bold(false); center(false); rule();
  text(row(`Bill ${bill.number}`, '', width));
  text(new Date(bill.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }));
  if (bill.customerName || bill.customerPhone) wrap(`To: ${[bill.customerName, bill.customerPhone].filter(Boolean).join(', ')}`, width).forEach(text);
  if (bill.doctorName) wrap(`Dr: ${bill.doctorName}`, width).forEach(text);
  rule();

  for (const l of bill.lines) {
    bold(true); wrap(l.name, width).forEach(text); bold(false);
    const meta = [l.hsn && `HSN ${l.hsn}`, l.batchNo && `B ${l.batchNo}`, l.expiry && `Exp ${l.expiry.slice(5, 7)}/${l.expiry.slice(2, 4)}`, tax && `GST ${l.gstPct}%`].filter(Boolean).join(' ');
    if (meta) { small(true); wrap(meta, width === 32 ? 42 : 64).forEach(text); small(false); }
    text(row(`${l.qty} x ${m2(l.rate)}${l.discountPct ? ` -${l.discountPct}%` : ''}`, m2(l.amount), width));
  }
  rule();
  text(row('Gross', m2(bill.gross), width));
  if (bill.discount) text(row('Discount', `-${m2(bill.discount)}`, width));
  if (tax) {
    text(row('Taxable value', m2(bill.taxable), width));
    text(row('CGST', m2(bill.cgst), width));
    text(row('SGST', m2(bill.sgst), width));
  }
  if (bill.roundOff) text(row('Round off', `${bill.roundOff > 0 ? '+' : '-'}${m2(Math.abs(bill.roundOff))}`, width));
  rule();
  bold(true); big(true); text(row('TOTAL', `Rs.${m2(bill.total)}`, width / 2)); big(false); bold(false);
  wrap(rupeesInWords(bill.total), width).forEach(text);
  text(`Paid by ${({ cash: 'Cash', upi: 'UPI', card: 'Card', credit: 'Credit (to be paid)' } as const)[bill.paymentMode]}`);
  if (bill.paymentMode === 'cash' && bill.received != null && bill.received > bill.total) {
    text(row(`Received ${m2(bill.received)}`, `Change ${m2(bill.received - bill.total)}`, width));
  }
  if (tax) {
    const sum = gstSummary(bill.lines);
    if (sum.length) {
      small(true);
      const sw = width === 32 ? 42 : 64, c = Math.floor((sw - 5) / 3);
      text('GST%' + 'Taxable'.padStart(c + 1) + 'CGST'.padStart(c) + 'SGST'.padStart(c));
      for (const g of sum) text(`${g.rate}%`.padEnd(5) + m2(g.taxable).padStart(c) + m2(g.cgst).padStart(c) + m2(g.sgst).padStart(c));
      small(false);
    }
  } else {
    wrap('Composition taxable person, not eligible to collect tax on supplies.', width).forEach(text);
  }
  if (bill.voidedAt) { bold(true); wrap(`CANCELLED - ${bill.voidReason}`, width).forEach(text); bold(false); }
  center(true);
  if (footer) { text(''); wrap(footer, width).forEach(text); }
  small(true); text('Billed on Vyasa'); small(false);
  center(false);
  raw(ESC, 0x64, 4);          // feed 4 lines
  raw(GS, 0x56, 0x42, 0x00);  // cut (printers without a cutter ignore it)
  return new Uint8Array(parts);
}
