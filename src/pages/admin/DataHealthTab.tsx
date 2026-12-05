import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';

interface Health {
  visits: number; visits_24h: number; visits_7d: number;
  orphan_visits: number; orphan_prescriptions: number; orphan_labs: number; orphan_patients: number;
  visits_without_doctor: number; edited_visits: number;
  perDoctor: { doctor_id: number | null; doctor_name: string | null; visits: number; visits_7d: number; last_visit_at: string | null; orphan_visits: number }[];
}
interface RepairPlan { applied: boolean; count: number; patients: { patientId: string; name: string; fromAppointment: boolean; doctorName: string | null }[] }

/** Are all consultations on the server, and does each belong to a patient file? */
export function DataHealthTab() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState<RepairPlan | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get<Health>('/admin/data-health')
      .then(h => { setHealth(h); setError(''); })
      .catch(e => setError(e instanceof Error ? e.message : 'Could not load'));
  }, []);
  useEffect(() => {
    let alive = true;
    api.get<Health>('/admin/data-health')
      .then(h => { if (alive) setHealth(h); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, []);

  async function repair(apply: boolean) {
    setBusy(true);
    try {
      const r = await api.post<RepairPlan>('/admin/data-health/repair', { apply });
      setPlan(r);
      if (apply) load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Repair failed');
    } finally { setBusy(false); }
  }

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!health) return <p className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Checking…</p>;

  const orphans = health.orphan_visits + health.orphan_prescriptions + health.orphan_labs;
  const tiles = [
    { l: 'Consultations on server', v: health.visits },
    { l: 'Saved in last 24 h', v: health.visits_24h },
    { l: 'Saved in last 7 days', v: health.visits_7d },
    { l: 'Edited consultations', v: health.edited_visits },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-800">Data health</h2>
        <button type="button" onClick={load} className="btn-secondary btn-sm"><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {tiles.map(t => (
          <div key={t.l} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-[11px] font-semibold text-slate-500">{t.l}</div>
            <div className="text-2xl font-black text-slate-900">{t.v}</div>
          </div>
        ))}
      </div>

      <div className={cn('rounded-xl border p-4', orphans ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50')}>
        <div className="flex items-start gap-2">
          {orphans ? <AlertTriangle className="w-5 h-5 text-amber-600 flex-none" /> : <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-none" />}
          <div className="space-y-1 text-sm">
            {orphans ? (
              <>
                <p className="font-semibold text-amber-900">
                  {health.orphan_patients} patient{health.orphan_patients === 1 ? '' : 's'} missing — their records exist but cannot be opened from any patient file.
                </p>
                <p className="text-amber-800">{health.orphan_visits} consultations, {health.orphan_prescriptions} prescriptions, {health.orphan_labs} lab orders point at a patient the server does not have.</p>
                <div className="flex gap-2 pt-1">
                  <button type="button" disabled={busy} onClick={() => repair(false)} className="btn-secondary btn-sm">Preview repair</button>
                  {plan && !plan.applied && plan.count > 0 && (
                    <button type="button" disabled={busy} onClick={() => repair(true)} className="btn-primary btn-sm">Restore {plan.count} patient{plan.count === 1 ? '' : 's'}</button>
                  )}
                </div>
              </>
            ) : (
              <p className="font-semibold text-emerald-900">Every consultation, prescription and lab order belongs to a patient on the server.</p>
            )}
            {health.visits_without_doctor > 0 && (
              <p className="text-xs text-slate-600">{health.visits_without_doctor} older consultations have no doctor id (matched by name instead).</p>
            )}
          </div>
        </div>
        {plan && (
          <div className="mt-3 rounded-lg bg-white border border-slate-200 p-3 text-sm">
            <p className="font-semibold text-slate-800">{plan.applied ? `Restored ${plan.count} patients.` : `Would restore ${plan.count} patients:`}</p>
            <ul className="mt-1 max-h-56 overflow-auto text-xs text-slate-700 space-y-0.5">
              {plan.patients.map(p => (
                <li key={p.patientId}>{p.name}{p.fromAppointment ? '' : ' (no name found — placeholder; rename in the patient file)'} · {p.doctorName ?? 'unknown doctor'}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr><th className="text-left px-3 py-2">Doctor</th><th className="px-3 py-2">Consultations</th><th className="px-3 py-2">Last 7 days</th><th className="px-3 py-2">Last saved</th><th className="px-3 py-2">Missing patient</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {health.perDoctor.map(d => (
              <tr key={`${d.doctor_id}-${d.doctor_name}`}>
                <td className="px-3 py-2 font-medium text-slate-800">{d.doctor_name ?? '—'}</td>
                <td className="px-3 py-2 text-center">{d.visits}</td>
                <td className="px-3 py-2 text-center">{d.visits_7d}</td>
                <td className="px-3 py-2 text-center text-xs text-slate-500">{d.last_visit_at ? formatDateTime(d.last_visit_at) : '—'}</td>
                <td className={cn('px-3 py-2 text-center', d.orphan_visits ? 'text-amber-700 font-semibold' : 'text-slate-400')}>{d.orphan_visits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
