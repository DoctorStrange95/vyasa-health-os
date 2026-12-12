import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, FlaskConical, Handshake, Loader2, Mail, MessageCircle, Pill, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ago } from '@/lib/crm';
import { doctorPartnersApi, doneLabel, SENT_STATUS, type PartnerKind, type PartnerLink, type SentOrder } from '@/lib/doctorPartners';

/** Where a partner stands, in words. */
function linkState(l: PartnerLink): { text: string; tone: string; Icon: typeof Clock } {
  if (l.live) return { text: 'Linked — you can send', tone: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 };
  if (l.status === 'linked') return { text: 'Joined — waiting for licence check', tone: 'bg-amber-100 text-amber-800', Icon: ShieldCheck };
  if (l.status === 'requested') return { text: 'Waiting for them to accept', tone: 'bg-amber-100 text-amber-800', Icon: Clock };
  if (l.status === 'declined') return { text: 'Declined', tone: 'bg-slate-100 text-slate-600', Icon: X };
  return { text: 'Invited — not joined yet', tone: 'bg-sky-100 text-sky-800', Icon: Mail };
}

/** The pharmacies and labs this doctor works with, and everything sent to them. */
export default function PartnersPage() {
  const [data, setData] = useState<{ links: PartnerLink[]; orders: SentOrder[] } | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<PartnerKind | null>(null);
  const [shared, setShared] = useState<{ name: string; whatsapp: string } | null>(null);
  const [toast, setToast] = useState('');
  const load = useCallback(() => {
    doctorPartnersApi.load().then(d => { setData(d); setError(''); }).catch(e => setError(e instanceof Error ? e.message : 'Could not load'));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }, [toast]);

  async function act(fn: () => Promise<unknown>, done: string) {
    try { await fn(); setToast(done); load(); } catch (e) { setToast(e instanceof Error ? e.message : 'Something went wrong'); }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Handshake className="w-6 h-6 text-teal-600" /> Pharmacy & lab partners</h1>
          <p className="page-subtitle">Work with the pharmacy and lab you already trust. Send a prescription's medicines or tests to them in one tap — with your patient's agreement — and see when they're dispensed or the report is ready.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setAdding('lab')}><FlaskConical className="w-4 h-4" /> Add a lab</button>
          <button type="button" className="btn-primary" onClick={() => setAdding('pharmacy')}><Pill className="w-4 h-4" /> Add a pharmacy</button>
        </div>
      </div>

      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>}
      {!data && !error && <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>}

      {data && (
        <>
          {!data.links.length && (
            <div className="rounded-3xl bg-white border border-slate-200 p-6 space-y-3">
              <div className="font-semibold text-slate-900">How it works</div>
              <ol className="grid md:grid-cols-3 gap-3 text-sm">
                {[
                  ['Add them', 'Name, mobile and email of your pharmacy or lab. We invite them — on Vyasa already, they just accept.'],
                  ['Send from the prescription', 'After the consultation, tap “Send to pharmacy / lab”, confirm your patient agreed, done.'],
                  ['Follow it', 'They mark it accepted, ready, dispensed — labs upload the report into your patient’s record.'],
                ].map(([t, d], i) => (
                  <li key={t} className="rounded-2xl border border-slate-200 p-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-bold inline-flex items-center justify-center">{i + 1}</span>
                    <div className="font-semibold text-slate-900 mt-1.5">{t}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{d}</p>
                  </li>
                ))}
              </ol>
              <p className="text-xs text-slate-500">Your patient can always choose another pharmacy or lab. No commissions pass through Vyasa.</p>
            </div>
          )}

          {data.links.length > 0 && (
            <section className="grid md:grid-cols-2 gap-3">
              {data.links.map(l => {
                const st = linkState(l);
                const Icon = l.kind === 'lab' ? FlaskConical : Pill;
                return (
                  <div key={l.id} className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
                    <div className="flex items-start gap-3">
                      <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Icon className="w-5 h-5" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 truncate">{l.name}</div>
                        <div className="text-xs text-slate-500">{l.kind === 'lab' ? 'Lab' : 'Pharmacy'} · {l.phone}{l.address ? ` · ${l.address}` : ''}</div>
                      </div>
                      <button type="button" className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600" aria-label={`Remove ${l.name}`}
                        onClick={() => { if (window.confirm(`Remove ${l.name} from your partners?`)) void act(() => doctorPartnersApi.remove(l.id), 'Removed'); }}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5', st.tone)}><st.Icon className="w-3 h-3" /> {st.text}</span>
                    {(l.status === 'invited' || l.status === 'requested') && (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-secondary btn-sm" onClick={() => void act(() => doctorPartnersApi.resend(l.id), `Invite sent again to ${l.email}`)}><Mail className="w-3.5 h-3.5" /> Email again</button>
                        <a className="btn-secondary btn-sm !text-emerald-700" target="_blank" rel="noreferrer"
                          href={`https://wa.me/91${l.phone}?text=${encodeURIComponent(`Hello ${l.name}, I'd like to send my patients' ${l.kind === 'lab' ? 'test orders' : 'prescriptions'} to you through Vyasa. ${l.inviteLink ? `Join here (free): ${l.inviteLink}` : 'Please accept my request in your Vyasa app: https://app.vyasaa.com/partner'}`)}`}>
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp them
                        </a>
                        {l.inviteLink && <button type="button" className="btn-secondary btn-sm" onClick={() => { void navigator.clipboard.writeText(l.inviteLink).then(() => setToast('Invite link copied')); }}><Copy className="w-3.5 h-3.5" /> Copy link</button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          <section className="rounded-3xl bg-white border border-slate-200 p-4">
            <h2 className="font-bold text-slate-900 mb-2">Sent to partners</h2>
            {!data.orders.length
              ? <p className="text-sm text-slate-500 py-4">Nothing sent yet. After a consultation, open the prescription and tap <b>Send to pharmacy / lab</b>.</p>
              : (
                <div className="divide-y divide-slate-100">
                  {data.orders.map(o => (
                    <div key={o.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      {o.kind === 'lab' ? <FlaskConical className="w-4 h-4 text-teal-600" /> : <Pill className="w-4 h-4 text-teal-600" />}
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900">{o.patientName || 'Patient'} <span className="font-normal text-slate-500">→ {o.partnerName}</span></div>
                        <div className="text-xs text-slate-500">
                          {o.items} {o.kind === 'lab' ? 'test' : 'medicine'}{o.items === 1 ? '' : 's'} · sent {ago(o.createdAt)}{o.price != null ? ` · ₹${o.price}` : ''}{o.slot ? ` · ${o.slot}` : ''}{o.note ? ` · “${o.note}”` : ''}
                        </div>
                      </div>
                      <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', (SENT_STATUS[o.status] ?? SENT_STATUS.sent)[1])}>{doneLabel(o)}</span>
                    </div>
                  ))}
                </div>
              )}
          </section>
        </>
      )}

      {adding && <AddPartner kind={adding} onClose={() => setAdding(null)} onAdded={(name, whatsapp) => { setAdding(null); setShared({ name, whatsapp }); load(); }} />}
      {shared && (
        <div className="fixed inset-0 z-[65] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={() => setShared(null)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl p-5 space-y-3" onClick={e => e.stopPropagation()}>
            <h2 className="font-bold text-slate-900">Invite sent to {shared.name}</h2>
            <p className="text-sm text-slate-600">We emailed them. Send it on WhatsApp too — it's quicker:</p>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 whitespace-pre-wrap">{shared.whatsapp}</div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn-secondary justify-center" onClick={() => { void navigator.clipboard.writeText(shared.whatsapp).then(() => setToast('Message copied')); }}><Copy className="w-4 h-4" /> Copy</button>
              <a className="btn-primary justify-center" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(shared.whatsapp)}`}><MessageCircle className="w-4 h-4" /> WhatsApp</a>
            </div>
            <button type="button" className="btn-secondary w-full justify-center" onClick={() => setShared(null)}>Done</button>
          </div>
        </div>
      )}
      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] rounded-xl px-4 py-2.5 text-sm font-semibold shadow-lg bg-slate-900 text-white">{toast}</div>}
    </div>
  );
}

function AddPartner({ kind, onClose, onAdded }: { kind: PartnerKind; onClose: () => void; onAdded: (name: string, whatsapp: string) => void }) {
  const [f, setF] = useState({ name: '', phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const what = kind === 'lab' ? 'lab' : 'pharmacy';
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await doctorPartnersApi.add({ kind, ...f }); onAdded(r.link.name, r.whatsapp); }
    catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Could not add'); }
    finally { setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Plus className="w-5 h-5 text-teal-600" /> Add your {what}</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div><label className="label" htmlFor="dp-name">{kind === 'lab' ? 'Lab' : 'Pharmacy'} name</label><input id="dp-name" className="input" value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} placeholder={kind === 'lab' ? 'e.g. City Diagnostics' : 'e.g. Apollo Pharmacy, Lake Road'} /></div>
          <div><label className="label" htmlFor="dp-phone">Mobile</label><input id="dp-phone" className="input" inputMode="tel" value={f.phone} onChange={e => setF(x => ({ ...x, phone: e.target.value }))} placeholder="10 digits" /></div>
          <div><label className="label" htmlFor="dp-email">Email <span className="font-normal text-slate-400">(the invite goes here)</span></label><input id="dp-email" type="email" className="input" value={f.email} onChange={e => setF(x => ({ ...x, email: e.target.value }))} /></div>
          <p className="text-xs text-slate-500">Already on Vyasa? They get a request to accept. New? They get a 2-minute sign-up with their licence. You can send once Vyasa has checked it.</p>
          {err && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{err}</div>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Invite</button>
        </div>
      </form>
    </div>
  );
}
