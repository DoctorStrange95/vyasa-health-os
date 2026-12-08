import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Building2, CheckCircle2, MapPin, Phone, Video } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { usePadStore } from '@/store/usePadStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { Clinic } from '@/types';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const openDays = (c: Clinic) => (c.schedule ?? []).filter(d => d.open && d.sessions.length > 0);
const hasPlace = (c: Clinic) => !!c.address?.trim();
const findable = (c: Clinic) => c.lat != null || !!c.city?.trim() || /^\d{6}$/.test(c.pincode ?? '');

interface Flags { accepting: boolean; remotePhone: boolean; remoteVideo: boolean }

/**
 * "How patients can reach you" — what a doctor who is accepting patients is
 * actually bookable for, and the one step missing if not. Phone/video consult
 * requests work without a clinic set up; clinic visits need the clinic's
 * address and opening days.
 */
export function BookingReadiness({ flags, compact = false, onlyIfMissing = false }: {
  /** Pass the live values (My Profile); left out, they are loaded. */
  flags?: Flags; compact?: boolean; onlyIfMissing?: boolean;
}) {
  const clinics = usePadStore(s => s.clinics);
  const role = useAuthStore(s => s.user?.role);
  const [loaded, setLoaded] = useState<Flags | null>(null);
  useEffect(() => {
    if (flags) return;
    let alive = true;
    api.get<{ accepting_patients?: boolean; remote_phone?: boolean; remote_video?: boolean } | null>('/auth/me/public-profile')
      .then(d => { if (alive) setLoaded({ accepting: d?.accepting_patients ?? true, remotePhone: d?.remote_phone ?? true, remoteVideo: d?.remote_video ?? true }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [flags]);

  const f = flags ?? loaded;
  if (!f) return null;
  // Clinic admins / managers set up clinics; a doctor working in someone's clinic can't.
  const canSetUp = role === 'clinic_admin' || role === 'clinic_manager';
  const ready = clinics.filter(c => openDays(c).length > 0 && hasPlace(c));
  const half = clinics.find(c => openDays(c).length > 0 && !hasPlace(c));
  const toFix = half ?? clinics[0];
  const setupLink = `/app/settings?tab=clinics${toFix ? `&edit=${encodeURIComponent(toFix.id)}` : ''}`;
  const remoteOn = f.remotePhone || f.remoteVideo;
  const notFindable = ready.length > 0 && !ready.some(findable);
  const missing = !f.accepting || ready.length === 0 || notFindable;
  if (onlyIfMissing && !missing) return null;

  if (!f.accepting) {
    return (
      <div className={cn('rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700', !compact && 'mb-5')}>
        You are <b>not accepting patients</b>, so patients can't book or request you. Turn it on in <Link to="/app/profile" className="font-semibold text-teal-700 underline">My Profile</Link>.
      </div>
    );
  }

  return (
    <div className={cn('rounded-xl border p-3 sm:p-4 space-y-2.5 text-sm', ready.length ? 'border-slate-200 bg-white' : 'border-amber-200 bg-amber-50/60', !compact && 'mb-5')}>
      <div className="font-bold text-slate-900">How patients can reach you</div>

      {/* Phone / video */}
      <div className="flex gap-2.5 items-start">
        {remoteOn ? <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-none mt-0.5" /> : <AlertTriangle className="w-4 h-4 text-slate-400 flex-none mt-0.5" />}
        <div className="min-w-0">
          <div className="font-semibold text-slate-800 flex items-center gap-1.5 flex-wrap">
            Phone & video consults
            {f.remotePhone && <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded-full px-1.5"><Phone className="w-3 h-3" /> Phone</span>}
            {f.remoteVideo && <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded-full px-1.5"><Video className="w-3 h-3" /> Video</span>}
          </div>
          <div className="text-xs text-slate-600">
            {remoteOn
              ? 'On — no clinic needed. Requests pop up here; keep Vyasa open to accept them.'
              : <>Off. Turn on phone or video consults in <Link to="/app/profile" className="font-semibold text-teal-700 underline">My Profile</Link> to take them without a clinic.</>}
          </div>
        </div>
      </div>

      {/* Clinic visits */}
      <div className="flex gap-2.5 items-start">
        {ready.length ? <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-none mt-0.5" /> : <Building2 className="w-4 h-4 text-amber-600 flex-none mt-0.5" />}
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-800">Clinic visits</div>
          {ready.length ? (
            <div className="text-xs text-slate-600">
              Patients can book {ready.map(c => `${c.name} (${openDays(c).map(d => DAY[d.day]).join(', ')})`).join(' · ')}.
            </div>
          ) : (
            <div className="text-xs text-amber-900">
              {half
                ? <>Patients can't book a visit yet: <b>{half.name}</b> has opening days but <b>no address</b>, so patients wouldn't know where to come.</>
                : <>Patients can't book a visit yet. Add your <b>clinic address</b> and <b>opening days & hours</b>. It takes a minute, and “Use GPS” fills the address for you.</>}
            </div>
          )}
          {notFindable && (
            <div className="text-xs text-amber-900 mt-1 flex items-start gap-1"><MapPin className="w-3.5 h-3.5 flex-none mt-0.5" />Add the city / pincode, or tap “Use GPS”, so patients near you find you.</div>
          )}
          {(ready.length === 0 || notFindable) && (canSetUp
            ? <Link to={setupLink} className="btn-primary btn-sm mt-2 inline-flex"><Building2 className="w-4 h-4" /> Set up clinic</Link>
            : <div className="text-xs text-slate-500 mt-1">Your clinic's admin sets its address and hours. Ask them to add your days.</div>)}
        </div>
      </div>
    </div>
  );
}
