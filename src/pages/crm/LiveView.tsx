import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Clock, Loader2, Phone, Search, Square, Stethoscope, Video } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MODE_LABEL, opsApi, type OpsCall, type OpsCallStatus, type OpsLive } from '@/lib/crm';

const GROUPS = ['patients', 'doctors', 'clinic staff', 'pharmacies', 'labs'];
const mins = (since: string, now: number) => {
  const m = Math.max(0, Math.round((now - new Date(since).getTime()) / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

// A phone / video consult's state, in the order it moves through.
const CALL_STATUS: Record<OpsCallStatus, [string, string]> = {
  not_started: ['Not started', 'bg-slate-100 text-slate-600'],
  pay_first: ['Waiting for payment', 'bg-amber-50 text-amber-800'],
  doctor_waiting: ['Doctor waiting · patient not in', 'bg-amber-50 text-amber-800'],
  patient_waiting: ['Patient waiting · doctor not in', 'bg-amber-50 text-amber-800'],
  on_call: ['On the call', 'bg-teal-50 text-teal-800'],
  rx_due: ['Call ended · prescription due', 'bg-sky-50 text-sky-800'],
  consulted: ['Consulted', 'bg-emerald-50 text-emerald-800'],
  missed: ['Missed', 'bg-red-50 text-red-700'],
};
const FEE: Record<string, string> = { paid: 'Fee paid', waived: 'Fee waived', patient_says_paid: 'Patient says paid', due: 'Fee due' };
const callLen = (s: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '—');
const t12 = (t: string) => { const [h, m] = t.split(':').map(Number); return Number.isFinite(h) ? `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` : t; };
/** Has Vyasa open now — if not, live alerts (like "doctor is calling") can't reach them, only a phone notification. */
const Dot = ({ on, who }: { on: boolean; who: string }) => (
  <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold', on ? 'text-emerald-700' : 'text-slate-400')} title={on ? `${who} has Vyasa open` : `${who} doesn't have Vyasa open`}>
    <span className={cn('w-1.5 h-1.5 rounded-full', on ? 'bg-emerald-500' : 'bg-slate-300')} />{who}
  </span>
);
function CallChip({ c }: { c: OpsCall }) {
  const [label, cls] = CALL_STATUS[c.status];
  return <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5 whitespace-nowrap', cls)}>{label}</span>;
}
/** Needs the team's eye: someone waiting alone in the call, or a waiting one who can't be reached. */
const needsEye = (c: OpsCall) => c.status === 'doctor_waiting' || c.status === 'patient_waiting' || c.status === 'missed';

function Tile({ value, label, sub, warn, to }: { value: number | string; label: string; sub?: string; warn?: boolean; to?: string }) {
  const body = (
    <>
      <div className={cn('text-3xl font-black tabular-nums', warn ? 'text-amber-600' : 'text-slate-900')}>{value}</div>
      <div className="text-sm font-semibold text-slate-700">{label}</div>
      {sub && <div className={cn('text-[11px] mt-0.5', warn ? 'text-amber-700 font-semibold' : 'text-slate-500')}>{sub}</div>}
    </>
  );
  const cls = cn('rounded-3xl bg-white border p-4 block', warn ? 'border-amber-200' : 'border-slate-200', to && 'hover:border-teal-300');
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Right now: who's online, which patients are looking for a doctor, and what's waiting for an answer. */
export default function LiveView() {
  const [d, setD] = useState<OpsLive | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState<Date | null>(null);
  const [stopping, setStopping] = useState<number | null>(null);
  const [stopError, setStopError] = useState('');
  const alive = useRef(true);
  const load = useCallback(() => opsApi.live().then(r => { if (alive.current) { setD(r); setAt(new Date()); setError(''); } }).catch(e => { if (alive.current) setError(e instanceof Error ? e.message : 'Could not load'); }), []);
  useEffect(() => {
    alive.current = true;
    void load();
    const t = setInterval(() => { void load(); }, 30_000);
    return () => { alive.current = false; clearInterval(t); };
  }, [load]);

  /** Close a patient's search (and its linked call request); the patient is told they can search again. */
  async function stop(id: number, label: string) {
    if (!window.confirm(`Stop this search (${label})?\n\nDoctors stop seeing it, and the patient is told they can search again in one tap.`)) return;
    setStopping(id); setStopError('');
    try { await opsApi.stopSearch(id); await load(); }
    catch (e) { setStopError(e instanceof Error ? e.message : 'Could not stop this search'); await load(); }
    finally { setStopping(null); }
  }

  if (error && !d) return <p className="text-sm text-red-600">{error}</p>;
  if (!d) return <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>;
  const t = d.today;
  const now = at?.getTime() ?? new Date(d.searching.list[0]?.since ?? 0).getTime();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <span className="relative flex w-2.5 h-2.5"><span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" /><span className="relative inline-flex rounded-full w-2.5 h-2.5 bg-emerald-500" /></span>
            Live
          </h1>
          <p className="text-sm text-slate-500">Updates every 30 seconds{at ? ` · ${at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile value={d.online.total} label="Online right now" sub={GROUPS.filter(g => d.online.groups[g]).map(g => `${d.online.groups[g]} ${g}`).join(' · ') || 'Nobody has Vyasa open'} />
        <Tile value={d.searching.total} label="Patients searching for a doctor" sub={d.searching.waitingLong ? `${d.searching.waitingLong} waiting over 30 min` : 'None waiting long'} warn={d.searching.waitingLong > 0} />
        <Tile value={t.bookings_waiting} label="Bookings waiting for a doctor" sub={t.bookings_waiting_long ? `${t.bookings_waiting_long} for over 2 hours` : 'All recent'} warn={t.bookings_waiting_long > 0} />
        <Tile value={t.orders_waiting_partner} label="Orders waiting for pharmacy / lab" sub={t.orders_waiting_long ? `${t.orders_waiting_long} for over 2 hours` : `${t.orders_waiting_patient} quotes waiting for the patient`} warn={t.orders_waiting_long > 0} />
      </div>

      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-4">
        {/* Patients searching */}
        <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 pt-4 pb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Search className="w-4 h-4 text-teal-600" /> Searching for a doctor now</h2>
            <div className="flex gap-1.5">
              {Object.entries(d.searching.byMode).map(([m, n]) => <span key={m} className="text-[11px] font-semibold rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{MODE_LABEL[m] ?? m} · {n}</span>)}
            </div>
          </div>
          {d.searching.list.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">Nobody is searching right now.</p>
          ) : (
            <>
            {/* Phones: one line per search, Stop always in reach. */}
            <ul className="sm:hidden divide-y divide-slate-100 border-t border-slate-100">
              {d.searching.list.map(r => {
                const long = now - new Date(r.since).getTime() > 30 * 60_000;
                const label = `${r.specialty} · ${MODE_LABEL[r.mode] ?? r.mode}${r.city ? ` · ${r.city}` : ''}`;
                return (
                  <li key={r.id} className="px-5 py-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="font-semibold text-slate-900 truncate">{label}</div>
                      <div className="text-xs text-slate-500">
                        <span className={cn('tabular-nums', long && 'text-amber-700 font-semibold')}><Clock className="inline w-3 h-3 -mt-0.5 mr-0.5" />{mins(r.since, now)}</span>
                        {' · '}<span className={cn(!r.doctorsAsked && 'text-red-600 font-semibold')}>{r.doctorsAsked ? `${r.doctorsAsked} doctors asked` : 'No doctor asked'}</span>
                      </div>
                    </div>
                    <button type="button" className="btn-secondary btn-sm text-red-600 shrink-0" disabled={stopping !== null} onClick={() => void stop(r.id, `${label} · waiting ${mins(r.since, now)}`)}>
                      {stopping === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3 h-3 fill-current" />} Stop
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-y border-slate-100 bg-slate-50">
                  <th className="px-5 py-2 font-semibold">Looking for</th><th className="px-3 py-2 font-semibold">How</th><th className="px-3 py-2 font-semibold">Where</th><th className="px-3 py-2 font-semibold">Waiting</th><th className="px-3 py-2 font-semibold text-right">Doctors asked</th><th className="px-5 py-2"><span className="sr-only">Stop</span></th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {d.searching.list.map(r => {
                    const long = now - new Date(r.since).getTime() > 30 * 60_000;
                    return (
                      <tr key={r.id}>
                        <td className="px-5 py-2.5 font-semibold text-slate-900">{r.specialty}</td>
                        <td className="px-3 py-2.5 text-slate-600">{MODE_LABEL[r.mode] ?? r.mode}</td>
                        <td className="px-3 py-2.5 text-slate-600">{r.city || '—'}</td>
                        <td className={cn('px-3 py-2.5 tabular-nums', long ? 'text-amber-700 font-semibold' : 'text-slate-600')}><Clock className="inline w-3.5 h-3.5 -mt-0.5 mr-1" />{mins(r.since, now)}</td>
                        <td className={cn('px-3 py-2.5 text-right tabular-nums', r.doctorsAsked ? 'text-slate-700' : 'text-red-600 font-semibold')}>{r.doctorsAsked || 'None'}</td>
                        <td className="px-5 py-2 text-right">
                          <button type="button" className="btn-secondary btn-sm text-red-600 whitespace-nowrap" disabled={stopping !== null}
                            onClick={() => void stop(r.id, `${r.specialty} · ${MODE_LABEL[r.mode] ?? r.mode}${r.city ? ` · ${r.city}` : ''} · waiting ${mins(r.since, now)}`)}>
                            {stopping === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3 h-3 fill-current" />} Stop
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
          {stopError && <p className="mx-5 mb-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{stopError}</p>}
          <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">Stop closes a search and its linked call request. Patient names and problems are not shown here. "None" means no doctor nearby was asked — see Places.</p>
        </section>

        {/* Phone & video consults */}
        <section className="lg:col-span-2 rounded-3xl bg-white border border-slate-200 overflow-hidden lg:order-last">
          <div className="px-5 pt-4 pb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Video className="w-4 h-4 text-teal-600" /> Phone &amp; video consults</h2>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CALL_STATUS) as OpsCallStatus[]).filter(k => d.calls.counts[k]).map(k => (
                <span key={k} className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', CALL_STATUS[k][1])}>{CALL_STATUS[k][0]} · {d.calls.counts[k]}</span>
              ))}
            </div>
          </div>
          {d.calls.list.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">No phone or video consults today.</p>
          ) : (
            <>
            <ul className="sm:hidden divide-y divide-slate-100 border-t border-slate-100">
              {d.calls.list.map(c => (
                <li key={c.id} className={cn('px-5 py-3 text-sm', needsEye(c) && 'bg-amber-50/40')}>
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5 min-w-0">
                    {c.mode === 'video' ? <Video className="w-3.5 h-3.5 text-slate-500 shrink-0" /> : <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />}<span className="truncate">{c.doctor}</span>
                  </div>
                  <div className="mt-1"><CallChip c={c} /></div>
                  {c.connection && <div className={cn('mt-1 text-[11px] font-semibold', c.connection.startsWith("Didn't") ? 'text-red-600' : 'text-slate-500')}>{c.connection}</div>}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="tabular-nums">{c.date !== d.calls.list[0]?.date ? `${c.date.slice(8)}/${c.date.slice(5, 7)} · ` : ''}{t12(c.time)}</span>
                    {c.secs > 0 && <span className="tabular-nums">Call {callLen(c.secs)}</span>}
                    {c.fee && <span>{FEE[c.fee]}</span>}
                    <Dot on={c.doctorOnline} who="Doctor" /><Dot on={c.patientOnline} who="Patient" />
                  </div>
                </li>
              ))}
            </ul>
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-y border-slate-100 bg-slate-50">
                  <th className="px-5 py-2 font-semibold">Doctor</th><th className="px-3 py-2 font-semibold">How</th><th className="px-3 py-2 font-semibold">Time</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 font-semibold text-right">Call</th><th className="px-3 py-2 font-semibold">Fee</th><th className="px-5 py-2 font-semibold">Vyasa open</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {d.calls.list.map(c => (
                    <tr key={c.id} className={cn(needsEye(c) && 'bg-amber-50/40')}>
                      <td className="px-5 py-2.5 font-semibold text-slate-900">{c.doctor}</td>
                      <td className="px-3 py-2.5 text-slate-600">{c.mode === 'video' ? 'Video' : 'Phone'}</td>
                      <td className="px-3 py-2.5 text-slate-600 tabular-nums whitespace-nowrap">{c.date !== d.calls.list[0]?.date ? `${c.date.slice(8)}/${c.date.slice(5, 7)} · ` : ''}{t12(c.time)}</td>
                      <td className="px-3 py-2.5"><CallChip c={c} />{c.connection && <div className={cn('mt-0.5 text-[11px] font-semibold', c.connection.startsWith("Didn't") ? 'text-red-600' : 'text-slate-500')}>{c.connection}</div>}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{callLen(c.secs)}</td>
                      <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{c.fee ? FEE[c.fee] : '—'}</td>
                      <td className="px-5 py-2.5"><span className="inline-flex gap-3"><Dot on={c.doctorOnline} who="Doctor" /><Dot on={c.patientOnline} who="Patient" /></span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
          <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">Today's consults, and yesterday's still waiting for a prescription. "Vyasa open" grey means the in-app alert can't reach them — only a phone notification, if they allowed it. Patient names and problems are not shown.</p>
        </section>

        {/* Active people */}
        <section className="rounded-3xl bg-white border border-slate-200 p-5">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3"><Activity className="w-4 h-4 text-teal-600" /> Active people</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1.5 font-semibold" /><th className="py-1.5 font-semibold text-right">15 min</th><th className="py-1.5 font-semibold text-right">Today</th><th className="py-1.5 font-semibold text-right">7 days</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {GROUPS.map(g => {
                const a = d.active[g] ?? { m15: 0, h24: 0, d7: 0 };
                return (
                  <tr key={g}>
                    <td className="py-2 font-semibold text-slate-800 capitalize">{g}</td>
                    <td className="py-2 text-right tabular-nums text-slate-900 font-bold">{a.m15}</td>
                    <td className="py-2 text-right tabular-nums text-slate-700">{a.h24}</td>
                    <td className="py-2 text-right tabular-nums text-slate-500">{a.d7}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-2xl bg-slate-50 p-3"><div className="text-xl font-black text-slate-900 tabular-nums">{t.requests_today}</div><div className="text-xs text-slate-500">Doctor requests today · {t.accepted_today} answered</div></div>
            <div className="rounded-2xl bg-slate-50 p-3"><div className="text-xl font-black text-slate-900 tabular-nums">{t.joined_today}</div><div className="text-xs text-slate-500">Joined Vyasa today</div></div>
          </div>
          <Link to="/crm/places" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline"><Stethoscope className="w-4 h-4" /> See which places need doctors</Link>
        </section>
      </div>
    </div>
  );
}
