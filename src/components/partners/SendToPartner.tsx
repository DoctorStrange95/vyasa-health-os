import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FlaskConical, Handshake, Loader2, Pill, Send, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { doctorPartnersApi, doneLabel, SENT_STATUS, type PartnerKind, type PartnerLink } from '@/lib/doctorPartners';
import { benchApi } from '@/lib/labBench';

const HOW: Record<PartnerKind, [string, string][]> = {
  pharmacy: [['pickup', 'Patient picks up'], ['delivery', 'Home delivery']],
  lab: [['visit', 'Patient visits the lab'], ['home_collection', 'Sample collected at home']],
};

/**
 * Send this prescription's medicines to a partner pharmacy, or its tests to a
 * partner lab — only after the patient agrees. Shows what was already sent.
 */
export function SendToPartner({ visitId, hasDrugs, hasTests, patientName, patientPhone, onClose, onSent }: {
  visitId: string; hasDrugs: boolean; hasTests: boolean; patientName: string; patientPhone?: string; onClose: () => void;
  /** After a send — e.g. to add the line to the printed prescription. */
  onSent?: () => void;
}) {
  const [links, setLinks] = useState<PartnerLink[] | null>(null);
  const [sent, setSent] = useState<Awaited<ReturnType<typeof doctorPartnersApi.forVisit>>>([]);
  const [kind, setKind] = useState<PartnerKind>(hasDrugs ? 'pharmacy' : 'lab');
  const [linkId, setLinkId] = useState<number | null>(null);
  const [how, setHow] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState((patientPhone ?? '').replace(/\D/g, '').slice(-10));
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  // The clinic's own lab: tests go to its work list (no outside order, no consent step — same clinic).
  const [ownLab, setOwnLab] = useState<{ lab: boolean; name: string } | null>(null);
  const [urgent, setUrgent] = useState(false);
  const [ownSent, setOwnSent] = useState(false);

  useEffect(() => {
    let alive = true;
    doctorPartnersApi.load().then(d => { if (alive) setLinks(d.links); }).catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'Could not load your partners'); });
    doctorPartnersApi.forVisit(visitId).then(r => { if (alive) setSent(r); }).catch(() => {});
    benchApi.hasLab().then(r => { if (alive) setOwnLab(r); }).catch(() => { if (alive) setOwnLab({ lab: false, name: '' }); });
    return () => { alive = false; };
  }, [visitId]);

  // The clinic's own lab account is reached through its work list instead, so it is not listed twice.
  const options = useMemo(() => (links ?? []).filter(l => l.kind === kind && (l.live || l.status === 'linked') && !(kind === 'lab' && ownLab?.lab && l.ownClinic)), [links, kind, ownLab]);
  const chosen = options.find(l => l.id === linkId) ?? options.find(l => l.live) ?? null;
  const ways = HOW[kind].filter(([k]) => chosen?.homeService || (k !== 'delivery' && k !== 'home_collection'));
  const way = ways.some(([k]) => k === how) ? how : ways[0]?.[0] ?? '';
  const atHome = way === 'delivery' || way === 'home_collection';
  const already = sent.find(s => s.kind === kind && !['declined', 'cancelled'].includes(s.status));
  const nothing = kind === 'pharmacy' ? !hasDrugs : !hasTests;

  async function sendToOwnLab() {
    setBusy(true); setErr('');
    try {
      const r = await benchApi.send(visitId, urgent);
      setOwnSent(true);
      setDone(`${r.sent} test${r.sent === 1 ? '' : 's'} sent to ${ownLab?.name || 'the lab'}. The lab has been told; the results come to this patient's record when the lab approves them.`);
      onSent?.();
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Could not send';
      setErr(/Save the prescription first/.test(m) ? 'The prescription is still saving — try again in a few seconds.' : m);
    } finally { setBusy(false); }
  }

  async function send() {
    if (!chosen) return;
    if (!consent) { setErr(`Tick that ${patientName || 'the patient'} agreed`); return; }
    setBusy(true); setErr('');
    try {
      await doctorPartnersApi.send({ linkId: chosen.id, visitId, fulfilment: way, address: atHome ? address : undefined, phone, note, consent: true });
      setDone(`Sent to ${chosen.name}. You'll be told when it's ${kind === 'lab' ? 'done and the report is in' : 'dispensed'}.`);
      setSent(await doctorPartnersApi.forVisit(visitId).catch(() => sent));
      onSent?.();
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Could not send';
      setErr(/Save the prescription first/.test(m) ? 'The prescription is still saving — try again in a few seconds.' : m);
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[92svh] flex flex-col shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Send className="w-5 h-5 text-teal-600" /> Send to pharmacy / lab</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-3">
          <div className="flex rounded-xl bg-slate-100 p-1">
            {(['pharmacy', 'lab'] as const).map(k => (
              <button key={k} type="button" onClick={() => { setKind(k); setLinkId(null); setErr(''); setDone(''); }}
                className={cn('flex-1 rounded-lg py-1.5 text-sm font-semibold inline-flex items-center justify-center gap-1.5', kind === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>
                {k === 'lab' ? <FlaskConical className="w-4 h-4" /> : <Pill className="w-4 h-4" />}{k === 'lab' ? 'Tests → lab' : 'Medicines → pharmacy'}
              </button>
            ))}
          </div>

          {sent.filter(s => s.kind === kind).map(s => (
            <div key={s.id} className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-sm flex items-center justify-between gap-2">
              <span>Sent to <b>{s.partnerName}</b></span>
              <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', (SENT_STATUS[s.status] ?? SENT_STATUS.sent)[1])}>{doneLabel(s)}</span>
            </div>
          ))}

          {done && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900 flex gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 flex-none" />{done}</div>}

          {kind === 'lab' && ownLab?.lab && hasTests && !ownSent && (
            <div className="rounded-xl border border-teal-300 bg-teal-50/50 p-3 space-y-2">
              <div className="text-sm"><b>{ownLab.name || 'Our lab'}</b> <span className="text-xs text-slate-500">· this clinic’s lab</span></div>
              <p className="text-xs text-slate-600">The tests are already on the lab’s list as “Ordered”. Send them to have the sample collected now.</p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
                  <input type="checkbox" className="w-4 h-4 accent-red-600" checked={urgent} onChange={e => setUrgent(e.target.checked)} /> Urgent
                </label>
                <button type="button" className="btn-primary btn-sm ml-auto" disabled={busy} onClick={sendToOwnLab}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send to our lab
                </button>
              </div>
            </div>
          )}
          {kind === 'lab' && ownLab?.lab && hasTests && !ownSent && links && options.length > 0 && !done && !already && (
            <p className="text-xs font-semibold text-slate-500 pt-1">Or send to another lab</p>
          )}

          {!links && !err && <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
          {links && nothing && <p className="text-sm text-slate-600">This prescription has no {kind === 'lab' ? 'tests' : 'medicines'}.</p>}
          {links && !nothing && !already && !done && (
            !options.length ? (kind === 'lab' && ownLab?.lab ? null :
              <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center space-y-2">
                <Handshake className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm text-slate-600">Add the {kind} you work with — it takes a minute.</p>
                <Link to="/app/partners" className="btn-primary btn-sm inline-flex" onClick={onClose}>Add your {kind}</Link>
              </div>
            ) : (
              <>
                <div>
                  <span className="label">{kind === 'lab' ? 'Lab' : 'Pharmacy'}</span>
                  <div className="space-y-1.5">
                    {options.map(l => (
                      <label key={l.id} className={cn('flex items-center gap-2 rounded-xl border p-2.5 text-sm', !l.live && 'opacity-60', chosen?.id === l.id ? 'border-teal-400 bg-teal-50/50' : 'border-slate-200')}>
                        <input type="radio" name="partner" disabled={!l.live} checked={chosen?.id === l.id} onChange={() => setLinkId(l.id)} />
                        <span className="flex-1 min-w-0"><b>{l.name}</b>{l.address ? <span className="text-xs text-slate-500"> · {l.address}</span> : null}</span>
                        {l.live && <span className={cn('text-[11px] font-semibold', l.verified ? 'text-emerald-700' : 'text-amber-700')}>{l.verified ? 'Verified' : 'Unverified'}</span>}
                      </label>
                    ))}
                  </div>
                </div>
                {chosen && (
                  <>
                    <div>
                      <span className="label">How</span>
                      <div className="flex flex-wrap gap-1.5">
                        {ways.map(([k, label]) => (
                          <button key={k} type="button" onClick={() => setHow(k)}
                            className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold', way === k ? 'border-teal-400 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600')}>{label}</button>
                        ))}
                      </div>
                    </div>
                    {atHome && <div><label className="label" htmlFor="stp-addr">Patient's address</label><input id="stp-addr" className="input" value={address} onChange={e => setAddress(e.target.value)} /></div>}
                    <div><label className="label" htmlFor="stp-phone">Patient's mobile</label><input id="stp-phone" className="input" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} /></div>
                    <div><label className="label" htmlFor="stp-note">Note to them <span className="font-normal text-slate-400">(optional)</span></label><input id="stp-note" className="input" value={note} onChange={e => setNote(e.target.value)} placeholder={kind === 'lab' ? 'e.g. Fasting sample' : 'e.g. Substitute brand is fine'} /></div>
                    <label className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
                      <input type="checkbox" className="w-4 h-4 mt-0.5" checked={consent} onChange={e => { setConsent(e.target.checked); setErr(''); }} />
                      <span><b>{patientName || 'The patient'} agreed</b> to send {kind === 'lab' ? 'their tests' : 'this prescription'} to {chosen.name}. They can always choose another {kind}.</span>
                    </label>
                  </>
                )}
              </>
            )
          )}
          {err && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{err}</div>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>{done ? 'Done' : 'Cancel'}</button>
          {!done && !already && !nothing && chosen && (
            <button type="button" className="btn-primary" disabled={busy} onClick={() => { void send(); }}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send</button>
          )}
        </div>
      </div>
    </div>
  );
}
