import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Pause, Pencil, Play, Plus, Square, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { canTreat } from '@/lib/ipd';
import type { Medication, RxStatus } from '@/types';
import { firstStarted } from '@/lib/rxCourse';

export const ROUTES = ['Oral', 'IV', 'IM', 'SC', 'SL', 'Topical', 'Inhaled', 'Neb', 'Rectal', 'PR', 'Drip'];
export const FREQS = ['OD', 'BD', 'TDS', 'QID', 'Q4H', 'Q6H', 'Q8H', 'Q12H', 'HS', 'SOS', 'Stat', 'Continuous', 'Per sliding scale'];
const STATUS: Record<RxStatus, [string, string]> = {
  active: ['Running', 'bg-emerald-50 text-emerald-700'], held: ['Held', 'bg-amber-50 text-amber-800'],
  discontinued: ['Stopped', 'bg-slate-100 text-slate-500'], completed: ['Completed', 'bg-slate-100 text-slate-500'],
};
const endDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const when = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const uid = () => `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const blank = { drug: '', dose: '', route: 'Oral', frequency: 'OD', duration: '', instructions: '' };

/**
 * The ward medicine chart: running orders as rows. A doctor starts a medicine,
 * changes the dose (the old order stops, a new one starts, history kept), holds,
 * resumes or stops it. Nurses see the current orders (their MAR gives doses).
 */
export function MedicationChart({ patientId, elsewhere }: {
  patientId: string;
  /** Medicines from elsewhere noted at the last consultation (not on this chart). */
  elsewhere?: { meds: string[]; date: string; by: string } | null;
}) {
  const user = useAuthStore(s => s.user);
  const { prescriptions, addPrescription, setPrescriptions, showToast } = useAppStore();
  const doctor = canTreat(user?.role);
  const rx = useMemo(() => prescriptions[patientId] ?? [], [prescriptions, patientId]);
  const current = rx.filter(r => r.status === 'active' || r.status === 'held').sort((a, b) => (a.status === b.status ? b.time.localeCompare(a.time) : a.status === 'active' ? -1 : 1));
  const past = rx.filter(r => r.status === 'discontinued' || r.status === 'completed').sort((a, b) => (b.statusAt ?? b.time).localeCompare(a.statusAt ?? a.time));
  const [form, setForm] = useState<typeof blank | null>(null);
  const [changing, setChanging] = useState<Medication | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [stoppingAll, setStoppingAll] = useState(false);
  const [allNote, setAllNote] = useState('');

  async function stopAll() {
    setBusy('all');
    try {
      const r = await api.post<{ stopped: string[] }>(`/prescriptions/patient/${encodeURIComponent(patientId)}/stop-all`, { note: allNote.trim() || 'Stopped all' });
      const gone = new Set(r.stopped);
      const at = new Date().toISOString();
      setPrescriptions(patientId, (useAppStore.getState().prescriptions[patientId] ?? []).map(x => (gone.has(x.id) ? { ...x, status: 'discontinued' as const, statusNote: allNote.trim() || 'Stopped all', statusBy: user?.name ?? '', statusAt: at } : x)));
      showToast(`${gone.size} medicine${gone.size === 1 ? '' : 's'} stopped`, 'success');
      setStoppingAll(false); setAllNote('');
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not stop the medicines', 'error'); }
    finally { setBusy(null); }
  }

  async function setStatus(r: Medication, status: RxStatus, note = '') {
    setBusy(r.id);
    try {
      await api.patch(`/prescriptions/${r.id}/status`, { status, note });
      setPrescriptions(patientId, (useAppStore.getState().prescriptions[patientId] ?? []).map(x => (x.id === r.id ? { ...x, status, statusNote: note, statusBy: user?.name ?? '', statusAt: new Date().toISOString() } : x)));
      return true;
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not change the order', 'error'); return false; }
    finally { setBusy(null); }
  }
  async function hold(r: Medication) {
    const note = window.prompt(`Hold ${r.drug}? Reason (optional):`, '');
    if (note === null) return;
    if (await setStatus(r, 'held', note)) showToast(`${r.drug} held`, 'success');
  }
  async function stop(r: Medication) {
    const note = window.prompt(`Stop ${r.drug}? Reason (optional):`, '');
    if (note === null) return;
    if (await setStatus(r, 'discontinued', note)) showToast(`${r.drug} stopped`, 'success');
  }
  function start(f: typeof blank, replaces?: Medication) {
    if (!f.drug.trim() || !f.dose.trim()) { showToast('Enter the medicine and dose', 'error'); return; }
    addPrescription({ id: uid(), patientId, ...f, drug: f.drug.trim(), dose: f.dose.trim(), prescribedBy: user?.name ?? '', time: new Date().toISOString(), status: 'active', replaces: replaces?.id ?? null });
  }
  async function saveChange(f: typeof blank) {
    if (!changing) return;
    const old = changing;
    if (!(await setStatus(old, 'discontinued', `Changed to ${f.dose} ${f.route} ${f.frequency}`.trim()))) return;
    start(f, old);
    setChanging(null);
    showToast(`${old.drug}: now ${f.dose} ${f.frequency}`, 'success');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-900">Medicine chart</h2>
          <p className="text-xs text-slate-500">{current.filter(r => r.status === 'active').length} running{current.some(r => r.status === 'held') ? ` · ${current.filter(r => r.status === 'held').length} held` : ''}{elsewhere?.meds.length ? ` · ${elsewhere.meds.length} from elsewhere` : ''}{doctor ? ' · change dose, hold or stop from here' : ''}</p>
        </div>
        <div className="flex gap-2">
          {doctor && current.length > 0 && !stoppingAll && <button type="button" className="btn-secondary btn-sm !text-red-700" onClick={() => setStoppingAll(true)}><Square className="w-3.5 h-3.5" /> Stop all</button>}
          {doctor && !form && <button type="button" className="btn-primary btn-sm" onClick={() => setForm({ ...blank })}><Plus className="w-4 h-4" /> Start medicine</button>}
        </div>
      </div>

      {stoppingAll && (
        <div className="rounded-xl border-2 border-red-200 bg-red-50 p-3 space-y-2" role="dialog" aria-label="Stop all medicines">
          <div className="text-sm font-semibold text-red-900">Stop all {current.length} medicine{current.length === 1 ? '' : 's'}?</div>
          <input className="input !py-1.5 text-sm bg-white" value={allNote} onChange={e => setAllNote(e.target.value)} placeholder="Reason (optional) — e.g. Admitted elsewhere, stopped on her own" aria-label="Reason" />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setStoppingAll(false)}>Cancel</button>
            <button type="button" className="btn-danger btn-sm" disabled={busy === 'all'} onClick={() => { void stopAll(); }}>{busy === 'all' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Stop all'}</button>
          </div>
        </div>
      )}

      {form && <OrderForm title="Start a medicine" value={form} onCancel={() => setForm(null)} onSave={f => { start(f); setForm(null); showToast(`${f.drug} started`, 'success'); }} />}
      {changing && <OrderForm title={`Change ${changing.drug}`} lockDrug value={{ drug: changing.drug, dose: changing.dose, route: changing.route || 'Oral', frequency: changing.frequency || 'OD', duration: changing.duration ?? '', instructions: changing.instructions ?? '' }}
        onCancel={() => setChanging(null)} onSave={f => { void saveChange(f); }} />}

      <div className="rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm min-w-[620px]">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr><th className="text-left px-3 py-2">Medicine</th><th className="text-left px-2 py-2">Dose</th><th className="text-left px-2 py-2">Route</th><th className="text-left px-2 py-2">Frequency</th><th className="text-left px-2 py-2">Since</th><th className="px-2 py-2">Status</th>{doctor && <th className="w-44" />}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {current.length === 0 && <tr><td colSpan={doctor ? 7 : 6} className="px-3 py-6 text-center text-slate-500">No running medicines.{doctor ? ' Start one above.' : ''}</td></tr>}
            {current.map(r => {
              const [label, tone] = STATUS[r.status] ?? STATUS.active;
              return (
                <tr key={r.id} className={cn(r.status === 'held' && 'bg-amber-50/40')}>
                  <td className="px-3 py-2"><div className="font-semibold text-slate-900">{r.drug}</div>{r.instructions && <div className="text-[11px] text-slate-500">{r.instructions}</div>}{r.status === 'held' && r.statusNote && <div className="text-[11px] text-amber-800">Held: {r.statusNote}</div>}</td>
                  <td className="px-2 font-semibold">{r.dose}</td><td className="px-2">{r.route}</td><td className="px-2">{r.frequency}{r.duration ? <div className="text-[11px] text-slate-500">{r.duration}{r.endsOn ? ` · till ${endDay(r.endsOn)}` : ''}</div> : null}</td>
                  <td className="px-2 text-xs text-slate-500">{when(firstStarted(r, rx))}<div>{r.prescribedBy}</div></td>
                  <td className="px-2 text-center"><span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{label}</span></td>
                  {doctor && (
                    <td className="px-2">
                      <div className="flex justify-end gap-1">
                        {busy === r.id ? <Loader2 className="w-4 h-4 animate-spin text-teal-600" /> : <>
                          <button type="button" className="btn-secondary btn-sm !px-2" title="Change dose / route / frequency" onClick={() => setChanging(r)}><Pencil className="w-3.5 h-3.5" /> Dose</button>
                          {r.status === 'active'
                            ? <button type="button" className="btn-secondary btn-sm !px-2 !text-amber-700" title="Hold" onClick={() => { void hold(r); }}><Pause className="w-3.5 h-3.5" /></button>
                            : <button type="button" className="btn-secondary btn-sm !px-2 !text-emerald-700" title="Resume" onClick={() => { void setStatus(r, 'active', 'Resumed').then(ok => ok && showToast(`${r.drug} resumed`, 'success')); }}><Play className="w-3.5 h-3.5" /></button>}
                          <button type="button" className="btn-secondary btn-sm !px-2 !text-red-700" title="Stop" onClick={() => { void stop(r); }}><Square className="w-3.5 h-3.5" /></button>
                        </>}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {elsewhere && elsewhere.meds.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5">
          <div className="text-sm font-semibold text-amber-900">Also taking, from elsewhere</div>
          <div className="text-[11px] text-amber-800/80 mb-1.5">Noted at the consultation on {new Date(elsewhere.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{elsewhere.by ? ` by ${elsewhere.by}` : ''} · not on this chart{doctor ? ', put one on it to follow it here' : ''}</div>
          <ul className="divide-y divide-amber-100">
            {elsewhere.meds.map(m => (
              <li key={m} className="flex items-center gap-2 py-1 text-sm">
                <span className="flex-1 min-w-0 text-slate-800">{m}</span>
                {doctor && !form && <button type="button" className="text-xs font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center flex-shrink-0" onClick={() => setForm({ ...blank, drug: m, dose: m.match(/\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu)\b/i)?.[0] ?? '' })}><Plus className="w-3 h-3" /> Put on chart</button>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {past.length > 0 && (
        <div>
          <button type="button" className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1" onClick={() => setShowPast(v => !v)}>
            {showPast ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} Finished, stopped and changed ({past.length})
          </button>
          {showPast && (
            <ul className="mt-2 space-y-1">
              {past.map(r => (
                <li key={r.id} className="text-xs text-slate-600 flex flex-wrap gap-x-2">
                  <span className="font-semibold text-slate-700 line-through decoration-slate-300">{r.drug} {r.dose} {r.route} {r.frequency}</span>
                  <span>started {when(r.time)}</span>
                  {r.status === 'completed' && r.endsOn ? <span>· finished, last day {endDay(r.endsOn)}</span>
                    : r.statusAt && <span>· {r.status === 'completed' ? 'finished' : 'stopped'} {when(r.statusAt)}{r.statusBy ? ` by ${r.statusBy}` : ''}{r.statusNote ? ` — ${r.statusNote}` : ''}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function OrderForm({ title, value, lockDrug, onSave, onCancel }: { title: string; value: typeof blank; lockDrug?: boolean; onSave: (f: typeof blank) => void; onCancel: () => void }) {
  const [f, setF] = useState(value);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  return (
    <div className="rounded-xl border-2 border-teal-200 bg-teal-50/40 p-3 space-y-2">
      <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-teal-900">{title}</h3><button type="button" className="p-1 text-slate-400 hover:text-slate-700" onClick={onCancel} aria-label="Cancel"><X className="w-4 h-4" /></button></div>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        <input className="input !py-1.5 text-sm col-span-2 sm:col-span-2" placeholder="Medicine, e.g. Inj. Ceftriaxone 1 g" value={f.drug} onChange={set('drug')} disabled={lockDrug} aria-label="Medicine" autoFocus={!lockDrug} />
        <input className="input !py-1.5 text-sm" placeholder="Dose" value={f.dose} onChange={set('dose')} aria-label="Dose" autoFocus={lockDrug} />
        <select className="input !py-1.5 text-sm" value={f.route} onChange={set('route')} aria-label="Route">{ROUTES.map(r => <option key={r}>{r}</option>)}</select>
        <select className="input !py-1.5 text-sm" value={f.frequency} onChange={set('frequency')} aria-label="Frequency">{FREQS.map(r => <option key={r}>{r}</option>)}</select>
        <input className="input !py-1.5 text-sm" placeholder="Duration" value={f.duration} onChange={set('duration')} aria-label="Duration" />
        <input className="input !py-1.5 text-sm col-span-2 sm:col-span-6" placeholder="Instructions (optional), e.g. after food, infuse over 30 min" value={f.instructions} onChange={set('instructions')} aria-label="Instructions" />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn-primary btn-sm" onClick={() => onSave(f)}>{lockDrug ? 'Save change' : 'Start'}</button>
      </div>
    </div>
  );
}
