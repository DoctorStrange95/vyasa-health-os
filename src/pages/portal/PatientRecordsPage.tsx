import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileText, FlaskConical, Package, Pencil, Plus, UserRound } from 'lucide-react';
import { portalApi, type PatientProfile } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';
import { ProfileModal } from '@/components/portal/ProfileModal';
import { ProfileCard } from '@/components/portal/ProfileCard';
import { pickActiveProfile, setActiveProfileId } from '@/lib/activeProfile';
import { ConsultationList, RecordsLoading, ReportList } from '@/components/portal/HealthRecords';
import { useRecords } from '@/hooks/usePortalRecords';
import { MyOrders } from '@/components/portal/MyOrders';

type Tab = 'consultations' | 'reports' | 'orders';
const TABS: { key: Tab; label: string; Icon: typeof FileText }[] = [
  { key: 'consultations', label: 'Consultations', Icon: FileText },
  { key: 'reports', label: 'Reports', Icon: FlaskConical },
  { key: 'orders', label: 'Orders', Icon: Package },
];

/** One family member at a time: their profile, consultations, reports and orders. */
export default function PatientRecordsPage() {
  const [params, setParams] = useSearchParams();
  const [profiles, setProfiles] = useState<PatientProfile[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<PatientProfile | 'new' | null>(null);
  const { data, error: recError } = useRecords();

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => { if (alive) setProfiles(m.profiles ?? []); })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);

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
    if (t === 'reports') return data.labs.filter(l => l.profileId === member.id).length;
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

        {/* Profile */}
        {member && (
          <ProfileCard member={member} mrns={mrns} actions={<>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(member)}><Pencil className="w-3.5 h-3.5" /> Edit profile</button>
            {member.relation !== 'self' && <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => remove(member)}>Remove from account</button>}
          </>} />
        )}

        {/* What's on record */}
        {member && (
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
            {tab === 'orders'
              ? <MyOrders variant="all" profileId={member.id} />
              : !data ? <RecordsLoading error={recError} />
              : tab === 'consultations' ? <ConsultationList data={data} profiles={list} profileId={member.id} />
              : <ReportList data={data} profileId={member.id} />}
          </section>
        )}
      </main>
      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}
