import { createContext, useContext } from 'react';
import type { PartnerInfo, PartnerOrder, PortalAccount } from '@/lib/portal';

/** What every page of the pharmacy / lab app shares: the business and its orders. */
export interface PartnerCtx {
  account: PortalAccount;
  partner: PartnerInfo | null;
  setPartner: (p: PartnerInfo) => void;
  lab: boolean;
  /** Can work: verified, or still waiting for the licence check (shown as Unverified). */
  approved: boolean;
  /** Vyasa has checked the licence: the Verified badge. */
  verified: boolean;
  /** Password chosen and shop address added — unlocks billing, stock, indent and analytics. */
  setupDone: boolean;
  orders: PartnerOrder[] | null;
  ordersError: string;
  reloadOrders: () => Promise<void>;
  /** Re-read the account and business (after setup steps). */
  refreshAccount: () => Promise<void>;
  replaceOrder: (o: PartnerOrder) => void;
}

export const PartnerContext = createContext<PartnerCtx | null>(null);

export function usePartner(): PartnerCtx {
  const c = useContext(PartnerContext);
  if (!c) throw new Error('usePartner() is only available inside the pharmacy / lab app');
  return c;
}
