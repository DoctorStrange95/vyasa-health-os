import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CalendarPlus, FolderHeart, Loader2, MapPin, Plus, UserRound, Video } from 'lucide-react';
import { portalApi, type PatientProfile, type PortalMe } from '@/lib/portal';
import { PortalHeader } from './PortalParts';
import { MyAppointments, MyCareRequests, PaymentsDue } from '@/components/portal/PatientActivity';
import { MyOrders } from '@/components/portal/MyOrders';
import { RecentRecords } from '@/components/portal/HealthRecords';
import { ProfileModal } from '@/components/portal/ProfileModal';

const TILES = [
  { to: '/patient/book', Icon: CalendarPlus, title: 'Book a doctor', text: 'By speciality or city' },
  { to: '/patient/ask', Icon: MapPin, title: 'Consult a doctor', text: 'Clinic, phone or video — nearby doctors respond' },
  { to: '/patient/ask?mode=video', Icon: Video, title: 'Video consult', text: 'Often within 30 minutes' },
  { to: '/patient/records', Icon: FolderHeart, title: 'Health records', text: 'Prescriptions, reports, orders' },
] as const;

/**
 * The patient's home: who they look after, what they can do, and what needs
 * their attention now. The full history lives in Health records.
 */
export default function PatientHomePage() {
  const [me, setMe] = useState<PortalMe | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => { if (alive) setMe(m); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);

  const profiles = me?.profiles ?? [];
  const self = profiles.find(p => p.relation === 'self');

  function added(p: PatientProfile) {
    setMe(m => m && { ...m, profiles: [...(m.profiles ?? []), p] });
    setAdding(false);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Hello{self ? `, ${self.name.split(' ')[0]}` : ''}</h1>
          <p className="text-sm text-slate-500">What would you like to do?</p>
        </div>

        {/* The family on this account — tap a person to open their records */}
        {error && <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> {error}</p>}
        {!me && !error && <div className="py-4 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
        {me && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Family members">
            {profiles.map(p => (
              <Link key={p.id} to={`/patient/records?member=${encodeURIComponent(p.id)}`}
                className="flex-none flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-teal-300">
                <UserRound className="w-4 h-4 text-teal-600" />
                {p.relation === 'self' ? `${p.name.split(' ')[0]} (me)` : p.name.split(' ')[0]}
                {p.allergies.length > 0 && <span className="w-1.5 h-1.5 rounded-full bg-red-500" title={`Allergic to ${p.allergies.join(', ')}`} />}
              </Link>
            ))}
            <button type="button" onClick={() => setAdding(true)}
              className="flex-none flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:border-teal-400">
              <Plus className="w-4 h-4" /> Add family member
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {TILES.map(({ to, Icon, title, text }) => (
            <Link key={to} to={to} className="card p-4 hover:border-teal-300 transition-colors">
              <Icon className="w-6 h-6 text-teal-600" />
              <div className="font-bold text-slate-900 mt-2">{title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{text}</div>
            </Link>
          ))}
        </div>

        {/* Needs attention now */}
        {me && <PaymentsDue />}
        {me && <MyOrders />}
        {me && <MyCareRequests />}
        {me && <MyAppointments profiles={profiles} />}
        {me && <RecentRecords profiles={profiles} />}
      </main>
      {adding && <ProfileModal profile={null} onClose={() => setAdding(false)} onSaved={added} />}
    </div>
  );
}
