import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Clock, FlaskConical, Home, Loader2, LocateFixed, MapPin, PenLine, Plus, Search, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { ComingSoon } from './ComingSoon';
import { LocationPicker } from './LocationPicker';
import type { Pin } from '@/lib/maps';
import { cn } from '@/lib/utils';
import { FULFIL_LABEL, ORDERS_CHANGED, ordersApi, portalApi, type Fulfilment, type LabWithTests, type PatientProfile } from '@/lib/portal';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const MAX_LABS = 3;
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
/** A rough look-up of a written test in a lab's list (the server does the real match). */
function listPrice(l: LabWithTests, test: string): number | null {
  const w = norm(test);
  if (w.length < 2) return null;
  const hit = l.tests.find(t => { const n = norm(t.name); return n === w || (w.length >= 3 && n.length >= 3 && (n.includes(w) || w.includes(n))); });
  return hit ? hit.price : null;
}

/** The card on the patient's home / orders page that opens "Book lab tests". */
export function BookTestsCard({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={cn('w-full text-left rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-4 flex items-center gap-3 hover:border-indigo-300', className)}>
        <span className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center flex-none"><FlaskConical className="w-5 h-5" /></span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold text-slate-900">Book lab tests</span>
          <span className="block text-xs text-slate-600">Choose tests from a lab near you — see prices, visit or get a home collection.</span>
        </span>
      </button>
      {open && <BookTests onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Tests the patient chooses themselves: nearby labs with their test lists and
 * prices, tick the tests at one lab, say who it's for and how (visit / home
 * collection), and book. Or write any tests needed and send them to up to 3
 * labs, who reply with prices. The lab confirms; it's tracked in Orders.
 */
export function BookTests({ onClose }: { onClose: () => void }) {
  const [where, setWhere] = useState<{ lat?: number; lng?: number; city?: string; pincode?: string }>({});
  const [cityInput, setCityInput] = useState('');
  const [labs, setLabs] = useState<LabWithTests[] | null>(null);
  const [place, setPlace] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [q, setQ] = useState('');
  const [openLab, setOpenLab] = useState<number | null>(null);
  const [labId, setLabId] = useState<number | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [step, setStep] = useState<'pick' | 'details'>('pick');
  // 'list': tick tests from one lab's price list · 'write': any tests, sent to up to 3 labs for quotes.
  const [mode, setMode] = useState<'list' | 'write'>('list');
  const [written, setWritten] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [picks, setPicks] = useState<number[]>([]);
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  const [profileId, setProfileId] = useState('');
  const [accountPhone, setAccountPhone] = useState('');
  const [fulfilment, setFulfilment] = useState<Fulfilment>('visit');
  const [address, setAddress] = useState('');
  const [pin, setPin] = useState<Pin | null>(null);
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [error, setError] = useState('');

  const search = useCallback(async (w: typeof where) => {
    setLoading(true); setError('');
    try { const r = await ordersApi.labs(w); setLabs(r.labs); setPlace(r.place ?? ''); setOpenLab(r.labs.length === 1 ? r.labs[0].id : null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not search'); setLabs([]); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let alive = true;
    ordersApi.labs({})
      .then(r => { if (alive) { setLabs(r.labs); setPlace(r.place ?? ''); setOpenLab(r.labs.length === 1 ? r.labs[0].id : null); } })
      .catch(e => { if (alive) { setError(e instanceof Error ? e.message : 'Could not search'); setLabs([]); } });
    portalApi.me().then(m => {
      if (!alive) return;
      const list = m.profiles ?? [];
      const self = list.find(p => p.relation === 'self') ?? list[0];
      setProfiles(list); setProfileId(self?.id ?? ''); setAccountPhone(m.account.phone ?? '');
      setPhone(((self?.phone || m.account.phone) ?? '').replace(/\D/g, '').slice(-10));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  function useMyLocation() {
    if (!navigator.geolocation) { setError('This browser cannot share your location — type your city or pincode instead'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => { setLocating(false); const w = { lat: pos.coords.latitude, lng: pos.coords.longitude }; setWhere(w); void search(w); },
      () => { setLocating(false); setError('Location was not shared — type your city or pincode instead'); },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }
  function searchTyped() {
    const t = cityInput.trim();
    const w = /^\d{6}$/.test(t) ? { pincode: t } : { city: t };
    setWhere(w); void search(w);
  }

  const term = q.trim().toLowerCase();
  const shown = useMemo(() => (labs ?? [])
    .map(l => ({ ...l, match: term ? l.tests.filter(t => t.name.toLowerCase().includes(term)) : l.tests }))
    .filter(l => !term || l.match.length > 0 || l.name.toLowerCase().includes(term)), [labs, term]);
  const lab = (labs ?? []).find(l => l.id === labId) ?? null;
  const total = lab ? lab.tests.filter(t => chosen.includes(t.name)).reduce((s, t) => s + t.price, 0) : 0;

  function toggleTest(l: LabWithTests, name: string) {
    setError('');
    if (labId !== l.id) { setLabId(l.id); setChosen([name]); return; } // tests are booked at one lab
    setChosen(xs => {
      const next = xs.includes(name) ? xs.filter(x => x !== name) : [...xs, name];
      if (!next.length) setLabId(null);
      return next;
    });
  }

  function addWritten() {
    const parts = draft.split(/[,;\n]+/).map(t => t.replace(/\s+/g, ' ').trim()).filter(t => t.length >= 2);
    if (!parts.length) return;
    setWritten(xs => [...xs, ...parts.filter(t => !xs.some(x => x.toLowerCase() === t.toLowerCase()))].slice(0, 30));
    setDraft(''); setError('');
  }
  const pickedLabs = (labs ?? []).filter(l => picks.includes(l.id));
  function togglePick(l: LabWithTests) {
    setError('');
    setPicks(xs => (xs.includes(l.id) ? xs.filter(x => x !== l.id) : xs.length >= MAX_LABS ? xs : [...xs, l.id]));
  }
  const homeOk = mode === 'write' ? pickedLabs.length > 0 && pickedLabs.every(l => l.homeService) : !!lab?.homeService;
  const ready = mode === 'write' ? written.length > 0 && picks.length > 0 : !!lab && chosen.length > 0;

  const atHome = fulfilment === 'home_collection';
  async function sendWritten() {
    if (!/^\d{10}$/.test(phone)) { setError('Enter a 10-digit mobile number'); return; }
    if (atHome && address.trim().length < 8) { setError('Enter the full address, with landmark and pincode'); return; }
    setSending(true); setError('');
    try {
      await ordersApi.askTests({ partnerIds: picks, tests: written, fulfilment, address: atHome ? address.trim() : '', phone, note: note.trim(), profileId: profileId || undefined, pin: atHome ? pin : null });
      setDone(pickedLabs.map(l => l.name));
      window.dispatchEvent(new Event(ORDERS_CHANGED));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setSending(false); }
  }
  async function book() {
    if (mode === 'write') { await sendWritten(); return; }
    if (!lab || !chosen.length) return;
    if (!/^\d{10}$/.test(phone)) { setError('Enter a 10-digit mobile number'); return; }
    if (atHome && address.trim().length < 8) { setError('Enter the full address, with landmark and pincode'); return; }
    setSending(true); setError('');
    try {
      await ordersApi.bookTests({ partnerId: lab.id, tests: chosen, fulfilment, address: atHome ? address.trim() : '', phone, note: note.trim(), profileId: profileId || undefined, pin: atHome ? pin : null });
      setDone([lab.name]);
      window.dispatchEvent(new Event(ORDERS_CHANGED));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not book'); }
    finally { setSending(false); }
  }

  const footer = done.length
    ? <>
        <button type="button" className="btn-secondary" onClick={onClose}>Done</button>
        <Link to="/patient/orders" className="btn-primary" onClick={onClose}>Track in Orders</Link>
      </>
    : step === 'details'
      ? <>
          <button type="button" className="btn-secondary" onClick={() => { setStep('pick'); setError(''); }}>Back</button>
          <button type="button" className="btn-primary" disabled={sending} onClick={() => { void book(); }}>
            {sending && <Loader2 className="w-4 h-4 animate-spin" />} {mode === 'write' ? `Send to ${picks.length} lab${picks.length === 1 ? '' : 's'}` : `Book at ${lab?.name}`}
          </button>
        </>
      : <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!ready}
            onClick={() => { if (!homeOk) setFulfilment('visit'); setStep('details'); setError(''); }}>
            {mode === 'write'
              ? (!written.length ? 'Write your tests' : !picks.length ? 'Choose labs' : `Next · ${picks.length} lab${picks.length === 1 ? '' : 's'}`)
              : chosen.length ? `Next · ${chosen.length} test${chosen.length === 1 ? '' : 's'} · ${rupees(total)}` : 'Choose tests'}
          </button>
        </>;

  return (
    <Modal open onClose={onClose} size="lg" title={done.length ? (mode === 'write' ? 'Sent' : 'Booked') : 'Book lab tests'} footer={footer}>
      {done.length ? (
        <div className="text-center py-6 space-y-2">
          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto"><Check className="w-6 h-6" /></div>
          <div className="font-bold text-slate-900">{mode === 'write' ? `Sent to ${done.join(', ')}` : `Booked at ${done[0]}`}</div>
          <p className="text-sm text-slate-600">{done.length > 1
            ? 'Each lab replies with its price. Compare them in Orders and confirm the one you like — the others close by themselves.'
            : `They'll confirm the price${atHome ? ' and a time to collect the sample' : ''}. You'll find it under Orders, and by email.`}</p>
        </div>
      ) : step === 'pick' ? (
        <div className="space-y-3">
          <div className="flex rounded-xl bg-slate-100 p-1">
            {([['list', 'Choose from a lab’s list', FlaskConical], ['write', 'Write the tests you need', PenLine]] as const).map(([m, label, Icon]) => (
              <button key={m} type="button" onClick={() => { setMode(m); setError(''); }} aria-pressed={mode === m}
                className={cn('flex-1 rounded-lg px-2 py-2 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5', mode === m ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>
                <Icon className="w-4 h-4 flex-none" /> {label}
              </button>
            ))}
          </div>
          {mode === 'write' && (
            <div className="space-y-2">
              <form className="flex gap-2" onSubmit={e => { e.preventDefault(); addWritten(); }}>
                <input className="input !py-2 text-sm" placeholder="e.g. Vitamin D, HbA1c, Lipid profile" aria-label="Write a test" value={draft} onChange={e => setDraft(e.target.value)} />
                <button type="submit" className="btn-secondary btn-sm flex-none" disabled={draft.trim().length < 2}><Plus className="w-4 h-4" /> Add</button>
              </form>
              {written.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {written.map(t => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-900 text-sm pl-2.5 pr-1 py-0.5">
                      {t}
                      <button type="button" className="p-0.5 rounded-full hover:bg-indigo-100" aria-label={`Remove ${t}`} onClick={() => setWritten(xs => xs.filter(x => x !== t))}><X className="w-3.5 h-3.5" /></button>
                    </span>
                  ))}
                </div>
              ) : <p className="text-xs text-slate-500">Write each test (or several, separated by commas) and tap Add. Then choose up to {MAX_LABS} labs — each replies with its price.</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={useMyLocation} disabled={locating}>
              {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <LocateFixed className="w-4 h-4" />} Near my location
            </button>
            <form className="flex gap-2 flex-1 min-w-[220px]" onSubmit={e => { e.preventDefault(); searchTyped(); }}>
              <input className="input !py-1.5 text-sm" placeholder="Or city / 6-digit pincode" value={cityInput} onChange={e => setCityInput(e.target.value)} aria-label="City or pincode" />
              <button type="submit" className="btn-secondary btn-sm" disabled={!cityInput.trim()}>Search</button>
            </form>
          </div>
          {mode === 'list' && (
            <label className="relative block">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input className="input !pl-9 !py-2 text-sm" placeholder="Find a test — e.g. CBC, thyroid, sugar" aria-label="Find a test" value={q} onChange={e => setQ(e.target.value)} />
            </label>
          )}

          {(loading || labs === null) && <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
          {!loading && labs && labs.length === 0 && (
            <ComingSoon what="labs" place={where.lat != null ? '' : where.city || where.pincode || place}
              onNotify={() => ordersApi.notifyMe({ kind: 'lab', ...where })} inviteUrl="https://app.vyasaa.com/signup/lab">
              <p>Search another city or pincode above.</p>
            </ComingSoon>
          )}
          {!loading && labs && labs.length > 0 && labs[0].far && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">No lab on Vyasa near you yet — these are the nearest ones. Check they can serve you before booking.</p>
          )}
          {mode === 'list' && !loading && labs && labs.length > 0 && shown.length === 0 && <p className="text-sm text-slate-500 py-2">No lab here lists “{q.trim()}”. Try another name.</p>}

          {mode === 'write' && !loading && labs && labs.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600">Choose up to {MAX_LABS} labs to compare prices</div>
              {labs.map(l => {
                const on = picks.includes(l.id);
                const full = !on && picks.length >= MAX_LABS;
                const known = written.map(t => listPrice(l, t));
                const have = known.filter(p => p != null).length;
                const sum = known.reduce<number>((a, p) => a + (p ?? 0), 0);
                return (
                  <button key={l.id} type="button" onClick={() => togglePick(l)} aria-pressed={on} disabled={full}
                    className={cn('w-full text-left rounded-xl border p-3 flex items-start gap-2.5 disabled:opacity-50', on ? 'border-teal-500 bg-teal-50/60 ring-1 ring-teal-400' : 'border-slate-200 hover:border-teal-400')}>
                    <span className={cn('mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center flex-none', on ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 bg-white')}>{on && <Check className="w-3.5 h-3.5" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-1.5 font-semibold text-slate-900">
                        <span className="break-words">{l.name}</span>
                        {l.verified ? <span className="text-[10px] font-semibold text-emerald-700">✓ Verified</span>
                          : <span className="text-[10px] font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5">Unverified</span>}
                      </span>
                      <span className="block text-xs text-slate-500 truncate">{[l.address, l.city].filter(Boolean).join(', ')}</span>
                      <span className="block text-xs">
                        {l.homeService && <span className="font-semibold text-emerald-700 mr-2">Home collection</span>}
                        {written.length > 0 && <span className="text-slate-600">{have ? `${have} of ${written.length} on their list · ${rupees(sum)}${have < written.length ? ' + rest on quote' : ''}` : 'Price on quote'}</span>}
                      </span>
                    </span>
                    {l.km != null && <span className="text-sm font-bold text-slate-800 flex-none">{l.km} km</span>}
                  </button>
                );
              })}
            </div>
          )}

          <div className={cn('space-y-2', mode === 'write' && 'hidden')}>
            {shown.map(l => {
              const expanded = openLab === l.id || !!term;
              const mine = labId === l.id;
              return (
                <div key={l.id} className={cn('rounded-xl border', mine ? 'border-teal-500 ring-1 ring-teal-400' : 'border-slate-200')}>
                  <button type="button" className="w-full text-left p-3 flex items-start gap-2" onClick={() => setOpenLab(o => (o === l.id ? null : l.id))} aria-expanded={expanded}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 font-semibold text-slate-900">
                        <span className="break-words">{l.name}</span>
                        {l.verified ? <span className="text-[10px] font-semibold text-emerald-700">✓ Verified</span>
                          : <span className="text-[10px] font-semibold rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5" title="Vyasa hasn't checked this lab's licence yet">Unverified</span>}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3 flex-none" /><span className="truncate">{[l.address, l.city].filter(Boolean).join(', ')}</span></div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-x-3">
                        {l.hours && <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {l.hours}</span>}
                        {l.homeService && <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><Home className="w-3 h-3" /> Home collection</span>}
                        <span>{l.tests.length ? `${l.tests.length} test${l.tests.length === 1 ? '' : 's'}` : 'No price list yet'}</span>
                      </div>
                    </div>
                    <div className="text-right flex-none">
                      {l.km != null && <div className="text-sm font-bold text-slate-800">{l.km} km</div>}
                      <ChevronDown className={cn('w-4 h-4 text-slate-400 ml-auto transition-transform', expanded && 'rotate-180')} />
                    </div>
                  </button>
                  {expanded && (
                    <div className="border-t border-slate-100 px-3 py-2">
                      {l.tests.length === 0
                        ? <p className="text-xs text-slate-500 py-1">This lab hasn't added its tests yet. Upload your prescription instead, and they'll reply with a price.</p>
                        : (
                          <ul className="divide-y divide-slate-50 max-h-64 overflow-y-auto">
                            {l.match.map(t => {
                              const on = mine && chosen.includes(t.name);
                              return (
                                <li key={t.name}>
                                  <button type="button" onClick={() => toggleTest(l, t.name)} aria-pressed={on}
                                    className="w-full flex items-center gap-2.5 py-2 text-left text-sm">
                                    <span className={cn('w-5 h-5 rounded-md border-2 flex items-center justify-center flex-none', on ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 bg-white')}>
                                      {on && <Check className="w-3.5 h-3.5" />}
                                    </span>
                                    <span className="flex-1 min-w-0">
                                      <span className="text-slate-900">{t.name}</span>
                                      {t.tat && <span className="block text-[11px] text-slate-500">Report in {t.tat}</span>}
                                    </span>
                                    <span className="font-semibold text-slate-800 flex-none">{t.price ? rupees(t.price) : 'Ask'}</span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      {labId != null && labId !== l.id && l.tests.length > 0 && <p className="text-[11px] text-slate-500 pt-1">Ticking a test here starts again at this lab — tests are booked at one lab.</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (mode === 'write' ? pickedLabs.length > 0 : !!lab) && (
        <div className="space-y-4">
          {mode === 'write' ? (
            <div className="rounded-xl border border-teal-300 bg-teal-50/50 p-3 space-y-1.5">
              <div className="text-xs font-semibold text-teal-800">{pickedLabs.length > 1 ? `Asking ${pickedLabs.length} labs for prices` : 'Asking for a price'}</div>
              {pickedLabs.map(l => <div key={l.id} className="text-sm"><b>{l.name}</b> <span className="text-xs text-slate-600">· {[l.address, l.city].filter(Boolean).join(', ')}</span></div>)}
              <div className="flex flex-wrap gap-1.5 pt-1">{written.map(t => <span key={t} className="text-xs rounded-full bg-white border border-teal-200 px-2 py-0.5">{t}</span>)}</div>
            </div>
          ) : lab && (
          <div className="rounded-xl border border-teal-300 bg-teal-50/50 p-3">
            <div className="font-semibold text-slate-900">{lab.name}</div>
            <div className="text-xs text-slate-600 truncate">{[lab.address, lab.city].filter(Boolean).join(', ')}</div>
            <ul className="mt-2 text-sm space-y-0.5">
              {lab.tests.filter(t => chosen.includes(t.name)).map(t => (
                <li key={t.name} className="flex justify-between gap-2"><span>{t.name}</span><span className="font-semibold">{t.price ? rupees(t.price) : 'Ask'}</span></li>
              ))}
            </ul>
            <div className="mt-1.5 pt-1.5 border-t border-teal-200 flex justify-between text-sm font-bold"><span>Total (list price)</span><span>{rupees(total)}</span></div>
          </div>
          )}
          {profiles.length > 1 && (
            <div>
              <span className="label">Who is it for?</span>
              <div className="flex flex-wrap gap-2">
                {profiles.map(p => (
                  <button key={p.id} type="button" aria-pressed={profileId === p.id}
                    onClick={() => { setProfileId(p.id); setPhone(((p.phone || accountPhone) ?? '').replace(/\D/g, '').slice(-10)); }}
                    className={cn('rounded-full border px-3 py-1 text-sm font-semibold', profileId === p.id ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-600')}>
                    {p.name}{p.relation === 'self' ? ' (me)' : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <span className="label">How do you want it?</span>
            <div className="grid grid-cols-2 gap-2">
              {(['visit', 'home_collection'] as Fulfilment[]).map(f => {
                const off = f === 'home_collection' && !homeOk;
                return (
                  <button key={f} type="button" disabled={off} aria-pressed={fulfilment === f} onClick={() => setFulfilment(f)}
                    className={cn('rounded-xl border p-3 text-sm font-semibold text-left disabled:opacity-40', fulfilment === f ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-700')}>
                    {FULFIL_LABEL[f]}
                    {off && <span className="block text-[11px] font-normal">{mode === 'write' && pickedLabs.length > 1 ? 'Not offered by every lab you chose' : 'Not offered here'}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          {atHome && (
            <div>
              <label className="label" htmlFor="bt-addr">Address</label>
              <textarea id="bt-addr" className="input min-h-[70px]" placeholder="House, street, landmark, pincode" value={address} onChange={e => setAddress(e.target.value)} />
              <div className="mt-2"><LocationPicker value={pin} onChange={setPin} /></div>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="bt-phone">Mobile number</label>
              <input id="bt-phone" className="input" inputMode="numeric" value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            </div>
            <div>
              <label className="label" htmlFor="bt-note">Note (optional)</label>
              <input id="bt-note" className="input" placeholder="e.g. fasting from 8 pm, best time 7–9 am" value={note} onChange={e => setNote(e.target.value)} />
            </div>
          </div>
          <p className="text-xs text-slate-500">{mode === 'write' ? (pickedLabs.length > 1 ? `These ${pickedLabs.length} labs each` : pickedLabs[0]?.name) : lab?.name} will see the tests, your name, age and phone{atHome ? ' and address' : ''} — nothing else from your records. You pay {mode === 'write' && pickedLabs.length > 1 ? 'only the one you choose' : 'them'}, directly.</p>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
    </Modal>
  );
}
