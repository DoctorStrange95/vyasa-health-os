import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CalendarPlus, Loader2, Pencil, Plus, Trash2, UserRound, Video, MapPin } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { BLOOD_GROUPS, RELATION_LABEL, portalApi, type PatientProfile, type PortalMe, type Relation } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';
import { MyAppointments, MyCareRequests, MyRecords, PaymentsDue } from '@/components/portal/PatientActivity';
import { MyOrders } from '@/components/portal/MyOrders';

const SEX_LABEL = { M: 'Male', F: 'Female', Other: 'Other' } as const;

/** The patient's home: who they look after (self + family) and what they can do next. */
export default function PatientHomePage() {
  const [me, setMe] = useState<PortalMe | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<PatientProfile | 'new' | null>(null);

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => { if (alive) setMe(m); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);

  const profiles = me?.profiles ?? [];
  const self = profiles.find(p => p.relation === 'self');

  async function remove(p: PatientProfile) {
    if (!window.confirm(`Remove ${p.name} from your account?`)) return;
    try {
      await portalApi.removeProfile(p.id);
      setMe(m => m && { ...m, profiles: (m.profiles ?? []).filter(x => x.id !== p.id) });
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not remove'); }
  }

  function saved(p: PatientProfile) {
    setMe(m => m && { ...m, profiles: (m.profiles ?? []).some(x => x.id === p.id) ? (m.profiles ?? []).map(x => x.id === p.id ? p : x) : [...(m.profiles ?? []), p] });
    setEditing(null);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Hello{self ? `, ${self.name.split(' ')[0]}` : ''}</h1>
          <p className="text-sm text-slate-500">What would you like to do?</p>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <Link to="/patient/book" className="card p-4 hover:border-teal-300 transition-colors">
            <CalendarPlus className="w-6 h-6 text-teal-600" />
            <div className="font-bold text-slate-900 mt-2">Book a doctor</div>
            <div className="text-xs text-slate-500 mt-0.5">Find by speciality or city and book a visit</div>
          </Link>
          <Link to="/patient/ask" className="card p-4 hover:border-teal-300 transition-colors">
            <MapPin className="w-6 h-6 text-teal-600" />
            <div className="font-bold text-slate-900 mt-2">Consult a doctor</div>
            <div className="text-xs text-slate-500 mt-0.5">At the clinic, by phone or by video — the first doctor to accept gives you a time</div>
          </Link>
          <Link to="/patient/ask?mode=video" className="card p-4 hover:border-teal-300 transition-colors">
            <Video className="w-6 h-6 text-teal-600" />
            <div className="font-bold text-slate-900 mt-2">Video consultation</div>
            <div className="text-xs text-slate-500 mt-0.5">See a doctor on video, often within 30 minutes</div>
          </Link>
        </div>

        {me && <PaymentsDue />}
        {me && <MyOrders />}
        {me && <MyCareRequests />}
        {me && <MyAppointments profiles={profiles} />}
        {me && <MyRecords profiles={profiles} />}
        <section className="card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="font-bold text-slate-900">My family</h2>
              <p className="text-xs text-slate-500">Everyone you book for. Allergies here are shown to the doctor.</p>
            </div>
            <button type="button" className="btn-primary btn-sm" onClick={() => setEditing('new')} disabled={!me}><Plus className="w-4 h-4" /> Add member</button>
          </div>
          {error && <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> {error}</p>}
          {!me && !error && <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
          <div className="divide-y divide-slate-100">
            {profiles.map(p => (
              <div key={p.id} className="flex items-center gap-3 py-3">
                <div className="w-10 h-10 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><UserRound className="w-5 h-5" /></div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{p.name} <span className="text-xs font-normal text-slate-500">· {RELATION_LABEL[p.relation]}</span></div>
                  <div className="text-xs text-slate-500">
                    {p.age ?? '—'}y · {SEX_LABEL[p.sex] ?? p.sex}{p.bloodGroup ? ` · ${p.bloodGroup}` : ''}
                    {p.allergies.length > 0 && <span className="text-red-600 font-semibold"> · Allergic to {p.allergies.join(', ')}</span>}
                  </div>
                </div>
                <button type="button" aria-label={`Edit ${p.name}`} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" onClick={() => setEditing(p)}><Pencil className="w-4 h-4" /></button>
                {p.relation !== 'self' && <button type="button" aria-label={`Remove ${p.name}`} className="p-2 rounded-lg hover:bg-red-50 text-red-500" onClick={() => remove(p)}><Trash2 className="w-4 h-4" /></button>}
              </div>
            ))}
          </div>
        </section>
      </main>
      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}

function ProfileModal({ profile, onClose, onSaved }: { profile: PatientProfile | null; onClose: () => void; onSaved: (p: PatientProfile) => void }) {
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
