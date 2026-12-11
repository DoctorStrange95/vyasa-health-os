import { api } from './api';

// ─── Vyasa Pro (paid through Razorpay, recorded on the server) ───────────────

/**
 * Prelaunch: everything is free until 31 December, Pro (paid) starts in January.
 * While false, the popup is an announcement (no payment) and "Upgrade to Pro"
 * is hidden. The payment flow below is ready — set to true to start charging.
 */
export const PRO_PAYMENTS_ENABLED = false;
export const FREE_UNTIL_LABEL = '31 December';
export interface ProStatus { proUntil: string | null; active: boolean; price: number; listPrice?: number | null; days: number; payments: 'live' | 'test' | 'none' }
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
