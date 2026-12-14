import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { setActiveProfileId } from '@/lib/activeProfile';

interface LinkReply {
  accessToken: string; refreshToken: string; passwordSet: boolean; phone: string | null; signInWith: string | null;
  /** Whose record this is in the account — a family member's when the mobile is shared (older servers leave it out). */
  profile?: { id?: string; name: string; relation: string; isNew: boolean } | null;
  user: { id: number; name: string; email: string; role: string; clinicId: string; approvalStatus?: string };
}

/**
 * Where the clinic's WhatsApp link lands (/p/:token): the patient is signed in
 * and their records are open. Then, if they like, a password for next time.
 */
export default function PatientLinkPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState<LinkReply | null>(null);
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // the link works once — never call it twice
    started.current = true;
    api.post<LinkReply>(`/portal/link/${encodeURIComponent(token)}`, {})
      .then(r => {
        portalSignIn(r);
        if (r.profile?.id) setActiveProfileId(r.profile.id);
        setInfo(r); setPhone(r.phone ?? '');
        // A family member's record (shared mobile): say whose it is before opening.
        const family = !!r.profile && r.profile.relation !== 'self';
        if (r.passwordSet && !family) navigate('/patient', { replace: true }); else setState('ready');
      })
      .catch(e => { setErr(e instanceof Error ? e.message : 'This link did not work'); setState('error'); });
  }, [token, portalSignIn, navigate]);

  async function savePassword() {
    setBusy(true); setPwErr('');
    try {
      await api.post('/portal/password', { password: pw, phone });
      navigate('/patient', { replace: true });
    } catch (e) { setPwErr(e instanceof Error ? e.message : 'Could not save'); setBusy(false); }
  }

  const first = (info?.user.name ?? '').split(/\s+/)[0];
  const family = info?.profile && info.profile.relation !== 'self' ? info.profile : null;
  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-50 to-white flex flex-col items-center px-5 py-8">
      <div className="flex items-center gap-2 mb-8"><img src="/logo.svg" alt="" className="w-9 h-9 rounded-lg" /><span className="text-xl font-extrabold text-slate-900">Vyasa</span></div>
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-5">
        {state === 'loading' && <div className="py-12 flex flex-col items-center gap-3 text-slate-600"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /> Opening your records…</div>}
        {state === 'error' && (
          <div className="space-y-4 text-center">
            <p className="text-lg font-semibold text-slate-900">{err}</p>
            <Link to="/login?as=patient" className="btn-primary w-full justify-center !py-3 text-base">Sign in</Link>
          </div>
        )}
        {state === 'ready' && info && (
          <>
            <div className="text-center space-y-2">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h1 className="text-2xl font-extrabold text-slate-900">Welcome{first ? `, ${first}` : ''}</h1>
              <p className="text-base text-slate-600">{family ? `${family.name}'s prescriptions and reports are ready on your phone.` : 'Your prescriptions and reports are ready on your phone.'}</p>
            </div>
            {family && (
              <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-base text-teal-900">
                This is <b>{family.name}</b>'s record. {family.isNew ? 'It is kept as a family member in your account' : 'It is with their family profile in your account'} — not mixed with yours.
                Switch between family members at the top of your Vyasa home.
              </div>
            )}
            {info.passwordSet ? (
              <button type="button" className="btn-primary w-full justify-center !py-3 text-base" onClick={() => navigate('/patient', { replace: true })}>Open {family ? `${family.name.split(/\s+/)[0]}'s records` : 'my records'}</button>
            ) : <>
            <div className="rounded-2xl bg-slate-50 p-4 space-y-3">
              <p className="text-base font-semibold text-slate-800">Set a password to open Vyasa next time (optional)</p>
              <label className="block">
                <span className="text-sm font-semibold text-slate-600">Your mobile number</span>
                <input className="input !py-3 text-lg" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} placeholder="10-digit mobile" />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-slate-600">Password</span>
                <span className="relative block">
                  <input className="input !py-3 text-lg pr-12" type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} placeholder="At least 6 letters or numbers" autoComplete="new-password" />
                  <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}</button>
                </span>
              </label>
              {pwErr && <p className="text-sm font-semibold text-red-600">{pwErr}</p>}
              <button type="button" className="btn-primary w-full justify-center !py-3 text-base" disabled={busy || pw.length < 6 || phone.length !== 10} onClick={() => { void savePassword(); }}>
                {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : null} Save and open my records
              </button>
              <p className="text-xs text-slate-500">Next time: Sign in → Patient → your mobile number and this password.</p>
            </div>
            <button type="button" className="w-full text-center text-base font-semibold text-teal-700" onClick={() => navigate('/patient', { replace: true })}>Skip for now →</button>
            </>}
          </>
        )}
      </div>
    </div>
  );
}
