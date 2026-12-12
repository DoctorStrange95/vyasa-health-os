import { useCallback, useEffect, useState } from 'react';
import { Handshake, Loader2, Plus, Search, Stethoscope } from 'lucide-react';
import { partnerLinksApi, type DoctorLinkRequest, type FoundDoctor } from '@/lib/doctorPartners';
import { DoctorCard } from './DoctorCard';

/**
 * For a pharmacy / lab: doctors asking to send prescriptions or tests, the
 * doctors already linked — and finding more doctors to work with.
 */
export function DoctorRequests({ lab, openFind = false, staff = false }: { lab: boolean; /** Start with 'Find doctors' open (the Doctors page). */ openFind?: boolean; /** Clinic staff: see doctors and book for patients; accepting / asking is the owner's / manager's. */ staff?: boolean }) {
  const [list, setList] = useState<DoctorLinkRequest[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [finding, setFinding] = useState(openFind);
  const load = useCallback(() => { partnerLinksApi.list().then(setList).catch(() => setList([])); }, []);
  useEffect(() => { load(); }, [load]);
  if (!list) return null;
  const requests = list.filter(l => l.status === 'requested');
  const linked = list.filter(l => l.status === 'linked');
  const asked = list.filter(l => l.status === 'asked');

  async function answer(id: number, accept: boolean) {
    setBusy(id); setErr('');
    try { await partnerLinksApi.answer(id, accept); load(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not answer'); }
    finally { setBusy(null); }
  }

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><Handshake className="w-5 h-5 text-indigo-600" /> Doctors you work with</h2>
{!staff && (<button type="button" className="btn-secondary btn-sm" onClick={() => setFinding(f => !f)}><Search className="w-3.5 h-3.5" /> Find doctors</button>)}
      </div>
      {requests.map(r => (
        <div key={r.id} className="rounded-xl bg-white border border-indigo-100 p-3 flex flex-wrap items-center gap-3">
          <Stethoscope className="w-5 h-5 text-indigo-600 flex-none" />
          <div className="min-w-0 flex-1 text-sm">
            <b>{r.doctorName}</b>{r.specialty ? `, ${r.specialty}` : ''}{r.clinic ? ` · ${r.clinic}` : ''}
            <div className="text-xs text-slate-600">wants to send you {lab ? 'test orders' : 'prescriptions'} for their patients (with each patient's agreement).</div>
          </div>
          {staff ? <span className="text-xs font-semibold text-indigo-700">Waiting for the clinic owner or manager</span> : <>
          <button type="button" className="btn-primary btn-sm" disabled={busy === r.id} onClick={() => { void answer(r.id, true); }}>{busy === r.id && <Loader2 className="w-4 h-4 animate-spin" />} Accept</button>
          <button type="button" className="btn-secondary btn-sm" disabled={busy === r.id} onClick={() => { void answer(r.id, false); }}>Decline</button>
          </>}
        </div>
      ))}
      {asked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {asked.map(l => (
            <span key={l.id} className="text-xs font-semibold rounded-full bg-white border border-amber-200 text-amber-800 px-2.5 py-1">{l.doctorName} · waiting for them to accept</span>
          ))}
        </div>
      )}
      {linked.length > 0 && (
        <div className="grid lg:grid-cols-2 gap-3">
          {linked.map(l => <DoctorCard key={l.id} link={l} />)}
        </div>
      )}
      {!requests.length && !linked.length && !asked.length && (!finding || staff) && (
        <p className="text-sm text-slate-600">Work with doctors near you: they send prescriptions straight to you, with each patient's agreement. Tap <b>Find doctors</b>.</p>
      )}
      {finding && !staff && <FindDoctors onAsked={load} />}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </section>
  );
}

function FindDoctors({ onAsked }: { onAsked: () => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ near: string; results: FoundDoctor[] } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { partnerLinksApi.doctors(q.trim()).then(r => { if (alive) setRes(r); }).catch(() => { if (alive) setRes({ near: '', results: [] }); }); }, q ? 300 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);
  async function ask(d: FoundDoctor) {
    setBusy(d.id); setMsg('');
    try {
      const r = await partnerLinksApi.ask(d.id);
      setMsg(r.linked ? `Linked with ${d.name}` : `Asked ${d.name} — you'll be told when they accept`);
      setRes(x => x && { ...x, results: x.results.map(y => (y.id === d.id ? { ...y, linkStatus: r.linked ? 'linked' : 'asked' } : y)) });
      onAsked();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not ask'); }
    finally { setBusy(null); }
  }
  return (
    <div className="rounded-xl bg-white border border-indigo-100 p-3 space-y-2">
      <label className="relative block">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input className="input !pl-9 !py-2 text-sm" placeholder="Doctor's name, specialty, clinic or area" value={q} onChange={e => setQ(e.target.value)} />
      </label>
      {res && !q && res.results.length > 0 && (
        <div className="text-xs text-slate-500">{res.results[0].nearby ? `Doctors on Vyasa near ${res.near} — nearest first` : 'No doctors near you yet — showing doctors elsewhere on Vyasa'}</div>
      )}
      {!res && <div className="py-3 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {res && !res.results.length && <p className="text-sm text-slate-500">{q ? 'No doctor matches.' : 'No doctors on Vyasa yet.'}</p>}
      <div className="divide-y divide-slate-100">
        {res?.results.map(d => (
          <div key={d.id} className="py-2 flex items-center gap-3">
            <Stethoscope className="w-4 h-4 text-indigo-600" />
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-semibold text-slate-900">{d.name}</div>
              <div className="text-xs text-slate-500 truncate">{[d.specialty || d.degrees, d.clinic, d.city].filter(Boolean).join(' · ')}</div>
            </div>
            {d.linkStatus === 'linked' ? <span className="text-xs font-semibold text-emerald-700">Linked</span>
              : d.linkStatus === 'asked' ? <span className="text-xs font-semibold text-amber-700">Asked</span>
              : <button type="button" className="btn-secondary btn-sm" disabled={busy === d.id} onClick={() => { void ask(d); }}>
                  {busy === d.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} {d.linkStatus === 'requested' ? 'Accept' : 'Work with them'}
                </button>}
          </div>
        ))}
      </div>
      {msg && <p className="text-sm text-slate-700">{msg}</p>}
    </div>
  );
}
