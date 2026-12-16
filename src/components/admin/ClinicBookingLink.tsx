import { useState } from 'react';
import { Check, Copy, ExternalLink, Link2, MessageCircle } from 'lucide-react';

const APP = 'https://app.vyasaa.com';

/** The hospital's / clinic's own booking page: every doctor there, with Copy and WhatsApp. */
export function ClinicBookingLink({ clinicId, name, branches = 1 }: { clinicId: string; name: string; branches?: number }) {
  const [copied, setCopied] = useState(false);
  const url = `${APP}/book/${encodeURIComponent(clinicId)}`;
  const text = `Book a doctor at ${name} online — see our doctors, timings, and phone or video consults:\n${url}`;
  return (
    <section className="rounded-2xl bg-white border border-slate-200 p-4 mb-4">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Link2 className="w-4 h-4" /></span>
        <div className="flex-1 min-w-0">
          <h2 className="font-bold text-slate-900 text-sm">{name} booking page</h2>
          <p className="text-xs text-slate-500">{branches > 1
            ? `One link for all ${branches} branches — patients choose the branch near them, then a doctor. Share it on WhatsApp, your Google page and posters.`
            : 'All your listed doctors in one place. Share it on WhatsApp, your Google page and posters.'}</p>
          <div className="mt-2 text-sm font-semibold text-slate-800 truncate" title={url}>{url.replace(/^https:\/\//, '')}</div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => { void navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy link'}
        </button>
        <a className="btn-secondary btn-sm !text-emerald-700" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" /> WhatsApp</a>
        <a className="btn-secondary btn-sm" href={`/book/${encodeURIComponent(clinicId)}`} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4" /> Open</a>
      </div>
    </section>
  );
}
