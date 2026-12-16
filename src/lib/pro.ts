import { api } from './api';

// ─── Vyasa Pro (paid through Razorpay, recorded on the server) ───────────────

// Whether Pro is on, and the free-until date, come from CRM → Settings (see appSettings.ts).
export interface ProStatus { plan?: string | null; planLabel?: string | null; proUntil: string | null; active: boolean; price: number; listPrice?: number | null; days: number; payments: 'live' | 'test' | 'none' }
export interface ProOrder {
  orderId: string; amount: number; currency: string; keyId: string; days: number;
  prefill: { name: string; email: string; contact: string };
}
export interface RazorpayResult { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }

export const proApi = {
  status: () => api.get<ProStatus>('/pro/status'),
  order: () => api.post<ProOrder>('/pro/order', {}),
  verify: (r: RazorpayResult) => api.post<{ ok: true; proUntil: string | null }>('/pro/verify', r),
};
