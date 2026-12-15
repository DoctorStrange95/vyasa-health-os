import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { portalApi, safeNext, STATES } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { AuthFrame, CodeStep, ConsentCheck, PasswordField } from './PortalParts';

/** Patient sign-up: details → emailed code → signed in. */
export default function PatientSignupPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const next = search.get('next');
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [f, setF] = useState({ name: '', dob: '', age: '', useAge: false, sex: '', phone: '', city: '', state: '', email: '', password: '' });
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));
  const email = f.email.trim().toLowerCase();
  const today = new Date().toISOString().slice(0, 10);

  function check(): string {
    if (f.name.trim().length < 2) return 'Enter your full name';
    if (f.useAge ? !(Number(f.age) >= 0 && Number(f.age) <= 120 && f.age !== '') : !f.dob) return f.useAge ? 'Enter your age' : 'Enter your date of birth';
    if (!f.sex) return 'Choose your sex';
    if (f.phone.replace(/\D/g, '').length < 10) return 'Enter your 10-digit mobile number';
    if (!f.city.trim()) return 'Enter your city or town';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address';
    if (f.password.length < 8) return 'The password needs at least 8 characters';
    if (!consent) return 'Please agree to the Terms and Privacy Policy';
    return '';
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    const problem = check();
    if (problem) { setError(problem); return; }
    setError(''); setBusy(true);
    try { await portalApi.sendCode(email, 'signup'); setStep('code'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send the code'); }
    finally { setBusy(false); }
  }

  async function create(code: string) {
    setError(''); setBusy(true);
    try {
      const data = await portalApi.signup({
        kind: 'patient', email, code, password: f.password, name: f.name.trim(),
        ...(f.useAge ? { age: Number(f.age) } : { dob: f.dob }),
        sex: f.sex, phone: f.phone, city: f.city.trim(), state: f.state,
      });
      portalSignIn(data);
      navigate(safeNext(next, 'patient') ?? '/patient', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the account');
    } finally { setBusy(false); }
  }

  return (
    <AuthFrame title="Create your patient account"
      signInTo={next ? `/login?as=patient&next=${encodeURIComponent(next)}` : '/login?as=patient'}
      subtitle={next?.startsWith('/dr/')
        ? 'Takes a minute. Then you come straight back to confirm your booking.'
        : next?.startsWith('/patient/ask')
        ? 'Takes a minute. Your consult request goes to the doctor right after.'
        : "Book doctors, keep your family's health records in one place."}>
      {step === 'details' ? (
        <form className="space-y-4" onSubmit={sendCode} noValidate>
          <div>
            <label className="label">Full name</label>
            <input className="input" autoComplete="name" value={f.name} onChange={e => set('name', e.target.value)} placeholder="As on your ID" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between">
                <label className="label">{f.useAge ? 'Age (years)' : 'Date of birth'}</label>
                <button type="button" className="text-[11px] font-semibold text-teal-700 mb-1" onClick={() => set('useAge', !f.useAge)}>
                  {f.useAge ? 'Use date of birth' : 'Enter age instead'}
                </button>
              </div>
              {f.useAge
                ? <input className="input" type="number" min={0} max={120} inputMode="numeric" value={f.age} onChange={e => set('age', e.target.value)} />
                : <input className="input" type="date" max={today} value={f.dob} onChange={e => set('dob', e.target.value)} />}
            </div>
            <div>
              <label className="label">Sex</label>
              <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Sex">
                {([['M', 'Male'], ['F', 'Female'], ['Other', 'Other']] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={f.sex === v} onClick={() => set('sex', v)}
                    className={cn('rounded-lg border py-2 text-xs font-semibold', f.sex === v ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 text-slate-600')}>{l}</button>
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="label">Mobile number</label>
            <input className="input" type="tel" inputMode="numeric" autoComplete="tel" value={f.phone} onChange={e => set('phone', e.target.value.replace(/[^\d+\s]/g, ''))} placeholder="10-digit mobile" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">City / town</label>
              <input className="input" autoComplete="address-level2" value={f.city} onChange={e => set('city', e.target.value)} />
            </div>
            <div>
              <label className="label">State</label>
              <select className="input" value={f.state} onChange={e => set('state', e.target.value)}>
                <option value="">—</option>
                {STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <hr className="border-slate-100" />
          <div>
            <label className="label">Email (you'll sign in with this)</label>
            <input className="input" type="email" autoComplete="username" value={f.email} onChange={e => set('email', e.target.value)} placeholder="you@gmail.com" />
          </div>
          <PasswordField value={f.password} onChange={v => set('password', v)} />
          <ConsentCheck checked={consent} onChange={setConsent} />
          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <button type="submit" className="btn-primary w-full justify-center" disabled={busy}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Continue — email me a code
          </button>
        </form>
      ) : (
        <CodeStep email={email} purpose="signup" busy={busy} error={error} submitLabel="Create my account"
          onSubmit={create} onBack={() => { setStep('details'); setError(''); }} />
      )}
    </AuthFrame>
  );
}
