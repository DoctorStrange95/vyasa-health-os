import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useGoogleLogin } from '@react-oauth/google';
import { api } from '@/lib/api';
import { clearRef, pendingRef, pendingRefSource } from '@/lib/invites';
import { useAuthStore } from '@/store/useAuthStore';

type Step = 'find' | 'code' | 'password' | 'noAccount';
interface Reply { codeSent?: boolean; to?: string; needPassword?: boolean; noAccount?: boolean; message?: string; accessToken?: string; refreshToken?: string; user?: unknown }

const input: React.CSSProperties = { width: '100%', border: '1.5px solid #e2e8f0', borderRadius: 10, padding: '11px 13px', fontSize: 15, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' };
const label: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 };

/**
 * Patients sign in with the MRN on their hospital card plus their last name,
 * phone or email — then a one-time code to their email (or their password).
 */
export function MrnLogin({ onDone }: { onDone: () => void }) {
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [step, setStep] = useState<Step>('find');
  const [mrn, setMrn] = useState('');
  const [who, setWho] = useState('');
  const [secret, setSecret] = useState('');
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // The mobile number the hospital has: needed to open the records with a new account.
  const [mobile, setMobile] = useState('');
  const whoMobile = who.replace(/\D/g, '').length >= 10 ? who.replace(/\D/g, '').slice(-10) : '';
  const google = useGoogleLogin({
    flow: 'implicit',
    onSuccess: t => { void createWithGoogle(t.access_token); },
    onError: () => setErr('Google sign-in did not work. Please try again.'),
  });
  async function createWithGoogle(accessToken: string) {
    setBusy(true); setErr('');
    try {
      const r = await api.post<Reply & { records?: { linked: number } | null }>('/portal/google-signup', { accessToken, mrn, phone: whoMobile || mobile, refCode: pendingRef(), refSource: pendingRefSource() });
      clearRef();
      portalSignIn(r as Parameters<typeof portalSignIn>[0]);
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not create the account'); }
    finally { setBusy(false); }
  }

  async function go(extra: Record<string, string> = {}) {
    setBusy(true); setErr('');
    try {
      const r = await api.post<Reply>('/portal/mrn-login', { mrn, who, ...extra });
      if (r.accessToken && r.refreshToken && r.user) {
        portalSignIn(r as Parameters<typeof portalSignIn>[0]);
        onDone();
      } else if (r.codeSent) { setTo(r.to ?? ''); setSecret(''); setStep('code'); }
      else if (r.needPassword) { setSecret(''); setStep('password'); }
      else if (r.noAccount) { setMsg(r.message ?? ''); setStep('noAccount'); }
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not sign in'); }
    finally { setBusy(false); }
  }

  const button = (text: string, disabled: boolean) => (
    <button type="submit" disabled={busy || disabled}
      style={{ width: '100%', background: busy || disabled ? '#5eead4' : '#0d9488', color: 'white', border: 'none', borderRadius: 12, padding: 13, fontSize: 15, fontWeight: 700, cursor: busy || disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {busy && <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} />}{text}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {step === 'find' && (
        <form onSubmit={e => { e.preventDefault(); void go(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={label} htmlFor="mrn-no">MRN number (on your hospital card)</label>
            <div style={{ display: 'flex', alignItems: 'stretch' }}>
              <span style={{ display: 'flex', alignItems: 'center', padding: '0 12px', background: '#f1f5f9', border: '1.5px solid #e2e8f0', borderRight: 'none', borderRadius: '10px 0 0 10px', fontWeight: 700, color: '#475569' }}>MRN-</span>
              <input id="mrn-no" inputMode="numeric" autoComplete="off" value={mrn} onChange={e => setMrn(e.target.value.replace(/[^\d]/g, '').slice(0, 7))} placeholder="0042" style={{ ...input, borderRadius: '0 10px 10px 0' }} />
            </div>
          </div>
          <div>
            <label style={label} htmlFor="mrn-who">Last name, phone number or email</label>
            <input id="mrn-who" value={who} onChange={e => setWho(e.target.value)} placeholder="e.g. Sharma or 98300 12345" style={input} autoComplete="off" />
            <p style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 0' }}>As written at the hospital.</p>
          </div>
          {err && <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{err}</p>}
          {button('Continue →', !mrn || who.trim().length < 2)}
        </form>
      )}
      {(step === 'code' || step === 'password') && (
        <form onSubmit={e => { e.preventDefault(); void go(step === 'code' ? { code: secret } : { password: secret }); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 13, color: '#334155', margin: 0 }}>
            {step === 'code' ? <>We sent a 6-digit code to <b>{to}</b>. It works for 10 minutes.</> : 'Enter the password of your Vyasa account.'}
          </p>
          <input autoFocus type={step === 'code' ? 'text' : 'password'} inputMode={step === 'code' ? 'numeric' : undefined} autoComplete={step === 'code' ? 'one-time-code' : 'current-password'}
            value={secret} onChange={e => setSecret(step === 'code' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)} placeholder={step === 'code' ? '6-digit code' : 'Password'} style={{ ...input, letterSpacing: step === 'code' ? 6 : undefined }} aria-label={step === 'code' ? 'Code' : 'Password'} />
          {err && <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{err}</p>}
          {button('Sign in →', step === 'code' ? secret.length !== 6 : !secret)}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
            <button type="button" onClick={() => { setStep('find'); setErr(''); }} style={{ background: 'none', border: 'none', color: '#64748b', fontWeight: 600, cursor: 'pointer', padding: 0 }}>← Change details</button>
            {step === 'code'
              ? <button type="button" onClick={() => { setSecret(''); setStep('password'); }} style={{ background: 'none', border: 'none', color: '#0d9488', fontWeight: 600, cursor: 'pointer', padding: 0 }}>Use my password</button>
              : <button type="button" onClick={() => { void go(); }} style={{ background: 'none', border: 'none', color: '#0d9488', fontWeight: 600, cursor: 'pointer', padding: 0 }}>Email me a code</button>}
          </div>
        </form>
      )}
      {step === 'noAccount' && (
        <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 12, padding: 14, fontSize: 14, color: '#134e4a', lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>{msg}</div>
          {!whoMobile && (
            <div>
              <label style={label} htmlFor="mrn-mobile">Mobile number you gave the hospital</label>
              <input id="mrn-mobile" inputMode="tel" value={mobile} onChange={e => setMobile(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} placeholder="10-digit mobile" style={input} />
              <p style={{ fontSize: 11.5, color: '#64748b', margin: '4px 0 0' }}>So we open only your records.</p>
            </div>
          )}
          <button type="button" disabled={busy || (!whoMobile && mobile.length !== 10)} onClick={() => google()}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, border: '1.5px solid #e5e7eb', borderRadius: 12, padding: 13, background: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, color: '#374151', opacity: busy || (!whoMobile && mobile.length !== 10) ? 0.6 : 1 }}>
            {busy ? <Loader2 style={{ width: 18, height: 18, animation: 'spin 1s linear infinite' }} /> : <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M16.51 8H8.98v3h4.3c-.18 1-.74 1.48-1.6 2.04v2.01h2.6a7.8 7.8 0 0 0 2.38-5.88c0-.57-.05-.66-.15-1.18z"/><path fill="#34A853" d="M8.98 17c2.16 0 3.97-.72 5.3-1.94l-2.6-2a4.8 4.8 0 0 1-7.18-2.54H1.83v2.07A8 8 0 0 0 8.98 17z"/><path fill="#FBBC05" d="M4.5 10.52a4.8 4.8 0 0 1 0-3.04V5.41H1.83a8 8 0 0 0 0 7.18z"/><path fill="#EA4335" d="M8.98 4.18c1.17 0 2.23.4 3.06 1.2l2.3-2.3A8 8 0 0 0 1.83 5.4L4.5 7.49a4.77 4.77 0 0 1 4.48-3.31z"/></svg>}
            Continue with Google
          </button>
          {err && <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{err}</p>}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 13 }}>
            <Link to="/signup/patient" style={{ color: '#0f766e', fontWeight: 600 }}>No Google account? Sign up with email</Link>
            <button type="button" onClick={() => setStep('find')} style={{ background: 'none', border: 'none', color: '#64748b', fontWeight: 600, cursor: 'pointer', padding: 0 }}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}
