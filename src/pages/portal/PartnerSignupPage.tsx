import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { emptyPartner, partnerProblem, portalApi, type PartnerInfo } from '@/lib/portal';
import { PartnerDetailsFields } from '@/components/portal/PartnerDetailsFields';
import { AuthFrame, CodeStep, ConsentCheck, PasswordField } from './PortalParts';

/** Pharmacy or lab sign-up: business details + account → emailed code → waits for approval. */
export default function PartnerSignupPage({ kind }: { kind: 'pharmacy' | 'lab' }) {
  const navigate = useNavigate();
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  // Came from "Continue with Google" with no account yet: their name and email are filled in.
  const fromGoogle = (useLocation().state ?? {}) as { googleName?: string; googleEmail?: string };
  const [p, setP] = useState<PartnerInfo>(() => ({ ...emptyPartner(kind), contactName: fromGoogle.googleName ?? '' }));
  const [account, setAccount] = useState({ email: fromGoogle.googleEmail ?? '', password: '' });
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const email = account.email.trim().toLowerCase();
  const lab = kind === 'lab';

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    const problem = partnerProblem(p)
      || (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter a valid email address' : '')
      || (account.password.length < 8 ? 'The password needs at least 8 characters' : '')
      || (!consent ? 'Please agree to the Terms and Privacy Policy' : '');
    if (problem) {
      setTried(true);
      setError(problem);
      // Take them to the first field that needs attention.
      requestAnimationFrame(() => (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus());
      return;
    }
    setError(''); setBusy(true);
    try { await portalApi.sendCode(email, 'signup'); setStep('code'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send the code'); }
    finally { setBusy(false); }
  }

  async function create(code: string) {
    setError(''); setBusy(true);
    try {
      const data = await portalApi.signup({ ...p, kind, email, code, password: account.password });
      portalSignIn(data);
      navigate('/partner', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the account');
    } finally { setBusy(false); }
  }

  return (
    <AuthFrame wide title={lab ? 'Register your lab' : 'Register your pharmacy'}
      subtitle={lab
        ? 'Patients and doctors nearby will be able to book tests with you. We verify every lab before it goes live.'
        : 'Patients nearby will be able to send you prescriptions. We verify every pharmacy before it goes live.'}>
      {step === 'details' ? (
        <form className="space-y-5" onSubmit={sendCode} noValidate>
          <PartnerDetailsFields value={p} onChange={setP} showErrors={tried} />
          <hr className="border-slate-100" />
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="su-email">Email (you'll sign in with this)<span className="text-red-500 ml-0.5" aria-hidden="true">*</span></label>
              <input id="su-email" className="input" type="email" autoComplete="username" aria-required value={account.email} onChange={e => setAccount(a => ({ ...a, email: e.target.value }))} />
            </div>
            <PasswordField required value={account.password} onChange={v => setAccount(a => ({ ...a, password: v }))} />
          </div>
          <ConsentCheck checked={consent} onChange={setConsent} />
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <button type="submit" className="btn-primary w-full justify-center" disabled={busy}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Continue — email me a code
          </button>
        </form>
      ) : (
        <CodeStep email={email} purpose="signup" busy={busy} error={error} submitLabel={`Register ${lab ? 'lab' : 'pharmacy'}`}
          onSubmit={create} onBack={() => { setStep('details'); setError(''); }} />
      )}
    </AuthFrame>
  );
}
