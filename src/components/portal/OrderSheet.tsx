import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Clock, Home, Loader2, LocateFixed, MapPin, Phone } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { ComingSoon } from './ComingSoon';
import { LocationPicker } from './LocationPicker';
import type { Pin } from '@/lib/maps';
import { cn } from '@/lib/utils';
import {
  FULFIL_LABEL, ORDERS_CHANGED, medicineLine, ordersApi,
  type Fulfilment, type NearbyPartner, type OrderKind, type RecordVisit,
} from '@/lib/portal';

const MAX = 3;

/**
 * The patient sends a prescription's medicines to pharmacies, or its tests to
 * labs: pick up to 3 verified ones nearby, say how they want it, and send.
 * Each replies with a price (and what it has) in Orders; the patient compares
 * and confirms one — the others are closed automatically.
 */
export function OrderSheet({ kind, visit, upload, profileId, defaultPhone, onClose }: {
  kind: OrderKind;
  /** A Vyasa prescription — or, instead, a prescription the patient uploaded. */
  visit?: RecordVisit;
  upload?: { name: string; data: string; preview: string };
  profileId?: string;
  defaultPhone: string; onClose: () => void;
}) {
  const visitId = visit?.id;
  const lab = kind === 'lab';
  const [where, setWhere] = useState<{ lat?: number; lng?: number; city?: string; pincode?: string }>({});
  const [cityInput, setCityInput] = useState('');
  const [list, setList] = useState<NearbyPartner[] | null>(null);
  const [tests, setTests] = useState<string[]>([]);
  const [place, setPlace] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<NearbyPartner[]>([]);
  const [step, setStep] = useState<'pick' | 'details'>('pick');
  const [fulfilment, setFulfilment] = useState<Fulfilment>(lab ? 'visit' : 'pickup');
  const [address, setAddress] = useState('');
  const [pin, setPin] = useState<Pin | null>(null);
  const [phone, setPhone] = useState(defaultPhone.replace(/\D/g, '').slice(-10));
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string[]>([]);

  const search = useCallback(async (q: typeof where) => {
    setLoading(true); setError('');
    try {
      const r = await ordersApi.nearby({ kind, visitId, ...q });
      setList(r.partners); setTests(r.requestedTests); setPlace(r.place ?? '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not search'); setList([]); }
    finally { setLoading(false); }
  }, [kind, visitId]);

  // First search: around the city on the patient's account.
  useEffect(() => {
    let alive = true;
    ordersApi.nearby({ kind, visitId })
      .then(r => { if (alive) { setList(r.partners); setTests(r.requestedTests); setPlace(r.place ?? ''); } })
      .catch(e => { if (alive) { setError(e instanceof Error ? e.message : 'Could not search'); setList([]); } });
    return () => { alive = false; };
  }, [kind, visitId]);

  function useMyLocation() {
    if (!navigator.geolocation) { setError('This browser cannot share your location — type your city or pincode instead'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => { setLocating(false); const q = { lat: pos.coords.latitude, lng: pos.coords.longitude }; setWhere(q); void search(q); },
      () => { setLocating(false); setError('Location was not shared — type your city or pincode instead'); },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  function searchTyped() {
    const t = cityInput.trim();
    const q = /^\d{6}$/.test(t) ? { pincode: t } : { city: t };
    setWhere(q); void search(q);
  }

  const isPicked = (p: NearbyPartner) => picked.some(x => x.id === p.id);
  function toggle(p: NearbyPartner) {
    setError('');
    setPicked(xs => (xs.some(x => x.id === p.id) ? xs.filter(x => x.id !== p.id) : xs.length >= MAX ? xs : [...xs, p]));
  }
  function next() {
    // Home delivery / collection only if every chosen one offers it.
    if (picked.some(p => !p.homeService)) setFulfilment(lab ? 'visit' : 'pickup');
    setStep('details'); setError('');
  }
  const names = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const noHome = picked.filter(p => !p.homeService);
  const many = lab ? 'labs' : 'pharmacies';

  const atHome = fulfilment === 'delivery' || fulfilment === 'home_collection';
  async function send() {
    if (!picked.length) return;
    if (!/^\d{10}$/.test(phone)) { setError('Enter a 10-digit mobile number'); return; }
    if (atHome && address.trim().length < 8) { setError('Enter the full address, with landmark and pincode'); return; }
    setSending(true); setError('');
    try {
      if (upload) {
        await ordersApi.upload({ kind, partnerIds: picked.map(p => p.id), fulfilment, address: atHome ? address.trim() : '', phone, note: note.trim(), profileId, file: { name: upload.name, data: upload.data }, pin: atHome ? pin : null });
      } else if (visit) {
        await ordersApi.create({ kind, partnerIds: picked.map(p => p.id), visitId: visit.id, fulfilment, address: atHome ? address.trim() : '', phone, note: note.trim(), pin: atHome ? pin : null });
      }
      setSentTo(picked.map(p => p.name));
      window.dispatchEvent(new Event(ORDERS_CHANGED));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setSending(false); }
  }

  const title = sentTo.length ? 'Sent' : lab ? 'Book these tests' : 'Order these medicines';
  const footer = sentTo.length
    ? <>
        <button type="button" className="btn-secondary" onClick={onClose}>Done</button>
        <Link to="/patient/orders" className="btn-primary" onClick={onClose}>Track in Orders</Link>
      </>
    : step === 'details'
      ? <>
          <button type="button" className="btn-secondary" onClick={() => setStep('pick')}>Back</button>
          <button type="button" className="btn-primary" disabled={sending} onClick={send}>
            {sending && <Loader2 className="w-4 h-4 animate-spin" />} {picked.length > 1 ? `Ask ${picked.length} ${many} for quotes` : `Send to ${picked[0]?.name ?? ''}`}
          </button>
        </>
      : list && list.length === 0
        ? <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
        : <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!picked.length} onClick={next}>
            {picked.length > 1 ? `Compare ${picked.length} quotes →` : picked.length ? 'Next →' : `Choose ${lab ? 'a lab' : 'a pharmacy'}`}
          </button>
        </>;

  return (
    <Modal open onClose={onClose} title={title} footer={footer}>
      {sentTo.length ? (
        <div className="text-center py-4 space-y-2">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <p className="font-semibold text-slate-900">Sent to {names(sentTo)}</p>
          <p className="text-sm text-slate-600">
            {sentTo.length > 1
              ? <>Each will reply with a price{lab ? ' and a time' : ''} and what they have. Compare them under <b>Orders</b> at the top of every page and choose one — the others are told automatically.</>
              : <>They'll reply with the total price{lab ? ' and a time' : ''}. You'll find it under <b>Orders</b> at the top of every page, and by email.</>}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* What is being ordered */}
          {visit ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm">
              <div className="text-xs text-slate-500 mb-1">From {visit.doctorName}'s prescription · {new Date(visit.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
              {lab
                ? <div className="flex flex-wrap gap-1.5">{tests.map(t => <span key={t} className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-semibold">{t}</span>)}</div>
                : <ul className="space-y-0.5">{visit.drugs.map((d, i) => <li key={i} className="text-slate-800">{medicineLine(d)}</li>)}</ul>}
            </div>
          ) : upload ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm flex items-center gap-3">
              {upload.preview
                ? <img src={upload.preview} alt="Your prescription" className="w-16 h-16 rounded-lg object-cover border border-white" />
                : <span className="w-16 h-16 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-500">PDF</span>}
              <div className="min-w-0"><div className="font-semibold text-slate-900">Your prescription</div><div className="text-xs text-slate-500 truncate">{upload.name} · they read it and reply with a price</div></div>
            </div>
          ) : null}

          {step === 'pick' ? (
            <>
              <p className="text-xs text-slate-600 bg-sky-50 border border-sky-100 rounded-lg px-3 py-2">
                Choose <b>up to {MAX}</b> {many} to compare their prices — you confirm only the one you like.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={useMyLocation} disabled={locating}>
                  {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />} Near my location
                </button>
                <form className="flex gap-2 flex-1 min-w-[220px]" onSubmit={e => { e.preventDefault(); searchTyped(); }}>
                  <input className="input !py-1.5 text-sm" placeholder="Or city / 6-digit pincode" value={cityInput} onChange={e => setCityInput(e.target.value)} aria-label="City or pincode" />
                  <button type="submit" className="btn-secondary btn-sm" disabled={!cityInput.trim()}>Search</button>
                </form>
              </div>
              {(loading || list === null) && <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
              {!loading && list && list.length === 0 && (
                <ComingSoon what={many} place={where.lat != null ? '' : where.city || where.pincode || place}
                  onNotify={() => ordersApi.notifyMe({ kind, ...where })}
                  inviteUrl={`https://app.vyasaa.com/signup/${kind}`}>
                  <p><b>Meanwhile:</b> close this and tap <b>View</b> on the prescription — show it on your phone or print it at any {lab ? 'lab' : 'pharmacy'}.</p>
                  <p>Or search another city or pincode above.</p>
                </ComingSoon>
              )}
              {!loading && list && list.length > 0 && list[0].far && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">No {lab ? 'lab' : 'pharmacy'} on Vyasa near you yet — these are the nearest ones. Check they can serve you before sending.</p>
              )}
              {!loading && list && list.length > 0 && (
                <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
                  {list.map(p => {
                    const on = isPicked(p);
                    const full = !on && picked.length >= MAX;
                    return (
                    <button key={p.id} type="button" onClick={() => toggle(p)} aria-pressed={on} disabled={full}
                      className={cn('w-full text-left rounded-xl border p-3 transition-colors disabled:opacity-50',
                        on ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-400' : 'border-slate-200 hover:border-teal-400 hover:bg-teal-50/40')}>
                      <div className="flex items-start justify-between gap-2">
                        <span className={cn('mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center flex-none', on ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 bg-white')}>
                          {on && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900">{p.name}{p.verified === false && <span className="ml-1.5 text-[10px] font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 align-middle" title="Vyasa hasn't checked this business's licence yet">Unverified</span>}{p.verified && <span className="ml-1.5 text-[10px] font-semibold text-emerald-700 align-middle">✓ Verified</span>}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3 flex-none" />
                            <span className="truncate">{[p.address, p.city].filter(Boolean).join(', ')}</span></div>
                          {p.hours && <div className="text-xs text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> {p.hours}</div>}
                        </div>
                        <div className="text-right flex-none">
                          {p.km != null && <div className="text-sm font-bold text-slate-800">{p.km} km</div>}
                          {p.homeService && <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1 justify-end"><Home className="w-3 h-3" /> {lab ? 'Home collection' : 'Delivers'}</div>}
                        </div>
                      </div>
                      {lab && p.matches.length > 0 && (
                        <div className="mt-2 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                          {p.matches.map(m => (
                            <span key={m.requested}>{m.requested}: {m.price != null ? <b className="text-slate-900">₹{m.price}</b> : <span className="text-amber-700">price on request</span>}</span>
                          ))}
                          {p.knownTotal > 0 && <span className="font-semibold text-slate-900">· ₹{p.knownTotal}{p.missing ? ' + others' : ''}</span>}
                        </div>
                      )}
                    </button>
                    );
                  })}
                </div>
              )}
              {picked.length >= MAX && <p className="text-[11px] text-slate-500">That's {MAX} — untick one to choose another.</p>}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-teal-300 bg-teal-50/50 p-3 space-y-1.5">
                {picked.length > 1 && <div className="text-xs font-semibold text-teal-800">Asking {picked.length} {many} for quotes</div>}
                {picked.map(p => (
                  <div key={p.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{p.name}{p.verified === false && <span className="ml-1.5 text-[10px] font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 align-middle" title="Vyasa hasn't checked this business's licence yet">Unverified</span>}{p.verified && <span className="ml-1.5 text-[10px] font-semibold text-emerald-700 align-middle">✓ Verified</span>}</div>
                      <div className="text-xs text-slate-600 truncate">{[p.address, p.city].filter(Boolean).join(', ')}</div>
                    </div>
                    {p.phone && <a href={`tel:${p.phone}`} className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1 flex-none"><Phone className="w-3 h-3" /> Call</a>}
                  </div>
                ))}
              </div>
              <div>
                <span className="label">How do you want it?</span>
                <div className="grid grid-cols-2 gap-2">
                  {(lab ? ['visit', 'home_collection'] : ['pickup', 'delivery'] as Fulfilment[]).map(f => {
                    const home = f === 'delivery' || f === 'home_collection';
                    const off = home && noHome.length > 0;
                    return (
                      <button key={f} type="button" disabled={off} aria-pressed={fulfilment === f} onClick={() => setFulfilment(f as Fulfilment)}
                        className={cn('rounded-xl border p-3 text-sm font-semibold text-left disabled:opacity-40',
                          fulfilment === f ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-700')}>
                        {FULFIL_LABEL[f as Fulfilment]}
                        {off && <span className="block text-[11px] font-normal">{picked.length > 1 ? `Not offered by ${names(noHome.map(p => p.name))}` : 'Not offered here'}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              {atHome && (
                <div>
                  <label className="label" htmlFor="ord-addr">Address</label>
                  <textarea id="ord-addr" className="input min-h-[70px]" placeholder="House, street, landmark, pincode" value={address} onChange={e => setAddress(e.target.value)} />
                  <div className="mt-2"><LocationPicker value={pin} onChange={setPin} /></div>
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="ord-phone">Mobile number</label>
                  <input id="ord-phone" className="input" inputMode="numeric" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
                </div>
                <div>
                  <label className="label" htmlFor="ord-note">Note (optional)</label>
                  <input id="ord-note" className="input" placeholder={lab ? 'e.g. fasting from 8 pm' : 'e.g. generic is fine'} value={note} onChange={e => setNote(e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-slate-500">{picked.length > 1 ? `These ${picked.length} ${many} each` : picked[0]?.name} will see {upload ? 'your prescription photo' : lab ? 'the tests' : 'this prescription'}, your name, age and phone{atHome ? ' and address' : ''} — nothing else from your records. You pay {picked.length > 1 ? 'only the one you choose' : 'them'}, directly.</p>
            </>
          )}
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        </div>
      )}
    </Modal>
  );
}
