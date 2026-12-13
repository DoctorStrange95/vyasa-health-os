import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api } from '@/lib/api';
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
        <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 12, padding: 14, fontSize: 13.5, color: '#134e4a', lineHeight: 1.5 }}>
          {msg}
          <div style={{ marginTop: 10, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/signup/patient" style={{ background: '#0d9488', color: 'white', borderRadius: 10, padding: '8px 14px', fontWeight: 700, textDecoration: 'none' }}>Create my account</Link>
            <button type="button" onClick={() => setStep('find')} style={{ background: 'none', border: 'none', color: '#0f766e', fontWeight: 600, cursor: 'pointer' }}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}
