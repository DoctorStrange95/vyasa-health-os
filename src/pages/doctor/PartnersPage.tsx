import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, CheckCircle2, Clock, Copy, FlaskConical, Handshake, Loader2, Mail, MessageCircle, Pill, Plus, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ago } from '@/lib/crm';
import { doctorPartnersApi, doneLabel, SENT_STATUS, type FoundPartner, type PartnerKind, type PartnerLink, type SentOrder } from '@/lib/doctorPartners';

/** Where a partner stands, in words. */
function linkState(l: PartnerLink): { text: string; tone: string; Icon: typeof Clock } {
  if (l.live && !l.opened) return { text: "Linked — hasn't opened the link yet", tone: 'bg-sky-100 text-sky-800', Icon: Mail };
  if (l.live) return { text: 'Linked — you can send', tone: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 };
  if (l.status === 'requested') return { text: 'Waiting for them to accept', tone: 'bg-amber-100 text-amber-800', Icon: Clock };
  if (l.status === 'asked') return { text: 'Wants to work with you', tone: 'bg-indigo-100 text-indigo-800', Icon: Handshake };
  if (l.status === 'declined') return { text: 'Declined', tone: 'bg-slate-100 text-slate-600', Icon: X };
  return { text: 'Invited — not joined yet', tone: 'bg-sky-100 text-sky-800', Icon: Mail };
}

const Verified = ({ ok }: { ok: boolean }) => ok
  ? <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700"><BadgeCheck className="w-3.5 h-3.5" /> Verified</span>
  : <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700" title="Vyasa hasn't checked their licence yet"><ShieldCheck className="w-3.5 h-3.5" /> Unverified</span>;

/** The pharmacies and labs this doctor works with, and everything sent to them. */
export default function PartnersPage() {
  const [data, setData] = useState<{ links: PartnerLink[]; orders: SentOrder[] } | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<PartnerKind | null>(null);
  const [shared, setShared] = useState<{ name: string; whatsapp: string } | null>(null);
  const [toast, setToast] = useState('');
  const [kind, setKind] = useState<PartnerKind>('pharmacy');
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
          <p className="page-subtitle hidden sm:block">Work with the pharmacy and lab you already trust. Send a prescription's medicines or tests to them in one tap — with your patient's agreement — and see when they're dispensed or the report is ready.</p>
          <p className="page-subtitle sm:hidden">Send medicines and tests to pharmacies and labs you trust, in one tap — with your patient's agreement.</p>
        </div>

      </div>

      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>}
      {!data && !error && <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>}

      {data && (
        <>
          {data.links.filter(l => l.status === 'asked').map(l => (
            <div key={l.id} className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3 flex flex-wrap items-center gap-3">
              <Handshake className="w-5 h-5 text-indigo-600" />
              <div className="flex-1 min-w-0 text-sm"><b>{l.name}</b> <Verified ok={l.verified} /><div className="text-xs text-slate-600">would like to receive your {l.kind === 'lab' ? 'test orders' : 'prescriptions'}{l.address ? ` · ${l.address}` : ''}</div></div>
              <button type="button" className="btn-primary btn-sm" onClick={() => void act(() => doctorPartnersApi.answer(l.id, true), `Linked with ${l.name}`)}>Accept</button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => void act(() => doctorPartnersApi.answer(l.id, false), 'Declined')}>Decline</button>
            </div>
          ))}

          {/* One switch for both lists: your partners first, then finding more. */}
          <div className="flex rounded-xl bg-slate-100 p-1 w-full sm:w-auto sm:inline-flex">
            {(['pharmacy', 'lab'] as const).map(k => {
              const n = data.links.filter(l => l.kind === k && l.status !== 'asked' && l.status !== 'declined').length;
              return (
                <button key={k} type="button" onClick={() => setKind(k)}
                  className={cn('flex-1 sm:flex-none rounded-lg px-4 py-2 text-sm font-semibold inline-flex items-center justify-center gap-1.5', kind === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>
                  {k === 'lab' ? <FlaskConical className="w-4 h-4" /> : <Pill className="w-4 h-4" />}{k === 'lab' ? 'Labs' : 'Pharmacies'}
                  {n > 0 && <span className="text-[11px] font-bold rounded-full bg-teal-100 text-teal-800 px-1.5">{n}</span>}
                </button>
              );
            })}
          </div>

          <section className="space-y-2">
            <h2 className="font-bold text-slate-900">Your {kind === 'lab' ? 'labs' : 'pharmacies'}</h2>
            {(() => {
              const mine = data.links.filter(l => l.kind === kind && l.status !== 'asked');
              if (!mine.length) return <p className="text-sm text-slate-500 rounded-2xl border border-dashed border-slate-300 p-4">No {kind === 'lab' ? 'lab' : 'pharmacy'} yet — find one below, or invite yours.</p>;
              return (
                <div className="grid md:grid-cols-2 gap-3">
                  {mine.map(l => {
                    const st = linkState(l);
                    const Icon = l.kind === 'lab' ? FlaskConical : Pill;
                    return (
                      <div key={l.id} className="rounded-2xl bg-white border border-slate-200 p-3 sm:p-4">
                        <div className="flex items-start gap-3">
                          <span className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Icon className="w-4.5 h-4.5" /></span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="font-semibold text-slate-900 break-words">{l.name}</span>
                              {(l.live || l.status === 'requested') && <Verified ok={l.verified} />}
                            </div>
                            {l.ownClinic && <div className="text-[11px] font-semibold text-indigo-700">Your clinic's own {l.kind === 'lab' ? 'lab' : 'pharmacy'}</div>}
                            {!l.ownClinic && l.viaClinic && <div className="text-[11px] font-semibold text-indigo-700">Linked by your hospital / clinic</div>}
                            <div className="text-xs text-slate-500 line-clamp-2">{l.phone}{l.address ? ` · ${l.address}` : ''}</div>
                            <span className={cn('mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5', st.tone)}><st.Icon className="w-3 h-3" /> {st.text}</span>
                          </div>
                          {!l.ownClinic && !l.viaClinic && <button type="button" className="p-2 -m-1 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 flex-none" aria-label={`Remove ${l.name}`}
                            onClick={() => { if (window.confirm(`Remove ${l.name} from your partners?`)) void act(() => doctorPartnersApi.remove(l.id), 'Removed'); }}>
                            <Trash2 className="w-4 h-4" />
                          </button>}
                        </div>
                        {l.live && !l.ownClinic && !l.viaClinic && (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <button type="button" className="btn-secondary btn-sm !text-emerald-700 flex-1 sm:flex-none justify-center" onClick={() => {
                              void doctorPartnersApi.resend(l.id).then(r => { setShared({ name: l.name, whatsapp: r.whatsapp }); load(); }).catch(e => setToast(e instanceof Error ? e.message : 'Could not resend'));
                            }}><MessageCircle className="w-3.5 h-3.5" /> {l.passwordSet ? 'Send sign-in link' : 'Send login link again'}</button>
                          </div>
                        )}
                        {(l.status === 'invited' || l.status === 'requested') && (
                          <div className="mt-2.5 grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                            <button type="button" className="btn-secondary btn-sm justify-center" onClick={() => void act(() => doctorPartnersApi.resend(l.id), `Invite sent again to ${l.email}`)}><Mail className="w-3.5 h-3.5" /> Email again</button>
                            <a className="btn-secondary btn-sm !text-emerald-700 justify-center" target="_blank" rel="noreferrer"
                              href={`https://wa.me/91${l.phone}?text=${encodeURIComponent(`Hello ${l.name}, I'd like to send my patients' ${l.kind === 'lab' ? 'test orders' : 'prescriptions'} to you through Vyasa. ${l.inviteLink ? `Join here (free): ${l.inviteLink}` : 'Please accept my request in your Vyasa app: https://app.vyasaa.com/partner'}`)}`}>
                              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                            </a>
                            {l.inviteLink && <button type="button" className="btn-secondary btn-sm justify-center col-span-2 sm:col-span-1" onClick={() => { void navigator.clipboard.writeText(l.inviteLink).then(() => setToast('Invite link copied')); }}><Copy className="w-3.5 h-3.5" /> Copy link</button>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </section>

          <FindPartners kind={kind} onDone={(m) => { setToast(m); load(); }} onInvite={k => setAdding(k)} />

          {!data.links.length && (
            <div className="rounded-3xl bg-white border border-slate-200 p-6 space-y-3">
              <div className="font-semibold text-slate-900">How it works</div>
              <ol className="grid md:grid-cols-3 gap-3 text-sm">
                {[
                  ['Find or invite them', 'Search the pharmacies and labs on Vyasa and tap Connect — or invite yours by mobile and email. Their login link opens their dashboard in one tap.'],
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
            <p className="text-sm text-slate-600">We emailed them. Send it on WhatsApp too — the link opens their dashboard in one tap, and your prescriptions can already wait there:</p>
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
          <p className="text-xs text-slate-500">They get a login link by email (and WhatsApp from you) that opens their dashboard in one tap — no sign-up form. You can send to them straight away; they show as Unverified until Vyasa checks their licence.</p>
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

/** Search the pharmacies / labs on Vyasa (near the clinic by default) and connect — or invite one that isn't here. */
function FindPartners({ kind, onDone, onInvite }: { kind: PartnerKind; onDone: (msg: string) => void; onInvite: (k: PartnerKind) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ near: string; results: FoundPartner[] } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { doctorPartnersApi.search(kind, q.trim()).then(r => { if (alive) setRes(r); }).catch(() => { if (alive) setRes({ near: '', results: [] }); }); }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [kind, q]);
  async function connect(p: FoundPartner) {
    setBusy(p.id);
    try {
      const r = await doctorPartnersApi.connect(p.id);
      onDone(r.linked ? `Linked with ${p.name}` : `Request sent to ${p.name}`);
      setRes(x => x && { ...x, results: x.results.map(y => (y.id === p.id ? { ...y, linkStatus: r.linked ? 'linked' : 'requested' } : y)) });
    } catch (e) { onDone(e instanceof Error ? e.message : 'Could not connect'); }
    finally { setBusy(null); }
  }
  // Ones you already work with are listed above — here only the ones to connect with (or waiting).
  const found = (res?.results ?? []).filter(p => !p.ownClinic && p.linkStatus !== 'linked');
  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3">
      <h2 className="font-bold text-slate-900">Find more {kind === 'lab' ? 'labs' : 'pharmacies'}</h2>
      <label className="relative block">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input className="input !pl-9 !py-2 text-sm" placeholder="Name, area, pincode or mobile" aria-label={`Find a ${kind}`} value={q} onChange={e => setQ(e.target.value)} />
      </label>
      {res && !q && found.length > 0 && (
        <div className="text-xs text-slate-500">{found[0].nearby ? `On Vyasa near ${res.near} — nearest first` : `None near your clinic yet — showing ${kind === 'lab' ? 'labs' : 'pharmacies'} elsewhere on Vyasa`}</div>
      )}
      {!res && <div className="py-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {res && found.length > 0 && (
        <div className="divide-y divide-slate-100">
          {found.map(p => (
            <div key={p.id} className="py-2.5 flex items-center gap-3">
              {kind === 'lab' ? <FlaskConical className="w-4 h-4 text-teal-600 flex-none" /> : <Pill className="w-4 h-4 text-teal-600 flex-none" />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 text-sm font-semibold text-slate-900"><span className="break-words">{p.name}</span> <Verified ok={p.verified} /></div>
                <div className="text-xs text-slate-500 line-clamp-2">{p.place}{p.homeService ? ` · ${kind === 'lab' ? 'home collection' : 'home delivery'}` : ''}</div>
              </div>
              <div className="flex-none">
              {p.linkStatus === 'requested' ? <span className="text-xs font-semibold text-amber-700">Requested</span>
                : p.linkStatus === 'asked' ? <button type="button" className="btn-primary btn-sm" disabled={busy === p.id} onClick={() => { void connect(p); }}>Accept</button>
                : <button type="button" className="btn-secondary btn-sm" disabled={busy === p.id} onClick={() => { void connect(p); }}>{busy === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Connect</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {res && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-sm pt-1">
          <span className="text-slate-600">{found.length ? 'Not in the list?' : q ? `No ${kind === 'lab' ? 'lab' : 'pharmacy'} found.` : `No other ${kind === 'lab' ? 'labs' : 'pharmacies'} near you on Vyasa yet.`}</span>
          <button type="button" className="btn-primary btn-sm justify-center w-full sm:w-auto" onClick={() => onInvite(kind)}><Mail className="w-3.5 h-3.5" /> Invite yours by mobile & email</button>
        </div>
      )}
    </section>
  );
}
