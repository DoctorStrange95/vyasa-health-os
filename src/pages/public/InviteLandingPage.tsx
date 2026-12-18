import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, ExternalLink, FlaskConical, Loader2, Pill, Stethoscope, UserRound } from 'lucide-react';
import { firstOpen, inviteApi, rememberRef, type Inviter } from '@/lib/invites';
import { referralsApi, rememberReferralLink } from '@/lib/referrals';
import { useAuthStore } from '@/store/useAuthStore';

const initials = (n: string) => n.replace(/^\s*dr\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || 'V';

const OPTIONS = {
  patient: { to: '/signup/patient', Icon: UserRound, title: "I'm a patient", sub: 'See a doctor, keep your family’s health records, order medicines and tests' },
  doctor: { to: '/register', Icon: Stethoscope, title: "I'm a doctor", sub: 'Free digital prescriptions, patient records and online bookings' },
  pharmacy: { to: '/signup/pharmacy', Icon: Pill, title: 'I run a pharmacy', sub: 'Get prescriptions from patients nearby' },
  lab: { to: '/signup/lab', Icon: FlaskConical, title: 'I run a lab', sub: 'Get test bookings from patients nearby' },
} as const;

/** Where an invite link (app.vyasaa.com/r/CODE) lands: who invited you, and how to join. */
export default function InviteLandingPage() {
  const { code = '' } = useParams();
  const role = useAuthStore(s => s.user?.role);
  const signedIn = !!role;
  const home = role === 'patient' ? '/patient' : role === 'pharmacy' || role === 'lab' ? '/partner' : role === 'superadmin' ? '/crm' : '/app';
  const [inviter, setInviter] = useState<Inviter | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'bad'>('loading');
  // A referral link: a doctor referred a patient to the one opening it.
  const [params] = useSearchParams();
  const referral = params.get('referral') ?? '';
  const navigate = useNavigate();
  const [refInfo, setRefInfo] = useState<Awaited<ReturnType<typeof referralsApi.publicInvite>> | null>(null);
  useEffect(() => {
    if (!referral) return;
    referralsApi.publicInvite(referral).then(r => {
      setRefInfo(r);
      if (r.state === 'waiting') {
        rememberReferralLink(referral);
        // Already signed in as a doctor: straight to Referrals, where it is received.
        if (role === 'doctor' || role === 'clinic_admin') navigate('/app/referrals?tab=received');
      }
    }).catch(() => setRefInfo(null));
  }, [referral, role, navigate]);

  useEffect(() => {
    let alive = true;
    inviteApi.inviter(code).then(r => {
      if (!alive) return;
      setInviter(r); setState('ok');
      rememberRef(r.code);
      if (firstOpen(r.code)) void inviteApi.opened(r.code).catch(() => {});
    }).catch(() => { if (alive) setState('bad'); });
    return () => { alive = false; };
  }, [code]);

  const order: (keyof typeof OPTIONS)[] = referral || inviter?.kind === 'doctor' || inviter?.kind === 'staff'
    ? ['doctor', 'patient', 'pharmacy', 'lab']
    : ['patient', 'doctor', 'pharmacy', 'lab'];
  const [main, second, ...rest] = order;

  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-50 via-white to-white flex flex-col">
      <header className="max-w-lg w-full mx-auto px-5 pt-6 flex items-center gap-2">
        <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg" />
        <span className="font-extrabold text-slate-900 tracking-tight">Vyasa</span>
      </header>
      <main className="flex-1 max-w-lg w-full mx-auto px-5 py-8 space-y-6">
        {state === 'loading' && <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}

        {state !== 'loading' && (
          <>
            {inviter ? (
              <div className="text-center space-y-3">
                {inviter.photoUrl
                  ? <img src={inviter.photoUrl} alt="" className="w-20 h-20 rounded-full object-cover mx-auto border-4 border-white shadow-md" />
                  : <div className="w-20 h-20 rounded-full bg-teal-600 text-white text-2xl font-bold flex items-center justify-center mx-auto border-4 border-white shadow-md">{initials(inviter.name)}</div>}
                <h1 className="text-2xl font-black text-slate-900 leading-tight">{refInfo?.state === 'waiting' ? `${inviter.name} has referred a patient to you` : `${inviter.name} invited you to Vyasa`}</h1>
                {(inviter.specialty || inviter.city) && <p className="text-sm text-slate-500">{[inviter.specialty, inviter.city].filter(Boolean).join(' · ')}</p>}
                {inviter.profileUrl && (
                  <a href={inviter.profileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline">
                    See {inviter.name}'s profile <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ) : (
              <div className="text-center space-y-2">
                <h1 className="text-2xl font-black text-slate-900">Welcome to Vyasa</h1>
                <p className="text-sm text-slate-500">This invite link isn't valid any more — you can still join below.</p>
              </div>
            )}

            {refInfo && (
              <div className={refInfo.state === 'waiting' ? 'rounded-3xl border-2 border-teal-300 bg-teal-50 p-5 space-y-1.5 text-center' : 'rounded-3xl border border-slate-200 bg-white p-5 text-center'}>
                {refInfo.state === 'waiting' ? (<>
                  {refInfo.urgency !== 'routine' && <p className="font-bold text-red-700 uppercase text-xs tracking-wide">{refInfo.urgency}</p>}
                  <p className="text-sm text-teal-900">{signedIn ? 'Opening it in your Referrals…' : 'Join Vyasa free as a doctor, or sign in if you already use it — the referral and the patient\'s details open right after.'}</p>
                </>) : (
                  <p className="text-sm text-slate-600">{refInfo.state === 'opened' ? 'This referral has already been opened.' : refInfo.state === 'cancelled' ? 'The referring doctor cancelled this referral.' : 'This referral link has expired — ask the doctor to send it again.'}</p>
                )}
              </div>
            )}

            {refInfo?.state === 'waiting' && !signedIn ? (
              <div className="space-y-3">
                <Link to="/register" className="flex items-center gap-4 rounded-3xl bg-teal-600 text-white p-5 shadow-lg shadow-teal-600/20 hover:bg-teal-700">
                  <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center flex-none"><Stethoscope className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><span className="block font-bold">I'm new — join as a doctor</span><span className="block text-sm text-teal-50">Free · takes a minute · the referral opens after</span></span>
                  <ArrowRight className="w-5 h-5 flex-none opacity-70" />
                </Link>
                <Link to="/login" className="flex items-center gap-4 rounded-3xl bg-white border border-slate-200 p-5 hover:border-teal-300">
                  <span className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><UserRound className="w-5 h-5" /></span>
                  <span className="flex-1 min-w-0"><span className="block font-bold text-slate-900">I already use Vyasa — sign in</span><span className="block text-sm text-slate-500">The referral opens in your Referrals</span></span>
                  <ArrowRight className="w-5 h-5 flex-none opacity-70 text-slate-500" />
                </Link>
              </div>
            ) : signedIn ? (
              <div className="rounded-3xl bg-white border border-slate-200 p-5 text-center space-y-3">
                <p className="font-semibold text-slate-900">You're already on Vyasa.</p>
                <Link to={home} className="btn-primary inline-flex">Open Vyasa <ArrowRight className="w-4 h-4" /></Link>
              </div>
            ) : (
              <div className="space-y-3">
                {[main, second].map((k, i) => {
                  const o = OPTIONS[k];
                  return (
                    <Link key={k} to={o.to}
                      className={i === 0
                        ? 'flex items-center gap-4 rounded-3xl bg-teal-600 text-white p-5 shadow-lg shadow-teal-600/20 hover:bg-teal-700'
                        : 'flex items-center gap-4 rounded-3xl bg-white border border-slate-200 p-5 hover:border-teal-300'}>
                      <span className={i === 0 ? 'w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center flex-none' : 'w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none'}>
                        <o.Icon className="w-5 h-5" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold">{o.title}</span>
                        <span className={i === 0 ? 'block text-sm text-teal-50' : 'block text-sm text-slate-500'}>{o.sub}</span>
                      </span>
                      <ArrowRight className="w-5 h-5 flex-none opacity-70" />
                    </Link>
                  );
                })}
                <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm pt-1">
                  {rest.map(k => <Link key={k} to={OPTIONS[k].to} className="font-semibold text-slate-600 hover:text-teal-700">{OPTIONS[k].title}</Link>)}
                </div>
                <p className="text-center text-sm text-slate-500 pt-2">Already on Vyasa? <Link to="/login" className="font-semibold text-teal-700">Sign in</Link></p>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
