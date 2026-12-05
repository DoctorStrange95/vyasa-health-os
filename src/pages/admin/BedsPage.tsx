import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, Loader2, Plus, Settings2, Trash2, Wrench, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore } from '@/store/usePadStore';
import { api } from '@/lib/api';
import { useClinicLocations } from '@/lib/useClinicLocations';
import { bedState, occupantOf, wardsOf, type BedState } from '@/lib/beds';
import { cn } from '@/lib/utils';
import type { Clinic, ClinicBed } from '@/types';

const BED_TYPES = ['General', 'Semi-Private', 'Private', 'ICU', 'HDU', 'NICU'];
const STATE_STYLE: Record<BedState, string> = {
  free: 'border-emerald-300 bg-emerald-50',
  occupied: 'border-red-300 bg-red-50',
  maintenance: 'border-slate-300 bg-slate-100',
};
const STATE_LABEL: Record<BedState, string> = { free: 'Free', occupied: 'Occupied', maintenance: 'Maintenance' };

const daysSince = (d?: string) => {
  if (!d) return null;
  const n = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Beds of each clinic: who is in which bed, which are free, and — for the
 * clinic manager — adding wards and beds. Occupancy comes from admitted
 * patients, so admitting and discharging keeps this page current.
 */
export default function BedsPage() {
  const { patients, showToast } = useAppStore();
  const user = useAuthStore(s => s.user);
  const { org, loadOrg, syncClinicsFromApi } = usePadStore();
  const clinics = useClinicLocations();
  const [clinicId, setClinicId] = useState('');
  const [filter, setFilter] = useState<'all' | BedState>('all');
  const [manage, setManage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ ward: '', newWard: '', type: 'General', count: '4', start: '' });

  const clinic: Clinic | undefined = clinics.find(c => c.id === clinicId) ?? clinics[0];
  const beds = clinic?.beds ?? [];
  // The clinic manager (or the owner of a solo clinic) manages beds.
  const canManage = !!clinic && (user?.role === 'clinic_manager' || org?.owner_id === user?.id || (!org && user?.role === 'clinic_admin'));

  const rows = useMemo(() => clinic ? beds.map(b => ({ bed: b, state: bedState(b, clinic, patients), patient: occupantOf(b, clinic, patients) })) : [], [beds, clinic, patients]);
  const stats = {
    total: rows.length,
    free: rows.filter(r => r.state === 'free').length,
    occupied: rows.filter(r => r.state === 'occupied').length,
    maintenance: rows.filter(r => r.state === 'maintenance').length,
  };
  const wards = wardsOf(clinic);
  const admittedNoBed = patients.filter(p => (p.status === 'IPD' || p.status === 'Critical') && (!p.clinicId || p.clinicId === clinic?.id) && !p.bed);

  async function saveBeds(next: ClinicBed[], msg: string) {
    if (!clinic) return;
    setSaving(true);
    try {
      await api.patch(`/clinics/${clinic.id}`, { beds: next });
      await Promise.all([loadOrg(), syncClinicsFromApi()]);
      showToast(msg, 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save beds', 'error');
    } finally { setSaving(false); }
  }

  function addBeds() {
    const ward = (draft.ward === '__new' ? draft.newWard : draft.ward || draft.newWard).trim();
    const count = Math.min(50, Math.max(1, Number(draft.count) || 1));
    if (!ward) { showToast('Enter the ward name', 'error'); return; }
    const inWard = beds.filter(b => b.ward === ward).map(b => parseInt(b.number)).filter(Number.isFinite);
    let n = Number(draft.start) || (inWard.length ? Math.max(...inWard) + 1 : 1);
    const added: ClinicBed[] = Array.from({ length: count }, () => ({ id: `bed-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, number: String(n++), ward, type: draft.type }));
    void saveBeds([...beds, ...added], `${count} bed${count === 1 ? '' : 's'} added to ${ward}`);
    setDraft(d => ({ ...d, start: '' }));
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><BedDouble className="w-6 h-6 text-teal-500" /> Beds & wards</h1>
          <p className="page-subtitle">{stats.total} beds · {stats.free} free · {stats.occupied} occupied{stats.maintenance ? ` · ${stats.maintenance} in maintenance` : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          {clinics.length > 1 && (
            <select className="input !py-2" value={clinic?.id ?? ''} onChange={e => { setClinicId(e.target.value); setManage(false); }} aria-label="Clinic">
              {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {canManage && (
            <button type="button" onClick={() => setManage(m => !m)} className={manage ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}>
              {manage ? <X className="w-4 h-4" /> : <Settings2 className="w-4 h-4" />} {manage ? 'Done' : 'Manage beds'}
            </button>
          )}
          <Link to={`/app/admit${clinic ? `?clinic=${clinic.id}` : ''}`} className="btn-primary btn-sm"><Plus className="w-4 h-4" /> Admit patient</Link>
        </div>
      </div>

      {!clinic && <div className="card p-8 text-center text-slate-500">No clinic set up yet. Add one in Organisation → My Clinics.</div>}

      {clinic && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {([['all', 'All beds', stats.total], ['free', 'Free', stats.free], ['occupied', 'Occupied', stats.occupied], ['maintenance', 'Maintenance', stats.maintenance]] as const).map(([k, l, v]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                className={cn('card p-4 text-left transition-colors', filter === k && 'ring-2 ring-teal-500')}>
                <div className="text-xs font-semibold text-slate-500">{l}</div>
                <div className="text-2xl font-black text-slate-900 tabular-nums">{v}</div>
                {k === 'occupied' && stats.total > 0 && <div className="text-[11px] text-slate-500">{Math.round((stats.occupied / stats.total) * 100)}% occupancy</div>}
              </button>
            ))}
          </div>

          {admittedNoBed.length > 0 && (
            <div className="card p-3 border-amber-200 bg-amber-50 text-sm text-amber-900">
              <b>{admittedNoBed.length} admitted without a bed:</b>{' '}
              {admittedNoBed.slice(0, 6).map((p, i) => <span key={p.id}>{i ? ', ' : ''}<Link className="underline" to={`/app/patients/${p.id}`}>{p.name}</Link></span>)}
            </div>
          )}

          {manage && canManage && (
            <div className="card p-4 space-y-3 border-teal-200">
              <h2 className="text-sm font-bold text-slate-800">Add beds to {clinic.name}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                <div className="col-span-2 sm:col-span-1">
                  <label className="label">Ward</label>
                  <select className="input" value={draft.ward} onChange={e => setDraft(d => ({ ...d, ward: e.target.value }))}>
                    <option value="">{wards.length ? 'Choose ward' : 'New ward'}</option>
                    {wards.map(w => <option key={w} value={w}>{w}</option>)}
                    {wards.length > 0 && <option value="__new">+ New ward…</option>}
                  </select>
                </div>
                {(draft.ward === '__new' || !wards.length || !draft.ward) && (
                  <div className="col-span-2 sm:col-span-1">
                    <label className="label">New ward name</label>
                    <input className="input" placeholder="e.g. General, ICU, Female ward" value={draft.newWard} onChange={e => setDraft(d => ({ ...d, newWard: e.target.value }))} />
                  </div>
                )}
                <div>
                  <label className="label">Bed type</label>
                  <select className="input" value={draft.type} onChange={e => setDraft(d => ({ ...d, type: e.target.value }))}>
                    {BED_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">How many</label>
                  <input className="input" type="number" min={1} max={50} value={draft.count} onChange={e => setDraft(d => ({ ...d, count: e.target.value }))} />
                </div>
                <div>
                  <label className="label">Start at no.</label>
                  <input className="input" type="number" min={1} placeholder="auto" value={draft.start} onChange={e => setDraft(d => ({ ...d, start: e.target.value }))} />
                </div>
              </div>
              <button type="button" onClick={addBeds} disabled={saving} className="btn-primary btn-sm">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add beds
              </button>
            </div>
          )}

          {wards.length === 0 && (
            <div className="card p-8 text-center text-slate-500 text-sm">
              No beds in {clinic.name} yet.{canManage ? ' Use "Manage beds" to add wards and beds.' : ' Ask the clinic manager to add them.'}
            </div>
          )}

          {wards.map(ward => {
            const inWard = rows.filter(r => (r.bed.ward || 'General') === ward && (filter === 'all' || r.state === filter));
            const all = rows.filter(r => (r.bed.ward || 'General') === ward);
            if (!inWard.length && filter !== 'all') return null;
            return (
              <section key={ward} className="space-y-2">
                <h2 className="text-sm font-bold text-slate-700">{ward} <span className="font-normal text-slate-500">· {all.filter(r => r.state === 'free').length} free of {all.length}</span></h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {inWard.map(({ bed, state, patient }) => {
                    const days = daysSince(patient?.admitDate);
                    return (
                      <div key={bed.id} className={cn('rounded-xl border-2 p-3 space-y-1', STATE_STYLE[state])}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900">Bed {bed.number}</span>
                          <span className="text-[10px] font-semibold text-slate-500">{bed.type ?? 'General'}</span>
                        </div>
                        <div className={cn('text-xs font-semibold', state === 'free' ? 'text-emerald-700' : state === 'occupied' ? 'text-red-700' : 'text-slate-500')}>{STATE_LABEL[state]}</div>
                        {patient && (
                          <Link to={`/app/patients/${patient.id}`} className="block text-sm font-semibold text-slate-900 hover:text-teal-700 truncate">
                            {patient.name}
                            <span className="block text-[11px] font-normal text-slate-500">{patient.diagnosis || '—'}{days !== null ? ` · day ${days + 1}` : ''}</span>
                          </Link>
                        )}
                        {state === 'free' && !manage && (
                          <Link to={`/app/admit?clinic=${clinic.id}&bed=${bed.id}`} className="text-xs font-semibold text-teal-700">Admit here →</Link>
                        )}
                        {manage && canManage && state !== 'occupied' && (
                          <div className="flex gap-1 pt-1">
                            <button type="button" disabled={saving} title={bed.maintenance ? 'Back in use' : 'Mark under maintenance'}
                              onClick={() => saveBeds(beds.map(b => b.id === bed.id ? { ...b, maintenance: !b.maintenance } : b), bed.maintenance ? `Bed ${bed.number} back in use` : `Bed ${bed.number} under maintenance`)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-white"><Wrench className="w-3.5 h-3.5" /></button>
                            <button type="button" disabled={saving} title="Remove bed"
                              onClick={() => { if (window.confirm(`Remove ${ward} bed ${bed.number}?`)) void saveBeds(beds.filter(b => b.id !== bed.id), `Bed ${bed.number} removed`); }}
                              className="p-1.5 rounded-lg text-red-500 hover:bg-white"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
