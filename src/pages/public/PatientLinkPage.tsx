import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2, UserPlus, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { setActiveProfileId } from '@/lib/activeProfile';
import { portalApi, RELATION_LABEL, type PatientProfile, type Relation } from '@/lib/portal';

interface LinkReply {
  accessToken: string; refreshToken: string; passwordSet: boolean; phone: string | null; signInWith: string | null;
  /** Whose record this is in the account — a family member's when the mobile is shared (older servers leave it out). */
  profile?: { id?: string; name: string; relation: string; isNew: boolean } | null;
  user: { id: number; name: string; email: string; role: string; clinicId: string; approvalStatus?: string };
}
interface Peek { status: 'ok' | 'used' | 'expired' | 'invalid'; name?: string; age?: number | null; sex?: string | null; clinicName?: string }

const FAMILY: Relation[] = ['spouse', 'child', 'parent', 'sibling', 'other'];
const first = (n: string | undefined | null) => String(n ?? '').trim().split(/\s+/)[0] ?? '';
const sameFirst = (a: string, b: string) => {
  const x = first(a).toLowerCase().replace(/[^a-z]/g, ''), y = first(b).toLowerCase().replace(/[^a-z]/g, '');
  return !!x && x === y;
};

/**
 * Where the clinic's WhatsApp link lands (/p/:token).
 * - Signed out: the patient is signed in and their records open; then a password for next time
 *   (the link works only once, so we say so plainly).
 * - Already signed in as a patient (say, a parent opening a child's prescription): ask whose it is
 *   and add it to THEIR family — never sign them out into a separate account without asking.
 */
export default function PatientLinkPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const me = useAuthStore(s => s.user);
  const signedInPatient = me?.role === 'patient';
  const [state, setState] = useState<'loading' | 'choose' | 'ready' | 'error'>('loading');
  const [err, setErr] = useState('');
  const [used, setUsed] = useState(false);
  const [info, setInfo] = useState<LinkReply | null>(null);
  const [peek, setPeek] = useState<Peek | null>(null);
  const [family, setFamily] = useState<PatientProfile[]>([]);
  const [pick, setPick] = useState<string>('new');
  const [relation, setRelation] = useState<Relation>('other');
  const [phone, setPhone] = useState('');
  const [editPhone, setEditPhone] = useState(false);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const started = useRef(false);

  function fail(message: string, wasUsed = false) { setErr(message); setUsed(wasUsed); setState('error'); }

  /** Use the link: sign in as the account this record belongs to. */
  function redeem() {
    api.post<LinkReply>(`/portal/link/${encodeURIComponent(token)}`, {})
      .then(r => {
        portalSignIn(r);
        if (r.profile?.id) setActiveProfileId(r.profile.id);
        setInfo(r); setPhone(r.phone ?? ''); setEditPhone(!r.phone || r.phone.length !== 10);
        // A family member's record (shared mobile): say whose it is before opening.
        const fam = !!r.profile && r.profile.relation !== 'self';
        if (r.passwordSet && !fam) navigate('/patient', { replace: true }); else setState('ready');
      })
      .catch(e => { const m = e instanceof Error ? e.message : 'This link did not work'; if (/already used/i.test(m)) fail('This link was already used.', true); else fail(m); });
  }

  useEffect(() => {
    if (started.current) return; // the link works once — never call it twice
    started.current = true;
    if (!signedInPatient) { redeem(); return; }
    // Someone is signed in: look first (this doesn't use the link up), then ask.
    Promise.all([api.get<Peek>(`/portal/link/${encodeURIComponent(token)}/peek`), portalApi.me().catch(() => null)])
      .then(([p, m]) => {
        if (p.status === 'used') return fail('This link was already used.', true);
        if (p.status === 'expired') return fail('This link has expired. Ask the clinic to send a new one.');
        if (p.status !== 'ok') return fail('This link is not valid. Ask the clinic to send it again.');
        const ps = m?.profiles ?? [];
        setPeek(p); setFamily(ps);
        // Already someone in the family with this name? Pre-pick them.
        const match = ps.find(x => sameFirst(x.name, p.name ?? ''));
        setPick(match ? match.id : 'new');
        setState('choose');
      })
      .catch(e => fail(e instanceof Error ? e.message : 'This link did not work'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function addToFamily() {
    setBusy(true); setErr('');
    try {
      const r = await api.post<{ profile: { id: string; name: string } }>(`/portal/link/${encodeURIComponent(token)}/add-to-family`,
        pick === 'new' ? { relation } : { profileId: pick });
      setActiveProfileId(r.profile.id);
      navigate('/patient/records', { replace: true });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not add — please try again'); setBusy(false); }
  }

  function openSeparately() {
    if (!window.confirm(`Open ${first(peek?.name)}'s own Vyasa account? You'll be signed out of ${first(me?.name) || 'your account'} on this phone.`)) return;
    setState('loading');
    redeem();
  }

  async function savePassword() {
    setBusy(true); setPwErr('');
    try {
      await api.post('/portal/password', { password: pw, phone });
      navigate('/patient', { replace: true });
    } catch (e) { setPwErr(e instanceof Error ? e.message : 'Could not save'); setBusy(false); }
  }

  const fam = info?.profile && info.profile.relation !== 'self' ? info.profile : null;
  const firstName = first(info?.user.name);
  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-50 to-white flex flex-col items-center px-5 py-8">
      <div className="flex items-center gap-2 mb-8"><img src="/logo.svg" alt="" className="w-9 h-9 rounded-lg" /><span className="text-xl font-extrabold text-slate-900">Vyasa</span></div>
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-sm p-6 space-y-5">
        {state === 'loading' && <div className="py-12 flex flex-col items-center gap-3 text-slate-600"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /> Opening the records…</div>}

        {state === 'error' && (
          <div className="space-y-4 text-center">
            <p className="text-lg font-semibold text-slate-900">{err}</p>
            {used && <p className="text-base text-slate-600">Each link opens Vyasa once. Sign in with your mobile number and the password you made — or ask the clinic to send a new link.</p>}
            <Link to="/login?as=patient" className="btn-primary w-full justify-center !py-3 text-base">Sign in</Link>
            {used && <Link to="/forgot-password" className="block text-base font-semibold text-teal-700">Forgot password?</Link>}
          </div>
        )}

        {/* Signed in already: whose prescription is this? */}
        {state === 'choose' && peek && (
          <>
            <div className="text-center space-y-1">
              <Users className="w-11 h-11 text-teal-600 mx-auto" />
              <h1 className="text-xl font-extrabold text-slate-900">{peek.name}'s prescription</h1>
              <p className="text-sm text-slate-500">{peek.clinicName ? `From ${peek.clinicName}` : 'From the clinic'}{peek.age != null ? ` · ${peek.age} yrs` : ''}</p>
            </div>
            <p className="text-base font-semibold text-slate-800">Keep it in your account, {first(me?.name)}:</p>
            <div className="space-y-2" role="radiogroup" aria-label="Whose prescription is this?">
              {family.map(p => (
                <button key={p.id} type="button" role="radio" aria-checked={pick === p.id} onClick={() => setPick(p.id)}
                  className={`w-full text-left rounded-2xl border-2 px-4 py-3 ${pick === p.id ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-white'}`}>
                  <div className="text-base font-bold text-slate-900">It's {p.name}{p.relation === 'self' ? ' (me)' : ''}</div>
                  <div className="text-xs text-slate-500">{p.relation === 'self' ? 'Your own records' : RELATION_LABEL[p.relation]}</div>
                </button>
              ))}
              <div role="radio" aria-checked={pick === 'new'} tabIndex={0} onClick={() => setPick('new')} onKeyDown={e => { if (e.key === 'Enter') setPick('new'); }}
                className={`w-full text-left rounded-2xl border-2 px-4 py-3 cursor-pointer ${pick === 'new' ? 'border-teal-500 bg-teal-50' : 'border-slate-200 bg-white'}`}>
                <div className="text-base font-bold text-slate-900 flex items-center gap-2"><UserPlus className="w-5 h-5 text-teal-600" /> Add {first(peek.name)} as a family member</div>
                {pick === 'new' && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {FAMILY.map(r => (
                      <button key={r} type="button" onClick={() => setRelation(r)}
                        className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${relation === r ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-700 border-slate-300'}`}>
                        {RELATION_LABEL[r]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
            <button type="button" className="btn-primary w-full justify-center !py-3 text-base" disabled={busy} onClick={() => { void addToFamily(); }}>
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : null} {pick === 'new' ? `Add ${first(peek.name)} to my family` : 'Save to their records'}
            </button>
            <button type="button" className="w-full text-center text-sm font-semibold text-slate-500" onClick={openSeparately}>
              {first(peek.name)} has their own Vyasa account → open it separately
            </button>
          </>
        )}

        {state === 'ready' && info && (
          <>
            <div className="text-center space-y-2">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h1 className="text-2xl font-extrabold text-slate-900">Welcome{firstName ? `, ${firstName}` : ''}</h1>
              <p className="text-base text-slate-600">{fam ? `${fam.name}'s prescriptions and reports are ready on your phone.` : 'Your prescriptions and reports are ready on your phone.'}</p>
            </div>
            {fam && (
              <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-base text-teal-900">
                This is <b>{fam.name}</b>'s record. {fam.isNew ? 'It is kept as a family member in your account' : 'It is with their family profile in your account'} — not mixed with yours.
                Switch between family members at the top of your Vyasa home.
              </div>
            )}
            {info.passwordSet ? (
              <button type="button" className="btn-primary w-full justify-center !py-3 text-base" onClick={() => navigate('/patient', { replace: true })}>Open {fam ? `${first(fam.name)}'s records` : 'my records'}</button>
            ) : <>
            <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 flex gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 flex-none mt-0.5" />
              <p className="text-base text-amber-900"><b>This link works only once.</b> Create a password now, so you can open your records any time.</p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4 space-y-3">
              <p className="text-lg font-bold text-slate-900">Create your password</p>
              {editPhone ? (
                <label className="block">
                  <span className="text-sm font-semibold text-slate-600">Your mobile number</span>
                  <input className="input !py-3 text-lg" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value.replace(/[^\d]/g, '').slice(0, 10))} placeholder="10-digit mobile" />
                </label>
              ) : (
                <p className="text-base text-slate-700">You'll sign in with <b>{phone}</b> <button type="button" className="text-sm font-semibold text-teal-700 ml-1" onClick={() => setEditPhone(true)}>change</button></p>
              )}
              <label className="block">
                <span className="text-sm font-semibold text-slate-600">Password</span>
                <span className="relative block">
                  <input className="input !py-3 text-lg pr-12" type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} placeholder="At least 6 letters or numbers" autoComplete="new-password" />
                  <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}</button>
                </span>
              </label>
              {pwErr && <p className="text-sm font-semibold text-red-600">{pwErr}</p>}
              <button type="button" className="btn-primary w-full justify-center !py-3 text-base" disabled={busy || pw.length < 6 || phone.length !== 10} onClick={() => { void savePassword(); }}>
                {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : null} Save password and open records
              </button>
              <p className="text-sm text-slate-500">Next time: open app.vyasaa.com → Sign in → your mobile number and this password.</p>
            </div>
            <button type="button" className="w-full text-center text-sm text-slate-500" onClick={() => navigate('/patient', { replace: true })}>Skip for now (next time you'll need a new link from the clinic)</button>
            </>}
          </>
        )}
      </div>
    </div>
  );
}
