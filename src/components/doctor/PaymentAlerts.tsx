import { useEffect, useState } from 'react';
import { IndianRupee, X } from 'lucide-react';
import { onRealtime } from '@/lib/socket';
import { useAppStore } from '@/store/useAppStore';
import { ConsultPayment } from '@/components/ConsultPayment';

/**
 * A patient tapped "I've paid" for a phone/video consult. Shows on any screen
 * so the doctor can check their UPI app and confirm, which sends the
 * prescription to the patient. Built from the appointments in the store, so
 * it also catches payments reported while the doctor was offline.
 */
export function PaymentAlerts() {
  const appointments = useAppStore(s => s.appointments);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());

  useEffect(() => onRealtime<{ appointmentId: string; ref?: string }>('payment_reported', d => {
    if (!d?.appointmentId) return;
    const st = useAppStore.getState();
    if (st.appointments.some(a => a.id === d.appointmentId)) {
      useAppStore.setState(s => ({ appointments: s.appointments.map(a => a.id === d.appointmentId ? { ...a, paymentStatus: 'reported', paymentRef: d.ref ?? '' } : a) }));
    } else {
      void st.refreshAppointments();
    }
    setHidden(h => { const n = new Set(h); n.delete(d.appointmentId); return n; });
  }), []);

  const due = appointments.filter(a => a.paymentStatus === 'reported' && !hidden.has(a.id));
  if (due.length === 0) return null;
  return (
    <div className="fixed z-50 right-3 bottom-20 md:bottom-4 w-[min(92vw,360px)] space-y-2" role="status" aria-live="polite">
      {due.slice(0, 3).map(a => (
        <div key={a.id} className="rounded-2xl bg-white shadow-2xl border-2 border-emerald-300 p-3">
          <div className="flex items-start gap-2">
            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center flex-none"><IndianRupee className="w-4 h-4" /></div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-slate-900">{a.patientName} says they've paid ₹{Number(a.consultationFee) || 0}</div>
              <div className="text-xs text-slate-500">Check your UPI / bank app. Confirming sends the prescription to the patient.</div>
            </div>
            <button type="button" aria-label="Later" title="Later" className="p-1 rounded hover:bg-slate-100 text-slate-400"
              onClick={() => setHidden(h => new Set(h).add(a.id))}><X className="w-4 h-4" /></button>
          </div>
          <div className="mt-2"><ConsultPayment apt={a} /></div>
        </div>
      ))}
    </div>
  );
}
