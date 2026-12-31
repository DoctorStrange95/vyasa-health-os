import { useEffect, useState } from 'react';
import { PortalBell } from '@/components/portal/PortalBell';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Loader2, LogOut, MailCheck } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { portalApi } from '@/lib/portal';
import { OrdersButton } from '@/components/portal/OrdersButton';

/** Centered card for sign-up and password pages. */
export function AuthFrame({ title, subtitle, children, wide, signInTo = '/login' }: { title: string; subtitle?: string; children: React.ReactNode; wide?: boolean; signInTo?: string }) {
  const navigate = useNavigate();
  const here = useLocation();
  return (
    <div className="min-h-screen bg-[#eef4f7] flex flex-col items-center px-4 py-8">
      {/* Back: to the screen they came from, else to sign-in (opened straight from a link). */}
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} -mt-2 mb-2`}>
        <button type="button" onClick={() => (here.key !== 'default' ? navigate(-1) : navigate(signInTo))}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-teal-700 py-1">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
      </div>
      <Link to="/login" className="flex items-center gap-2 mb-6">
        <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg" />
        <span className="text-lg font-extrabold text-slate-900">Vyasa</span>
      </Link>
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-white rounded-2xl shadow-[0_4px_24px_rgba(15,32,64,0.10)] p-6 sm:p-8`}>
        <h1 className="text-xl font-extrabold text-slate-900">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </div>
      <p className="text-xs text-slate-400 mt-6">Already have an account? <Link to={signInTo} className="text-teal-700 font-semibold">Sign in</Link></p>
    </div>
  );
}

/** Header for the patient / pharmacy / lab home pages. */
export function PortalHeader({ subtitle, wide = false }: { subtitle: string; wide?: boolean }) {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const here = useLocation();
  const patient = user?.role === 'patient';
  // Not signed in yet (the consult form, before its last step): the logo and a way to sign in.
  if (!user) return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className={`${wide ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 py-3 flex items-center justify-between gap-3`}>
        <a href="https://www.vyasaa.com" className="flex items-center gap-2 min-w-0" aria-label="Vyasa home">
          <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg flex-none" />
          <div className="min-w-0">
            <div className="font-extrabold text-slate-900 leading-tight truncate">Vyasa</div>
            <div className="text-xs text-teal-700 font-semibold">{subtitle}</div>
          </div>
        </a>
        <Link to={`/login?as=patient&next=${encodeURIComponent(here.pathname + here.search)}`} className="btn-secondary btn-sm flex-none">Sign in</Link>
      </div>
    </header>
  );
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className={`${wide ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 py-3 flex items-center justify-between gap-3`}>
        <Link to={patient ? '/patient' : '/partner'} className="flex items-center gap-2 min-w-0" aria-label="Home">
          <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg flex-none" />
          <div className="min-w-0">
            <div className="font-extrabold text-slate-900 leading-tight truncate">{user?.name ?? 'Vyasa'}</div>
            <div className="text-xs text-teal-700 font-semibold">{subtitle}</div>
          </div>
        </Link>
        <div className="flex items-center gap-2 flex-none">
          {patient && <OrdersButton />}
          <PortalBell />
          <button type="button" className="btn-secondary btn-sm flex-none" onClick={() => { logout(); navigate('/login'); }} aria-label="Sign out">
            <LogOut className="w-4 h-4" /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
}

export function PasswordField({ value, onChange, label = 'Password', autoComplete = 'new-password', required = false }: {
  value: string; onChange: (v: string) => void; label?: string; autoComplete?: string; required?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="label">{label}{required && <span className="text-red-500 ml-0.5" aria-hidden="true">*</span>}</label>
      <div className="relative">
        <input className="input pr-10" type={show ? 'text' : 'password'} value={value} autoComplete={autoComplete}
          placeholder="At least 8 characters" onChange={e => onChange(e.target.value)} />
        <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(v => !v)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
      </div>
    </div>
  );
}

/**
 * Second step of sign-up / reset: the 6-digit code that was emailed.
 * `onSubmit` gets the code; resending is allowed after 45 seconds.
 */
export function CodeStep({ email, purpose, busy, error, onSubmit, onBack, submitLabel }: {
  email: string; purpose: 'signup' | 'reset'; busy: boolean; error: string;
  onSubmit: (code: string) => void; onBack: () => void; submitLabel: string;
}) {
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(45);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function resend() {
    setNote('');
    try { await portalApi.sendCode(email, purpose); setWait(45); setNote('A new code is on its way.'); }
    catch (e) { setNote(e instanceof Error ? e.message : 'Could not send the code'); }
  }

  return (
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (code.length === 6) onSubmit(code); }}>
      <div className="flex gap-3 rounded-xl bg-teal-50 border border-teal-100 p-3 text-sm text-teal-900">
        <MailCheck className="w-5 h-5 flex-none text-teal-600" />
        <div>We sent a 6-digit code to <b>{email}</b>. It works for 10 minutes. Check the spam folder if you don't see it.</div>
      </div>
      <div>
        <label className="label">Code</label>
        <input className="input text-center text-2xl tracking-[0.5em] font-bold" inputMode="numeric" autoComplete="one-time-code" autoFocus
          maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} aria-label="6-digit code" />
      </div>
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      {note && <p className="text-sm text-slate-600">{note}</p>}
      <button type="submit" className="btn-primary w-full justify-center" disabled={busy || code.length !== 6}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />} {submitLabel}
      </button>
      <div className="flex justify-between text-sm">
        <button type="button" className="text-slate-500 font-semibold" onClick={onBack}>← Change details</button>
        <button type="button" className="text-teal-700 font-semibold disabled:text-slate-400" disabled={wait > 0} onClick={resend}>
          {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
        </button>
      </div>
    </form>
  );
}

export function ConsentCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex gap-2 items-start text-xs text-slate-600">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>
        I agree to Vyasa's <a href="https://vyasaa.com/terms" target="_blank" rel="noreferrer" className="text-teal-700 font-semibold">Terms</a> and{' '}
        <a href="https://vyasaa.com/privacy" target="_blank" rel="noreferrer" className="text-teal-700 font-semibold">Privacy Policy</a>, and to my details being
        stored to provide this service.
      </span>
    </label>
  );
}
