import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlaskConical, Pill, X } from 'lucide-react';
import { armRinger, ringUntilSeen } from '@/lib/ringer';
import { onRealtime } from '@/lib/socket';

interface WardOrder { id: number; kind: 'pharmacy' | 'lab'; title: string; message: string; link: string }

/**
 * Pops up in the hospital's pharmacy and lab the moment a doctor starts a
 * medicine or orders a test for an admitted patient (with a ring), until opened
 * or closed. Several stack.
 */
export function WardOrderAlert() {
  const [alerts, setAlerts] = useState<WardOrder[]>([]);
  const navigate = useNavigate();
  useEffect(() => {
    armRinger();
    return onRealtime<{ type?: string; kind?: 'pharmacy' | 'lab'; title?: string; message?: string; link?: string }>('notification', d => {
      if (d?.type !== 'ward_order') return;
      ringUntilSeen('ward', d.title ?? 'New ward order', 20);
      setAlerts(xs => [{ id: Date.now() + Math.random(), kind: d.kind ?? 'pharmacy', title: d.title ?? 'New ward order', message: d.message ?? '', link: d.link ?? '/' }, ...xs].slice(0, 5));
    });
  }, []);
  if (!alerts.length) return null;
  const close = (id: number) => setAlerts(xs => xs.filter(x => x.id !== id));
  return (
    <div className="fixed top-3 right-3 left-3 sm:left-auto sm:w-96 z-[90] space-y-2" role="alert" aria-live="assertive">
      {alerts.map(a => (
        <div key={a.id} className="rounded-2xl bg-white border-2 border-teal-400 shadow-2xl p-3 flex gap-3">
          <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none">{a.kind === 'lab' ? <FlaskConical className="w-5 h-5" /> : <Pill className="w-5 h-5" />}</span>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-slate-900 text-sm">{a.title}</div>
            <div className="text-sm text-slate-700 break-words">{a.message}</div>
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn-primary btn-sm" onClick={() => { close(a.id); navigate(a.link); }}>Open</button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => close(a.id)}>Later</button>
            </div>
          </div>
          <button type="button" className="p-1 text-slate-400 hover:text-slate-700 self-start" aria-label="Close" onClick={() => close(a.id)}><X className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  );
}
