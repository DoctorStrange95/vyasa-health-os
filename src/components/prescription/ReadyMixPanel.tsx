import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Zap, Plus, X, Search, Star, Check, Trash2, Save } from 'lucide-react';
import type { Medication } from '@/types';
import { usePadStore } from '@/store/usePadStore';

// Common GP "ready-mix" regimens — STARTING POINTS the doctor edits after adding.
// `keys` are words that, found in the diagnosis, make this regimen the suggestion.
type Regimen = { name: string; sub: string; dx: string; icd: string; keys: string[]; drugs: Partial<Medication>[] };

const READY_MIX: Regimen[] = [
  { name: 'URTI', sub: 'Cough & cold', dx: 'Upper Respiratory Tract Infection (URTI)', icd: 'J06.9',
    keys: ['urti', 'upper respiratory', 'cough', 'cold', 'coryza', 'pharyngitis', 'rhinitis'], drugs: [
    { drug: 'Paracetamol', dose: '500 mg', route: 'Oral', frequency: 'TDS', duration: '5 days', instructions: 'After food' },
    { drug: 'Cetirizine', dose: '10 mg', route: 'Oral', frequency: 'OD HS', duration: '5 days' },
    { drug: 'Ambroxol + Guaiphenesin syrup', dose: '10 ml', route: 'Oral', frequency: 'TDS', duration: '5 days' },
  ]},
  { name: 'UTI', sub: 'Urinary infection', dx: 'Urinary Tract Infection (UTI)', icd: 'N39.0',
    keys: ['uti', 'urinary', 'cystitis', 'dysuria'], drugs: [
    { drug: 'Nitrofurantoin', dose: '100 mg', route: 'Oral', frequency: 'BD', duration: '5 days', instructions: 'After food' },
    { drug: 'Paracetamol', dose: '500 mg', route: 'Oral', frequency: 'SOS', duration: '3 days' },
    { drug: 'Potassium citrate (alkalizer)', dose: '10 ml', route: 'Oral', frequency: 'BD', duration: '5 days' },
  ]},
  { name: 'AGE', sub: 'Acute gastroenteritis', dx: 'Acute Gastroenteritis (AGE)', icd: 'A09',
    keys: ['age', 'gastroenteritis', 'diarrhoea', 'diarrhea', 'loose stool', 'dysentery'], drugs: [
    { drug: 'ORS', dose: '1 sachet/glass', route: 'Oral', frequency: 'After each stool', duration: '3 days' },
    { drug: 'Ofloxacin + Ornidazole', dose: '1 tab', route: 'Oral', frequency: 'BD', duration: '3 days', instructions: 'After food' },
    { drug: 'Racecadotril', dose: '100 mg', route: 'Oral', frequency: 'TDS', duration: '3 days' },
    { drug: 'Probiotics', dose: '1 sachet', route: 'Oral', frequency: 'BD', duration: '5 days' },
  ]},
  { name: 'Viral fever', sub: 'Fever', dx: 'Viral Fever', icd: 'B34.9',
    keys: ['fever', 'pyrexia', 'viral'], drugs: [
    { drug: 'Paracetamol', dose: '500 mg', route: 'Oral', frequency: 'TDS', duration: '5 days', instructions: 'After food, SOS if temp >100°F' },
    { drug: 'ORS', dose: '1 glass', route: 'Oral', frequency: 'TDS', duration: '3 days' },
  ]},
  { name: 'Acid peptic', sub: 'Gastritis', dx: 'Acid Peptic Disease', icd: 'K30',
    keys: ['acid', 'peptic', 'gastritis', 'dyspepsia', 'gerd', 'reflux', 'heartburn'], drugs: [
    { drug: 'Pantoprazole', dose: '40 mg', route: 'Oral', frequency: 'OD', duration: '14 days', instructions: 'Before breakfast' },
    { drug: 'Domperidone', dose: '10 mg', route: 'Oral', frequency: 'TDS', duration: '5 days', instructions: 'Before food' },
  ]},
];

// Quick single drugs with sensible default dose/frequency/duration.
const COMMON_DRUGS: Partial<Medication>[] = [
  { drug: 'Paracetamol', dose: '500 mg', route: 'Oral', frequency: 'TDS', duration: '5 days', instructions: 'After food' },
  { drug: 'Pantoprazole', dose: '40 mg', route: 'Oral', frequency: 'OD', duration: '14 days', instructions: 'Before breakfast' },
  { drug: 'Cetirizine', dose: '10 mg', route: 'Oral', frequency: 'OD HS', duration: '5 days' },
  { drug: 'Amoxicillin + Clavulanate', dose: '625 mg', route: 'Oral', frequency: 'BD', duration: '5 days', instructions: 'After food' },
  { drug: 'Azithromycin', dose: '500 mg', route: 'Oral', frequency: 'OD', duration: '3 days', instructions: 'Before food' },
  { drug: 'Ibuprofen', dose: '400 mg', route: 'Oral', frequency: 'BD', duration: '3 days', instructions: 'After food' },
  { drug: 'Ondansetron', dose: '4 mg', route: 'Oral', frequency: 'SOS', duration: '2 days' },
  { drug: 'Multivitamin', dose: '1 tab', route: 'Oral', frequency: 'OD', duration: '15 days' },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matchesDx = (r: Regimen, dx: string) => {
  const d = dx.toLowerCase();
  return !!d && r.keys.some(k => new RegExp(`\\b${escapeRe(k)}\\b`).test(d));
};

/**
 * Ready Mix, the doctor's saved regimens and favourite drugs behind one
 * compact button. These used to be two always-open panels stacked above the
 * medicine list. A diagnosis that matches a regimen surfaces it as a single
 * one-tap suggestion; everything else lives in a searchable sheet.
 */
export function ReadyMixPanel({ diagnosis, currentRx, onLoadBundle, onAddDrug }: {
  diagnosis: string;
  currentRx: Partial<Medication>[];
  onLoadBundle: (drugs: Partial<Medication>[], dx?: { name: string; icd: string }) => void;
  onAddDrug: (drug: Partial<Medication>) => void;
}) {
  const { favDrugs, favPrescriptions, saveFavBundle, deleteFavBundle } = usePadStore();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [saveName, setSaveName] = useState('');
  const [saved, setSaved] = useState(false);

  const suggestion = useMemo(() => READY_MIX.find(r => matchesDx(r, diagnosis)), [diagnosis]);
  const alreadyHasSuggestion = suggestion
    ? suggestion.drugs.every(d => currentRx.some(c => (c.drug ?? '').toLowerCase() === (d.drug ?? '').toLowerCase()))
    : true;

  const needle = q.trim().toLowerCase();
  const hit = (...texts: (string | undefined)[]) => !needle || texts.some(t => (t ?? '').toLowerCase().includes(needle));

  const mine = [...favPrescriptions]
    .sort((a, b) => b.usageCount - a.usageCount)
    .filter(p => hit(p.label, ...p.drugs.map(d => d.drug)));
  const mixes = READY_MIX.filter(r => hit(r.name, r.sub, r.dx, ...r.drugs.map(d => d.drug)));
  const topDrugs = favDrugs.slice(0, 12).filter(d => hit(d.name));
  const favNames = new Set(favDrugs.map(d => d.name.toLowerCase()));
  const common = COMMON_DRUGS.filter(d => !favNames.has((d.drug ?? '').toLowerCase()) && hit(d.drug));

  const close = () => { setOpen(false); setQ(''); setSaved(false); };
  const loadMix = (r: Regimen) => { onLoadBundle(r.drugs, { name: r.dx, icd: r.icd }); close(); };
  const canSave = currentRx.filter(d => (d.drug ?? '').trim()).length >= 2;

  const drugLine = (drugs: Partial<Medication>[]) => drugs.map(d => d.drug).filter(Boolean).join(', ');

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 transition-colors">
          <Zap className="w-4 h-4" /> Ready Mix &amp; favourites
        </button>
        {suggestion && !alreadyHasSuggestion && (
          <button type="button" onClick={() => loadMix(suggestion)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-sm text-teal-800 hover:bg-teal-100 transition-colors">
            <Check className="w-4 h-4" />
            <span>Suggested: <strong>{suggestion.name}</strong> · {suggestion.drugs.length} meds</span>
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Portalled to <body>: this sits inside transformed ancestors, which
          would otherwise trap a position:fixed sheet inside them. */}
      {open && createPortal(
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/40" onClick={close}>
          <div className="w-full sm:max-w-lg max-h-[85dvh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-slate-100">
              <Zap className="w-4 h-4 text-amber-600" />
              <span className="font-semibold text-slate-800 flex-1">Ready Mix &amp; favourites</span>
              <button type="button" onClick={close} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 pt-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search regimen or drug…"
                  className="input w-full pl-9 text-sm" />
              </div>
            </div>

            <div className="overflow-y-auto px-4 py-3 space-y-4">
              {mine.length > 0 && (
                <section>
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">Your regimens</h3>
                  <div className="space-y-1.5">
                    {mine.map(p => (
                      <div key={p.id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                        <button type="button" className="flex-1 min-w-0 text-left" onClick={() => { onLoadBundle(p.drugs); close(); }}>
                          <div className="text-sm font-semibold text-slate-800 truncate">{p.label}</div>
                          <div className="text-xs text-slate-500 truncate">{drugLine(p.drugs)}{p.usageCount > 0 ? ` · used ${p.usageCount}×` : ''}</div>
                        </button>
                        <button type="button" aria-label={`Delete ${p.label}`} onClick={() => deleteFavBundle(p.id)}
                          className="p-1.5 rounded-lg text-slate-300 hover:text-rose-500 hover:bg-rose-50">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {mixes.length > 0 && (
                <section>
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">Ready Mix</h3>
                  <div className="space-y-1.5">
                    {mixes.map(r => (
                      <button key={r.name} type="button" onClick={() => loadMix(r)}
                        className={`w-full text-left rounded-xl border px-3 py-2 transition-colors ${r === suggestion ? 'border-teal-300 bg-teal-50' : 'border-slate-200 hover:border-amber-300 hover:bg-amber-50/50'}`}>
                        <div className="text-sm font-semibold text-slate-800">
                          {r.name} <span className="font-normal text-slate-400">· {r.sub}</span>
                          {r === suggestion && <span className="ml-1.5 text-[10px] font-bold text-teal-700">MATCHES DIAGNOSIS</span>}
                        </div>
                        <div className="text-xs text-slate-500 truncate">{drugLine(r.drugs)}</div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {(topDrugs.length > 0 || common.length > 0) && (
                <section>
                  <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">Single drugs</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {topDrugs.map(d => (
                      <button key={d.id} type="button"
                        onClick={() => onAddDrug({ drug: d.name, dose: d.dose, route: d.route, frequency: d.frequency, duration: d.duration, instructions: d.instructions })}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-amber-100">
                        <Star className="w-3 h-3 text-amber-500" /> {d.name}
                        <span className="text-slate-400">{d.dose} {d.frequency}</span>
                      </button>
                    ))}
                    {common.map(d => (
                      <button key={d.drug} type="button" onClick={() => onAddDrug(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50">
                        <Plus className="w-3 h-3 text-teal-500" /> {d.drug}
                        <span className="text-slate-400">{d.dose} {d.frequency}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {mine.length === 0 && mixes.length === 0 && topDrugs.length === 0 && common.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">Nothing matches “{q}”.</p>
              )}
            </div>

            {canSave && (
              <div className="border-t border-slate-100 px-4 py-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
                {saved ? (
                  <div className="flex items-center gap-2 text-sm font-medium text-emerald-700"><Check className="w-4 h-4" /> Saved to your regimens</div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input value={saveName} onChange={e => setSaveName(e.target.value)}
                      placeholder="Save today's Rx as… e.g. My URTI"
                      className="input flex-1 text-sm" />
                    <button type="button" disabled={!saveName.trim()}
                      onClick={() => {
                        saveFavBundle(saveName.trim(), currentRx.filter(d => (d.drug ?? '').trim()), diagnosis ? [diagnosis] : []);
                        setSaveName(''); setSaved(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
                      <Save className="w-4 h-4" /> Save
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
