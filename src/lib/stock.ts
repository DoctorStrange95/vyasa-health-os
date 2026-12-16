import { api } from '@/lib/api';

// A pharmacy's stock (see /portal/partner/stock on the server).
export interface StockBatch {
  id: string; batchNo: string; expiry: string | null; qty: number;
  purchasePrice: number | null; mrp: number | null; supplier: string; receivedAt: string;
}
export interface StockItem {
  id: string; name: string; brand: string; salt: string; form: string; strength: string; unit: string;
  barcode: string; hsn: string; gstPct: number | null; mrp: number | null; rack: string; reorderLevel: number;
  stock: number; nearestExpiry: string | null; batches: StockBatch[];
}
export type ItemDraft = Pick<StockItem, 'name' | 'brand' | 'salt' | 'form' | 'strength' | 'unit' | 'barcode' | 'hsn' | 'rack'> & {
  gstPct: number | null; mrp: number | null; reorderLevel: number;
};
export interface StockMove { id: number; change: number; reason: string; ref: string; note: string; batchNo: string; at: string }
export interface PickedLine { itemId: string; name: string; qty: number; batches: { batchNo: string; qty: number }[] }

export const FORMS = ['Tab', 'Cap', 'Syrup', 'Susp', 'Inj', 'Drops', 'Cream', 'Ointment', 'Gel', 'Inhaler', 'Sachet', 'Powder', 'Device', 'Vati', 'Churna', 'Kashaya', 'Arishta', 'Taila', 'Ghrita', 'Avaleha', 'Bhasma', 'Other'];
export const emptyItem = (): ItemDraft => ({ name: '', brand: '', salt: '', form: 'Tab', strength: '', unit: 'strip of 10', barcode: '', hsn: '', rack: '', gstPct: 12, mrp: null, reorderLevel: 0 });

export const stockApi = {
  list: () => api.get<StockItem[]>('/portal/partner/stock'),
  byBarcode: (code: string) => api.get<StockItem>(`/portal/partner/items/barcode/${encodeURIComponent(code)}`),
  create: (d: ItemDraft) => api.post<StockItem>('/portal/partner/items', d),
  update: (id: string, d: ItemDraft) => api.patch<StockItem>(`/portal/partner/items/${encodeURIComponent(id)}`, d),
  archive: (id: string) => api.del<{ ok: true }>(`/portal/partner/items/${encodeURIComponent(id)}`),
  receive: (b: { itemId: string; batchNo: string; expiry: string; qty: number; purchasePrice: number | null; mrp: number | null; supplier: string }) =>
    api.post<{ ok: true; batchId: string }>('/portal/partner/stock/receive', b),
  adjust: (b: { batchId: string; change: number; reason: string; note: string }) => api.post<{ ok: true; qty: number }>('/portal/partner/stock/adjust', b),
  moves: (id: string) => api.get<StockMove[]>(`/portal/partner/items/${encodeURIComponent(id)}/moves`),
  pick: (orderId: string, lines: { itemId: string; qty: number }[]) =>
    api.post<{ ok: true; picked: PickedLine[] }>(`/portal/partner/orders/${encodeURIComponent(orderId)}/pick`, { lines }),
};

/** Days until a batch expires (negative = already expired). */
export const daysLeft = (expiry: string | null) => (expiry ? Math.floor((new Date(`${expiry}T23:59:59`).getTime() - Date.now()) / 86_400_000) : null);
export const expiryLabel = (expiry: string | null) => (expiry ? new Date(`${expiry}T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—');
/** Text colour for an expiry: red within 30 days or expired, amber within 90. */
export function expiryTone(expiry: string | null) {
  const d = daysLeft(expiry);
  return d == null ? 'text-slate-500' : d < 0 ? 'text-red-700 font-bold' : d <= 30 ? 'text-red-600 font-semibold' : d <= 90 ? 'text-amber-700 font-semibold' : 'text-slate-700';
}
export const isLow = (i: StockItem) => i.stock > 0 && i.reorderLevel > 0 && i.stock <= i.reorderLevel;
export const expiringSoon = (i: StockItem, days = 90) => { const d = daysLeft(i.nearestExpiry); return d != null && d <= days; };
export const itemTitle = (i: Pick<StockItem, 'name' | 'strength' | 'form'>) => [i.form, i.name, i.strength].filter(Boolean).join(' ');

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
/** Stock items that look like a prescribed medicine ("Metformin 500" ↔ "Glycomet (Metformin) 500 mg"). */
export function matchStock(drug: string, items: StockItem[]): StockItem[] {
  const d = norm(drug);
  if (d.length < 3) return [];
  return items.filter(i => [i.name, i.brand, i.salt].some(x => { const n = norm(x || ''); return n.length >= 3 && (n.includes(d) || d.includes(n)); }))
    .sort((a, b) => b.stock - a.stock).slice(0, 4);
}

// ─── Purchasing: suppliers and indents ───────────────────────────────────────
export interface Supplier { id: string; name: string; phone: string; email: string; gstin: string; address: string; note: string }
export type SupplierDraft = Omit<Supplier, 'id'>;
export type IndentStatus = 'draft' | 'sent' | 'partial' | 'received' | 'cancelled';
export interface IndentLine { id: string; itemId: string; name: string; unit: string; qtyOrdered: number; qtyReceived: number }
export interface Indent {
  id: string; number: string; status: IndentStatus; note: string; createdAt: string; sentAt: string | null; receivedAt: string | null;
  supplier: Supplier | null; lines: IndentLine[];
}
export const INDENT_STATUS: Record<IndentStatus, [string, string]> = {
  draft: ['Draft', 'bg-slate-100 text-slate-700'],
  sent: ['Sent — awaiting goods', 'bg-sky-100 text-sky-800'],
  partial: ['Partly received', 'bg-amber-100 text-amber-800'],
  received: ['Received', 'bg-emerald-50 text-emerald-700'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500'],
};

export const supplierApi = {
  list: () => api.get<Supplier[]>('/portal/partner/suppliers'),
  create: (d: SupplierDraft) => api.post<Supplier>('/portal/partner/suppliers', d),
  update: (id: string, d: SupplierDraft) => api.patch<Supplier>(`/portal/partner/suppliers/${encodeURIComponent(id)}`, d),
  remove: (id: string) => api.del<{ ok: true }>(`/portal/partner/suppliers/${encodeURIComponent(id)}`),
};
export const indentApi = {
  list: () => api.get<Indent[]>('/portal/partner/indents'),
  create: (b: { supplierId: string; note: string; lines: { itemId: string; qty: number }[] }) => api.post<Indent>('/portal/partner/indents', b),
  update: (id: string, b: { supplierId: string; note: string; lines: { itemId: string; qty: number }[] }) =>
    api.patch<Indent>(`/portal/partner/indents/${encodeURIComponent(id)}`, b),
  send: (id: string) => api.post<Indent>(`/portal/partner/indents/${encodeURIComponent(id)}/send`, {}),
  cancel: (id: string) => api.post<Indent>(`/portal/partner/indents/${encodeURIComponent(id)}/cancel`, {}),
  receive: (id: string, lines: { lineId: string; batchNo: string; expiry: string; qty: number; purchasePrice: number | null; mrp: number | null }[]) =>
    api.post<Indent>(`/portal/partner/indents/${encodeURIComponent(id)}/receive`, { lines }),
};

/** How many to order of a low / out-of-stock medicine: back up to twice its re-order level. */
export const suggestQty = (i: StockItem) => (i.reorderLevel > 0 ? Math.max(i.reorderLevel * 2 - i.stock, i.reorderLevel) : 10);
