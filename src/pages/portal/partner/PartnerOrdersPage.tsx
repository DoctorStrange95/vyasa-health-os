import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePartner } from '@/lib/partnerContext';
import { PartnerOrders } from '@/components/portal/PartnerOrders';

/** All orders, with the next step on each. ?focus=<id> opens straight to one (from a pop-up). */
export default function PartnerOrdersPage() {
  const { approved, orders, ordersError, replaceOrder, lab } = usePartner();
  const [params] = useSearchParams();
  const focus = params.get('focus');
  useEffect(() => {
    if (!focus || !orders) return;
    document.getElementById(`order-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus, orders]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Orders</h1>
        <p className="text-sm text-slate-500">{lab ? 'Test bookings from patients near you.' : 'Prescriptions sent to you by patients near you.'}</p>
      </div>
      {approved
        ? <PartnerOrders orders={orders} error={ordersError} onChange={replaceOrder} focusId={focus} />
        : <div className="card p-5 text-sm text-slate-600">Orders from patients appear here once your account is verified.</div>}
    </div>
  );
}
