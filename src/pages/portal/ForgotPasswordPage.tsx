import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { portalApi } from '@/lib/portal';
import { AuthFrame, CodeStep, PasswordField } from './PortalParts';

/** Password reset by emailed code — works for every kind of account. */
export default function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [step, setStep] = useState<'details' | 'code' | 'done'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter the email you sign in with'); return; }
    if (password.length < 8) { setError('The new password needs at least 8 characters'); return; }
    if (password !== confirm) { setError('The two passwords do not match'); return; }
    setError(''); setBusy(true);
    try { await portalApi.sendCode(email.trim().toLowerCase(), 'reset'); setStep('code'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send the code'); }
    finally { setBusy(false); }
  }

  async function reset(code: string) {
    setError(''); setBusy(true);
    try { await portalApi.resetPassword(email.trim().toLowerCase(), code, password); setStep('done'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not reset the password'); }
    finally { setBusy(false); }
  }

  if (step === 'done') {
    return (
      <AuthFrame title="Password changed">
        <div className="text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <p className="text-sm text-slate-600">Sign in with your new password. You have been signed out of your other devices.</p>
          <Link to="/login" className="btn-primary w-full justify-center">Go to sign in</Link>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Reset your password" subtitle="We'll email you a code to confirm it's you.">
      {step === 'details' ? (
        <form className="space-y-4" onSubmit={sendCode} noValidate>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="The email you sign in with" />
          </div>
          <PasswordField label="New password" value={password} onChange={setPassword} />
          <div>
            <label className="label">Repeat new password</label>
            <input className="input" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <button type="submit" className="btn-primary w-full justify-center" disabled={busy}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Email me a code
          </button>
          <p className="text-xs text-slate-500">If this email has a Vyasa account, a code will arrive in a minute.</p>
        </form>
      ) : (
        <CodeStep email={email.trim().toLowerCase()} purpose="reset" busy={busy} error={error} submitLabel="Change password"
          onSubmit={reset} onBack={() => { setStep('details'); setError(''); }} />
      )}
    </AuthFrame>
  );
}
