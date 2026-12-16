import { useEffect, useState } from 'react';
import { Eye, Loader2, MousePointerClick, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { AnnouncementModal } from '@/components/AccountPopups';

type Group = 'doctors' | 'clinics' | 'staff' | 'pharmacies' | 'labs' | 'patients';
const GROUPS: { id: Group; label: string }[] = [
  { id: 'doctors', label: 'Doctors' },
  { id: 'clinics', label: 'Clinic & hospital owners' },
  { id: 'staff', label: 'Staff (nurse, reception, billing…)' },
  { id: 'pharmacies', label: 'Pharmacies' },
  { id: 'labs', label: 'Labs' },
  { id: 'patients', label: 'Patients' },
];

interface Popup {
  id: number; title: string; body: string; imageUrl: string; ctaLabel: string; ctaUrl: string;
  audience: Group[]; onlyFree: boolean; repeat: 'once' | 'every_visit'; startsOn: string | null; endsOn: string | null;
  active: boolean; createdAt: string; seen?: number; closed?: number; clicked?: number;
}
const EMPTY: Omit<Popup, 'id' | 'createdAt'> = {
  title: '', body: '', imageUrl: '', ctaLabel: '', ctaUrl: '', audience: ['doctors', 'clinics'],
  onlyFree: false, repeat: 'once', startsOn: null, endsOn: null, active: true,
};

const fmt = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');

/** Popups the super admin shows inside the app: a new feature, an offer, a notice. */
export default function PopupsView() {
  const [list, setList] = useState<Popup[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<(Omit<Popup, 'id' | 'createdAt'> & { id?: number }) | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Popup[]>('/admin/crm/announcements').then(setList).catch(e => setError(e instanceof Error ? e.message : 'Could not load'));
  }, []);

  async function save() {
    if (!editing) return;
    setBusy(true); setError('');
    try {
      const { id, ...body } = editing;
      if (id) {
        const r = await api.put<Popup>(`/admin/crm/announcements/${id}`, body);
        setList(l => (l ?? []).map(p => (p.id === id ? { ...p, ...r } : p)));
      } else {
        const r = await api.post<Popup>('/admin/crm/announcements', body);
        setList(l => [r, ...(l ?? [])]);
      }
      setEditing(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  async function toggle(p: Popup) {
    try {
      const r = await api.put<Popup>(`/admin/crm/announcements/${p.id}`, { ...p, active: !p.active });
      setList(l => (l ?? []).map(x => (x.id === p.id ? { ...x, ...r } : x)));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
  }

  async function remove(p: Popup) {
    if (!window.confirm(`Delete the popup "${p.title}"?`)) return;
    try {
      await api.delete(`/admin/crm/announcements/${p.id}`);
      setList(l => (l ?? []).filter(x => x.id !== p.id));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not delete'); }
  }

  const set = (patch: Partial<Popup>) => setEditing(e => (e ? { ...e, ...patch } : e));

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Popups</h1>
          <p className="text-sm text-slate-500">Show a message inside Vyasa: a new feature, an offer, a notice. Pick who sees it. Everyone can close it.</p>
        </div>
        {!editing && <button type="button" className="btn-primary" onClick={() => setEditing({ ...EMPTY })}><Plus className="w-4 h-4" /> New popup</button>}
      </div>
      {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

      {editing && (
        <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">{editing.id ? 'Edit popup' : 'New popup'}</h2>
            <button type="button" aria-label="Close" className="text-slate-400 hover:text-slate-700" onClick={() => setEditing(null)}><X className="w-5 h-5" /></button>
          </div>
          <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Heading</span>
            <input className="input" maxLength={120} value={editing.title} onChange={e => set({ title: e.target.value })} placeholder="e.g. New: lab reports with your clinic's letterhead" /></label>
          <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Message</span>
            <textarea className="input min-h-28" maxLength={2000} value={editing.body} onChange={e => set({ body: e.target.value })} placeholder="What you want them to know." /></label>
          <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Picture (optional)</span>
            <input className="input" value={editing.imageUrl} onChange={e => set({ imageUrl: e.target.value })} placeholder="https://…" /></label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Button text (optional)</span>
              <input className="input" maxLength={40} value={editing.ctaLabel} onChange={e => set({ ctaLabel: e.target.value })} placeholder="e.g. See plans" /></label>
            <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Button opens</span>
              <input className="input" value={editing.ctaUrl} onChange={e => set({ ctaUrl: e.target.value })} placeholder="/app/plans or https://…" /></label>
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-semibold text-slate-700">Who sees it</span>
            <div className="flex flex-wrap gap-2">
              {GROUPS.map(g => {
                const on = editing.audience.includes(g.id);
                return (
                  <button key={g.id} type="button" aria-pressed={on}
                    onClick={() => set({ audience: on ? editing.audience.filter(x => x !== g.id) : [...editing.audience, g.id] })}
                    className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold', on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50')}>
                    {g.label}
                  </button>
                );
              })}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700 pt-1">
              <input type="checkbox" checked={editing.onlyFree} onChange={e => set({ onlyFree: e.target.checked })} /> Only accounts not on Pro (for offers)
            </label>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Show from</span>
              <input type="date" className="input" value={editing.startsOn ?? ''} onChange={e => set({ startsOn: e.target.value || null })} /></label>
            <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">Until</span>
              <input type="date" className="input" value={editing.endsOn ?? ''} onChange={e => set({ endsOn: e.target.value || null })} /></label>
            <label className="block space-y-1"><span className="text-sm font-semibold text-slate-700">How often</span>
              <select className="input" value={editing.repeat} onChange={e => set({ repeat: e.target.value as Popup['repeat'] })}>
                <option value="once">Once — gone after they close it</option>
                <option value="every_visit">Every time they open Vyasa</option>
              </select></label>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" className="btn-primary" disabled={busy} onClick={() => { void save(); }}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : editing.id ? 'Save' : editing.active ? 'Publish' : 'Save as off'}
            </button>
            <button type="button" className="btn-secondary" disabled={!editing.title || !editing.body} onClick={() => setPreview(true)}><Eye className="w-4 h-4" /> Preview</button>
            <label className="flex items-center gap-2 text-sm text-slate-700 ml-auto">
              <input type="checkbox" checked={editing.active} onChange={e => set({ active: e.target.checked })} /> On
            </label>
          </div>
          {preview && <AnnouncementModal preview a={{ id: 0, ...editing }} onDone={() => setPreview(false)} />}
        </section>
      )}

      {!list ? (!error && <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>)
        : list.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">No popups yet. Use <b>New popup</b> to tell people about a feature or an offer.</div>
        ) : (
          <div className="space-y-2">
            {list.map(p => {
              const ended = !!p.endsOn && p.endsOn < new Date().toISOString().slice(0, 10);
              return (
                <div key={p.id} className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-wrap items-start gap-3">
                  <div className="flex-1 min-w-[240px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">{p.title}</span>
                      <span className={cn('text-[11px] font-bold rounded-full px-2 py-0.5', ended ? 'bg-slate-100 text-slate-500' : p.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
                        {ended ? 'Ended' : p.active ? 'On' : 'Off'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">{p.body}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {p.audience.map(a => GROUPS.find(g => g.id === a)?.label.split(' (')[0]).join(', ')}
                      {p.onlyFree ? ' · not on Pro' : ''} · {p.repeat === 'once' ? 'once' : 'every visit'}
                      {(p.startsOn || p.endsOn) && ` · ${fmt(p.startsOn) || 'now'} – ${fmt(p.endsOn) || 'no end'}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span title="Saw it"><Eye className="inline w-3.5 h-3.5 mr-0.5" />{p.seen ?? 0}</span>
                    <span title="Tapped the button"><MousePointerClick className="inline w-3.5 h-3.5 mr-0.5" />{p.clicked ?? 0}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" role="switch" aria-checked={p.active} aria-label={`${p.title} on`} onClick={() => { void toggle(p); }}
                      className={cn('relative w-11 h-6 rounded-full transition-colors', p.active ? 'bg-teal-600' : 'bg-slate-300')}>
                      <span className={cn('absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all', p.active ? 'left-[22px]' : 'left-0.5')} />
                    </button>
                    <button type="button" aria-label="Edit" className="p-2 text-slate-500 hover:text-slate-900" onClick={() => setEditing({ ...p })}><Pencil className="w-4 h-4" /></button>
                    <button type="button" aria-label="Delete" className="p-2 text-slate-500 hover:text-red-600" onClick={() => { void remove(p); }}><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}
