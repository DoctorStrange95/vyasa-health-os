import { useEffect, useState } from 'react';
import { UploadPrescription } from '@/components/portal/UploadPrescription';
import { BookTestsCard } from '@/components/portal/BookTests';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, CalendarPlus, ChevronRight, CreditCard, FolderHeart, Gift, HeartPulse, Loader2, MapPin, Pencil, Phone, Plus, Stethoscope, Video } from 'lucide-react';
import { portalApi, type PatientProfile, type PortalMe } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { pickActiveProfile, setActiveProfileId } from '@/lib/activeProfile';
import { useRecords } from '@/hooks/usePortalRecords';
import { PortalHeader } from './PortalParts';
import { MyAppointments, MyCareRequests, PaymentsDue } from '@/components/portal/PatientActivity';
import { RecentRecords } from '@/components/portal/HealthRecords';
import { ProfileModal } from '@/components/portal/ProfileModal';
import { ProfileCard } from '@/components/portal/ProfileCard';
import { PushPrompt } from '@/components/PushPrompt';

const first = (name: string) => name.split(' ')[0];

/**
 * The patient's home. The account can hold a whole family: pick a person
 * ("switch profile") and everything here — their details, payments, orders,
 * requests, appointments and prescriptions — is about them. Booking and
 * consulting start with the same person.
 */
export default function PatientHomePage() {
  const [me, setMe] = useState<PortalMe | null>(null);
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState('');
  const [editing, setEditing] = useState<PatientProfile | 'new' | null>(null);
  const { data: records } = useRecords();

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => {
      if (!alive) return;
      setMe(m);
      setActiveId(pickActiveProfile(m.profiles ?? [])?.id ?? '');
    }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);

  const profiles = me?.profiles ?? [];
  const self = profiles.find(p => p.relation === 'self');
  const active = profiles.find(p => p.id === activeId) ?? self ?? profiles[0] ?? null;
  const forSelf = !active || active.relation === 'self';
  const mrns = records && active ? records.clinics.filter(c => c.profileId === active.id) : [];

  function switchTo(p: PatientProfile) {
    setActiveId(p.id);
    setActiveProfileId(p.id);
  }
  function saved(p: PatientProfile) {
    setMe(m => m && {
      ...m,
      profiles: (m.profiles ?? []).some(x => x.id === p.id) ? (m.profiles ?? []).map(x => (x.id === p.id ? p : x)) : [...(m.profiles ?? []), p],
    });
    setEditing(null);
    switchTo(p);
  }

  const tiles = [
    { to: `/patient/records${active ? `?member=${encodeURIComponent(active.id)}` : ''}`, Icon: FolderHeart, title: 'Health records', text: 'Prescriptions & reports' },
    { to: `/patient/readings${active ? `?member=${encodeURIComponent(active.id)}` : ''}`, Icon: HeartPulse, title: 'BP & sugar', text: 'Track readings, share with your doctor' },
    { to: `/patient/card${active ? `?member=${encodeURIComponent(active.id)}` : ''}`, Icon: CreditCard, title: 'Health card', text: 'Blood group, allergies, QR — share or print' },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        <PushPrompt audience="patient" />
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Hello{self ? `, ${first(self.name)}` : ''}</h1>
          <p className="text-sm text-slate-500">{forSelf ? 'What would you like to do?' : `You're looking after ${first(active!.name)}.`}</p>
        </div>

        {error && <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> {error}</p>}
        {!me && !error && <div className="py-4 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}

        {/* Switch profile */}
        {me && (
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">{profiles.length > 1 ? 'Switch profile' : 'Profile'}</div>
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Family members">
              {profiles.map(p => (
                <button key={p.id} type="button" role="tab" aria-selected={active?.id === p.id} onClick={() => switchTo(p)}
                  className={cn('flex-none flex items-center gap-2 rounded-full border pl-1 pr-3 py-1 text-sm font-semibold transition-colors',
                    active?.id === p.id ? 'bg-teal-600 border-teal-600 text-white shadow' : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300')}>
                  <span className={cn('w-7 h-7 rounded-full flex items-center justify-center text-xs font-black',
                    active?.id === p.id ? 'bg-white/20' : 'bg-teal-50 text-teal-700')}>{first(p.name)[0]?.toUpperCase()}</span>
                  {p.relation === 'self' ? `${first(p.name)} (me)` : first(p.name)}
                  {p.allergies.length > 0 && <span className="w-1.5 h-1.5 rounded-full bg-red-500" title={`Allergic to ${p.allergies.join(', ')}`} />}
                </button>
              ))}
              <button type="button" onClick={() => setEditing('new')}
                className="flex-none flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1 text-sm font-semibold text-slate-600 hover:border-teal-400">
                <Plus className="w-4 h-4" /> Add family member
              </button>
            </div>
          </div>
        )}

        {active && (
          <ProfileCard member={active} mrns={mrns} actions={<>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(active)}><Pencil className="w-3.5 h-3.5" /> Edit profile</button>
            <Link to={`/patient/records?member=${encodeURIComponent(active.id)}`} className="btn-primary btn-sm min-w-0">
              <FolderHeart className="w-3.5 h-3.5 flex-none" /> <span className="truncate">{forSelf ? 'My records' : `${first(active.name)}'s records`}</span> <ChevronRight className="w-3.5 h-3.5 flex-none hidden sm:block" />
            </Link>
          </>} />
        )}

        {/* Shown once the account has loaded, so nothing below jumps down when the
            profile appears above it, and the links carry the chosen person. */}
        {(me || error) && <>
        {/* Seeing a doctor — one place for all of it: choose a doctor, a clinic visit near you, or a call. */}
        <Link to="/patient/ask" className="group block rounded-2xl bg-gradient-to-br from-teal-600 via-teal-600 to-emerald-500 p-5 sm:p-6 text-white shadow-md shadow-teal-600/20 hover:shadow-lg hover:shadow-teal-600/30 transition-shadow">
          <div className="flex items-start gap-4">
            <span className="flex-none w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/15 ring-1 ring-white/25 flex items-center justify-center"><Stethoscope className="w-6 h-6 sm:w-7 sm:h-7" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-xl sm:text-2xl font-extrabold leading-tight">Consult a doctor</div>
              <p className="text-sm text-teal-50/90 mt-1">{forSelf ? 'Choose a doctor yourself, or tell us the problem and doctors respond.' : `For ${first(active!.name)} — choose a doctor, or tell us the problem and doctors respond.`}</p>
            </div>
            <span className="hidden sm:inline-flex flex-none self-center items-center gap-1 rounded-xl bg-white text-teal-700 font-bold text-sm px-4 py-2.5 group-hover:gap-2 transition-all">Start <ArrowRight className="w-4 h-4" /></span>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-1.5 mt-4 sm:mt-3 sm:pl-[72px] text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5"><MapPin className="w-3.5 h-3.5 flex-none" /> Clinic near you</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5"><Phone className="w-3.5 h-3.5 flex-none" /> Phone call</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5"><Video className="w-3.5 h-3.5 flex-none" /> Video call</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5"><CalendarPlus className="w-3.5 h-3.5 flex-none" /> Choose a doctor</span>
          </div>
          <span className="sm:hidden mt-4 flex items-center justify-center gap-1 rounded-xl bg-white text-teal-700 font-bold text-sm py-2.5">Start <ArrowRight className="w-4 h-4" /></span>
        </Link>

        {/* Medicines or tests: from a prescription photo, or tests chosen from a nearby lab's list. */}
        <div className="grid sm:grid-cols-2 gap-3">
          <UploadPrescription />
          <BookTestsCard />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {tiles.map(({ to, Icon, title, text }, i) => (
            <Link key={title} to={to} className={cn('card p-4 hover:border-teal-300 transition-colors', i === tiles.length - 1 && tiles.length % 2 === 1 && 'col-span-2 sm:col-span-1')}>
              <Icon className="w-6 h-6 text-teal-600" />
              <div className="font-bold text-slate-900 mt-2">{title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{!forSelf && title !== 'Health records' ? `For ${first(active!.name)}` : text}</div>
            </Link>
          ))}
        </div>

        {/* What needs attention — for the chosen person */}
        {me && active && (
          <>
            <PaymentsDue profileId={active.id} />
            <MyCareRequests profileId={active.id} />
            <MyAppointments profiles={profiles} profileId={active.id} />
            <RecentRecords data={records} profiles={profiles} profileId={active.id} />
          </>
        )}

        {/* Invite family & friends */}
        <Link to="/patient/invite" className="flex items-center gap-3 rounded-2xl border border-teal-100 bg-gradient-to-r from-teal-50 to-white p-4 hover:border-teal-300">
          <span className="w-10 h-10 rounded-2xl bg-teal-600 text-white flex items-center justify-center flex-none"><Gift className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block font-bold text-slate-900">Invite family & friends</span>
            <span className="block text-xs text-slate-500">Share Vyasa on WhatsApp — doctors, records and medicines in one place</span>
          </span>
          <ChevronRight className="w-5 h-5 text-slate-400" />
        </Link>
        </>}
      </main>
      {editing && <ProfileModal profile={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}
