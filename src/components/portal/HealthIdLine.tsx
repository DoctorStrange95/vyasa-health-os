import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, CreditCard } from 'lucide-react';

/**
 * This person's Vyasa Health ID — the same at every doctor and hospital on Vyasa — with Copy and
 * the way to their health card (which carries the QR). A doctor also needs the mobile number, so
 * the number alone opens nothing. One tidy panel: the ID on the left, its two actions on the right.
 */
export function HealthIdLine({ healthId, profileId }: { healthId: string; profileId: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(healthId); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* not allowed */ }
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-teal-100 bg-teal-50/60 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Vyasa Health ID</div>
        <div className="font-mono text-base font-bold text-teal-800 tracking-wide whitespace-nowrap">{healthId}</div>
      </div>
      <div className="flex flex-none items-center gap-1.5">
        <button type="button" onClick={() => { void copy(); }} aria-label="Copy Health ID"
          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? 'Copied' : 'Copy'}
        </button>
        <Link to={`/patient/card?member=${encodeURIComponent(profileId)}`}
          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50">
          <CreditCard className="w-3.5 h-3.5" /> Card
        </Link>
      </div>
    </div>
  );
}
