import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import type { AppointmentEntry } from '@/types';
import { cn } from '@/lib/utils';

type Payable = Pick<AppointmentEntry, 'id' | 'paymentStatus' | 'paymentRef' | 'consultationFee' | 'amountPaid' | 'payFirstAmount'>;

/**
 * After a phone / video consult the patient gets a payment request and the
 * prescription is held. This shows where that stands and lets the doctor
 * confirm the money arrived (or waive it), which releases the prescription.
 */
export function ConsultPayment({ apt, compact }: { apt: Payable; compact?: boolean }) {
  const settle = useAppStore(s => s.settleConsultPayment);
  const [busy, setBusy] = useState<'received' | 'waive' | null>(null);
  const status = apt.paymentStatus;
  if (!status) return null;
  const fee = Number(apt.payFirstAmount ?? apt.consultationFee) || 0;
  const before = apt.payFirstAmount != null;

  async function go(action: 'received' | 'waive') {
    if (action === 'waive' && !window.confirm('Waive the fee? The prescription will be sent to the patient now.')) return;
    setBusy(action);
    try { await settle(apt.id, action); }
    catch (e) { window.alert(e instanceof Error ? e.message : 'Could not update — check your connection'); }
    finally { setBusy(null); }
  }

  if (status === 'received' || status === 'waived') {
    return (
      <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700" title="Prescription sent to the patient">
        {status === 'received' ? `✓ Paid${fee ? ` ₹${fee}` : ''}` : 'Fee waived'}
      </span>
    );
  }

  const reported = status === 'reported';
  return (
    <span className={cn('inline-flex items-center gap-1.5 flex-wrap', compact ? 'text-[10px]' : 'text-[11px]')}>
      <span className={cn('font-semibold px-1.5 py-0.5 rounded-full', reported ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800')}
        title={reported ? 'Check your UPI/bank app, then tap Received' : before ? 'You take payment before the visit; the patient has been asked to pay' : 'Payment link sent; prescription held until you confirm'}>
        {reported ? `Patient says paid${apt.paymentRef ? ` · ${apt.paymentRef}` : ''}` : before ? `₹${fee} to pay before visit` : `₹${fee} awaiting payment`}
      </span>
      <button type="button" disabled={!!busy} onClick={() => go('received')}
        className={cn('rounded-md font-semibold px-2 py-0.5 text-white disabled:opacity-60', reported ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-600/90 hover:bg-emerald-700')}>
        {busy === 'received' ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Received'}
      </button>
      {!compact && (
        <button type="button" disabled={!!busy} onClick={() => go('waive')} className="font-semibold text-slate-500 hover:text-slate-800 px-1">
          {busy === 'waive' ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Waive'}
        </button>
      )}
    </span>
  );
}
