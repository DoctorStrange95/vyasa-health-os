import { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { api } from '@/lib/api';

/**
 * Super admin: doctors whose clinic has no address / opening days can't be
 * found or booked by nearby patients. One button emails each of them once,
 * with a link straight to their clinic's form.
 */
export function ClinicNudgeCard() {
  const [info, setInfo] = useState<{ pending: number; alreadyEmailed: number; sample: string[] } | null>(null);
  const [error, setError] = useState('');
  const [arming, setArming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<{ pending: number; alreadyEmailed: number; sample: string[] }>('/admin/clinic-nudge')
      .then(r => { if (alive) setInfo(r); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [sent]);

  async function send() {
    setBusy(true); setError(''); setArming(false);
    try { setSent((await api.post<{ sent: number }>('/admin/clinic-nudge', {})).sent); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(false); }
  }

  if (error && !info) return <div className="card p-4 text-sm text-red-600">Clinic reminder: {error}</div>;
  if (!info) return null;
  return (
    <div className="card p-4 flex flex-wrap items-center gap-4">
      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-none"><Building2 className="w-5 h-5" /></div>
      <div className="flex-1 min-w-[220px]">
        <div className="font-bold text-slate-900">{info.pending} doctor{info.pending === 1 ? '' : 's'} can't be found by nearby patients</div>
        <div className="text-xs text-slate-500">
          Their clinic has no address or opening days, so nearby requests and bookings don't reach them.
          {info.sample.length > 0 && <> e.g. {info.sample.slice(0, 4).join(', ')}{info.pending > 4 ? '…' : ''}.</>}
          {info.alreadyEmailed > 0 && <> · Already reminded: {info.alreadyEmailed}.</>}
        </div>
        {sent != null && <div className="text-xs font-semibold text-emerald-700 mt-1 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Emailed {sent} doctor{sent === 1 ? '' : 's'} — each gets it only once.</div>}
        {error && <div className="text-xs text-red-600 mt-1">{error}</div>}
      </div>
      {info.pending > 0 && (arming ? (
        <div className="flex gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setArming(false)}>Cancel</button>
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={send}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Yes, email {info.pending}
          </button>
        </div>
      ) : (
        <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => setArming(true)}>
          <Mail className="w-4 h-4" /> Email them to add their clinic
        </button>
      ))}
    </div>
  );
}
