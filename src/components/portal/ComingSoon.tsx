import { useState } from 'react';
import { BellRing, CheckCircle2, Loader2, MapPin, MessageCircle } from 'lucide-react';

/**
 * "Coming soon to <place>": shown where a patient finds no pharmacy, lab or
 * doctor on Vyasa nearby — instead of an empty list. Offers what they can do
 * now: be told when one joins, invite one they know, or another way to get care.
 */
export function ComingSoon({ what, place, onNotify, inviteUrl, children }: {
  /** e.g. "pharmacies", "labs", "doctors" */
  what: string;
  /** City / pincode they searched, if any. */
  place?: string;
  /** Records the request; resolves when saved. Leave out to hide "Notify me". */
  onNotify?: () => Promise<unknown>;
  /** Sign-up link to share with a business they know. */
  inviteUrl: string;
  /** Other ways to get care meanwhile. */
  children?: React.ReactNode;
}) {
  const [state, setState] = useState<'' | 'busy' | 'done'>('');
  const [error, setError] = useState('');
  const where = place?.trim() ? place.trim() : 'your area';
  const invite = `https://wa.me/?text=${encodeURIComponent(`I use Vyasa for my prescriptions and health records. Join Vyasa to receive patients' requests near you — it's free to start: ${inviteUrl}`)}`;

  async function notify() {
    if (!onNotify) return;
    setState('busy'); setError('');
    try { await onNotify(); setState('done'); }
    catch (e) { setState(''); setError(e instanceof Error ? e.message : 'Could not save — try again'); }
  }

  return (
    <div className="rounded-2xl border border-teal-200 bg-gradient-to-b from-teal-50 to-white p-4 sm:p-5 text-center space-y-3">
      <div className="mx-auto w-12 h-12 rounded-2xl bg-white border border-teal-100 shadow-sm flex items-center justify-center">
        <MapPin className="w-6 h-6 text-teal-600" />
      </div>
      <div>
        <h3 className="text-base font-extrabold text-slate-900">Coming soon to {where}</h3>
        <p className="text-sm text-slate-600 mt-1">No {what} in {where} have joined Vyasa yet. We're adding new ones every week.</p>
      </div>
      {onNotify && (state === 'done' ? (
        <p className="text-sm font-semibold text-emerald-700 inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Done — we'll email you as soon as one near {where} joins.</p>
      ) : (
        <button type="button" className="btn-primary w-full justify-center" disabled={state === 'busy'} onClick={notify}>
          {state === 'busy' ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />} Notify me when one joins
        </button>
      ))}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <a href={invite} target="_blank" rel="noreferrer" className="btn-secondary w-full justify-center">
        <MessageCircle className="w-4 h-4" /> Know a good one? Invite them on WhatsApp
      </a>
      {children && <div className="text-left text-sm text-slate-600 border-t border-teal-100 pt-3 space-y-1.5">{children}</div>}
    </div>
  );
}
