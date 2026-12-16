import { api } from '@/lib/api';

// Ward supplies: gloves, strips, cannulas… asked by nurses, issued (and priced) by the
// hospital pharmacy, then billed to the patient automatically.

export interface SupplyItem { name: string; qty: number; unit?: string; rate?: number; gst?: number; extra?: boolean }
export interface WardSupply {
  id: number; patientId: string; status: 'requested' | 'issued' | 'cancelled';
  items: SupplyItem[]; issuedItems: SupplyItem[] | null; note: string; pharmacyNote: string;
  requestedBy: string; requestedAt: string; issuedBy: string; issuedAt: string | null;
  patient?: { name: string; mrn: string; ward: string; bed: string };
}

/** What nurses ask for most — one tap each. */
export const COMMON_SUPPLIES = [
  'Gloves (pair)', 'Glucometer strips', 'IV cannula', 'IV set', 'Syringe 5 ml', 'Syringe 10 ml', 'Needle',
  'NS 500 ml', 'RL 500 ml', 'DNS 500 ml', 'Urine bag', 'Foley catheter', 'Ryle’s tube', 'Gauze pack', 'Cotton roll',
  'Micropore tape', 'Face mask', 'Spirit swab', 'Bandage', 'Oxygen mask', 'Nebulisation mask',
];

// The hospital's own pharmacy shop, signed in on its own login, reaches this under /portal.
const base = () => (typeof window !== 'undefined' && window.location.pathname.startsWith('/partner') ? '/portal/ward-supplies' : '/ward-supplies');

export const suppliesApi = {
  forPatient: (patientId: string) => api.get<WardSupply[]>(`${base()}/patient/${encodeURIComponent(patientId)}`),
  queue: () => api.get<WardSupply[]>(base()),
  ask: (patientId: string, items: SupplyItem[], note: string) => api.post<WardSupply>(base(), { patientId, items, note }),
  issueNow: (patientId: string, items: SupplyItem[], note: string) => api.post<WardSupply>(base(), { patientId, items, note, issueNow: true }),
  issue: (id: number, items: SupplyItem[], note: string) => api.post<WardSupply>(`${base()}/${id}/issue`, { items, note }),
  cancel: (id: number, note = '') => api.post<WardSupply>(`${base()}/${id}/cancel`, { note }),
};
