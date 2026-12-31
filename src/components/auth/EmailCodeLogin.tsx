import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { portalApi } from '@/lib/portal';
import { useAuthStore } from '@/store/useAuthStore';

const input: React.CSSProperties = { width: '100%', border: '1.5px solid #e2e8f0', borderRadius: 10, padding: '11px 13px', fontSize: 15, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' };
const label: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 };
const linkBtn: React.CSSProperties = { background: 'none', border: 'none', fontWeight: 600, cursor: 'pointer', padding: 0, fontFamily: 'inherit' };

/**
 * A patient signs in with a 6-digit code sent to their email — for accounts made without a password
 * (the consult form's last step), or anyone who forgot theirs. Patient accounts only.
 */
export function EmailCodeLogin({ initialEmail = '', onDone, onBack }: { initialEmail?: string; onDone: () => void; onBack: () => void }) {
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [email, setEmail] = useState(initialEmail.includes('@') ? initialEmail.trim() : '');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [noAccount, setNoAccount] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn(n => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);
  const em = email.trim().toLowerCase();

  async function send() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { setErr('Enter a valid email address'); return; }
    setBusy(true); setErr(''); setNoAccount(false);
    try { await portalApi.quickCode(em, 'signin'); setStep('code'); setCode(''); setResendIn(45); }
    catch (e) {
      if (e instanceof ApiError && e.status === 404) setNoAccount(true);
      setErr(e instanceof Error ? e.message : 'Could not send the code');
    } finally { setBusy(false); }
  }
  async function verify() {
    setBusy(true); setErr('');
    try { portalSignIn(await portalApi.quickVerify({ email: em, code })); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not sign in'); }
    finally { setBusy(false); }
  }

  const button = (text: string, disabled: boolean) => (
    <button type="submit" disabled={busy || disabled}
      style={{ width: '100%', background: busy || disabled ? '#5eead4' : '#0d9488', color: 'white', border: 'none', borderRadius: 12, padding: 13, fontSize: 15, fontWeight: 700, cursor: busy || disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {busy && <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} />}{text}
    </button>
  );

  return step === 'email' ? (
    <form onSubmit={e => { e.preventDefault(); void send(); }} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <label style={label} htmlFor="code-email">Email of your patient account</label>
        <input id="code-email" type="email" inputMode="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@gmail.com" style={input} />
        <p style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 0' }}>We email you a 6-digit code. No password needed.</p>
      </div>
      {err && <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{err}{noAccount && <> <Link to="/signup/patient" style={{ color: '#0f766e' }}>Create an account</Link></>}</p>}
      {button('Email me a code →', !em)}
      <button type="button" onClick={onBack} style={{ ...linkBtn, color: '#64748b', fontSize: 12.5, alignSelf: 'flex-start' }}>← Use my password</button>
    </form>
  ) : (
    <form onSubmit={e => { e.preventDefault(); void verify(); }} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p style={{ fontSize: 13, color: '#334155', margin: 0 }}>We sent a 6-digit code to <b style={{ wordBreak: 'break-all' }}>{em}</b>. It works for 10 minutes.</p>
      <input autoFocus inputMode="numeric" autoComplete="one-time-code" aria-label="Code" value={code} placeholder="6-digit code"
        onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} style={{ ...input, letterSpacing: 6 }} />
      {err && <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{err}</p>}
      {button('Sign in →', code.length !== 6)}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
        <button type="button" onClick={() => { setStep('email'); setErr(''); }} style={{ ...linkBtn, color: '#64748b' }}>← Change email</button>
        <button type="button" disabled={resendIn > 0 || busy} onClick={() => void send()} style={{ ...linkBtn, color: resendIn > 0 ? '#94a3b8' : '#0d9488' }}>
          {resendIn > 0 ? `Send again in ${resendIn}s` : 'Send the code again'}
        </button>
      </div>
    </form>
  );
}
