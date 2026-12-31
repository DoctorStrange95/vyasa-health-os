import { useEffect, useState } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
import { Loader2, Mail, Send } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { api, isNetworkFailure, trackEvent } from '@/lib/api';
import { clearRef, pendingRef, pendingRefSource } from '@/lib/invites';
import { portalApi } from '@/lib/portal';
import { useAuthStore } from '@/store/useAuthStore';

const GOOGLE_SVG = (
  <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M16.51 8H8.98v3h4.3c-.18 1-.74 1.48-1.6 2.04v2.01h2.6a7.8 7.8 0 0 0 2.38-5.88c0-.57-.05-.66-.15-1.18z"/>
    <path fill="#34A853" d="M8.98 17c2.16 0 3.97-.72 5.3-1.94l-2.6-2a4.8 4.8 0 0 1-7.18-2.54H1.83v2.07A8 8 0 0 0 8.98 17z"/>
    <path fill="#FBBC05" d="M4.5 10.52a4.8 4.8 0 0 1 0-3.04V5.41H1.83a8 8 0 0 0 0 7.18z"/>
    <path fill="#EA4335" d="M8.98 4.18c1.17 0 2.23.4 3.06 1.2l2.3-2.3A8 8 0 0 0 1.83 5.4L4.5 7.49a4.77 4.77 0 0 1 4.48-3.31z"/>
  </svg>
);

/** What a new account is made with: the details the visitor already typed on the form. */
export interface GuestDetails { name: string; phone: string; age?: number; sex?: string }

/**
 * The consult form's last step for someone not signed in: their Vyasa account, by Google (one tap) or a
 * code by email (no password to make up). Existing patients are simply signed in. Then `onDone` sends
 * the request — so the doctor's prescription and records land in their account.
 */
export function GuestFinish({ details, onDone, onClose, onSignInInstead, onEmail }: {
  details: GuestDetails;
  onDone: (isNew: boolean) => void;
  /** The email they typed (before the code is checked): kept with their saved form. */
  onEmail?: (email: string) => void;
  onClose: () => void;
  onSignInInstead: () => void;
}) {
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [step, setStep] = useState<'choose' | 'code'>('choose');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState<'' | 'google' | 'send' | 'verify'>('');
  const [error, setError] = useState('');
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => { trackEvent('consult_last_step', { step: 'open' }); }, []);
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn(n => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  type GoogleReply = Parameters<typeof portalSignIn>[0] & { isNewUser?: false } | { isNewUser: true; googleEmail: string; googleName: string };

  async function onGoogle(accessToken: string) {
    setBusy('google'); setError('');
    try {
      // Asked first, saved only if it is a patient's account: a doctor's, clinic's or partner's Google account is
      // never signed in here, so this page (and the form behind it) stays as it is.
      const ask = () => api.post<GoogleReply>('/auth/google', { accessToken });
      let result: GoogleReply;
      try { result = await ask(); }
      catch (e) {
        if (!isNetworkFailure(e)) throw e;
        await new Promise(r => setTimeout(r, 5000)); // the server may be waking up
        result = await ask();
      }
      if (result.isNewUser) {
        const r = await api.post<Parameters<typeof portalSignIn>[0]>('/portal/google-signup',
          { accessToken, phone: details.phone, refCode: pendingRef(), refSource: pendingRefSource() });
        clearRef();
        portalSignIn(r);
        trackEvent('consult_signed_in', { how: 'google', isNew: true });
        onDone(true);
      } else if (result.user.role !== 'patient') {
        // Close the session the server just opened for that account; nothing was saved on this device.
        void api.post('/auth/logout', { refreshToken: result.refreshToken }).catch(() => {});
        setError('That Google account is a doctor, clinic or partner account. To consult as a patient, use another Google account or your email.');
      } else {
        portalSignIn(result);
        trackEvent('consult_signed_in', { how: 'google', isNew: false });
        onDone(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in did not work. Try again, or use your email.');
    } finally { setBusy(''); }
  }

  const googleLogin = useGoogleLogin({
    flow: 'implicit',
    onSuccess: t => { void onGoogle(t.access_token); },
    onError: () => setError('Google sign-in did not work. Try again, or use your email.'),
    onNonOAuthError: err => setError(err.type === 'popup_closed'
      ? 'The Google window was closed. Try again, or use your email.'
      : 'The Google window was blocked — allow pop-ups for this site, or use your email.'),
  });

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const em = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setError('Enter a valid email address'); return; }
    onEmail?.(em);
    setBusy('send'); setError('');
    try {
      const r = await portalApi.quickCode(em);
      setExisting(r.existing); setStep('code'); setCode(''); setResendIn(45);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not send the code'); }
    finally { setBusy(''); }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) { setError('Enter the 6-digit code from the email'); return; }
    setBusy('verify'); setError('');
    try {
      const r = await portalApi.quickVerify({ email: email.trim().toLowerCase(), code: code.trim(), name: details.name, phone: details.phone,
        ...(details.age != null ? { age: details.age } : {}), ...(details.sex ? { sex: details.sex } : {}) });
      portalSignIn(r);
      trackEvent('consult_signed_in', { how: 'email', isNew: r.isNew });
      onDone(r.isNew);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not check the code'); }
    finally { setBusy(''); }
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} size="sm" title="Last step: your Vyasa account">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Your request goes to doctors as soon as you continue. Your consultation, prescription and reports are kept in your
          account — on this phone or any other.
        </p>

        {step === 'choose' ? (<>
          <button type="button" onClick={() => { setError(''); googleLogin(); }} disabled={!!busy}
            className="w-full flex items-center justify-center gap-2.5 rounded-xl border-2 border-slate-200 bg-white px-4 py-3 font-semibold text-slate-800 hover:border-slate-300 disabled:opacity-60">
            {busy === 'google' ? <Loader2 className="w-5 h-5 animate-spin" /> : GOOGLE_SVG} Continue with Google
          </button>
          <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />or use your email<span className="h-px flex-1 bg-slate-200" /></div>
          <form onSubmit={sendCode} className="space-y-2" noValidate>
            <label className="label" htmlFor="guest-email">Email</label>
            <input id="guest-email" className="input" type="email" inputMode="email" autoComplete="email" placeholder="you@gmail.com"
              value={email} onChange={e => setEmail(e.target.value)} />
            <button type="submit" className="btn-primary w-full justify-center" disabled={!!busy}>
              {busy === 'send' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Email me a code
            </button>
            <p className="text-[11px] text-slate-500">No password needed. You can choose one later.</p>
          </form>
        </>) : (
          <form onSubmit={verify} className="space-y-2" noValidate>
            <p className="text-sm text-slate-700">
              {existing ? 'Welcome back. ' : ''}We sent a 6-digit code to <b className="break-all">{email.trim().toLowerCase()}</b>.
            </p>
            <label className="label" htmlFor="guest-code">Code from the email</label>
            <input id="guest-code" className="input tracking-[0.4em] text-lg font-bold" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
            <button type="submit" className="btn-primary w-full justify-center" disabled={!!busy}>
              {busy === 'verify' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Confirm and send to doctors
            </button>
            <div className="flex items-center justify-between text-xs">
              <button type="button" className="font-semibold text-slate-600" onClick={() => { setStep('choose'); setError(''); }}>Use another email</button>
              <button type="button" className="font-semibold text-teal-700 disabled:text-slate-400" disabled={resendIn > 0 || !!busy} onClick={() => void sendCode()}>
                {resendIn > 0 ? `Send again in ${resendIn}s` : 'Send the code again'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">Not in your inbox? Check Spam or Promotions.</p>
          </form>
        )}

        {error && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <p className="text-xs text-slate-500 text-center">
          Have a Vyasa password? <button type="button" className="font-semibold text-teal-700" onClick={onSignInInstead} disabled={!!busy}>Sign in with it</button>
        </p>
      </div>
    </Modal>
  );
}
