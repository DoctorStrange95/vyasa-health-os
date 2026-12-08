import { api } from '@/lib/api';

export interface PartnerAnalytics {
  days: number; start: string;
  byDay: { day: string; received: number; completed: number; sales: number; counter?: number }[];
  totals: {
    received: number; quoted: number; accepted: number; declined: number; cancelled: number; completed: number; sales: number;
    /** Counter billing (walk-in sales, not cancelled). */
    counterBills?: number; counterSales?: number;
    compared: number; comparedWon: number; comparedLost: number;
    replyMinutes: number | null; replyN: number; turnaroundHours: number | null; turnaroundN: number;
  };
  top: { name: string; count: number }[];
  stock: {
    costValue: number; mrpValue: number; expiringValue: number; expiringItems: number;
    expiredValue: number; expiredItems: number; batchesWithoutCost: number; lowOrOut: number;
  } | null;
}

export const partnerAnalyticsApi = {
  get: (days: 7 | 30 | 90) => api.get<PartnerAnalytics>(`/portal/partner/analytics?days=${days}`),
};

export const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
/** "₹1.2L", "₹45k" for axis labels. */
export const rupeesShort = (n: number) => (n >= 1e5 ? `₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)}L` : n >= 1e3 ? `₹${Math.round(n / 1e3)}k` : `₹${n}`);
export const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : minutes < 48 * 60 ? `${Math.round(minutes / 6) / 10} h` : `${Math.round(minutes / 144) / 10} days`);
