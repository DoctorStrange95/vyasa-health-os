import { useEffect, useState } from 'react';
import { usePadStore } from '@/store/usePadStore';
import { Loader2, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useClinicLocations } from '@/lib/useClinicLocations';
import { billingApi, CATEGORIES, CATEGORY_LABEL, newId, rupees, starterTariff, type ChargeCategory, type ClinicTariff, type TariffItem, GST_SLABS } from '@/lib/billing';

/**
 * Each clinic's price list: consultation, bed per day by bed type, tests,
 * procedures, services. Bills pick rates (and GST) from here; the manager, cashier and reception edit it.
 */
export function PriceList({ tariffs, canEdit, onSaved }: { tariffs: ClinicTariff[]; canEdit: boolean; onSaved: (t: ClinicTariff) => void }) {
  // The clinic's doctors and their consultation fees (set on each doctor's profile).
  const clinicDoctors = usePadStore(st => st.clinicDoctors);
  const loadClinicDoctors = usePadStore(st => st.loadClinicDoctors);
  useEffect(() => { void loadClinicDoctors(); }, [loadClinicDoctors]);
  const showToast = useAppStore(s => s.showToast);
  const clinics = useClinicLocations();
  const choices = tariffs.length ? tariffs : clinics.map(c => ({ clinicId: c.id, clinicName: c.name, items: [], bedTypes: [] }));
  const [clinicId, setClinicId] = useState(choices[0]?.clinicId ?? '');
  const current = choices.find(t => t.clinicId === clinicId) ?? choices[0];
  const [drafts, setDrafts] = useState<Record<string, TariffItem[]>>({});
  const items = drafts[current?.clinicId ?? ''] ?? current?.items ?? [];
  const dirty = !!current && current.clinicId in drafts;
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');

  if (!current) return <div className="card p-8 text-center text-sm text-slate-500">No clinic found. Add a clinic in Clinic settings first.</div>;

  const clinic = clinics.find(c => c.id === current.clinicId);
  const bedTypes = [...new Set([...(current.bedTypes ?? []), ...(clinic?.beds ?? []).map(b => b.type || b.ward).filter(Boolean)])];
  const missingBedTypes = bedTypes.filter(t => !items.some(i => i.category === 'bed' && i.name.toLowerCase() === t.toLowerCase()));
  const edit = (next: TariffItem[]) => setDrafts(d => ({ ...d, [current.clinicId]: next }));
  const setItem = (id: string, patch: Partial<TariffItem>) => edit(items.map(i => i.id === id ? { ...i, ...patch } : i));

  async function save() {
    const clean = items.filter(i => i.name.trim());
    setSaving(true);
    try {
      const r = await billingApi.saveTariff(current.clinicId, clean);
      onSaved({ ...current, items: r.items });
      setDrafts(d => { const n = { ...d }; delete n[current.clinicId]; return n; });
      showToast('Price list saved', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save the price list', 'error');
    } finally { setSaving(false); }
  }

  const ql = q.trim().toLowerCase();
  const shown = ql ? items.filter(i => i.name.toLowerCase().includes(ql)) : items;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {choices.length > 1 && (
          <select className="input !w-auto" value={current.clinicId} onChange={e => setClinicId(e.target.value)} aria-label="Clinic">
            {choices.map(c => <option key={c.clinicId} value={c.clinicId}>{c.clinicName}</option>)}
          </select>
        )}
        <input className="input !w-56" placeholder="Search items" value={q} onChange={e => setQ(e.target.value)} />
        <span className="text-xs text-slate-500">{items.length} item{items.length === 1 ? '' : 's'}</span>
        {canEdit && (
          <div className="ml-auto flex gap-2">
            {items.length === 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => edit(starterTariff(clinic, bedTypes))}><Sparkles className="w-4 h-4" /> Start with common items</button>}
            <button type="button" className="btn-primary btn-sm" disabled={!dirty || saving} onClick={save}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {dirty ? 'Save price list' : 'Saved'}
            </button>
          </div>
        )}
      </div>

      {!canEdit && <p className="text-xs text-slate-500">Only the clinic manager can change prices. Rates on a bill can still be adjusted for that bill.</p>}

      {canEdit && missingBedTypes.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 flex flex-wrap items-center gap-2">
          No daily rate yet for bed type{missingBedTypes.length > 1 ? 's' : ''}: <b>{missingBedTypes.join(', ')}</b>
          <button type="button" className="btn-secondary btn-sm" onClick={() => edit([...items, ...missingBedTypes.map(t => ({ id: newId('t'), category: 'bed' as const, name: t, rate: 0, unit: 'day' }))])}>Add them</button>
        </div>
      )}

      {CATEGORIES.map(cat => {
        const rows = shown.filter(i => i.category === cat);
        const doctorFees = cat === 'consultation' ? clinicDoctors.filter(d => (d.fee != null || d.tele_fee != null) && (!ql || d.name.toLowerCase().includes(ql))) : [];
        if (!rows.length && !doctorFees.length && (!canEdit || ql)) return null;
        return (
          <div key={cat} className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 bg-slate-50 border-b">
              <h3 className="text-sm font-bold text-slate-800">{CATEGORY_LABEL[cat]}{cat === 'bed' ? ' — rate per day' : ''}</h3>
              {canEdit && <button type="button" className="text-xs font-semibold text-teal-700 flex items-center gap-1"
                onClick={() => edit([...items, { id: newId('t'), category: cat as ChargeCategory, name: '', rate: 0, unit: cat === 'bed' ? 'day' : '' }])}><Plus className="w-3.5 h-3.5" /> Add</button>}
            </div>
            {cat === 'consultation' && doctorFees.length > 0 && (
              <div className="divide-y divide-slate-100 bg-teal-50/30">
                {doctorFees.map(d => (
                  <div key={d.id} className="flex items-center gap-2 px-4 py-1.5 text-sm">
                    <span className="flex-1 text-slate-800">Consultation — {d.name}{d.specialty ? <span className="text-xs text-slate-500"> · {d.specialty}</span> : null}</span>
                    <span className="font-semibold tabular-nums">{d.fee != null ? rupees(Number(d.fee)) : '—'}</span>
                    {d.tele_fee != null && <span className="text-xs text-slate-500 tabular-nums">phone/video {rupees(Number(d.tele_fee))}</span>}
                  </div>
                ))}
                <p className="px-4 py-1.5 text-[11px] text-slate-500">Each doctor's fee, from their profile. It is filled on the bill by itself when they see the patient.</p>
              </div>
            )}
            {rows.length === 0 && !(cat === 'consultation' && doctorFees.length) && <p className="px-4 py-3 text-xs text-slate-400">Nothing yet.</p>}
            <div className="divide-y divide-slate-100">
              {rows.map(i => (
                <div key={i.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-4 py-1.5">
                  {canEdit ? <>
                    <input className="input !py-1 basis-full sm:basis-auto min-w-0 flex-1 text-sm" placeholder="Name" value={i.name} onChange={e => setItem(i.id, { name: e.target.value })} aria-label="Name" />
                    <input className="input !py-1 !w-24 text-sm text-right" type="number" min={0} value={i.rate} onChange={e => setItem(i.id, { rate: Number(e.target.value) || 0 })} aria-label="Rate" />
                    <input className="input !py-1 !w-20 text-sm" placeholder="per" value={i.unit ?? ''} onChange={e => setItem(i.id, { unit: e.target.value })} aria-label="Unit" />
                    <select className="input !py-1 !w-20 text-xs" value={i.gst ?? 0} onChange={e => setItem(i.id, { gst: Number(e.target.value) })} aria-label="GST rate">
                      {GST_SLABS.map(g => <option key={g} value={g}>{g ? `GST ${g}%` : 'No GST'}</option>)}
                    </select>
                    <button type="button" aria-label="Remove" className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg" onClick={() => edit(items.filter(x => x.id !== i.id))}><Trash2 className="w-3.5 h-3.5" /></button>
                  </> : <>
                    <span className="flex-1 text-sm text-slate-800">{i.name}</span>
                    <span className="text-sm font-semibold tabular-nums">{rupees(i.rate)}{i.unit ? <span className="text-xs text-slate-500 font-normal"> / {i.unit}</span> : null}{i.gst ? <span className="text-[10px] text-slate-500 font-normal"> + {i.gst}% GST</span> : null}</span>
                  </>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
