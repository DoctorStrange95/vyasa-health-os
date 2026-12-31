import { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import {
  Eye, EyeOff, Loader2, ShieldCheck, X, Clock, ChevronRight,
  Building2, WifiOff, FileText, Users, BarChart2, Shield,
  Stethoscope, UserCircle, Rocket, CheckCircle2, Pill, ClipboardList, HeartPulse, FlaskConical,
} from 'lucide-react';
import { isPortalRole, portalApi, portalHome, safeNext } from '@/lib/portal';
import { useGoogleLogin } from '@react-oauth/google';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { api, isNetworkFailure, trackEvent } from '@/lib/api';
import { clearRef, pendingRef, pendingRefSource } from '@/lib/invites';
import { INDIAN_MEDICAL_COUNCILS } from '@/lib/medicalCouncils';
import type { Role } from '@/types';
import { SpecialtyCombobox } from '@/components/auth/SpecialtyCombobox';
import { CertificateUpload, type CertificateFile } from '@/components/auth/CertificateUpload';
import { useAppSettings } from '@/hooks/useAppSettings';
import { looksLikeOrgName, ORG_NAME_HINT } from '@/lib/orgName';
import { EmailCodeLogin } from '@/components/auth/EmailCodeLogin';
import { MrnLogin } from '@/components/auth/MrnLogin';

// ─── Static data ──────────────────────────────────────────────────────────────

const STATES = [
  'Andhra Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat',
  'Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh',
  'Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Punjab',
  'Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh',
  'Uttarakhand','West Bengal',
];

type SignInAs = 'patient' | 'solo' | 'hospital' | 'pharmacy' | 'lab';

// Who is signing in. The account itself decides where they land; this choice
// sets the hints, the sign-up link and whether Google sign-in is offered.
const SIGN_IN_AS: { key: SignInAs; Icon: typeof Stethoscope; title: string; desc: string; placeholder: string; register: string; registerLabel: string }[] = [
  { key: 'patient',  Icon: HeartPulse,  title: 'Patient',           desc: 'See a doctor, keep your family\'s prescriptions and reports',          placeholder: 'you@gmail.com or 98300 12345',       register: '/signup/patient',  registerLabel: 'Create patient account' },
  // Doctors and hospital teams share one login; the choice only sets the hints and the sign-up link.
  { key: 'solo',     Icon: Stethoscope, title: 'Doctor',            desc: 'Your own clinic or practice', placeholder: 'doctor@clinic.com', register: '/register', registerLabel: 'Create doctor account' },
  { key: 'hospital', Icon: Building2,   title: 'Hospital or clinic', desc: 'Set up your hospital or clinic for the whole team · OPD, IPD, billing', placeholder: 'you@hospital.com', register: '/org-register', registerLabel: 'Register your hospital' },
  { key: 'pharmacy', Icon: Pill,        title: 'Pharmacy',          desc: 'Get prescriptions and medicine orders',         placeholder: 'store@pharmacy.com',  register: '/signup/pharmacy', registerLabel: 'Register your pharmacy' },
  { key: 'lab',      Icon: FlaskConical, title: 'Lab',              desc: 'Get test orders, send reports',         placeholder: 'contact@lab.com',     register: '/signup/lab',      registerLabel: 'Register your lab' },
];

const DEMO_ROLES: { role: Role; label: string; icon: React.ReactNode }[] = [
  { role: 'clinic_admin',   label: 'Solo Doctor',     icon: <Stethoscope size={17} strokeWidth={1.8} /> },
  { role: 'clinic_manager', label: 'Clinic Admin',    icon: <Building2 size={17} strokeWidth={1.8} /> },
  { role: 'doctor',         label: 'Hospital Doctor', icon: <UserCircle size={17} strokeWidth={1.8} /> },
  { role: 'nurse',          label: 'Nurse',           icon: <ClipboardList size={17} strokeWidth={1.8} /> },
  { role: 'pharmacist',     label: 'Pharmacist',      icon: <Pill size={17} strokeWidth={1.8} /> },
  { role: 'receptionist',   label: 'Reception',       icon: <Users size={17} strokeWidth={1.8} /> },
];

const GOOGLE_SVG = (
  <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M16.51 8H8.98v3h4.3c-.18 1-.74 1.48-1.6 2.04v2.01h2.6a7.8 7.8 0 0 0 2.38-5.88c0-.57-.05-.66-.15-1.18z"/>
    <path fill="#34A853" d="M8.98 17c2.16 0 3.97-.72 5.3-1.94l-2.6-2a4.8 4.8 0 0 1-7.18-2.54H1.83v2.07A8 8 0 0 0 8.98 17z"/>
    <path fill="#FBBC05" d="M4.5 10.52a4.8 4.8 0 0 1 0-3.04V5.41H1.83a8 8 0 0 0 0 7.18z"/>
    <path fill="#EA4335" d="M8.98 4.18c1.17 0 2.23.4 3.06 1.2l2.3-2.3A8 8 0 0 0 1.83 5.4L4.5 7.49a4.77 4.77 0 0 1 4.48-3.31z"/>
  </svg>
);

// ─── Sub-components ───────────────────────────────────────────────────────────

function FormField({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</label>
      {children}
      {error && <p style={{ fontSize: 11, color: '#dc2626', margin: '3px 0 0', fontWeight: 600 }}>{error}</p>}
    </div>
  );
}

function Field({
  label, type = 'text', value, onChange, placeholder,
  required, autoComplete, error, rightEl,
}: {
  label?: string; type?: string; value: string; onChange: (v: string) => void;
  placeholder?: string; required?: boolean; autoComplete?: string; error?: string;
  rightEl?: React.ReactNode;
}) {
  return (
    <div>
      {label && (
        <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
          {label}
        </label>
      )}
      <div style={{ position: 'relative' }}>
        <input
          type={type} value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          required={required}
          autoComplete={autoComplete}
          style={{
            width: '100%',
            border: `1.5px solid ${error ? '#f87171' : '#e5e7eb'}`,
            borderRadius: 10,
            padding: rightEl ? '11px 42px 11px 14px' : '11px 14px',
            fontSize: 14, outline: 'none', fontFamily: 'inherit',
            boxSizing: 'border-box', color: '#111827', background: 'white',
            transition: 'border-color 0.15s',
          }}
          onFocus={e => (e.target.style.borderColor = '#0d9488')}
          onBlur={e => (e.target.style.borderColor = error ? '#f87171' : '#e5e7eb')}
        />
        {rightEl && (
          <div style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' }}>
            {rightEl}
          </div>
        )}
      </div>
      {error && <p style={{ fontSize: 12, color: '#dc2626', margin: '4px 0 0' }}>{error}</p>}
    </div>
  );
}

/** "I am a…": the five kinds of Vyasa account, one tap each. */
function JoinChooser({ onPick }: { onPick: (k: SignInAs) => void }) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {SIGN_IN_AS.map(({ key, Icon, title, desc }) => (
        <button key={key} type="button" onClick={() => onPick(key)}
          style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', border: '1.5px solid #e5e7eb', borderRadius: 12, padding: '10px 12px', background: 'white', cursor: 'pointer', fontFamily: 'inherit', minWidth: 0 }}>
          <span style={{ width: 34, height: 34, borderRadius: 10, background: '#f0fdfa', color: '#0d9488', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon size={17} strokeWidth={1.9} />
          </span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: '#111827' }}>{title}</span>
            <span style={{ display: 'block', fontSize: 11.5, color: '#6b7280', marginTop: 1, lineHeight: 1.35 }}>{desc}</span>
          </span>
          <ChevronRight size={15} style={{ color: '#9ca3af', flexShrink: 0 }} />
        </button>
      ))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function LoginPage() {
  const [params] = useSearchParams();
  const justRegistered = params.get('registered') === '1';

  // One sign-in for everyone: the account itself decides where a person lands. What the
  // page knows about them (sent from a patient page, a "register your pharmacy" link…) only
  // sets the words and which sign-up form "Create account" opens — else it asks once.
  const joinAs: SignInAs | null = (() => {
    const as = params.get('as');
    if (as === 'clinic' || as === 'org') return 'hospital';
    if (as === 'doctor') return 'solo';
    if (SIGN_IN_AS.some(x => x.key === as)) return as as SignInAs;
    return (params.get('next') ?? '').startsWith('/patient') ? 'patient' : null;
  })();
  const [mrnMode, setMrnMode] = useState(false);
  // A patient without a password (or who forgot it): a 6-digit code by email instead.
  const [codeMode, setCodeMode] = useState(false);
  const [chooseJoin, setChooseJoin] = useState(false);
  // A new person who used Google where the page can't tell who they are: ask once.
  const [googlePick, setGooglePick] = useState<{ token: string; email: string; name: string } | null>(null);
  // A patient whose age, sex or mobile is missing: asked once, before going on (e.g. to their consult).
  const [pd, setPd] = useState<{ id: string; age: string; sex: string; phone: string; err: string; busy: boolean } | null>(null);

  // Login form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowStart, setSlowStart] = useState(false);
  const [error, setError] = useState('');
  const [showDemo, setShowDemo] = useState(false);

  // Google OAuth
  const [googleLoading, setGoogleLoading] = useState(false);
  const [geoPos, setGeoPos] = useState<{ lat: number; lng: number } | null>(null);

  // Google new-user registration modal
  const [googleNewUser, setGoogleNewUser] = useState<{ email: string; name: string } | null>(null);
  const [gRegForm, setGRegForm] = useState({
    name: '', specialty: '', degrees: '', phone: '',
    medicalCouncil: '', otherCouncil: '', licenseNumber: '',
    registrationState: '', city: '', practiceState: '', hospital: '',
  });
  const [gRegErrors, setGRegErrors] = useState<Record<string, string>>({});
  const [gCertificate, setGCertificate] = useState<CertificateFile | null>(null);
  const certRequired = useAppSettings().doctorCertificateRequired;

  const { login, loginWithGoogle, completeGoogleRegister, loginAsDemo, portalSignIn } = useAuthStore();
  const { loadDemo } = useAppStore();
  const navigate = useNavigate();

  // Analytics + geolocation on mount
  useEffect(() => { trackEvent('login_page_view'); }, []);
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => setGeoPos({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { timeout: 8000, maximumAge: 300000 },
    );
  }, []);

  const googleLogin = useGoogleLogin({
    flow: 'implicit',
    onSuccess: t => handleGoogleToken(t.access_token),
    onError: () => setError('Google sign-in failed. Try again.'),
    onNonOAuthError: err =>
      setError(
        err.type === 'popup_closed'
          ? 'Sign-in window was closed.'
          : 'Google sign-in popup was blocked — please allow popups for this site.',
      ),
  });

  function afterLogin() {
    const { approvalStatus, user: u } = useAuthStore.getState();
    const role = u?.role;
    if (role === 'patient') { void askPatientDetails(); return; }
    // Patients, pharmacies and labs have their own home (a pending pharmacy or
    // lab can finish setting up there while it waits for approval).
    if (isPortalRole(role)) { navigate(safeNext(params.get('next'), role) ?? portalHome(role)); return; }
    if (approvalStatus === 'pending' || approvalStatus === 'rejected') { navigate('/pending-approval'); return; }
    // A link opened before signing in (a referral, an alert): go back there.
    const next = params.get('next');
    if (next && /^\/(app\/[^/]|call\/[A-Za-z0-9_-]{6,40}$)/.test(next) && !next.includes('//') && !next.includes('\\')) { navigate(next); return; }
    const dest = role === 'receptionist' ? '/app/reception'
      : role === 'pharmacist'  ? '/app/pharmacy'
      : role === 'billing'     ? '/app/billing'
      : role === 'labtech'     ? '/app/labtech'
      : role === 'nurse'       ? '/app/dashboard'
      : role === 'superadmin'  ? '/crm'
      : '/app/dashboard';
    navigate(dest);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setError(''); setSlowStart(false); setLoading(true);
    trackEvent('login_attempt', { method: 'email' });
    const wakeTimer = setTimeout(() => setSlowStart(true), 6000);
    try {
      await login(email.trim(), password, geoPos ?? undefined);
      afterLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'backend');
    } finally {
      clearTimeout(wakeTimer); setSlowStart(false); setLoading(false);
    }
  }

  async function handleGoogleToken(accessToken: string) {
    setGoogleLoading(true); setError('');
    try {
      let result;
      try {
        result = await loginWithGoogle(accessToken, geoPos ?? undefined);
      } catch (firstErr) {
        // Render cold-start: retry once after a delay
        if (isNetworkFailure(firstErr)) {
          await new Promise(r => setTimeout(r, 5000));
          result = await loginWithGoogle(accessToken, geoPos ?? undefined);
        } else { throw firstErr; }
      }
      if (result.isNewUser && joinAs === 'patient') {
        await googlePatient(accessToken);
      } else if (result.isNewUser && joinAs === 'solo') {
        googleDoctor(result.googleEmail, result.googleName);
      } else if (result.isNewUser) {
        setGooglePick({ token: accessToken, email: result.googleEmail, name: result.googleName });
      } else {
        afterLogin();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'backend');
    } finally {
      setGoogleLoading(false);
    }
  }

  // A new patient: the account is made from their Google name and email — no form, no code.
  async function googlePatient(accessToken: string) {
    const r = await api.post<Parameters<typeof portalSignIn>[0]>('/portal/google-signup', { accessToken, refCode: pendingRef(), refSource: pendingRefSource() });
    clearRef();
    portalSignIn(r);
    afterLogin();
  }
  // A new doctor: the full doctor registration, with the name and email from Google filled in (editable).
  function googleDoctor(email: string, name: string) {
    navigate('/register', { state: { googleName: name, googleEmail: email } });
  }

  function goPatientHome() { navigate(safeNext(params.get('next'), 'patient') ?? portalHome('patient')); }
  // The doctor needs the patient's age, sex and mobile: ask for whatever is missing, once.
  async function askPatientDetails() {
    try {
      const m = await portalApi.me();
      const me = (m.profiles ?? []).find(p => p.relation === 'self');
      const phone = (me?.phone || m.account.phone || '').replace(/\D/g, '').slice(-10);
      if (me && (me.age == null || !me.sex || phone.length !== 10)) {
        setPd({ id: me.id, age: me.age != null ? String(me.age) : '', sex: me.sex ?? '', phone, err: '', busy: false });
        return;
      }
    } catch { /* let them in; their profile page can be completed later */ }
    goPatientHome();
  }
  async function savePatientDetails() {
    if (!pd) return;
    const age = Number(pd.age);
    if (!pd.age || !Number.isInteger(age) || age < 0 || age > 120) { setPd({ ...pd, err: 'Enter your age in years' }); return; }
    if (!pd.sex) { setPd({ ...pd, err: 'Choose male, female or other' }); return; }
    if (pd.phone.length !== 10) { setPd({ ...pd, err: 'Enter your 10-digit mobile number' }); return; }
    setPd({ ...pd, busy: true, err: '' });
    try {
      await portalApi.updateProfile(pd.id, { age, sex: pd.sex as 'M' | 'F' | 'Other', phone: pd.phone });
      setPd(null);
      goPatientHome();
    } catch (err) { setPd(x => x && { ...x, busy: false, err: err instanceof Error ? err.message : 'Could not save — try again' }); }
  }
  // New Google user said who they are.
  async function pickGoogleRole(key: SignInAs) {
    const g = googlePick; if (!g) return;
    setGooglePick(null); setError('');
    if (key === 'patient') {
      setGoogleLoading(true);
      try { await googlePatient(g.token); } catch (err) { setError(err instanceof Error ? err.message : 'backend'); } finally { setGoogleLoading(false); }
    } else if (key === 'solo') googleDoctor(g.email, g.name);
    // Hospital, pharmacy, lab: their form, with the name and email from Google already filled in.
    else navigate(SIGN_IN_AS.find(x => x.key === key)!.register, { state: { googleName: g.name, googleEmail: g.email } });
  }

  function validateGReg() {
    const e: Record<string, string> = {};
    if (!gRegForm.name.trim())                                         e.name = 'Required';
    else if (looksLikeOrgName(gRegForm.name))                          e.name = ORG_NAME_HINT;
    if (!gRegForm.specialty.trim())                                    e.specialty = 'Required';
    if (!gRegForm.degrees.trim())                                      e.degrees = 'Required';
    if (!gRegForm.phone || gRegForm.phone.replace(/\D/g,'').length < 10) e.phone = 'Enter a valid 10-digit number';
    if (!gRegForm.medicalCouncil)                                      e.medicalCouncil = 'Required';
    if (gRegForm.medicalCouncil === 'other' && !gRegForm.otherCouncil.trim()) e.otherCouncil = 'Please specify';
    if (!gRegForm.registrationState)                                   e.registrationState = 'Required';
    if (!gRegForm.licenseNumber.trim())                                e.licenseNumber = 'Required';
    if (certRequired && !gCertificate)                                                 e.certificate = 'Please upload your medical registration certificate';
    return e;
  }

  function gSet(k: string, v: string) {
    setGRegForm(f => ({ ...f, [k]: v }));
    setGRegErrors(e => ({ ...e, [k]: '' }));
  }

  async function handleGReg(e: React.FormEvent) {
    e.preventDefault();
    if (!googleNewUser) return;
    const errs = validateGReg();
    if (Object.keys(errs).length) { setGRegErrors(errs); return; }
    setLoading(true);
    try {
      await completeGoogleRegister({
        name: gRegForm.name, email: googleNewUser.email,
        specialty: gRegForm.specialty.trim(), degrees: gRegForm.degrees,
        phone: gRegForm.phone,
        medicalCouncil: gRegForm.medicalCouncil === 'other' ? gRegForm.otherCouncil : gRegForm.medicalCouncil,
        licenseNumber: gRegForm.licenseNumber,
        regState: gRegForm.registrationState,
        city: gRegForm.city, state: gRegForm.practiceState,
        clinicName: gRegForm.hospital,
        regCertificate: gCertificate ? { name: gCertificate.name, data: gCertificate.data } : undefined,
      });
      afterLogin();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      if (msg.toLowerCase().includes('certificate')) setGRegErrors(e => ({ ...e, certificate: msg }));
      else setError(msg);
    } finally {
      setLoading(false);
    }
  }

  function handleDemo(role: Role) {
    loginAsDemo(role);
    const u = useAuthStore.getState().user;
    loadDemo(u?.name, u?.id);
    navigate('/app/dashboard');
  }

  // Register destination depends on who is signing in
  const nextParam = params.get('next');
  // Sent here from a patient page (e.g. "Phone consult" on a doctor's page): a patient-only
  // sign-in — no role chooser, no demo — and they come straight back to what they were doing.
  const patientFlow = joinAs === 'patient' && !!nextParam && (nextParam.startsWith('/patient/') || nextParam.startsWith('/dr/'));
  const bookingNext = patientFlow && nextParam!.startsWith('/dr/');
  const askMode = patientFlow && nextParam!.startsWith('/patient/ask') ? (new URLSearchParams(nextParam!.split('?')[1] ?? '').get('mode') ?? '') : '';
  const joinPath = (r: string) => (nextParam && r.startsWith('/signup/') ? `${r}?next=${encodeURIComponent(nextParam)}` : r);
  const known = joinAs ? SIGN_IN_AS.find(x => x.key === joinAs)! : null;

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', display: 'flex', background: '#eef4f7', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .lp-fade { animation: fadeIn 0.35s ease both; }
        .lp-card { background: white; border-radius: 20px; box-shadow: 0 4px 24px rgba(15,32,64,0.10); }
      `}</style>

      {/* ── LEFT PANEL ── */}
      <div
        className="hidden lg:flex"
        style={{ width: '44%', minHeight: '100vh', background: 'linear-gradient(170deg, #f0f9f8 0%, #e6f4f1 50%, #ddf0ec 100%)', flexDirection: 'column', padding: '48px 52px', position: 'relative', overflow: 'hidden' }}
      >
        <div style={{ position: 'absolute', top: -100, right: -100, width: 380, height: 380, borderRadius: '50%', background: 'rgba(13,148,136,0.08)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: -60, left: -80, width: 280, height: 280, borderRadius: '50%', background: 'rgba(13,148,136,0.06)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 1 }}>
          {/* Logo */}
          <a href="https://www.vyasaa.com" title="Go to vyasaa.com" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 40, textDecoration: 'none' }}>
            <img src="/logo.svg" alt="Vyasa" style={{ width: 36, height: 36, borderRadius: 10 }} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#0f2040', lineHeight: 1.1 }}>Vyasa</div>
              <div style={{ fontSize: 11, color: '#0d9488', fontWeight: 600 }}>Integrated Healthcare OS</div>
            </div>
          </a>

          {/* Headline */}
          <div style={{ marginBottom: 36 }}>
            <h1 style={{ fontSize: 38, fontWeight: 900, color: '#0f2040', lineHeight: 1.15, letterSpacing: '-1px', margin: '0 0 14px' }}>
              Healthcare,<br />
              <span style={{ color: '#0d9488' }}>connected.</span>
            </h1>
            <p style={{ fontSize: 15, color: '#64748b', lineHeight: 1.6, maxWidth: 340, margin: 0 }}>
              Patients, doctors, clinics, pharmacies and labs — on one platform, with one shared record of care.
            </p>
          </div>

          {/* Feature list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {[
              { icon: <FileText size={16} strokeWidth={2} />, label: 'Digital Prescriptions', desc: 'Create, print & share in seconds' },
              { icon: <Building2 size={16} strokeWidth={2} />, label: 'Hospitals & clinics (HMIS)', desc: 'OPD, admissions, beds, nursing, pharmacy, lab & billing' },
              { icon: <BarChart2 size={16} strokeWidth={2} />, label: 'Smart Insights', desc: 'Track performance & improve patient outcomes' },
              { icon: <Shield size={16} strokeWidth={2} />, label: 'Secure & Compliant', desc: 'Your data is safe, private & protected' },
            ].map(f => (
              <div key={f.label} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 38, height: 38, borderRadius: 11, background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0d9488', boxShadow: '0 2px 8px rgba(13,148,136,0.12)', flexShrink: 0 }}>
                  {f.icon}
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0f2040' }}>{f.label}</div>
                  <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 1 }}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL ── */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 24px', overflowY: 'auto' }}>
        <div className="lp-fade" style={{ width: '100%', maxWidth: 460 }}>

          {/* Back to the website */}
          <a href="https://www.vyasaa.com" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 14, fontSize: 13, fontWeight: 600, color: '#64748b', textDecoration: 'none' }}>
            <span aria-hidden>←</span> Back to vyasaa.com
          </a>

          {/* Mobile logo */}
          <a href="https://www.vyasaa.com" className="lg:hidden" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24, justifyContent: 'center', textDecoration: 'none' }}>
            <img src="/logo.svg" alt="Vyasa" style={{ width: 32, height: 32, borderRadius: 9 }} />
            <span style={{ fontSize: 18, fontWeight: 800, color: '#0f2040' }}>Vyasa</span>
          </a>

          {/* Post-registration banner */}
          {justRegistered && (
            <div style={{ background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: 12, padding: '12px 16px', marginBottom: 16, display: 'flex', gap: 10 }}>
              <CheckCircle2 size={16} style={{ color: '#059669', flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#065f46' }}>Registration submitted!</div>
                <div style={{ fontSize: 12, color: '#047857', marginTop: 2 }}>Your account is under review. You'll receive an email once approved.</div>
              </div>
            </div>
          )}

          {/* ── MAIN CARD ── */}
          <div className="lp-card" style={{ padding: '32px 32px 28px' }}>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: '#111827', margin: '0 0 4px' }}>{patientFlow ? 'Sign in to continue' : 'Welcome to Vyasa'}</h2>
            <p style={{ fontSize: 13, color: '#4b5563', margin: '0 0 22px', lineHeight: 1.5 }}>
              {patientFlow
                ? `${bookingNext ? 'Your booking' : askMode === 'phone' ? 'Your phone consult request' : askMode === 'video' ? 'Your video consult request' : askMode ? 'Your consult request' : 'Your patient account'} is next. Sign in, or create a free patient account below — you'll come straight back.`
                : 'Sign in with your mobile number or email. New here? Create an account below.'}
            </p>

            {/* New with Google, and the page can't tell who they are: ask once */}
            {googlePick && (
              <div style={{ border: '1.5px solid #99f6e4', background: '#f0fdfa', borderRadius: 14, padding: 14, marginBottom: 16 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: '#111827', margin: '0 0 2px' }}>Welcome{googlePick.name ? `, ${googlePick.name.split(' ')[0]}` : ''}! Who are you?</p>
                <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 10px' }}>We'll set up the right account for you.</p>
                <JoinChooser onPick={k => { void pickGoogleRole(k); }} />
                <button type="button" onClick={() => setGooglePick(null)} style={{ marginTop: 10, background: 'none', border: 'none', padding: 0, fontSize: 12, color: '#6b7280', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>Cancel</button>
              </div>
            )}

            {/* Errors */}
            {error === 'backend' && (
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '11px 14px', marginBottom: 14, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <WifiOff style={{ width: 14, height: 14, color: '#d97706', flexShrink: 0, marginTop: 1 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e' }}>Server is waking up…</div>
                  <div style={{ fontSize: 12, color: '#78350f', marginTop: 2 }}>Render free tier takes 30–60 s on first request. Please wait.</div>
                </div>
              </div>
            )}
            {error && error !== 'backend' && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '11px 14px', marginBottom: 14 }}>
                <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{error}</p>
                {error.includes('rejected') && (
                  <Link to="/register" style={{ display: 'inline-block', marginTop: 6, fontSize: 12, color: '#dc2626', fontWeight: 700 }}>
                    ↻ Reapply with correct information
                  </Link>
                )}
              </div>
            )}

            {/* Mobile or email with password — or, for patients, the MRN on their hospital card */}
            {(joinAs === null || joinAs === 'patient') && (
              <div role="tablist" aria-label="Sign in with" style={{ display: 'flex', gap: 4, background: '#f1f5f9', borderRadius: 10, padding: 3, marginBottom: 14 }}>
                {([['email', 'Mobile or email'], ['mrn', 'Hospital card (MRN)']] as const).map(([k, l]) => (
                  <button key={k} type="button" role="tab" aria-selected={(k === 'mrn') === mrnMode} onClick={() => { setMrnMode(k === 'mrn'); setCodeMode(false); setError(''); }}
                    style={{ flex: 1, border: 'none', borderRadius: 8, padding: '8px 6px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit',
                      background: (k === 'mrn') === mrnMode ? 'white' : 'transparent', color: (k === 'mrn') === mrnMode ? '#0f172a' : '#64748b', boxShadow: (k === 'mrn') === mrnMode ? '0 1px 3px rgba(0,0,0,0.08)' : 'none' }}>{l}</button>
                ))}
              </div>
            )}
            {mrnMode ? <MrnLogin onDone={afterLogin} /> : codeMode ? <EmailCodeLogin initialEmail={email} onDone={afterLogin} onBack={() => setCodeMode(false)} /> : (
            <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field
                label="Mobile number or email"
                value={email} onChange={setEmail}
                placeholder="98300 12345 or you@gmail.com"
                required autoComplete="username"
              />
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Password</label>
                  <Link to={`/forgot-password${email.includes('@') ? `?email=${encodeURIComponent(email.trim())}` : ''}`} style={{ fontSize: 12, color: '#0d9488', fontWeight: 600, textDecoration: 'none' }}>Forgot password?</Link>
                </div>
                <Field
                  type={showPw ? 'text' : 'password'}
                  value={password} onChange={setPassword}
                  placeholder="Enter your password"
                  required autoComplete="current-password"
                  rightEl={
                    <button type="button" aria-label={showPw ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPw(v => !v)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: '#9ca3af', display: 'flex' }}>
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  }
                />
              </div>

              {slowStart && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 9, padding: '9px 12px' }}>
                  <Loader2 style={{ width: 13, height: 13, color: '#3b82f6', animation: 'spin 1s linear infinite', flexShrink: 0 }} />
                  <p style={{ fontSize: 12, color: '#1d4ed8', margin: 0 }}>Server is waking up — please wait up to 60 s on first login.</p>
                </div>
              )}

              <button
                type="submit" disabled={loading}
                style={{ width: '100%', background: loading ? '#5eead4' : '#0d9488', color: 'white', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'background 0.2s', boxShadow: loading ? 'none' : '0 4px 14px rgba(13,148,136,0.3)' }}
              >
                {loading && <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} />}
                {loading ? 'Signing in…' : 'Sign in →'}
              </button>
              {(joinAs === null || joinAs === 'patient') && (
                <button type="button" onClick={() => { setCodeMode(true); setError(''); }}
                  style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, color: '#0d9488', alignSelf: 'center' }}>
                  {joinAs === 'patient' ? 'No password? Email me a sign-in code' : 'Patient without a password? Email me a sign-in code'}
                </button>
              )}
            </form>
            )}

            {!mrnMode && <>
            {/* Divider */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0' }}>
              <div style={{ flex: 1, height: 1, background: '#f3f4f6' }} />
              <span style={{ fontSize: 12, color: '#9ca3af' }}>or</span>
              <div style={{ flex: 1, height: 1, background: '#f3f4f6' }} />
            </div>

            {/* Google sign-in */}
            <button
              type="button"
              aria-label="Continue with Google"
              onClick={() => { setError(''); googleLogin(); }}
              disabled={googleLoading}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, border: '1.5px solid #e5e7eb', borderRadius: 12, padding: '12px', background: 'white', cursor: googleLoading ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, color: '#374151', transition: 'border-color 0.15s', opacity: googleLoading ? 0.7 : 1 }}
              onMouseOver={e => { if (!googleLoading) (e.currentTarget as HTMLButtonElement).style.borderColor = '#d1d5db'; }}
              onMouseOut={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#e5e7eb'; }}
            >
              {googleLoading
                ? <Loader2 style={{ width: 18, height: 18, animation: 'spin 1s linear infinite', color: '#9ca3af' }} />
                : GOOGLE_SVG}
              {googleLoading ? 'Connecting…' : 'Continue with Google'}
            </button>
            </>}
          </div>

          {/* ── NEW TO VYASA ── straight to the right form when the page knows who they are, else ask once */}
          <div className="lp-card" style={{ marginTop: 12, padding: '18px 22px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 150px', minWidth: 0 }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#f0fdfa', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0d9488', flexShrink: 0 }}>
                  <UserCircle size={20} strokeWidth={1.8} />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{patientFlow ? 'First time here?' : 'New to Vyasa?'}</div>
                  <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 1 }}>{patientFlow ? 'Create a free patient account — takes a minute.' : 'Patients, doctors, hospitals, pharmacies and labs.'}</div>
                </div>
              </div>
              {known ? (
                <Link to={joinPath(known.register)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#0d9488', color: 'white', borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0, boxShadow: '0 2px 8px rgba(13,148,136,0.3)' }}>
                  {known.registerLabel} <ChevronRight size={14} />
                </Link>
              ) : (
                <button type="button" onClick={() => setChooseJoin(v => !v)} aria-expanded={chooseJoin}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#0d9488', color: 'white', border: 'none', borderRadius: 10, padding: '9px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0, boxShadow: '0 2px 8px rgba(13,148,136,0.3)' }}>
                  Create account <ChevronRight size={14} style={{ transform: chooseJoin ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }} />
                </button>
              )}
            </div>
            {!known && chooseJoin && (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #f3f4f6' }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: '#111827', margin: '0 0 10px' }}>I am a…</p>
                <JoinChooser onPick={k => navigate(joinPath(SIGN_IN_AS.find(x => x.key === k)!.register))} />
              </div>
            )}
          </div>
          {!patientFlow && (
            <div style={{ marginTop: 8, padding: '0 6px', fontSize: 12, color: '#6b7280', lineHeight: 1.6 }}>
              Hospital or clinic staff? Sign in with the mobile or email your hospital added you with, or ask them for an invite link.
            </div>
          )}

          {/* ── TRY DEMO ── (not for a patient on their way to a consult) */}
          {!patientFlow && (
          <div className="lp-card" style={{ marginTop: 10, padding: '16px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', flexShrink: 0 }}>
                  <Rocket size={18} strokeWidth={1.8} />
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>Explore without an account</div>
                  <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 1 }}>Try a live demo — no sign-in needed</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDemo(v => !v)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'white', color: '#374151', border: '1.5px solid #e5e7eb', borderRadius: 10, padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', transition: 'all 0.15s', flexShrink: 0 }}
                onMouseOver={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#0d9488'; (e.currentTarget as HTMLButtonElement).style.color = '#0d9488'; }}
                onMouseOut={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#e5e7eb'; (e.currentTarget as HTMLButtonElement).style.color = '#374151'; }}
              >
                Try Demo <ChevronRight size={14} />
              </button>
            </div>

            {showDemo && (
              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #f3f4f6' }}>
                <p style={{ fontSize: 12, color: '#9ca3af', margin: '0 0 10px' }}>Pick a role — full app, sample data:</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {DEMO_ROLES.map(({ role, label, icon }) => (
                    <button
                      key={role} onClick={() => handleDemo(role)}
                      style={{ padding: '10px 6px', borderRadius: 11, border: '1.5px solid #e5e7eb', background: 'white', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600, color: '#374151', transition: 'all 0.15s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}
                      onMouseOver={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#0d9488'; (e.currentTarget as HTMLButtonElement).style.background = '#f0fdfa'; (e.currentTarget as HTMLButtonElement).style.color = '#0d9488'; }}
                      onMouseOut={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#e5e7eb'; (e.currentTarget as HTMLButtonElement).style.background = 'white'; (e.currentTarget as HTMLButtonElement).style.color = '#374151'; }}
                    >
                      <span style={{ color: '#0d9488' }}>{icon}</span>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          )}

          <p style={{ textAlign: 'center', fontSize: 11, color: '#d1d5db', marginTop: 18 }}>
            Vyasa Integrated Healthcare Pvt. Ltd.
          </p>
        </div>
      </div>

      {/* ── A patient's missing details: age, sex, mobile ── */}
      {pd && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(15,32,64,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div role="dialog" aria-label="A few details for the doctor" style={{ background: 'white', borderRadius: 20, boxShadow: '0 24px 80px rgba(15,32,64,0.3)', width: '100%', maxWidth: 420, padding: '24px 22px', fontFamily: "'Inter', sans-serif" }}>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: '#111827', margin: '0 0 4px' }}>A few details for the doctor</h3>
            <p style={{ fontSize: 13, color: '#4b5563', margin: '0 0 18px', lineHeight: 1.5 }}>
              {bookingNext ? 'Then you can confirm your booking.' : patientFlow ? 'Then your consult request goes to the doctor.' : 'Asked once — you can change them later in your profile.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="Age (years)" value={pd.age} onChange={v => setPd({ ...pd, age: v.replace(/\D/g, '').slice(0, 3), err: '' })} placeholder="e.g. 62" />
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6 }}>Gender</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }} role="radiogroup" aria-label="Gender">
                  {([['M', 'Male'], ['F', 'Female'], ['Other', 'Other']] as const).map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={pd.sex === k} onClick={() => setPd({ ...pd, sex: k, err: '' })}
                      style={{ border: `2px solid ${pd.sex === k ? '#0d9488' : '#e5e7eb'}`, background: pd.sex === k ? '#f0fdfa' : 'white', borderRadius: 10, padding: '10px 6px', fontSize: 14, fontWeight: 600, color: '#111827', cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>
                  ))}
                </div>
              </div>
              <Field label="Mobile number" value={pd.phone} onChange={v => setPd({ ...pd, phone: v.replace(/\D/g, '').slice(-10), err: '' })} placeholder="10-digit mobile" autoComplete="tel" />
              {pd.err && <p style={{ fontSize: 13, color: '#dc2626', margin: 0, fontWeight: 600 }}>{pd.err}</p>}
              <button type="button" onClick={() => { void savePatientDetails(); }} disabled={pd.busy}
                style={{ width: '100%', background: pd.busy ? '#5eead4' : '#0d9488', color: 'white', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 700, cursor: pd.busy ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}>
                {pd.busy ? 'Saving…' : 'Continue →'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Google New-User Modal ── */}
      {googleNewUser && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(15,32,64,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'white', borderRadius: 20, boxShadow: '0 24px 80px rgba(15,32,64,0.3)', width: '100%', maxWidth: 540, maxHeight: '92vh', overflowY: 'auto', fontFamily: "'Inter', sans-serif" }}>
            {/* Modal header */}
            <div style={{ background: 'linear-gradient(135deg, #0f2040, #163560)', padding: '18px 22px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', borderRadius: '20px 20px 0 0', position: 'sticky', top: 0, zIndex: 1 }}>
              <div>
                <h3 style={{ color: 'white', fontWeight: 800, fontSize: 17, margin: '0 0 3px' }}>Complete your profile</h3>
                <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: 13, margin: 0 }}>
                  Signing in as <span style={{ color: '#2dd4bf', fontWeight: 600 }}>{googleNewUser.email}</span>
                </p>
              </div>
              <button
                onClick={() => setGoogleNewUser(null)}
                aria-label="Close"
                style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 8, padding: 6, cursor: 'pointer', color: 'rgba(255,255,255,0.7)', display: 'flex' }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleGReg} style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Personal */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px' }}>Personal Details</div>
                <FormField label="Full Name (as per MCI) *" error={gRegErrors.name}>
                  <input type="text" value={gRegForm.name} onChange={e => gSet('name', e.target.value)}
                    style={{ width: '100%', border: `1.5px solid ${gRegErrors.name ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                    placeholder="Dr. Arjun Mehta" />
                </FormField>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <FormField label="Mobile *" error={gRegErrors.phone}>
                    <input type="tel" value={gRegForm.phone} onChange={e => gSet('phone', e.target.value)}
                      style={{ width: '100%', border: `1.5px solid ${gRegErrors.phone ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                      placeholder="9876543210" />
                  </FormField>
                  <FormField label="City">
                    <input type="text" value={gRegForm.city} onChange={e => gSet('city', e.target.value)}
                      style={{ width: '100%', border: '1.5px solid #e2e8f0', borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                      placeholder="Mumbai" />
                  </FormField>
                </div>
              </div>

              {/* Professional */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '1px' }}>Professional Details</div>
                <FormField label="Specialty *" error={gRegErrors.specialty}>
                  <SpecialtyCombobox value={gRegForm.specialty} onChange={v => gSet('specialty', v)} error={gRegErrors.specialty}
                    inputStyle={{ width: '100%', border: `1.5px solid ${gRegErrors.specialty ? '#f87171' : '#e2e8f0'}`, borderRadius: 10, padding: '11px 14px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box', color: '#1e293b' }} />
                </FormField>
                <FormField label="Degrees / Qualifications *" error={gRegErrors.degrees}>
                  <input type="text" value={gRegForm.degrees} onChange={e => gSet('degrees', e.target.value)}
                    style={{ width: '100%', border: `1.5px solid ${gRegErrors.degrees ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                    placeholder="e.g. MBBS, MD" />
                </FormField>
                <FormField label="Medical Council *" error={gRegErrors.medicalCouncil}>
                  <select value={gRegForm.medicalCouncil} onChange={e => gSet('medicalCouncil', e.target.value)}
                    style={{ width: '100%', border: `1.5px solid ${gRegErrors.medicalCouncil ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box', background: 'white' }}>
                    <option value="">Select council…</option>
                    {INDIAN_MEDICAL_COUNCILS.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </FormField>
                {gRegForm.medicalCouncil === 'other' && (
                  <FormField label="Specify Council *" error={gRegErrors.otherCouncil}>
                    <input type="text" value={gRegForm.otherCouncil} onChange={e => gSet('otherCouncil', e.target.value)}
                      style={{ width: '100%', border: `1.5px solid ${gRegErrors.otherCouncil ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                      placeholder="Council name" />
                  </FormField>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <FormField label="Registration Number *" error={gRegErrors.licenseNumber}>
                    <input type="text" value={gRegForm.licenseNumber} onChange={e => gSet('licenseNumber', e.target.value)}
                      style={{ width: '100%', border: `1.5px solid ${gRegErrors.licenseNumber ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                      placeholder="MH-12345" />
                  </FormField>
                  <FormField label="State of Registration *" error={gRegErrors.registrationState}>
                    <select value={gRegForm.registrationState} onChange={e => gSet('registrationState', e.target.value)}
                      style={{ width: '100%', border: `1.5px solid ${gRegErrors.registrationState ? '#f87171' : '#e2e8f0'}`, borderRadius: 9, padding: '10px 13px', fontSize: 14, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box', background: 'white' }}>
                      <option value="">State…</option>
                      {STATES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </FormField>
                </div>
                <FormField label={certRequired ? 'Medical Registration Certificate *' : 'Medical Registration Certificate'}>
                  <CertificateUpload value={gCertificate} onChange={f => { setGCertificate(f); setGRegErrors(e => ({ ...e, certificate: '' })); }} error={gRegErrors.certificate} />
                </FormField>
              </div>

              {error && <p style={{ fontSize: 13, color: '#dc2626', fontWeight: 600, margin: 0 }}>{error}</p>}

              <button type="submit" disabled={loading}
                style={{ background: loading ? '#94a3b8' : 'linear-gradient(135deg, #0d9488, #0891b2)', color: 'white', border: 'none', borderRadius: 12, padding: '13px', fontSize: 15, fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {loading ? <Loader2 style={{ width: 16, height: 16, animation: 'spin 1s linear infinite' }} /> : <ShieldCheck size={16} />}
                {loading ? 'Submitting…' : 'Submit for Approval'}
              </button>

              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 9, padding: '10px 13px', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <Clock style={{ width: 13, height: 13, color: '#d97706', flexShrink: 0, marginTop: 1 }} />
                <p style={{ fontSize: 12, color: '#78350f', margin: 0, lineHeight: 1.5 }}>
                  We verify your license number. Full access is granted after approval — usually within a few hours.
                </p>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
