import { useCallback, useEffect, useState } from 'react';
import { Handshake, Loader2, Stethoscope } from 'lucide-react';
import { partnerLinksApi, type DoctorLinkRequest } from '@/lib/doctorPartners';

/** For a pharmacy / lab: doctors asking to send prescriptions or tests, and the doctors already linked. */
export function DoctorRequests({ lab }: { lab: boolean }) {
  const [list, setList] = useState<DoctorLinkRequest[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { partnerLinksApi.list().then(setList).catch(() => setList([])); }, []);
  useEffect(() => { load(); }, [load]);
  if (!list || !list.length) return null;
  const requests = list.filter(l => l.status === 'requested');
  const linked = list.filter(l => l.status === 'linked');

  async function answer(id: number, accept: boolean) {
    setBusy(id); setErr('');
    try { await partnerLinksApi.answer(id, accept); load(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not answer'); }
    finally { setBusy(null); }
  }

  return (
    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Handshake className="w-5 h-5 text-indigo-600" /> Doctors you work with</h2>
      {requests.map(r => (
        <div key={r.id} className="rounded-xl bg-white border border-indigo-100 p-3 flex flex-wrap items-center gap-3">
          <Stethoscope className="w-5 h-5 text-indigo-600 flex-none" />
          <div className="min-w-0 flex-1 text-sm">
            <b>{r.doctorName}</b>{r.specialty ? `, ${r.specialty}` : ''}{r.clinic ? ` · ${r.clinic}` : ''}
            <div className="text-xs text-slate-600">wants to send you {lab ? 'test orders' : 'prescriptions'} for their patients (with each patient's agreement).</div>
          </div>
          <button type="button" className="btn-primary btn-sm" disabled={busy === r.id} onClick={() => { void answer(r.id, true); }}>{busy === r.id && <Loader2 className="w-4 h-4 animate-spin" />} Accept</button>
          <button type="button" className="btn-secondary btn-sm" disabled={busy === r.id} onClick={() => { void answer(r.id, false); }}>Decline</button>
        </div>
      ))}
      {linked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {linked.map(l => (
            <span key={l.id} className="text-xs font-semibold rounded-full bg-white border border-indigo-100 text-indigo-900 px-2.5 py-1">
              {l.doctorName}{l.clinic ? ` · ${l.clinic}` : ''} · {l.orders} {lab ? 'order' : 'prescription'}{l.orders === 1 ? '' : 's'}
            </span>
          ))}
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </section>
  );
}
