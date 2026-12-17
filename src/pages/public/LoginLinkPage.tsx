import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, type NavigateFunction } from 'react-router-dom';
import { Check, Copy, ExternalLink, KeyRound, Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { loginLinkApi } from '@/lib/doctorPartners';

// A link works once: however many times this page mounts (React may run effects twice), exchange it once and share the answer.
const opening = new Map<string, ReturnType<typeof loginLinkApi.open>>();
const openOnce = (token: string) => { if (!opening.has(token)) opening.set(token, loginLinkApi.open(token)); return opening.get(token)!; };

type Opened = Awaited<ReturnType<typeof loginLinkApi.open>>;

/** Clinic / hospital staff go to their home; a doctor waiting for approval sees their application. */
function goHome(d: Opened, navigate: NavigateFunction) {
  const st = d.user.approvalStatus;
  const role = d.user.role;
  navigate((role === 'doctor' || role === 'clinic_admin') && (st === 'pending' || st === 'rejected') ? '/pending-approval' : '/app', { replace: true });
}

/**
 * Opened inside another app's built-in browser (WhatsApp, Instagram, Facebook…)?
 * Those keep a sign-in to themselves: Vyasa in Chrome / Safari or on the home
 * screen would still be signed out. Android can hand the page to Chrome; on an
 * iPhone the person opens it in Safari from the menu.
 */
function inAppBrowser(): 'android' | 'ios' | null {
  const ua = navigator.userAgent;
  const named = /WhatsApp|FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|; wv\)/i.test(ua);
  if (/Android/i.test(ua)) return named ? 'android' : null;
  if (/iPhone|iPad|iPod/i.test(ua)) return named || !/Safari\//i.test(ua) ? 'ios' : null;
  return null;
}

/** A one-tap login link (a doctor's invite to a pharmacy / lab, or a clinic admin's link for a team member): sign in and go straight in. */
export default function LoginLinkPage() {
  const { token = '' } = useParams();
  const [inApp] = useState(inAppBrowser);
  const [continueHere, setContinueHere] = useState(false);
  if (inApp && !continueHere) return <OpenInBrowser kind={inApp} onContinue={() => setContinueHere(true)} />;
  return <OpenLink token={token} />;
}

function OpenInBrowser({ kind, onContinue }: { kind: 'android' | 'ios'; onContinue: () => void }) {
  const [copied, setCopied] = useState(false);
  const here = window.location.href;
  // Android: hand this same link to Chrome (the link works again for a short while).
  const chrome = `intent://${window.location.host}${window.location.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(here)};end`;
  async function copy() {
    try { await navigator.clipboard.writeText(here); setCopied(true); } catch { window.prompt('Copy this link and open it in your browser:', here); }
  }
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 p-6 space-y-4 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center"><ExternalLink className="w-6 h-6" /></div>
        <h1 className="text-lg font-bold text-slate-900">Open Vyasa in your browser</h1>
        <p className="text-sm text-slate-600">This link opened inside {kind === 'ios' ? 'another app' : 'WhatsApp'}. Its browser forgets your sign-in — open it in {kind === 'ios' ? 'Safari' : 'Chrome'} so you stay signed in.</p>
        {kind === 'android' ? (
          <a href={chrome} className="btn-primary w-full justify-center">Open in Chrome</a>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700 text-left">
            Tap <b>•••</b> or the <b>share</b> button at the top or bottom of this screen, then <b>Open in Safari</b> (or Open in browser).
          </div>
        )}
        <button type="button" className="btn-secondary w-full justify-center" onClick={() => { void copy(); }}>
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Link copied — paste it in your browser' : 'Copy link'}
        </button>
        <button type="button" className="w-full text-sm text-slate-500 underline" onClick={onContinue}>Continue here anyway</button>
        <p className="text-xs text-slate-400">The link works for a short while after you first open it, so you can move it to your browser.</p>
      </div>
    </div>
  );
}

function OpenLink({ token }: { token: string }) {
  const navigate = useNavigate();
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [err, setErr] = useState('');
  const [setup, setSetup] = useState<Opened | null>(null);

  useEffect(() => {
    let alive = true;
    openOnce(token)
      .then(d => {
        if (!alive) return;
        portalSignIn(d);
        const role = d.user.role;
        if (role === 'pharmacy' || role === 'lab') { navigate('/partner', { replace: true }); return; }
        void import('@/store/usePadStore').then(({ usePadStore }) => { usePadStore.getState().syncPadFromApi(); usePadStore.getState().syncClinicsFromApi(); });
        // Added by their hospital without a login: they choose their own mobile / email and password first.
        if (d.passwordSet === false) { setSetup(d); return; }
        goHome(d, navigate);
      })
      .catch(e => { if (alive) setErr(e instanceof Error ? e.message : 'This link is not valid'); });
    return () => { alive = false; };
  }, [token, portalSignIn, navigate]);

  if (setup) return <ChooseLogin opened={setup} onDone={() => goHome(setup, navigate)} />;
  if (!err) return <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-slate-600"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /> Opening your dashboard…</div>;
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-3">
        <h1 className="text-lg font-bold text-slate-900">This link can't be used</h1>
        <p className="text-sm text-slate-600">{err}</p>
        <Link to="/login" className="btn-primary inline-flex">Sign in</Link>
        <p className="text-xs text-slate-500">No password yet? Use “Forgot password” with your email, or ask whoever sent it for a new link. (A link can be opened again only for a short while after the first time.)</p>
      </div>
    </div>
  );
}

/** First time in: the person picks how they'll sign in next time — their own mobile and/or email, and a password. */
function ChooseLogin({ opened, onDone }: { opened: Opened; onDone: () => void }) {
  const known = opened.login ?? { email: '', phone: '' };
  const [phone, setPhone] = useState(known.phone);
  const [email, setEmail] = useState(known.email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const mobile = phone.replace(/\D/g, '').slice(-10);
  const ready = password.length >= 8 && (!!mobile || !!email.trim());

  async function save() {
    setBusy(true); setErr('');
    try {
      const r = await loginLinkApi.setLogin({
        password,
        ...(mobile && mobile !== known.phone ? { phone: mobile } : {}),
        ...(email.trim() && !known.email ? { email: email.trim() } : {}),
      });
      setDone(r.login);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center"><KeyRound className="w-5 h-5" /></div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Welcome, {opened.user.name}</h1>
            <p className="text-xs text-slate-500">Choose how you'll sign in next time.</p>
          </div>
        </div>
        {done ? (
          <>
            <p className="text-sm text-slate-700">All set. Next time sign in with <b>{done}</b> and your password.</p>
            <button className="btn-primary w-full" onClick={onDone}>Open my dashboard</button>
          </>
        ) : (
          <>
            <label className="block text-sm">
              <span className="text-slate-600">Your mobile number</span>
              <input className="input mt-1 w-full" inputMode="numeric" placeholder="10-digit mobile" value={phone} onChange={e => setPhone(e.target.value)} />
            </label>
            {known.email ? (
              <p className="text-xs text-slate-500">Login email: <b>{known.email}</b></p>
            ) : (
              <label className="block text-sm">
                <span className="text-slate-600">Your email <span className="text-slate-400">(optional)</span></span>
                <input className="input mt-1 w-full" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
              </label>
            )}
            <label className="block text-sm">
              <span className="text-slate-600">Choose a password</span>
              <input className="input mt-1 w-full" type="password" placeholder="At least 8 characters" value={password} onChange={e => setPassword(e.target.value)} />
            </label>
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <button className="btn-primary w-full disabled:opacity-50" disabled={!ready || busy} onClick={save}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save and continue'}
            </button>
            <button className="w-full text-xs text-slate-500 underline" onClick={onDone}>Later — ask my hospital for a new link next time</button>
          </>
        )}
      </div>
    </div>
  );
}
