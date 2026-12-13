import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Loader2, Mail, Pencil, QrCode, RotateCcw, Send, Share2, Stethoscope, UserPlus, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { aboutDoctor, cardImage, inviteApi, joinLine, shareText, type MyInvites } from '@/lib/invites';

type Variant = 'doctor' | 'staff' | 'patient' | 'partner';

const ago = (d: string) => {
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
const STATUS: Record<string, [string, string]> = {
  approved: ['On Vyasa', 'bg-emerald-50 text-emerald-700'],
  pending: ['Being verified', 'bg-amber-50 text-amber-700'],
  rejected: ['Not approved', 'bg-slate-100 text-slate-500'],
  suspended: ['Not active', 'bg-slate-100 text-slate-500'],
};
const ROLE: Record<string, string> = { doctor: 'Doctor', clinic_admin: 'Doctor', pharmacy: 'Pharmacy', lab: 'Lab' };

/** A link with Copy, WhatsApp and (on phones) the share sheet. */
/** Your own wording for a link's message, kept on this device. */
const msgKey = (url: string) => `vyasa_share_msg:${url}`;
function savedMessage(url: string): string | null {
  try { return localStorage.getItem(msgKey(url)); } catch { return null; }
}
/** The link always goes in — at the end if they took it out of their wording. */
const withLink = (text: string, url: string) => (text.includes(url) ? text.trim() : `${text.trim()}\n${url}`);

function ShareLink({ url, message: suggested, label, joinUrl }: { url: string; message: string; label: string; joinUrl?: string }) {
  const [copied, setCopied] = useState(false);
  const [custom, setCustom] = useState<string | null>(() => savedMessage(url));
  const [editing, setEditing] = useState(false);
  const linked = withLink(custom ?? suggested, url);
  // Your own wording keeps the join link too, so the message works for anyone.
  const message = joinUrl && !linked.includes(joinUrl) ? `${linked}\n\n${joinLine(joinUrl)}` : linked;
  const save = (text: string | null) => {
    setCustom(text);
    try { if (text == null) localStorage.removeItem(msgKey(url)); else localStorage.setItem(msgKey(url), text); } catch { /* private mode */ }
  };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); } catch {
      const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 pl-3.5 pr-1.5 py-1.5">
        <span className="flex-1 min-w-0 truncate text-sm font-semibold text-slate-800" title={url}>{url.replace(/^https:\/\//, '')}</span>
        <button type="button" onClick={() => { void copy(); }} className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-300" aria-label={`Copy ${label}`}>
          {copied ? <><Check className="w-3.5 h-3.5 text-emerald-600" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
        </button>
      </div>
      {editing ? (
        <div className="space-y-1.5">
          <textarea className="input min-h-[120px] text-sm" value={custom ?? suggested} onChange={e => save(e.target.value)} aria-label={`Message for your ${label}`} autoFocus />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">{(custom ?? suggested).includes(url) ? 'Saved on this device.' : 'Saved on this device · your link is added at the end.'}</span>
            <span className="flex gap-3">
              {custom != null && <button type="button" className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800" onClick={() => save(null)}><RotateCcw className="w-3.5 h-3.5" /> Use suggested</button>}
              <button type="button" className="font-semibold text-teal-700" onClick={() => setEditing(false)}>Done</button>
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-50 border border-slate-100 px-3 py-2 text-xs text-slate-600 whitespace-pre-line line-clamp-4">{message}</div>
      )}
      <div className="flex flex-wrap gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] text-white px-4 py-2 text-sm font-semibold">
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" /></svg>
          WhatsApp
        </a>
        <a href={`sms:?&body=${encodeURIComponent(message)}`} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-teal-300">SMS</a>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-teal-300">
            <Pencil className="w-4 h-4" /> Edit message
          </button>
        )}
        {canShare && (
          <button type="button" onClick={() => { void navigator.share({ text: message }).catch(() => {}); }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-teal-300">
            <Share2 className="w-4 h-4" /> More
          </button>
        )}
      </div>
    </div>
  );
}

/** What the link looks like when it lands in a WhatsApp chat. */
function WhatsAppPreview({ src, title, host }: { src: string; title: string; host: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div>
      <div className="text-xs font-semibold text-slate-500 mb-1.5">How it looks on WhatsApp</div>
      <div className="max-w-sm rounded-2xl bg-[#d9fdd3] p-1.5 shadow-sm">
        <div className="rounded-xl overflow-hidden bg-white/70">
          <img src={src} alt="" className="w-full aspect-[1200/630] object-cover bg-slate-200" loading="lazy" onError={() => setFailed(true)} />
          <div className="px-2.5 py-2">
            <div className="text-[13px] font-semibold text-slate-900 leading-snug line-clamp-2">{title}</div>
            <div className="text-[11px] text-slate-500">{host}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3">
      <div className="text-2xl font-black text-slate-900 tabular-nums">{value}</div>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
    </div>
  );
}

/** Invite colleague by email: Vyasa sends one invitation from you (replies come to you). */
function EmailInvite({ left, onSent }: { left: number; onSent: (left: number) => void }) {
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await inviteApi.email(email.trim(), note.trim());
      setMsg({ text: `Invitation sent to ${email.trim()}` }); setEmail(''); setNote(''); onSent(r.emailsLeft);
    } catch (err) { setMsg({ text: err instanceof Error ? err.message : 'Could not send', bad: true }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={e => { void send(e); }} className="space-y-2">
      <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Or we email them for you</div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input type="email" required className="input flex-1" placeholder="colleague@email.com" value={email} onChange={e => setEmail(e.target.value)} aria-label="Colleague's email" />
        <button type="submit" className="btn-primary justify-center" disabled={busy || !email.trim() || left <= 0}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send invite
        </button>
      </div>
      <textarea className="input min-h-[60px] text-sm" maxLength={400} placeholder="Add a personal line (optional) — e.g. “Hi Ravi, I've moved my OPD to this, it saves me time.”" value={note} onChange={e => setNote(e.target.value)} aria-label="Personal note" />
      <p className={cn('text-xs', msg?.bad ? 'text-red-600' : msg ? 'text-emerald-700' : 'text-slate-500')}>
        {msg?.text ?? `Sent from Vyasa in your name; replies come to you. ${left} left today.`}
      </p>
    </form>
  );
}

/** "Invite & share": everyone's personal link, what it led to, and ready-made messages. */
export function InviteHub({ variant, name }: { variant: Variant; name: string }) {
  const [d, setD] = useState<MyInvites | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    inviteApi.me().then(r => { if (alive) setD(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, []);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!d) return <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>;
  const s = d.stats;
  const pro = variant === 'doctor' || variant === 'staff';

  return (
    <div className="space-y-5">
      {/* What your link has done */}
      {pro ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Stat value={s.opens} label="Opened your link" />
          <Stat value={s.colleaguesJoined} label="Colleagues joined" />
          <Stat value={s.colleaguesApproved} label="Colleagues approved" />
          <Stat value={s.patientsJoined} label={s.patientsFromPrescriptions ? `Patients joined · ${s.patientsFromPrescriptions} from your prescriptions` : 'Patients joined'} />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <Stat value={s.opens} label="Opened your link" />
          <Stat value={s.joined} label="Joined Vyasa" />
          <Stat value={s.patientsBooked} label="Have seen a doctor" />
        </div>
      )}

      {pro && (
        <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Stethoscope className="w-5 h-5" /></span>
            <div>
              <h2 className="font-bold text-slate-900">Invite a colleague</h2>
              <p className="text-sm text-slate-500">When they open your link they see that you invited them. You'll get a note in your bell when they join and when they're approved.</p>
            </div>
          </div>
          <ShareLink url={d.joinUrl} label="invite link" message={shareText.colleague(d.joinUrl)} />
          <WhatsAppPreview src={cardImage.invite(d.code)} title={`${name} invited you to Vyasa`} host="app.vyasaa.com" />
          {d.canEmail && <EmailInvite left={d.emailsLeft} onSent={left => setD(x => x && { ...x, emailsLeft: left })} />}
        </section>
      )}

      {variant === 'doctor' && (
        <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><UserPlus className="w-5 h-5" /></span>
            <div>
              <h2 className="font-bold text-slate-900">Share with your patients</h2>
              <p className="text-sm text-slate-500">{d.bookingUrl ? 'Your booking page — patients can book you, see your clinic hours, and keep their prescriptions on their phone.' : 'Your booking page appears once your account is approved and your public profile is on.'}</p>
            </div>
          </div>
          {d.bookingUrl && <ShareLink url={d.bookingUrl} label="booking page" joinUrl={d.joinUrl} message={shareText.booking(d.bookingUrl, name, aboutDoctor(d.me), d.clinics, d.joinUrl)} />}
          {d.bookingUrl && (d.clinics?.length ?? 0) === 0 && (
            <p className="text-xs text-amber-700">Add your clinic's address and hours in Settings → Clinics — they'll be added to this message with a directions link.</p>
          )}
          {d.bookingUrl && <WhatsAppPreview src={cardImage.doctor(d.bookingUrl)} title={`${name}${aboutDoctor(d.me) ? ` (${aboutDoctor(d.me)})` : ''} — book an appointment`} host="vyasaa.com" />}
          <Link to="/app/profile" className="inline-flex items-center gap-2 text-sm font-semibold text-teal-700 hover:underline"><QrCode className="w-4 h-4" /> Booking QR poster for your clinic</Link>
        </section>
      )}

      {!pro && (
        <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Users className="w-5 h-5" /></span>
            <div>
              <h2 className="font-bold text-slate-900">{variant === 'partner' ? 'Share Vyasa with your customers' : 'Invite family & friends'}</h2>
              <p className="text-sm text-slate-500">
                {variant === 'partner'
                  ? 'Customers who join can send you prescriptions and get quotes from their phone.'
                  : 'They can see a doctor, keep health records for the whole family, and order medicines and tests.'}
                {' '}You'll see how many joined — never who.
              </p>
            </div>
          </div>
          <ShareLink url={d.joinUrl} label="invite link" message={variant === 'partner' ? shareText.partner(d.joinUrl, name) : shareText.friend(d.joinUrl)} />
          <WhatsAppPreview src={cardImage.invite(d.code)} title={`${variant === 'partner' ? name : (name.split(/\s+/)[0] || 'A friend')} invited you to Vyasa`} host="app.vyasaa.com" />
        </section>
      )}

      {pro && d.colleagues.length > 0 && (
        <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          <h2 className="font-bold text-slate-900 px-5 pt-4 pb-2">Joined from your invite</h2>
          <ul className="divide-y divide-slate-100">
            {d.colleagues.map((c, i) => {
              const [label, tone] = STATUS[c.status] ?? STATUS.pending;
              return (
                <li key={i} className="px-5 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{c.name}</div>
                    <div className="text-xs text-slate-500">{ROLE[c.role] ?? 'Clinic team'} · joined {ago(c.joinedAt)}</div>
                  </div>
                  <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{label}</span>
                </li>
              );
            })}
          </ul>
          {s.patientsJoined > 0 && <p className="px-5 py-3 text-xs text-slate-500 border-t border-slate-100">{s.patientsJoined} patient{s.patientsJoined === 1 ? '' : 's'} also joined from your link (patients are never named).</p>}
        </section>
      )}
    </div>
  );
}
