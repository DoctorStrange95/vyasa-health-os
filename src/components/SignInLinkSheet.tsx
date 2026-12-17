import { useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';

/**
 * A sign-in link made for a team member: send it on WhatsApp, copy it (SMS,
 * email…), or open it in a browser — on the person's own phone or computer when
 * they are with you. It signs in whoever opens it, so it is for them alone.
 */
export function SignInLinkSheet({ name, url, phone, message, onClose }: {
  name: string; url: string; phone: string; message: string; onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const wa = `https://wa.me/${phone.length === 10 ? `91${phone}` : ''}?text=${encodeURIComponent(message)}`;
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); }
    catch { window.prompt('Copy this sign-in link:', url); }
  }
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 min-w-0 truncate">Sign-in link for {name}</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <p className="text-sm text-slate-600">It signs {name.split(' ')[0]} in without a password. Works for 14 days; once opened, it can be opened again only for a short while.</p>
          <input readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label="Sign-in link"
            className="input !text-xs font-mono text-slate-600 bg-slate-50" />
          <a href={wa} target="_blank" rel="noreferrer" className="btn-primary w-full justify-center"><MessageCircle className="w-4 h-4" /> Send on WhatsApp</a>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary justify-center" onClick={() => { void copy(); }}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy link'}
            </button>
            <a href={url} target="_blank" rel="noreferrer" className="btn-secondary justify-center"
              onClick={e => { if (!window.confirm(`Open the link here? It signs in as ${name} in this browser — use it on ${name.split(' ')[0]}'s own phone or computer.`)) e.preventDefault(); }}>
              <ExternalLink className="w-4 h-4" /> Open in browser
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
