import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileText, FlaskConical, Pencil, Plus, UserRound, Printer, ArrowRightLeft } from 'lucide-react';
import { bookingApi, portalApi, REFILED_KEY, RELATION_LABEL, type PatientProfile, type PortalRecords, type RecordDischarge, type Relation } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';
import { ProfileModal } from '@/components/portal/ProfileModal';
import { ProfileCard } from '@/components/portal/ProfileCard';
import { pickActiveProfile, setActiveProfileId } from '@/lib/activeProfile';
import { ConsultationList, RecordsLoading, ReportList } from '@/components/portal/HealthRecords';
import { MyUploads } from '@/components/portal/MyUploads';
import { useRecords } from '@/hooks/usePortalRecords';
import { printDischarge } from '@/lib/dischargeDoc';
import { api } from '@/lib/api';

type Tab = 'consultations' | 'reports';
const TABS: { key: Tab; label: string; Icon: typeof FileText }[] = [
  { key: 'consultations', label: 'Consultations', Icon: FileText },
  { key: 'reports', label: 'Reports', Icon: FlaskConical },
];

/** One family member at a time: their profile, consultations, reports and orders. */
export default function PatientRecordsPage() {
  const [params, setParams] = useSearchParams();
  const [profiles, setProfiles] = useState<PatientProfile[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<PatientProfile | 'new' | null>(null);
  const { data, error: recError, reload } = useRecords();

  const [refiled, setRefiled] = useState<{ profileId: string; name: string; isNew: boolean }[]>(() => {
    try { return JSON.parse(localStorage.getItem(REFILED_KEY) ?? '[]'); } catch { return []; }
  });
  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => { if (alive) { setProfiles(m.profiles ?? []); if (m.refiled?.length) setRefiled(m.refiled); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);
  // After a record changes hands: the people in the account and their records again.
  function reloadAll() {
    portalApi.me().then(m => setProfiles(m.profiles ?? [])).catch(() => {});
    reload();
  }

  const list = profiles ?? [];
  const self = list.find(p => p.relation === 'self') ?? list[0];
  const member = list.find(p => p.id === params.get('member')) ?? pickActiveProfile(list) ?? self;
  const tab = (TABS.some(t => t.key === params.get('tab')) ? params.get('tab') : 'consultations') as Tab;
  const go = (next: { member?: string; tab?: Tab }) => {
    const p = new URLSearchParams(params);
    if (next.member) { p.set('member', next.member); setActiveProfileId(next.member); }
    if (next.tab) p.set('tab', next.tab);
    setParams(p, { replace: true });
  };

  const count = (t: Tab) => {
    if (!data || !member) return null;
    if (t === 'consultations') return data.visits.filter(v => v.profileId === member.id).length;
    if (t === 'reports') return data.labs.filter(l => l.profileId === member.id).length + (data.documents ?? []).filter(d => d.profileId === member.id).length;
    return null;
  };
  const mrns = data && member ? data.clinics.filter(c => c.profileId === member.id) : [];

  function saved(p: PatientProfile) {
    setProfiles(xs => (xs ?? []).some(x => x.id === p.id) ? (xs ?? []).map(x => (x.id === p.id ? p : x)) : [...(xs ?? []), p]);
    setEditing(null);
    go({ member: p.id });
  }
  async function remove(p: PatientProfile) {
    if (!window.confirm(`Remove ${p.name} from your account? Their records at the clinic are not deleted.`)) return;
    try {
      await portalApi.removeProfile(p.id);
      setProfiles(xs => (xs ?? []).filter(x => x.id !== p.id));
      if (self) go({ member: self.id });
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not remove'); }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-4xl mx-auto px-4 py-5 space-y-4">
        <div className="flex items-center gap-3">
          <Link to="/patient" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-600" aria-label="Back to home"><ArrowLeft className="w-5 h-5" /></Link>
          <h1 className="text-xl font-extrabold text-slate-900">Health records</h1>
        </div>

        {/* Whose records */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Family member">
          {list.map(p => (
            <button key={p.id} type="button" role="tab" aria-selected={member?.id === p.id} onClick={() => go({ member: p.id })}
              className={cn('flex-none flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold',
                member?.id === p.id ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300')}>
              <UserRound className="w-4 h-4" /> {p.relation === 'self' ? `${p.name.split(' ')[0]} (me)` : p.name.split(' ')[0]}
            </button>
          ))}
          {profiles && (
            <button type="button" onClick={() => setEditing('new')} className="flex-none flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:border-teal-400">
              <Plus className="w-4 h-4" /> Add member
            </button>
          )}
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {refiled.length > 0 && (
          <p className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">
            {refiled.map(r => r.name).join(' and ')} {refiled.length === 1 ? 'now has' : 'now have'} {refiled.length === 1 ? 'a' : 'their'} own profile here. Their prescriptions and reports were under {self?.name ?? 'your name'} and have been moved to them.
            {' '}<button type="button" className="font-semibold underline" onClick={() => { try { localStorage.removeItem(REFILED_KEY); } catch { /* ignore */ } setRefiled([]); }}>OK</button>
          </p>
        )}

        {/* Profile and records appear together once both have loaded: the card grows
            with the hospital record numbers, which would push the records down. */}
        {member && !data && !recError && <RecordsLoading error="" />}

        {/* Profile */}
        {member && (data || recError) && (
          <ProfileCard member={member} mrns={mrns} actions={<>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(member)}><Pencil className="w-3.5 h-3.5" /> Edit profile</button>
            <AddHospitalRecord profileId={member.id} name={member.name} onAdded={reload} />
            {mrns.length > 0 && <WhoseRecord key={member.id} records={mrns} member={member} people={list} onMoved={reloadAll} />}
            {member.relation !== 'self' && <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => remove(member)}>Remove from account</button>}
          </>} />
        )}

        {/* What's on record */}
        {member && (data || recError) && (
          <section className="card p-4 sm:p-5">
            <div className="flex gap-1 bg-slate-100 rounded-xl p-1 mb-3" role="tablist" aria-label="Records">
              {TABS.map(({ key, label, Icon }) => {
                const n = count(key);
                return (
                  <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => go({ tab: key })}
                    className={cn('flex-1 flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg py-2 text-[13px] sm:text-sm font-semibold',
                      tab === key ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>
                    <Icon className="hidden sm:block w-4 h-4" /> {label}{n ? <span className="text-xs text-slate-500">({n})</span> : null}
                  </button>
                );
              })}
            </div>
            {!data ? <RecordsLoading error={recError} />
              : tab === 'consultations' ? <><DischargeList items={(data.discharges ?? []).filter(d => d.profileId === member.id)} /><ConsultationList data={data} profiles={list} profileId={member.id} /></>
              : <div className="space-y-4"><ReportList data={data} profileId={member.id} /><MyUploads profileId={member.id} name={member.name} /></div>}
          </section>
        )}
      </main>
      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}

/** Hospital stays: the discharge summary the treating doctor signed, ready to print. */
function DischargeList({ items }: { items: RecordDischarge[] }) {
  if (!items.length) return null;
  return (
    <div className="mb-4 rounded-2xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
      <h3 className="text-sm font-bold text-teal-900 flex items-center gap-1.5"><FileText className="w-4 h-4" /> Discharge summaries</h3>
      {items.map(d => (
        <div key={d.id} className="flex items-center gap-3 rounded-xl bg-white border border-teal-100 px-3 py-2">
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-slate-900 truncate">{d.finalDiagnosis || 'Hospital stay'}</div>
            <div className="text-xs text-slate-500">{d.doc.hospital.name}{d.admitDate ? ` · ${new Date(d.admitDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ` : ' · '}{new Date(d.dischargeDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
          </div>
          <button type="button" className="btn-secondary btn-sm flex-none" onClick={() => { if (!printDischarge(d.doc)) window.alert('Allow pop-ups to open the summary'); }}><Printer className="w-4 h-4" /> View / print</button>
        </div>
      ))}
    </div>
  );
}

/** Records from a hospital visit: the MRN on the card + the mobile number the hospital has. */
function AddHospitalRecord({ profileId, name, onAdded }: { profileId: string; name: string; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [mrn, setMrn] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function add() {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ linked: number; hospitals: string[] }>('/portal/claim-record', { profileId, mrn, phone });
      setMsg({ ok: true, text: `Added: ${r.hospitals.join(', ')}. ${name.split(' ')[0]}'s records are below.` });
      setMrn(''); onAdded();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not add' }); }
    finally { setBusy(false); }
  }
  if (!open) return <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}><Plus className="w-3.5 h-3.5" /> Add hospital records</button>;
  return (
    <div className="w-full rounded-2xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
      <p className="text-sm font-semibold text-slate-800">Records from a hospital or clinic visit</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className="text-xs font-semibold text-slate-600">MRN (as on the card)</span>
          <input className="input !py-2" autoCapitalize="characters" value={mrn} onChange={e => setMrn(e.target.value.toUpperCase().replace(/[^A-Z0-9\- /]/g, '').slice(0, 24))} placeholder="MRN-0042 or BK1234" />
        </label>
        <label className="block"><span className="text-xs font-semibold text-slate-600">Mobile number given there</span>
          <input className="input !py-2" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} placeholder="10-digit mobile" />
        </label>
      </div>
      {msg && <p className={cn('text-sm font-semibold', msg.ok ? 'text-emerald-700' : 'text-red-600')}>{msg.text}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-primary btn-sm" disabled={busy || !mrn || phone.length !== 10} onClick={() => { void add(); }}>Add records</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => { setOpen(false); setMsg(null); }}>Close</button>
      </div>
    </div>
  );
}

/**
 * "Whose record is this?": a hospital record that belongs to someone else in the family
 * (same mobile number) moves — prescriptions, reports and all — to that person.
 */
function WhoseRecord({ records, member, people, onMoved }: {
  records: PortalRecords['clinics']; member: PatientProfile; people: PatientProfile[]; onMoved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Record<string, string>>({});   // record → profile id, or 'new'
  const [newName, setNewName] = useState('');
  const [relation, setRelation] = useState<Relation>('other');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const others = people.filter(p => p.id !== member.id);

  async function move(patientId: string) {
    const to = pick[patientId];
    if (!to) return;
    if (to === 'new' && newName.trim().length < 2) { setMsg({ ok: false, text: 'Enter the full name of the person this record belongs to' }); return; }
    setBusy(patientId); setMsg(null);
    try {
      const r = await bookingApi.setRecordOwner(patientId, to === 'new' ? { newName: newName.trim(), relation } : { profileId: to });
      setMsg({ ok: true, text: `Moved to ${r.profile.name}. Tap their name above to see it.` });
      setPick(x => { const y = { ...x }; delete y[patientId]; return y; });
      setNewName('');
      onMoved();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not move the record' }); }
    finally { setBusy(''); }
  }

  if (!open) return <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}><ArrowRightLeft className="w-3.5 h-3.5" /> Whose record is this?</button>;
  return (
    <div className="w-full rounded-2xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
      <p className="text-sm font-semibold text-slate-800">Hospital records under {member.name.split(' ')[0]}</p>
      <p className="text-xs text-slate-600">If one of these belongs to someone else in your family, move it to them. Its prescriptions and reports go with it.</p>
      {records.map(c => (
        <div key={c.patientId} className="rounded-xl bg-white border border-teal-100 px-3 py-2 space-y-2">
          <div className="text-sm">
            <span className="font-semibold text-slate-900">{c.name || 'Name not given'}</span>
            <span className="text-slate-500">{c.clinicName ? ` · ${c.clinicName}` : ''}{c.mrn ? <> · <b className="font-mono">{c.mrn}</b></> : null}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="input !py-1.5 !w-auto text-sm" aria-label={`Who is ${c.name || 'this record'}?`} value={pick[c.patientId] ?? ''}
              onChange={e => setPick(x => ({ ...x, [c.patientId]: e.target.value }))}>
              <option value="">Belongs to {member.name.split(' ')[0]}</option>
              {others.map(p => <option key={p.id} value={p.id}>Move to {p.name}</option>)}
              <option value="new">Someone not in my account yet…</option>
            </select>
            {pick[c.patientId] && (
              <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => { void move(c.patientId); }}>
                {busy === c.patientId ? 'Moving…' : 'Move'}
              </button>
            )}
          </div>
          {pick[c.patientId] === 'new' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="text-xs font-semibold text-slate-600">Their full name</span>
                <input className="input !py-2" value={newName} onChange={e => setNewName(e.target.value.slice(0, 120))} placeholder={c.name || 'Full name'} />
              </label>
              <label className="block"><span className="text-xs font-semibold text-slate-600">Related to you as</span>
                <select className="input !py-2" value={relation} onChange={e => setRelation(e.target.value as Relation)}>
                  {(Object.keys(RELATION_LABEL) as Relation[]).filter(r => r !== 'self').map(r => <option key={r} value={r}>{RELATION_LABEL[r]}</option>)}
                </select>
              </label>
            </div>
          )}
        </div>
      ))}
      {msg && <p className={cn('text-sm font-semibold', msg.ok ? 'text-emerald-700' : 'text-red-600')}>{msg.text}</p>}
      <button type="button" className="btn-secondary btn-sm" onClick={() => { setOpen(false); setMsg(null); }}>Close</button>
    </div>
  );
}
