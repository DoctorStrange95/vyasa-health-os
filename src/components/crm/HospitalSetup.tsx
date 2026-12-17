import { SignInLinkSheet } from '@/components/SignInLinkSheet';
import { useEffect, useState } from 'react';
import { Building2, Check, Copy, Loader2, MessageCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { crmApi, type CrmHospitalDoctor, type CrmHospitalLogin } from '@/lib/crm';

/** One account's sign-in details, shown once, with Copy and WhatsApp. */
export function LoginCard({ who, name, login, password, phone }: { who: string; name: string; login: string; password: string; phone?: string }) {
  const [copied, setCopied] = useState(false);
  const isMobile = !login.includes('@');
  const message = `Hello ${name}, your Vyasa account is ready.\n\nSign in: https://app.vyasaa.com/login\n${isMobile ? 'Mobile' : 'Email'}: ${login}\nTemporary password: ${password}\n\nYou'll be asked to choose your own password after signing in.`;
  return (
    <div className="rounded-2xl border border-slate-200 p-3 space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{who}</div>
      <div className="text-sm"><span className="text-slate-500">{name}</span></div>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <span className="text-slate-500">{isMobile ? 'Mobile' : 'Email'}</span><span className="font-semibold break-all">{login}</span>
        <span className="text-slate-500">Password</span><span className="font-mono font-bold">{password}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary btn-sm justify-center" onClick={() => { void navigator.clipboard.writeText(message).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy'}
        </button>
        <a className="btn-primary btn-sm justify-center" href={`https://wa.me/${(phone ?? '').replace(/\D/g, '').length === 10 ? `91${(phone ?? '').replace(/\D/g, '')}` : ''}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" /> {phone ? `WhatsApp ${phone}` : 'WhatsApp'}</a>
      </div>
    </div>
  );
}

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Building2 className="w-5 h-5 text-teal-600" /> {title}</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">{children}</div>
      </div>
    </div>
  );
}

const Input = ({ label, value, onChange, placeholder, wide, inputMode }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; wide?: boolean; inputMode?: 'numeric' | 'tel' | 'email' }) => (
  <label className={cn('block min-w-0', wide && 'col-span-2')}>
    <span className="text-xs font-semibold text-slate-600">{label}</span>
    <input className="input !py-2 text-sm" value={value} placeholder={placeholder} inputMode={inputMode} onChange={e => onChange(e.target.value)} />
  </label>
);

function TypePick({ value, onChange }: { value: 'hospital' | 'clinic'; onChange: (v: 'hospital' | 'clinic') => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(['hospital', 'clinic'] as const).map(t => (
        <button key={t} type="button" onClick={() => onChange(t)}
          className={cn('rounded-xl border-2 px-3 py-2 text-sm font-semibold capitalize', value === t ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600')}>{t}</button>
      ))}
    </div>
  );
}

/** The new doctor's sign-in: their login and password, or — added without one — how they get in. */
function DoctorLoginCard({ d }: { d: CrmHospitalLogin }) {
  if (d.hasLogin === false) return (
    <div className="rounded-2xl border border-slate-200 p-3 space-y-1">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Doctor · listed in the hospital</div>
      <div className="text-sm font-semibold text-slate-800">{d.name}</div>
      <p className="text-xs text-slate-500">No login yet. The hospital admin sends them a Sign-in link from My Team; on first sign-in they choose their own mobile / email and password.</p>
    </div>
  );
  return <LoginCard who="Doctor login" name={d.name} login={d.login} password={d.tempPassword} phone={d.phone} />;
}

const EMPTY_DOCTOR: CrmHospitalDoctor = { name: '', regNo: '', council: '', degrees: '', specialty: '', phone: '', email: '' };

/** The doctor details on this account (from their sign-up / certificate), to carry over to the doctor. */
function useDoctorPrefill(id: number, fallback: { regNo: string; council: string }) {
  const [doc, setDoc] = useState<CrmHospitalDoctor>({ ...EMPTY_DOCTOR, ...fallback });
  const [hasAny, setHasAny] = useState(false);
  useEffect(() => {
    let alive = true;
    crmApi.doctorDetails(id).then(x => {
      if (!alive) return;
      setHasAny(x.hasAny);
      setDoc(d => ({ ...d, name: d.name || x.name, regNo: d.regNo || x.regNo, council: d.council || x.council, degrees: d.degrees || x.degrees, specialty: d.specialty || x.specialty }));
    }).catch(() => {});
    return () => { alive = false; };
  }, [id]);
  return { doc, setDoc, hasAny };
}

function DoctorFields({ doc, setDoc, adminLogin }: { doc: CrmHospitalDoctor; setDoc: (f: (d: CrmHospitalDoctor) => CrmHospitalDoctor) => void; adminLogin?: string }) {
  const set = (k: keyof CrmHospitalDoctor) => (v: string) => setDoc(d => ({ ...d, [k]: v }));
  return (
    <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3">
      <Input label="Doctor's name (as on certificate)" value={doc.name} onChange={set('name')} placeholder="Dr. …" wide />
      <Input label="Registration no." value={doc.regNo} onChange={set('regNo')} />
      <Input label="Medical council" value={doc.council} onChange={set('council')} />
      <Input label="Degrees" value={doc.degrees ?? ''} onChange={set('degrees')} placeholder="MBBS, MD" />
      <Input label="Specialty" value={doc.specialty ?? ''} onChange={set('specialty')} />
      <div className="col-span-2 pt-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Doctor's own login — optional</div>
      <Input label="Doctor's mobile" value={doc.phone} onChange={set('phone')} inputMode="tel" placeholder="Their own number" />
      <Input label="Doctor's email" value={doc.email} onChange={set('email')} inputMode="email" />
      <p className="col-span-2 text-[11px] text-slate-500">
        Leave blank if you don't have it: the doctor is listed in the hospital now, and the admin sends them a Sign-in link later from My Team.
        {adminLogin ? ` Don't use the hospital's own login (${adminLogin}) — that stays the admin's.` : ''}
      </p>
    </div>
  );
}

const doctorReady = (d: CrmHospitalDoctor) => d.name.trim().length >= 2 && !!d.regNo.trim();

/**
 * A doctor sign-up that is really a hospital: switch it to the hospital's admin
 * login, and add the doctor named on the uploaded certificate under it.
 */
export function ConvertToHospital({ id, name, reg, onClose, onDone }: {
  id: number; name: string; reg: { regNo: string; council: string; phone: string; email: string };
  onClose: () => void; onDone: () => void;
}) {
  const [orgType, setOrgType] = useState<'hospital' | 'clinic'>('hospital');
  const [orgName, setOrgName] = useState(name);
  const [addDoctor, setAddDoctor] = useState(true);
  const { doc, setDoc } = useDoctorPrefill(id, { regNo: reg.regNo, council: reg.council });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ hospital: CrmHospitalLogin; doctor: CrmHospitalLogin | null } | null>(null);

  async function go() {
    if (addDoctor && !doctorReady(doc)) { setErr('For the doctor: name and registration no. (as on the certificate). Or untick "Move the doctor details".'); return; }
    const phone = doc.phone.replace(/\D/g, '');
    if (addDoctor && phone && phone.length !== 10) { setErr("The doctor's mobile should be 10 digits — or leave it blank"); return; }
    setBusy(true); setErr('');
    try {
      const r = await crmApi.convertToHospital(id, { orgType, orgName: orgName.trim(), doctor: addDoctor ? doc : undefined });
      setDone({ hospital: { name: r.hospital.orgName, login: r.hospital.login, tempPassword: r.hospital.tempPassword, phone: r.hospital.phone }, doctor: r.doctor });
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not switch the account'); }
    finally { setBusy(false); }
  }

  if (done) return (
    <Shell title="Account switched" onClose={onClose}>
      <p className="text-sm text-slate-600">Share the sign-in on WhatsApp. Passwords are shown only now; each person chooses their own at first sign-in. Signing in with this login now opens the {orgType} admin.</p>
      <LoginCard who={`${orgType === 'clinic' ? 'Clinic' : 'Hospital'} admin login`} name={done.hospital.name} login={done.hospital.login} password={done.hospital.tempPassword} phone={done.hospital.phone} />
      {done.doctor && <DoctorLoginCard d={done.doctor} />}
      <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>Done</button>
    </Shell>
  );

  return (
    <Shell title="Switch to a hospital account" onClose={onClose}>
      <p className="text-sm text-slate-600">This login becomes the hospital's admin account (no doctor details, off the public doctor list). The doctor details — name, degrees, specialty, registration — move to a doctor listed inside the hospital.</p>
      <TypePick value={orgType} onChange={setOrgType} />
      <Input label={orgType === 'clinic' ? 'Clinic name' : 'Hospital name'} value={orgName} onChange={setOrgName} wide />
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 pt-1">
        <input type="checkbox" checked={addDoctor} onChange={e => setAddDoctor(e.target.checked)} /> Move the doctor details to a doctor in the hospital
      </label>
      {addDoctor && <DoctorFields doc={doc} setDoc={setDoc} adminLogin={reg.email || reg.phone} />}
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || orgName.trim().length < 2} onClick={() => { void go(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Building2 className="w-4 h-4" />} Switch to {orgType} account
      </button>
    </Shell>
  );
}

/** Create a hospital / clinic account for someone onboarding with the Vyasa team. */
export function NewHospital({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ orgType: 'hospital' as 'hospital' | 'clinic', orgName: '', address: '', city: '', state: '', pincode: '', phone: '', adminName: '', adminPhone: '', adminEmail: '' });
  const set = (k: keyof typeof f) => (v: string) => setF(x => ({ ...x, [k]: v }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<CrmHospitalLogin | null>(null);
  async function go() {
    setBusy(true); setErr('');
    try { const r = await crmApi.createHospital(f); setDone({ name: f.adminName, login: r.login, tempPassword: r.tempPassword, phone: r.phone }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not create it'); }
    finally { setBusy(false); }
  }
  if (done) return (
    <Shell title={`${f.orgName} is ready`} onClose={onClose}>
      <p className="text-sm text-slate-600">Share the admin's sign-in. They add their doctors, nurses and staff from My Team.</p>
      <LoginCard who="Admin login" name={done.name} login={done.login} password={done.tempPassword} phone={done.phone} />
      <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>Done</button>
    </Shell>
  );
  return (
    <Shell title="New hospital or clinic" onClose={onClose}>
      <TypePick value={f.orgType} onChange={v => setF(x => ({ ...x, orgType: v }))} />
      <div className="grid grid-cols-2 gap-2">
        <Input label="Name" value={f.orgName} onChange={set('orgName')} wide />
        <Input label="Address" value={f.address} onChange={set('address')} wide />
        <Input label="City" value={f.city} onChange={set('city')} />
        <Input label="State" value={f.state} onChange={set('state')} />
        <Input label="Pincode" value={f.pincode} onChange={set('pincode')} inputMode="numeric" />
        <Input label="Hospital phone" value={f.phone} onChange={set('phone')} inputMode="tel" />
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3">
        <div className="col-span-2 text-xs font-bold uppercase tracking-wide text-slate-500">Admin login</div>
        <Input label="Admin's name" value={f.adminName} onChange={set('adminName')} wide />
        <Input label="Mobile" value={f.adminPhone} onChange={set('adminPhone')} inputMode="tel" />
        <Input label="Email (optional)" value={f.adminEmail} onChange={set('adminEmail')} inputMode="email" />
      </div>
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy} onClick={() => { void go(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Building2 className="w-4 h-4" />} Create {f.orgType}
      </button>
    </Shell>
  );
}

/** A new temporary password for this person, shown once with their login, to share on WhatsApp. */
export function TempPassword({ id, onClose }: { id: number; onClose: () => void }) {
  const [r, setR] = useState<CrmHospitalLogin | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sheet, setSheet] = useState<{ name: string; url: string; phone: string; message: string } | null>(null);
  async function link() {
    setBusy(true); setErr('');
    try {
      const r = await crmApi.loginLink(id);
      const text = `Hello ${r.name}, tap to sign in to Vyasa (14 days):\n${r.url}\n\nThen choose your own password from My Profile.`;
      setSheet({ name: r.name, url: r.url, phone: r.phone, message: text });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not make a link'); } finally { setBusy(false); }
  }
  if (sheet) return <SignInLinkSheet {...sheet} onClose={() => { setSheet(null); onClose(); }} />;
  async function make() {
    setBusy(true); setErr('');
    try { setR(await crmApi.tempPassword(id)); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not make a password'); } finally { setBusy(false); }
  }
  return (
    <Shell title="Login & temporary password" onClose={onClose}>
      {r ? <>
        <p className="text-sm text-slate-600">Share it now — it is shown only once. They choose their own password after signing in; any old password stops working.</p>
        <LoginCard who="Login" name={r.name} login={r.login} password={r.tempPassword} phone={r.phone} />
        <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>Done</button>
      </> : <>
        <p className="text-sm text-slate-600">Makes a new temporary password for this account. Their old password stops working and they are signed out of other devices.</p>
        {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
        <button type="button" className="btn-primary w-full justify-center" disabled={busy} onClick={() => { void make(); }}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Make a temporary password</button>
        <button type="button" className="btn-secondary w-full justify-center" disabled={busy} onClick={() => { void link(); }}><MessageCircle className="w-4 h-4" /> Or make a sign-in link</button>
        <p className="text-xs text-slate-500">The link signs them in once (14 days) — handy when the email on the account is wrong. Correct the email in Edit details.</p>
      </>}
    </Shell>
  );
}

/**
 * Add a doctor to a hospital account: name and registration no. from the certificate; login optional.
 * When the account still carries doctor details (a half-finished switch), they are prefilled and moved.
 */
export function AddDoctor({ id, reg, onClose }: { id: number; reg: { regNo: string; council: string }; onClose: () => void }) {
  const { doc: d, setDoc: setD, hasAny } = useDoctorPrefill(id, reg);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<CrmHospitalLogin | null>(null);
  async function go() {
    const phone = d.phone.replace(/\D/g, '');
    if (phone && phone.length !== 10) { setErr("The doctor's mobile should be 10 digits — or leave it blank"); return; }
    setBusy(true); setErr('');
    try { setDone(await crmApi.addHospitalDoctor(id, d)); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not add the doctor'); } finally { setBusy(false); }
  }
  if (done) return (
    <Shell title="Doctor added" onClose={onClose}>
      <DoctorLoginCard d={done} />
      <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>Done</button>
    </Shell>
  );
  return (
    <Shell title={hasAny ? 'Move the doctor details to a doctor' : 'Add a doctor to this hospital'} onClose={onClose}>
      {hasAny && <p className="text-sm text-slate-600">This hospital login still carries a doctor's details. They move to a doctor listed in the hospital, and the hospital login keeps none.</p>}
      <DoctorFields doc={d} setDoc={setD} />
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || !doctorReady(d)} onClick={() => { void go(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {hasAny ? 'Move to a doctor' : 'Add doctor'}
      </button>
    </Shell>
  );
}
