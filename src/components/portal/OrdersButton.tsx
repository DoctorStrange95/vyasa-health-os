import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { ORDERS_CHANGED, ORDER_CHOSEN, ORDER_OPEN, groupOrders, ordersApi } from '@/lib/portal';

/**
 * The patient's "Orders" button in the header — the same place on every page,
 * whoever's profile is open. The badge counts orders in progress and turns
 * amber when one is waiting for the patient (a price to confirm).
 */
export function OrdersButton() {
  const [open, setOpen] = useState(0);
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => ordersApi.mine().then(r => {
      if (!alive || !Array.isArray(r)) return;
      // Quotes being compared count as one order.
      const units = groupOrders(r);
      setOpen(units.filter(u => u.some(o => ORDER_OPEN.includes(o.status))).length);
      setWaiting(units.filter(u => u.some(o => o.status === 'quoted') && !u.some(o => ORDER_CHOSEN.includes(o.status))).length);
    }).catch(() => {});
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    const off = onRealtime('order_update', load);
    window.addEventListener(ORDERS_CHANGED, load);
    return () => { alive = false; clearInterval(t); off(); window.removeEventListener(ORDERS_CHANGED, load); };
  }, []);
  return (
    <Link to="/patient/orders" className="btn-secondary btn-sm flex-none relative"
      aria-label={waiting ? `Orders — ${waiting} waiting for you` : open ? `Orders — ${open} in progress` : 'Orders'}>
      <Package className="w-4 h-4" /> <span className="hidden sm:inline">Orders</span>
      {open > 0 && (
        <span className={cn('absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center',
          waiting ? 'bg-amber-500 animate-pulse' : 'bg-teal-600')}>{open}</span>
      )}
    </Link>
  );
}
