import { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Loader2, Send, X } from 'lucide-react';
import { crmApi, NOTIFY_LINKS, type RoleGroup } from '@/lib/crm';

const firstName = (n: string) => n.replace(/^\s*(dr\.?\s+)+/i, '').trim().split(/\s+/)[0] || 'there';

/** Write a short message that lands in one person's bell inside Vyasa. */
export function NotifySheet({ person, onClose, onSent }: {
  person: { id: number; name: string; group: RoleGroup };
  onClose: () => void;
  onSent?: (title: string) => void;
}) {
  const links = NOTIFY_LINKS[person.group];
  // Pharmacies and labs are businesses: greet them by their full name.
  const callName = person.group === 'pharmacy' || person.group === 'lab' ? person.name : firstName(person.name);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState(`Hi ${callName}, `);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [devices, setDevices] = useState<number | null>(null);
  const [push, setPush] = useState(true);
  useEffect(() => {
    let alive = true;
    crmApi.alerts(person.id).then(r => { if (alive) setDevices(r.devices); }).catch(() => { if (alive) setDevices(0); });
    return () => { alive = false; };
  }, [person.id]);
  const ready = title.trim().length >= 2 && message.trim().length >= 2;

  async function send() {
    setBusy(true); setError('');
    try {
      await crmApi.notify(person.id, { title: title.trim(), message: message.trim(), link, push: push && !!devices });
      setSent(true);
      onSent?.(title.trim());
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={`Message ${person.name}`}>
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Bell className="w-5 h-5" /></span>
          <div className="flex-1 min-w-0">
            <h2 className="font-bold text-slate-900">Message in the bell</h2>
            <p className="text-xs text-slate-500 truncate">To {person.name} · shows in their Vyasa notifications</p>
          </div>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        {sent ? (
          <div className="text-center py-6 space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="font-semibold text-slate-900">Sent to {callName}'s bell{push && devices ? ' and phone' : ''}</p>
            <p className="text-xs text-slate-500">It stays there until they clear it.</p>
            <button type="button" className="btn-secondary btn-sm" onClick={onClose}>Done</button>
          </div>
        ) : (
          <>
            <label className="block text-xs font-semibold text-slate-500">Title
              <input className="input mt-1" maxLength={120} placeholder="e.g. Your reports are ready to share" value={title} onChange={e => setTitle(e.target.value)} autoFocus /></label>
            <label className="block text-xs font-semibold text-slate-500">Message
              <textarea className="input mt-1 min-h-[96px]" maxLength={500} value={message} onChange={e => setMessage(e.target.value)} /></label>
            <label className="block text-xs font-semibold text-slate-500">Tapping it opens
              <select className="input mt-1" value={link} onChange={e => setLink(e.target.value)}>
                <option value="">Nothing — just a message</option>
                {links.map(([u, l]) => <option key={u} value={u}>{l}</option>)}
              </select></label>

            <label className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 ${devices ? 'border-slate-200 cursor-pointer' : 'border-slate-100 bg-slate-50'}`}>
              <input type="checkbox" className="mt-0.5" checked={push && !!devices} disabled={!devices} onChange={e => setPush(e.target.checked)} />
              <span className="text-xs">
                <span className="block font-semibold text-slate-800">Also alert their phone</span>
                <span className="block text-slate-500">{devices == null ? 'Checking…' : devices ? `Alerts are on for ${devices} of their device${devices === 1 ? '' : 's'}` : "They haven't switched phone alerts on — it will wait in their bell"}</span>
              </span>
            </label>
            <div>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">How it looks</div>
              <div className="rounded-xl border border-slate-200 px-3 py-2.5">
                <div className="text-sm font-semibold text-slate-900">{title.trim() || 'Title'}</div>
                <div className="text-xs text-slate-600 line-clamp-3 whitespace-pre-line">{message.trim() || 'Your message…'}</div>
              </div>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="button" className="btn-primary w-full justify-center" disabled={!ready || busy} onClick={() => { void send(); }}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send to {callName}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
