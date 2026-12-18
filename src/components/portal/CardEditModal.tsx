import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { BLOOD_GROUPS, portalApi, type PatientProfile } from '@/lib/portal';
import { cn } from '@/lib/utils';

const COMMON = ['Diabetes', 'High BP', 'Asthma', 'Thyroid', 'Heart disease', 'Kidney disease', 'Epilepsy', 'Pregnant'];
const list = (s: string) => [...new Set(s.split(',').map(a => a.trim()).filter(Boolean))];

/** Edit what the health card shows. Allergies here are also what doctors see on the profile. */
export function CardEditModal({ profile, onClose, onSaved }: { profile: PatientProfile; onClose: () => void; onSaved: (p: PatientProfile) => void }) {
  const [f, setF] = useState({
    bloodGroup: profile.bloodGroup ?? '', allergies: (profile.allergies ?? []).join(', '), conditions: (profile.conditions ?? []).join(', '),
    emergencyName: profile.emergencyName ?? '', emergencyPhone: profile.emergencyPhone ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));
  const conds = list(f.conditions);
  const toggle = (c: string) => set('conditions', (conds.some(x => x.toLowerCase() === c.toLowerCase()) ? conds.filter(x => x.toLowerCase() !== c.toLowerCase()) : [...conds, c]).join(', '));

  async function save() {
    setBusy(true); setError('');
    try {
      onSaved(await portalApi.updateProfile(profile.id, {
        bloodGroup: f.bloodGroup, allergies: list(f.allergies), conditions: conds,
        emergencyName: f.emergencyName.trim(), emergencyPhone: f.emergencyPhone.trim(),
      }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={`${profile.name}'s health card`}
      footer={<>
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => { void save(); }}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save card</button>
      </>}>
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="hc-bg">Blood group</label>
          <select id="hc-bg" className="input" value={f.bloodGroup} onChange={e => set('bloodGroup', e.target.value)}>
            <option value="">Not known</option>
            {BLOOD_GROUPS.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="hc-al">Allergies</label>
          <input id="hc-al" className="input" placeholder="e.g. Penicillin, Sulfa, Peanuts" value={f.allergies} onChange={e => set('allergies', e.target.value)} />
          <p className="text-[11px] text-slate-500 mt-1">Separate with commas. Leave empty if none are known.</p>
        </div>
        <div>
          <label className="label" htmlFor="hc-co">Long-term conditions</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {COMMON.map(c => {
              const on = conds.some(x => x.toLowerCase() === c.toLowerCase());
              return (
                <button key={c} type="button" onClick={() => toggle(c)}
                  className={cn('text-xs font-semibold rounded-full border px-2.5 py-1', on ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300')}>
                  {on ? '✓ ' : '+ '}{c}
                </button>
              );
            })}
          </div>
          <input id="hc-co" className="input" placeholder="Others, separated with commas" value={f.conditions} onChange={e => set('conditions', e.target.value)} />
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
          <div className="text-sm font-semibold text-slate-800">Someone to call in an emergency</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input className="input" placeholder="Name (e.g. Meena — wife)" value={f.emergencyName} onChange={e => set('emergencyName', e.target.value)} aria-label="Emergency contact name" />
            <input className="input" inputMode="tel" placeholder="Mobile number" value={f.emergencyPhone} onChange={e => set('emergencyPhone', e.target.value)} aria-label="Emergency contact mobile" />
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}
