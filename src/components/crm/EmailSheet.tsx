import { useState } from 'react';
import { CheckCircle2, Loader2, Mail, Send, X } from 'lucide-react';
import { campaignApi, NOTIFY_LINKS, type RoleGroup } from '@/lib/crm';
import { EmailPicture } from './EmailPicture';

const APP = 'https://app.vyasaa.com';
const bare = (n: string) => n.replace(/^\s*(dr\.?\s+)+/i, '').trim();
const fill = (t: string, p: { name: string; city?: string }) => t
  .replace(/\{\s*first_name\s*\}/gi, bare(p.name).split(/\s+/)[0] || 'there')
  .replace(/\{\s*name\s*\}/gi, p.name || 'there')
  .replace(/\{\s*city\s*\}/gi, p.city || 'your city');

/**
 * Write one email to one person, sent from Vyasa through Brevo (not from your own mail app).
 * Replies come to the team inbox, and it shows on their timeline.
 */
export function EmailSheet({ person, onClose, onSent }: {
  person: { id: number; name: string; email: string; city?: string; group: RoleGroup };
  onClose: () => void;
  onSent?: (subject: string) => void;
}) {
  // Pharmacies and labs are businesses: greet them by their full name.
  const business = person.group === 'pharmacy' || person.group === 'lab';
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState(business ? `Hello ${person.name},\n\n` : 'Hi {first_name},\n\n');
  const [pic, setPic] = useState({ url: '', alt: '' });
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const links = NOTIFY_LINKS[person.group].map(([path, label]) => [`${APP}${path}`, label] as [string, string]);
  const custom = !!ctaUrl && !links.some(([u]) => u === ctaUrl);
  const ready = subject.trim().length >= 2 && fill(body, person).replace(/^(hi|hello)[^,\n]*,?\s*/i, '').trim().length >= 2;

  async function send() {
    setBusy(true); setError('');
    try {
      const r = await campaignApi.direct(person.id, {
        subject: subject.trim(), body: body.trim(), imageUrl: pic.url || undefined, imageAlt: pic.alt || undefined,
        ctaLabel: ctaLabel.trim() && ctaUrl ? ctaLabel.trim() : undefined, ctaUrl: ctaLabel.trim() && ctaUrl ? ctaUrl : undefined,
      });
      setSent(r.to);
      onSent?.(fill(subject.trim(), person));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(false); }
  }

  const preview = { subject: fill(subject.trim() || 'Subject', person), body: fill(body.trim() || 'Your message…', person) };
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={`Email ${person.name}`}>
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Mail className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="font-bold text-slate-900">Email from Vyasa</h2>
            <p className="text-xs text-slate-500 truncate">To {person.name} · {person.email}</p>
          </div>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        {sent ? (
          <div className="text-center py-6 space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="font-semibold text-slate-900">Sent to {sent}</p>
            <p className="text-xs text-slate-500">If they reply, it reaches the team inbox. It's on their timeline now.</p>
            <button type="button" className="btn-secondary btn-sm" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <label className="block text-xs font-semibold text-slate-500">Subject
              <input className="input mt-1" maxLength={200} placeholder="e.g. Happy New Year from Vyasa, {first_name}" value={subject} onChange={e => setSubject(e.target.value)} autoFocus /></label>
            <label className="block text-xs font-semibold text-slate-500">Message
              <textarea className="input mt-1 min-h-[140px] leading-relaxed" maxLength={5000} value={body} onChange={e => setBody(e.target.value)} /></label>
            <p className="text-[11px] text-slate-400 -mt-2">{'{first_name}'} becomes their first name. Leave a blank line between paragraphs.</p>

            <EmailPicture url={pic.url} alt={pic.alt} onChange={setPic} />

            <div className="grid sm:grid-cols-[1fr_1.3fr] gap-2">
              <label className="text-xs font-semibold text-slate-500">Button text (optional)
                <input className="input mt-1" maxLength={60} placeholder="e.g. Book a consult" value={ctaLabel} onChange={e => setCtaLabel(e.target.value)} /></label>
              <label className="text-xs font-semibold text-slate-500">Button opens
                <select className="input mt-1" value={custom ? 'custom' : ctaUrl} onChange={e => setCtaUrl(e.target.value === 'custom' ? 'https://' : e.target.value)}>
                  <option value="">No button</option>
                  {links.map(([u, l]) => <option key={u} value={u}>{l}</option>)}
                  <option value="custom">Another link…</option>
                </select></label>
            </div>
            {custom && <input className="input" placeholder="https://…" value={ctaUrl} onChange={e => setCtaUrl(e.target.value)} aria-label="Button link" />}

            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">How it looks</div>
              <div className="rounded-2xl bg-white shadow-sm border border-slate-200 overflow-hidden">
                <div className="bg-[#0f2040] px-4 py-2.5 text-white text-sm font-bold">Vyasa Integrated Healthcare</div>
                {pic.url && <img src={pic.url} alt={pic.alt} className="block w-full" />}
                <div className="p-4 space-y-2">
                  <div className="font-bold text-slate-900">{preview.subject}</div>
                  {preview.body.split(/\n{2,}/).map((p, k) => <p key={k} className="text-sm text-slate-700 whitespace-pre-line">{p}</p>)}
                  {ctaLabel.trim() && ctaUrl && <span className="inline-block mt-1 rounded-lg bg-teal-600 text-white text-sm font-bold px-4 py-2">{ctaLabel.trim()}</span>}
                  <p className="text-[10px] text-slate-400 pt-2">Sent by the Vyasa team. Just reply to this email to reach us.</p>
                </div>
              </div>
            </div>

            {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
            <button type="button" className="btn-primary w-full justify-center" disabled={!ready || busy} onClick={() => { void send(); }}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send email
            </button>
            <p className="text-center text-[11px] text-slate-400">
              For many people at once, use Campaigns. Or <a href={`mailto:${person.email}`} className="text-teal-700 font-semibold hover:underline">open in my own mail app</a>.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
