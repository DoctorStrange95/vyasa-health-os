import { useCallback, useEffect, useState } from 'react';
import { stockApi, type StockItem } from '@/lib/stock';
import { useSearchParams } from 'react-router-dom';
import { usePartner } from '@/lib/partnerContext';
import { PartnerOrders } from '@/components/portal/PartnerOrders';

/** All orders, with the next step on each. ?tab=new|active|done picks the tab; ?focus=<id> opens straight to one order. */
export default function PartnerOrdersPage() {
  const { approved, orders, ordersError, replaceOrder, lab } = usePartner();
  const [params, setParams] = useSearchParams();
  const focus = params.get('focus');
  const tab = params.get('tab');
  // Pharmacies: stock next to each medicine, and "Take from stock".
  const [stock, setStock] = useState<StockItem[] | null>(null);
  const loadStock = useCallback(() => { void stockApi.list().then(r => setStock(Array.isArray(r) ? r : [])).catch(() => {}); }, []);
  useEffect(() => {
    if (lab || !approved) return;
    let alive = true;
    stockApi.list().then(r => { if (alive) setStock(Array.isArray(r) ? r : []); }).catch(() => {});
    return () => { alive = false; };
  }, [lab, approved]);
  useEffect(() => {
    if (!focus || !orders) return;
    document.getElementById(`order-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus, orders]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Orders</h1>
        <p className="text-sm text-slate-500">{lab ? 'Test orders from doctors you work with and patients near you.' : 'Prescriptions from doctors you work with and patients near you.'}</p>
      </div>
      {approved
        ? <PartnerOrders orders={orders} error={ordersError} onChange={replaceOrder} focusId={focus} tab={tab}
            onTab={k => setParams(k === 'new' ? {} : { tab: k }, { replace: true })} stock={lab ? null : stock} onStockChanged={loadStock} />
        : <div className="card p-5 text-sm text-slate-600">Orders from patients appear here once your account is verified.</div>}
    </div>
  );
}
