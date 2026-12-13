import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { loginLinkApi } from '@/lib/doctorPartners';

// A link works once: however many times this page mounts (React may run effects twice), exchange it once and share the answer.
const opening = new Map<string, ReturnType<typeof loginLinkApi.open>>();
const openOnce = (token: string) => { if (!opening.has(token)) opening.set(token, loginLinkApi.open(token)); return opening.get(token)!; };

/** A one-tap login link (a doctor's invite to a pharmacy / lab, or a clinic admin's link for a team member): sign in and go straight in. */
export default function LoginLinkPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    openOnce(token)
      .then(d => {
        if (!alive) return;
        portalSignIn(d);
        const role = d.user.role;
        if (role === 'pharmacy' || role === 'lab') { navigate('/partner', { replace: true }); return; }
        // Clinic / hospital staff: load their clinic and pad, then their home (a doctor waiting for approval sees their application).
        void import('@/store/usePadStore').then(({ usePadStore }) => { usePadStore.getState().syncPadFromApi(); usePadStore.getState().syncClinicsFromApi(); });
        const st = d.user.approvalStatus;
        navigate((role === 'doctor' || role === 'clinic_admin') && (st === 'pending' || st === 'rejected') ? '/pending-approval' : '/app', { replace: true });
      })
      .catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'This link is not valid'); });
    return () => { alive = false; };
  }, [token, portalSignIn, navigate]);
  if (!err) return <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-slate-600"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /> Opening your dashboard…</div>;
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-3">
        <h1 className="text-lg font-bold text-slate-900">This link can't be used</h1>
        <p className="text-sm text-slate-600">{err}</p>
        <Link to="/login" className="btn-primary inline-flex">Sign in</Link>
        <p className="text-xs text-slate-500">No password yet? Use “Forgot password” with your email, or ask whoever sent it for a new link.</p>
      </div>
    </div>
  );
}
