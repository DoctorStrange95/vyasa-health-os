import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Edit2, MapPin, Plus, Trash2, X } from 'lucide-react';
import { usePadStore } from '@/store/usePadStore';
import { useAppStore } from '@/store/useAppStore';
import { cn } from '@/lib/utils';
import type { Clinic, ClinicBed } from '@/types';

// Clinics & branches (My Clinic): every location with its address, timings,
// fee, daily patient cap and beds. Moved out of Settings so everything about
// running the clinic lives under My Clinic. Old links to
// /app/settings?tab=clinics still land here.

// ─── Clinics tab ─────────────────────────────────────────────────────────────

const CLINIC_COLORS = ['#0d9488', '#0a3d62', '#7f1d1d', '#1e293b', '#7c3aed', '#b45309'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 === 0 ? '00' : '30';
  return `${String(h).padStart(2, '0')}:${m}`;
});

function fmt12(t: string) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 || 12;
  return m === 0 ? `${hh}${ampm}` : `${hh}:${String(m).padStart(2, '0')}${ampm}`;
}

function buildTimingsString(schedule: import('@/types').DaySchedule[]): string {
  const open = schedule.filter(d => d.open && d.sessions.length > 0);
  if (open.length === 0) return 'Closed';
  const groups: string[] = [];
  let i = 0;
  while (i < open.length) {
    let j = i;
    while (j + 1 < open.length &&
      open[j + 1].day === open[j].day + 1 &&
      JSON.stringify(open[j].sessions) === JSON.stringify(open[j + 1].sessions)) j++;
    const dayLabel = i === j
      ? DAY_NAMES[open[i].day]
      : `${DAY_NAMES[open[i].day]}–${DAY_NAMES[open[j].day]}`;
    const timePart = open[i].sessions.map(s => `${fmt12(s.start)}–${fmt12(s.end)}`).join(', ');
    groups.push(`${dayLabel} ${timePart}`);
    i = j + 1;
  }
  return groups.join(' · ');
}

function emptySchedule(): import('@/types').DaySchedule[] {
  return Array.from({ length: 7 }, (_, d) => ({
    day: d,
    open: d >= 1 && d <= 6,
    sessions: d >= 1 && d <= 6 ? [{ start: '09:00', end: '13:00' }] : [],
    maxPatients: 20,
  }));
}

// ─── Clinic add/edit modal ────────────────────────────────────────────────────

function ClinicModal({ clinic: init, onSave, onClose }: {
  clinic: Clinic;
  onSave: (c: Clinic) => void;
  onClose: () => void;
}) {
  const [c, setC] = useState<Clinic>({ ...init, schedule: init.schedule?.length ? init.schedule : emptySchedule() });
  const [locLoading, setLocLoading] = useState(false);
  const set = (k: keyof Clinic, v: unknown) => setC(prev => ({ ...prev, [k]: v }));

  // GPS → Nominatim reverse geocode (no API key)
  async function useMyLocation() {
    if (!navigator.geolocation) return;
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(async pos => {
      try {
        const { latitude: lat, longitude: lon } = pos.coords;
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&addressdetails=1`,
          { headers: { 'Accept-Language': 'en' } }
        );
        const data = await res.json();
        const a = data.address ?? {};
        const parts = [a.road, a.suburb ?? a.neighbourhood, a.city ?? a.town ?? a.village, a.postcode].filter(Boolean);
        setC(prev => ({
          ...prev,
          address: parts.join(', '),
          lat, lng: lon,
          state: a.state ?? prev.state ?? '',
          city: a.city ?? a.town ?? a.village ?? prev.city ?? '',
          pincode: a.postcode ?? prev.pincode ?? '',
        }));
      } finally {
        setLocLoading(false);
      }
    }, () => setLocLoading(false));
  }

  function updateDay(day: number, patch: Partial<import('@/types').DaySchedule>) {
    setC(prev => ({
      ...prev,
      schedule: prev.schedule.map(d => d.day === day ? { ...d, ...patch } : d),
    }));
  }

  function addSession(day: number) {
    const d = c.schedule.find(x => x.day === day)!;
    if (d.sessions.length >= 3) return;
    const defaults = [{ start: '17:00', end: '20:00' }, { start: '21:00', end: '23:30' }];
    const def = defaults[d.sessions.length - 1] ?? { start: '17:00', end: '20:00' };
    updateDay(day, { sessions: [...d.sessions, def] });
  }

  function removeSession(day: number, idx: number) {
    const d = c.schedule.find(x => x.day === day)!;
    const next = d.sessions.filter((_, i) => i !== idx);
    updateDay(day, { sessions: next, open: next.length > 0 });
  }

  function updateSession(day: number, idx: number, k: 'start' | 'end', v: string) {
    const d = c.schedule.find(x => x.day === day)!;
    updateDay(day, { sessions: d.sessions.map((s, i) => i === idx ? { ...s, [k]: v } : s) });
  }

  function toggleDay(day: number) {
    const d = c.schedule.find(x => x.day === day)!;
    const nowOpen = !d.open;
    updateDay(day, { open: nowOpen, sessions: nowOpen && d.sessions.length === 0 ? [{ start: '09:00', end: '13:00' }] : d.sessions });
  }

  function save() {
    const timings = buildTimingsString(c.schedule);
    const maxPat = Math.max(...c.schedule.filter(d => d.open).map(d => d.maxPatients), c.maxPatients ?? 20);
    onSave({ ...c, timings, maxPatients: maxPat });
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/50 overflow-y-auto p-4 py-8">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-bold text-lg text-slate-900">{init.name ? 'Edit Clinic' : 'Add New Clinic'}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-5">
          {/* Name + colour */}
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex-1 min-w-[12rem]">
              <label className="label">Clinic Name *</label>
              <input className="input" value={c.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Roy Clinic" autoFocus />
            </div>
            <div className="flex gap-1.5 pb-1">
              {CLINIC_COLORS.map(col => (
                <button key={col} type="button" onClick={() => set('color', col)} aria-label={`Clinic colour ${col}`}
                  className={cn('w-7 h-7 rounded-full border-2 transition-all', c.color === col ? 'border-slate-800 scale-110' : 'border-transparent')}
                  style={{ background: col }} />
              ))}
            </div>
          </div>

          {/* Address + location picker */}
          <div>
            <label className="label">Address</label>
            <div className="flex gap-2">
              <input className="input flex-1" value={c.address} onChange={e => set('address', e.target.value)} placeholder="Street, Area, City – PIN" />
              <button type="button" onClick={useMyLocation} disabled={locLoading}
                className="btn-secondary flex-shrink-0 flex items-center gap-1.5 text-teal-600 border-teal-200 hover:bg-teal-50">
                {locLoading
                  ? <span className="w-4 h-4 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                  : <MapPin className="w-4 h-4" />}
                {locLoading ? 'Locating…' : 'Use GPS'}
              </button>
            </div>
            {c.lat && <p className="text-[11px] text-teal-600 mt-1">📍 {c.lat.toFixed(5)}, {c.lng?.toFixed(5)}</p>}
          </div>

          {/* State / City / Pincode — patients search & pick chambers by location */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">State</label>
              <input className="input" value={c.state ?? ''} onChange={e => set('state', e.target.value)} placeholder="West Bengal" />
            </div>
            <div>
              <label className="label">City</label>
              <input className="input" value={c.city ?? ''} onChange={e => set('city', e.target.value)} placeholder="Kolkata" />
            </div>
            <div>
              <label className="label">Pincode</label>
              <input className="input" value={c.pincode ?? ''} onChange={e => set('pincode', e.target.value)} placeholder="700059" inputMode="numeric" maxLength={6} />
            </div>
          </div>

          {/* Phone + fee */}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Phone / WhatsApp</label><input className="input" value={c.phone ?? ''} onChange={e => set('phone', e.target.value)} placeholder="+91 98765 43210" /></div>
            <div><label className="label">Consult Fee (₹)</label><input type="number" className="input" value={c.fee} onChange={e => set('fee', Number(e.target.value))} /></div>
          </div>

          {/* Day-by-day schedule */}
          <div>
            <label className="label mb-2">Weekly Schedule & Patient Caps</label>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              {c.schedule.map((d) => (
                <div key={d.day} className={cn('px-4 py-3 border-b border-slate-100 last:border-0', d.open ? 'bg-white' : 'bg-slate-50')}>
                  <div className="flex flex-wrap items-start gap-3">
                    {/* Day toggle */}
                    <button type="button" onClick={() => toggleDay(d.day)}
                      className={cn('flex items-center gap-1.5 w-14 flex-shrink-0 mt-0.5 text-xs font-bold rounded-lg px-2 py-1.5 transition-colors',
                        d.open ? 'bg-teal-100 text-teal-700' : 'bg-slate-200 text-slate-400')}>
                      <span className={cn('w-2 h-2 rounded-full flex-shrink-0', d.open ? 'bg-teal-500' : 'bg-slate-300')} />
                      {DAY_NAMES[d.day]}
                    </button>

                    {d.open ? (
                      <div className="flex-1 min-w-[13rem] space-y-2">
                        {d.sessions.map((s, si) => (
                          <div key={si} className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] text-slate-400 w-14 text-right flex-shrink-0">
                              {['Morning', 'Evening', 'Night'][si] ?? `Slot ${si + 1}`}
                            </span>
                            <select value={s.start} onChange={e => updateSession(d.day, si, 'start', e.target.value)}
                              className="input py-1.5 text-sm w-24 flex-shrink-0">
                              {TIME_SLOTS.map(t => <option key={t}>{t}</option>)}
                            </select>
                            <span className="text-slate-400 text-sm">–</span>
                            <select value={s.end} onChange={e => updateSession(d.day, si, 'end', e.target.value)}
                              className="input py-1.5 text-sm w-24 flex-shrink-0">
                              {TIME_SLOTS.map(t => <option key={t}>{t}</option>)}
                            </select>
                            <button type="button" onClick={() => removeSession(d.day, si)} aria-label="Remove session" className="p-1.5 text-slate-300 hover:text-red-400 transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center gap-4">
                          {d.sessions.length < 3 && !(d.sessions.length === 1 && d.sessions[0].start === '00:00' && d.sessions[0].end === '23:30') && (
                            <button type="button" onClick={() => addSession(d.day)}
                              className="text-xs text-teal-600 hover:text-teal-700 flex items-center gap-1">
                              <Plus className="w-3 h-3" /> Add {['evening', 'night'][d.sessions.length - 1] ?? 'another'} session
                            </button>
                          )}
                          <label className="flex items-center gap-1.5 cursor-pointer select-none">
                            <input type="checkbox"
                              checked={d.sessions.length === 1 && d.sessions[0].start === '00:00' && d.sessions[0].end === '23:30'}
                              onChange={e => {
                                updateDay(d.day, { sessions: e.target.checked ? [{ start: '00:00', end: '23:30' }] : [{ start: '09:00', end: '13:00' }] });
                              }}
                              className="w-3.5 h-3.5 accent-teal-600 cursor-pointer"
                            />
                            <span className="text-xs text-slate-500 font-medium">24 hrs</span>
                          </label>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 mt-1.5 italic">Closed · tap day to open</span>
                    )}

                    {/* Cap */}
                    {d.open && (
                      <div className="flex items-center gap-1.5 flex-shrink-0 ml-auto">
                        <span className="text-[10px] text-slate-400">Max</span>
                        <input type="number" min={1} max={999} value={d.maxPatients}
                          onChange={e => updateDay(d.day, { maxPatients: Number(e.target.value) })}
                          className="w-20 text-center input py-1.5 text-sm font-semibold" />
                        <span className="text-[10px] text-slate-400">pts</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* IPD Beds */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="label mb-0">IPD Beds (optional)</label>
              <button type="button"
                onClick={() => {
                  const newBed: ClinicBed = { id: `bed-${Date.now()}`, number: String((c.beds?.length ?? 0) + 1), ward: 'General' };
                  set('beds', [...(c.beds ?? []), newBed]);
                }}
                className="btn-secondary btn-sm text-xs">
                <Plus className="w-3 h-3" /> Add Bed
              </button>
            </div>
            {(!c.beds || c.beds.length === 0) ? (
              <p className="text-xs text-slate-400">No beds configured. Add beds if this clinic has an IPD setup.</p>
            ) : (
              <div className="space-y-2">
                {c.beds.map((bed, bi) => (
                  <div key={bed.id} className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 w-6 text-right flex-shrink-0">#{bi + 1}</span>
                    <input
                      value={bed.number}
                      onChange={e => set('beds', c.beds!.map((b, i) => i === bi ? { ...b, number: e.target.value } : b))}
                      placeholder="Bed No."
                      className="input text-sm py-1.5 w-20 flex-shrink-0"
                    />
                    <input
                      value={bed.ward}
                      onChange={e => set('beds', c.beds!.map((b, i) => i === bi ? { ...b, ward: e.target.value } : b))}
                      placeholder="Ward"
                      className="input text-sm py-1.5 flex-1"
                    />
                    <select
                      value={bed.type ?? 'General'}
                      onChange={e => set('beds', c.beds!.map((b, i) => i === bi ? { ...b, type: e.target.value } : b))}
                      className="input text-sm py-1.5 w-32 flex-shrink-0"
                    >
                      <option>General</option>
                      <option>ICU</option>
                      <option>Private</option>
                      <option>Semi-Private</option>
                    </select>
                    <button type="button"
                      onClick={() => set('beds', c.beds!.filter((_, i) => i !== bi))}
                      className="text-slate-300 hover:text-red-400 transition-colors flex-shrink-0">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
          <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button onClick={save} disabled={!c.name.trim()} className="btn-primary flex-1">Save Clinic</button>
        </div>
      </div>
    </div>
  );
}

function ClinicsTab() {
  const { clinics, addClinic, updateClinic, removeClinic } = usePadStore();
  const { showToast } = useAppStore();
  const [editClinic, setEditClinic] = useState<Clinic | null>(null);
  // ?edit=<id> (e.g. "Set up clinic" from Booking Requests) opens that clinic's editor.
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('edit');
  const linked = linkedId ? clinics.find(c => c.id === linkedId) ?? null : null;
  const editing = editClinic ?? linked;
  function closeEditor() {
    setEditClinic(null);
    if (linkedId) setParams({}, { replace: true });
  }
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  function openAdd() {
    setEditClinic({ id: `C${Date.now()}`, name: '', address: '', phone: '', fee: 500, maxPatients: 20, timings: '', schedule: emptySchedule(), color: CLINIC_COLORS[clinics.length % CLINIC_COLORS.length] });
  }
  function openEdit(c: Clinic) { setEditClinic({ ...c }); }
  function save(updated: Clinic) {
    const exists = clinics.find(c => c.id === updated.id);
    if (exists) updateClinic(updated); else addClinic(updated);
    showToast(exists ? 'Clinic updated' : 'Clinic added', 'success');
    closeEditor();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">My Clinics</h2>
          <p className="text-sm text-slate-500">Practice locations — set schedule & patient cap per day</p>
        </div>
        <button onClick={openAdd} className="btn-primary"><Plus className="w-4 h-4" /> Add Clinic</button>
      </div>

      {clinics.length === 0 ? (
        <div className="card p-10 text-center">
          <Building2 className="w-12 h-12 text-slate-200 mx-auto mb-3" />
          <p className="font-semibold text-slate-600">No clinics added yet</p>
          <p className="text-sm text-slate-400 mt-1 mb-4">Add your primary clinic or nursing home first</p>
          <button onClick={openAdd} className="btn-primary"><Plus className="w-4 h-4" /> Add First Clinic</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {clinics.map(c => {
            const openDays = c.schedule?.filter(d => d.open) ?? [];
            return (
              <div key={c.id} className="card p-5 hover:shadow-md transition-shadow relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full rounded-l-2xl" style={{ background: c.color ?? '#0d9488' }} />
                <div className="pl-3">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                        style={{ background: (c.color ?? '#0d9488') + '20' }}>
                        <Building2 className="w-4 h-4" style={{ color: c.color ?? '#0d9488' }} />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">{c.name}</div>
                        {c.address && <div className="text-xs text-slate-400 flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{c.address}</div>}
                      </div>
                    </div>
                    <div className="flex gap-1.5 flex-shrink-0">
                      <button onClick={() => openEdit(c)} aria-label={`Edit ${c.name}`} title="Edit clinic" className="btn-secondary btn-sm"><Edit2 className="w-3.5 h-3.5" /> Edit</button>
                      <button onClick={() => setConfirmDelete(c.id)} aria-label={`Delete ${c.name}`} title="Delete clinic" className="btn-secondary btn-sm text-red-500 border-red-200 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>

                  {/* Day chips */}
                  <div className="flex gap-1 flex-wrap mb-3">
                    {Array.from({ length: 7 }, (_, d) => {
                      const ds = c.schedule?.find(x => x.day === d);
                      return (
                        <span key={d} className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full',
                          ds?.open ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-400')}>
                          {DAY_NAMES[d]}
                          {ds?.open && <span className="ml-1 opacity-60">{ds.maxPatients}</span>}
                        </span>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="bg-slate-50 rounded-xl px-2 py-2">
                      <div className="text-sm font-bold text-slate-900">₹{c.fee}</div>
                      <div className="text-[10px] text-slate-400">Fee</div>
                    </div>
                    <div className="bg-slate-50 rounded-xl px-2 py-2">
                      <div className="text-sm font-bold text-slate-900">{openDays.length}d</div>
                      <div className="text-[10px] text-slate-400">Open days</div>
                    </div>
                    <div className="bg-slate-50 rounded-xl px-2 py-2">
                      <div className="text-sm font-bold text-slate-900">{(() => { const caps = openDays.map(d => Number(d.maxPatients)).filter(n => Number.isFinite(n) && n > 0); return caps.length ? Math.max(...caps) : '—'; })()}</div>
                      <div className="text-[10px] text-slate-400">Max cap</div>
                    </div>
                    <div className="bg-slate-50 rounded-xl px-2 py-2">
                      <div className="text-sm font-bold text-slate-900">{c.beds?.length ?? 0}</div>
                      <div className="text-[10px] text-slate-400">Beds</div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && <ClinicModal key={editing.id} clinic={editing} onSave={save} onClose={closeEditor} />}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full space-y-4 shadow-2xl">
            <h3 className="font-bold text-slate-900">Remove clinic?</h3>
            <p className="text-sm text-slate-500">This won't delete any patient data.</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDelete(null)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={async () => {
                const id = confirmDelete;
                setConfirmDelete(null);
                try {
                  await removeClinic(id);
                  showToast('Clinic removed', 'info');
                } catch {
                  showToast('Could not remove clinic — server error. Please try again.', 'error');
                }
              }}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-4 rounded-xl">Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


export default function ClinicsPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="page-title flex items-center gap-2"><MapPin className="w-6 h-6 text-teal-600" /> Clinics &amp; branches</h1>
        <p className="page-subtitle">Each location's address, timings, fee, daily patient limit and beds. Staff postings are set in My Team.</p>
      </div>
      <ClinicsTab />
    </div>
  );
}
