import { api, setTokens } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import type { BackendAuthResponse } from '@/store/useAuthStore';

// ─── A clinic's own pharmacy and lab ─────────────────────────────────────────
// Opened by the doctor who owns the clinic (or its clinic admin) with a licence
// number and a photo / scan of the licence. Vyasa checks the licence; then
// patients nearby can find it and order. The clinic's pharmacist, lab tech,
// admin and doctor work in it by switching into its workspace.

export type PartnerKind = 'pharmacy' | 'lab';
export interface ClinicForPartners { id: string; name: string; address: string; ready: boolean; canAdd: boolean }
export interface ClinicPartner {
  id: number; kind: PartnerKind; name: string; clinicId: string; licence: string; nabl: string; hours: string;
  homeService: boolean; status: 'pending' | 'approved' | 'rejected' | 'suspended'; rejectionReason: string; waiting: number;
  /** Takes orders from patients (nearby search, uploads, test bookings) — the clinic admin's choice. */
  patientOrders?: boolean; canManage?: boolean;
}
export interface NewClinicPartner {
  clinicId: string; kind: PartnerKind; name: string; contactName: string; phone: string; licenceNo: string; nablNo?: string;
  gstin?: string; hours?: string; homeService: boolean; radiusKm?: number | null; licenceFile: { name: string; data: string };
}

export const clinicPartnersApi = {
  list: () => api.get<{ canCreate: boolean; clinics: ClinicForPartners[]; partners: ClinicPartner[] }>('/clinic-partners'),
  create: (b: NewClinicPartner) => api.post<{ id: number }>('/clinic-partners', b),
  /** Delete (close) the clinic's own pharmacy / lab — not while orders are open. */
  remove: (id: number) => api.del<{ ok: boolean }>(`/clinic-partners/${id}`),
  patientOrders: (id: number, on: boolean) => api.post<{ ok: true; patientOrders: boolean }>(`/clinic-partners/${id}/patient-orders`, { on }),
};

const RETURN_KEY = 'vyasa_return_session';
interface ReturnSession { at: string; rt: string; auth: string | null; name: string; from: string }

/** Someone switched into a clinic pharmacy / lab from their own account (shown as a banner there). */
export function returnSession(): ReturnSession | null {
  try { const v = JSON.parse(localStorage.getItem(RETURN_KEY) ?? 'null'); return v && v.at && v.rt ? v : null; } catch { return null; }
}

/**
 * Open the clinic pharmacy / lab workspace. The current account is kept on this
 * device so "Back to my account" returns without signing in again. Saves still
 * waiting to reach the server must finish first, so none is sent as the pharmacy.
 */
export async function switchIntoPartner(partner: ClinicPartner): Promise<void> {
  const app = useAppStore.getState();
  await app.flushOutbox();
  if (useAppStore.getState().outbox.length) throw new Error('Some of your work is still saving — check your internet and try again in a moment');
  const data = await api.post<BackendAuthResponse>(`/clinic-partners/${partner.id}/switch`, {});
  const me = useAuthStore.getState().user;
  const saved: ReturnSession = {
    at: localStorage.getItem('vyasa_access_token') ?? '', rt: localStorage.getItem('vyasa_refresh_token') ?? '',
    auth: localStorage.getItem('vyasa-auth'), name: me?.name ?? '', from: window.location.pathname,
  };
  localStorage.setItem(RETURN_KEY, JSON.stringify(saved));
  useAuthStore.getState().portalSignIn(data);
  window.location.assign('/partner');
}

/** Leave the clinic pharmacy / lab and return to the account it was opened from. */
export function backToMyAccount(): void {
  const s = returnSession();
  if (!s) return;
  const rt = localStorage.getItem('vyasa_refresh_token');
  if (rt) api.post('/auth/logout', { refreshToken: rt }).catch(() => {}); // end the pharmacy session
  localStorage.removeItem(RETURN_KEY);
  setTokens(s.at, s.rt);
  if (s.auth) localStorage.setItem('vyasa-auth', s.auth);
  window.location.replace(s.from && s.from.startsWith('/app') ? s.from : '/app/clinic-partners');
}

/** On sign-out, also end the account kept for "Back to my account". */
export function dropReturnSession(): void {
  const s = returnSession();
  if (!s) return;
  localStorage.removeItem(RETURN_KEY);
  api.post('/auth/logout', { refreshToken: s.rt }).catch(() => {});
}
