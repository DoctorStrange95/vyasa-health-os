import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Home, Loader2, LocateFixed, MapPin, Phone } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import {
  FULFIL_LABEL, ORDERS_CHANGED, medicineLine, ordersApi,
  type Fulfilment, type NearbyPartner, type OrderKind, type RecordVisit,
} from '@/lib/portal';

/**
 * The patient sends a prescription's medicines to a pharmacy, or its tests to
 * a lab: pick a verified one nearby, say how they want it, and send. The
 * pharmacy/lab replies with a price in "My orders".
 */
export function OrderSheet({ kind, visit, defaultPhone, onClose }: {
  kind: OrderKind; visit: RecordVisit; defaultPhone: string; onClose: () => void;
}) {
  const lab = kind === 'lab';
  const [where, setWhere] = useState<{ lat?: number; lng?: number; city?: string; pincode?: string }>({});
  const [cityInput, setCityInput] = useState('');
  const [list, setList] = useState<NearbyPartner[] | null>(null);
  const [tests, setTests] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState<NearbyPartner | null>(null);
  const [fulfilment, setFulfilment] = useState<Fulfilment>(lab ? 'visit' : 'pickup');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState(defaultPhone.replace(/\D/g, '').slice(-10));
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState('');

  const search = useCallback(async (q: typeof where) => {
    setLoading(true); setError('');
    try {
      const r = await ordersApi.nearby({ kind, visitId: visit.id, ...q });
      setList(r.partners); setTests(r.requestedTests);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not search'); setList([]); }
    finally { setLoading(false); }
  }, [kind, visit.id]);

  // First search: around the city on the patient's account.
  useEffect(() => {
    let alive = true;
    ordersApi.nearby({ kind, visitId: visit.id })
      .then(r => { if (alive) { setList(r.partners); setTests(r.requestedTests); } })
      .catch(e => { if (alive) { setError(e instanceof Error ? e.message : 'Could not search'); setList([]); } });
    return () => { alive = false; };
  }, [kind, visit.id]);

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

  function choose(p: NearbyPartner) {
    setChosen(p); setError('');
    if (!p.homeService) setFulfilment(lab ? 'visit' : 'pickup');
  }

  const atHome = fulfilment === 'delivery' || fulfilment === 'home_collection';
  async function send() {
    if (!chosen) return;
    if (!/^\d{10}$/.test(phone)) { setError('Enter a 10-digit mobile number'); return; }
    if (atHome && address.trim().length < 8) { setError('Enter the full address, with landmark and pincode'); return; }
    setSending(true); setError('');
    try {
      await ordersApi.create({ kind, partnerId: chosen.id, visitId: visit.id, fulfilment, address: atHome ? address.trim() : '', phone, note: note.trim() });
      setSentTo(chosen.name);
      window.dispatchEvent(new Event(ORDERS_CHANGED));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setSending(false); }
  }

  const title = sentTo ? 'Sent' : lab ? 'Book these tests' : 'Order these medicines';
  const footer = sentTo
    ? <>
        <button type="button" className="btn-secondary" onClick={onClose}>Done</button>
        <Link to="/patient/orders" className="btn-primary" onClick={onClose}>Track in Orders</Link>
      </>
    : chosen
      ? <>
          <button type="button" className="btn-secondary" onClick={() => setChosen(null)}>Back</button>
          <button type="button" className="btn-primary" disabled={sending} onClick={send}>
            {sending && <Loader2 className="w-4 h-4 animate-spin" />} Send to {chosen.name}
          </button>
        </>
      : <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>;

  return (
    <Modal open onClose={onClose} title={title} footer={footer}>
      {sentTo ? (
        <div className="text-center py-4 space-y-2">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <p className="font-semibold text-slate-900">Sent to {sentTo}</p>
          <p className="text-sm text-slate-600">They'll reply with the total price{lab ? ' and a time' : ''}. You'll find it under <b>Orders</b> at the top of every page, and by email.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* What is being ordered */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm">
            <div className="text-xs text-slate-500 mb-1">From {visit.doctorName}'s prescription · {new Date(visit.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
            {lab
              ? <div className="flex flex-wrap gap-1.5">{tests.map(t => <span key={t} className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-xs font-semibold">{t}</span>)}</div>
              : <ul className="space-y-0.5">{visit.drugs.map((d, i) => <li key={i} className="text-slate-800">{medicineLine(d)}</li>)}</ul>}
          </div>

          {!chosen ? (
            <>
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
                <p className="text-sm text-slate-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  No verified {lab ? 'labs' : 'pharmacies'} found {where.lat != null ? 'near your location' : where.city || where.pincode ? `for “${where.city || where.pincode}”` : 'in your city'} yet. Try another city or pincode.
                </p>
              )}
              {!loading && list && list.length > 0 && (
                <div className="space-y-2 max-h-[46vh] overflow-y-auto pr-1">
                  {list.map(p => (
                    <button key={p.id} type="button" onClick={() => choose(p)}
                      className="w-full text-left rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 p-3 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{p.name}</div>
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
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-teal-300 bg-teal-50/50 p-3">
                <div className="font-semibold text-slate-900">{chosen.name}</div>
                <div className="text-xs text-slate-600">{[chosen.address, chosen.city].filter(Boolean).join(', ')}</div>
                {chosen.phone && <a href={`tel:${chosen.phone}`} className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1 mt-1"><Phone className="w-3 h-3" /> {chosen.phone}</a>}
              </div>
              <div>
                <span className="label">How do you want it?</span>
                <div className="grid grid-cols-2 gap-2">
                  {(lab ? ['visit', 'home_collection'] : ['pickup', 'delivery'] as Fulfilment[]).map(f => {
                    const home = f === 'delivery' || f === 'home_collection';
                    const off = home && !chosen.homeService;
                    return (
                      <button key={f} type="button" disabled={off} aria-pressed={fulfilment === f} onClick={() => setFulfilment(f as Fulfilment)}
                        className={cn('rounded-xl border p-3 text-sm font-semibold text-left disabled:opacity-40',
                          fulfilment === f ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-700')}>
                        {FULFIL_LABEL[f as Fulfilment]}
                        {off && <span className="block text-[11px] font-normal">Not offered here</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              {atHome && (
                <div>
                  <label className="label" htmlFor="ord-addr">Address</label>
                  <textarea id="ord-addr" className="input min-h-[70px]" placeholder="House, street, landmark, pincode" value={address} onChange={e => setAddress(e.target.value)} />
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
              <p className="text-xs text-slate-500">{chosen.name} will see {lab ? 'the tests' : 'this prescription'}, your name, age and phone{atHome ? ' and address' : ''} — nothing else from your records. You pay them directly.</p>
            </>
          )}
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        </div>
      )}
    </Modal>
  );
}
