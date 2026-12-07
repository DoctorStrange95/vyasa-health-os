import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { BLOOD_GROUPS, RELATION_LABEL, SEX_LABEL, portalApi, type PatientProfile, type Relation } from '@/lib/portal';
import { cn } from '@/lib/utils';

/** Add a family member, or edit anyone on the account (allergies here are shown to the doctor). */
export function ProfileModal({ profile, onClose, onSaved }: { profile: PatientProfile | null; onClose: () => void; onSaved: (p: PatientProfile) => void }) {
  const isSelf = profile?.relation === 'self';
  const [f, setF] = useState({
    name: profile?.name ?? '', relation: (profile?.relation ?? 'child') as Relation,
    useAge: !!profile && !profile.dob, dob: profile?.dob ?? '', age: profile?.age != null ? String(profile.age) : '',
    sex: profile?.sex ?? '', bloodGroup: profile?.bloodGroup ?? '', allergies: (profile?.allergies ?? []).join(', '), phone: profile?.phone ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  async function save() {
    if (f.name.trim().length < 2) { setError('Enter the full name'); return; }
    if (f.useAge ? f.age === '' : !f.dob) { setError(f.useAge ? 'Enter the age' : 'Enter the date of birth'); return; }
    if (!f.sex) { setError('Choose the sex'); return; }
    setError(''); setBusy(true);
    const body = {
      name: f.name.trim(), relation: f.relation, sex: f.sex as PatientProfile['sex'], bloodGroup: f.bloodGroup, phone: f.phone,
      allergies: f.allergies.split(',').map(a => a.trim()).filter(Boolean),
      ...(f.useAge ? { age: Number(f.age), dob: null } : { dob: f.dob }),
    };
    try {
      onSaved(profile ? await portalApi.updateProfile(profile.id, body) : await portalApi.addProfile(body));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={profile ? `Edit ${profile.name}` : 'Add a family member'}
      footer={<><button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={save} disabled={busy} className="btn-primary">{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</button></>}>
      <div className="space-y-3">
        <div>
          <label className="label">Full name</label>
          <input className="input" value={f.name} onChange={e => set('name', e.target.value)} />
        </div>
        {!isSelf && (
          <div>
            <label className="label">Relation to you</label>
            <select className="input" value={f.relation} onChange={e => set('relation', e.target.value as Relation)}>
              {(Object.keys(RELATION_LABEL) as Relation[]).filter(r => r !== 'self').map(r => <option key={r} value={r}>{RELATION_LABEL[r]}</option>)}
            </select>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="label">{f.useAge ? 'Age (years)' : 'Date of birth'}</label>
              <button type="button" className="text-[11px] font-semibold text-teal-700 mb-1" onClick={() => set('useAge', !f.useAge)}>{f.useAge ? 'Use date' : 'Use age'}</button>
            </div>
            {f.useAge
              ? <input className="input" type="number" min={0} max={120} value={f.age} onChange={e => set('age', e.target.value)} />
              : <input className="input" type="date" max={new Date().toISOString().slice(0, 10)} value={f.dob} onChange={e => set('dob', e.target.value)} />}
          </div>
          <div>
            <label className="label">Sex</label>
            <div className="grid grid-cols-3 gap-1">
              {(['M', 'F', 'Other'] as const).map(v => (
                <button key={v} type="button" aria-pressed={f.sex === v} onClick={() => set('sex', v)}
                  className={cn('rounded-lg border py-2 text-xs font-semibold', f.sex === v ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-600')}>{SEX_LABEL[v]}</button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">Blood group</label>
            <select className="input" value={f.bloodGroup} onChange={e => set('bloodGroup', e.target.value)}>
              <option value="">Don't know</option>
              {BLOOD_GROUPS.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Mobile (optional)</label>
            <input className="input" type="tel" value={f.phone} onChange={e => set('phone', e.target.value.replace(/[^\d+\s]/g, ''))} />
          </div>
        </div>
        <div>
          <label className="label">Allergies (comma separated)</label>
          <input className="input" placeholder="e.g. Penicillin, Sulfa, Peanuts" value={f.allergies} onChange={e => set('allergies', e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </div>
    </Modal>
  );
}
