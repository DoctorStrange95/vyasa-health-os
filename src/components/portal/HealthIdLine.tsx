import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, CreditCard } from 'lucide-react';

/**
 * This person's Vyasa Health ID — the same at every doctor and hospital on Vyasa — with Copy and
 * the way to their health card (which carries the QR). A doctor also needs the mobile number, so
 * the number alone opens nothing.
 */
export function HealthIdLine({ healthId, profileId }: { healthId: string; profileId: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(healthId); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* not allowed */ }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
      <span className="text-xs font-semibold text-slate-500">Vyasa Health ID</span>
      <b className="whitespace-nowrap font-mono text-sm text-teal-800 bg-teal-50 border border-teal-100 rounded-md px-1.5 py-0.5 tracking-wide">{healthId}</b>
      <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline" onClick={() => { void copy(); }}>
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? 'Copied' : 'Copy'}
      </button>
      <Link to={`/patient/card?member=${encodeURIComponent(profileId)}`} className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline">
        <CreditCard className="w-3.5 h-3.5" /> Health card
      </Link>
    </div>
  );
}
