import { printBill, type Bill, type BillSettings } from '@/lib/counterBill';
import { billEscPos } from '@/lib/escpos';
import { printDirect, savedMethod } from '@/lib/directPrinter';
import type { PartnerInfo } from '@/lib/portal';

/**
 * Print a counter bill the way this device is set up: straight to the receipt
 * printer (Bluetooth / serial), or through the print dialog. If the receipt
 * printer can't be reached, the dialog opens instead — the customer still gets
 * a bill — and the reason is returned to show.
 */
export async function printCounterBill(bill: Bill, shop: PartnerInfo | null, s: BillSettings): Promise<string | null> {
  const { method } = savedMethod();
  if (method === 'dialog') { printBill(bill, shop, s); return null; }
  try {
    await printDirect(method, billEscPos(bill, shop, s.footer, s.paper === '58' ? 32 : 48));
    return null;
  } catch (e) {
    printBill(bill, shop, s);
    return `${e instanceof Error ? e.message : 'The receipt printer did not respond'} — opened the print dialog instead.`;
  }
}
