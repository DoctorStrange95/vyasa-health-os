import { useState } from 'react';
import { Building2, Check, Copy, Loader2, MessageCircle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { crmApi, type CrmHospitalLogin } from '@/lib/crm';

/** One account's sign-in details, shown once, with Copy and WhatsApp. */
function LoginCard({ who, name, login, password }: { who: string; name: string; login: string; password: string }) {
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
        <a className="btn-primary btn-sm justify-center" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" /> WhatsApp</a>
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
  const [doc, setDoc] = useState({ name: '', regNo: reg.regNo, council: reg.council, phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ hospital: CrmHospitalLogin; doctor: CrmHospitalLogin | null } | null>(null);

  async function go() {
    setBusy(true); setErr('');
    try {
      const r = await crmApi.convertToHospital(id, { orgType, orgName: orgName.trim(), doctor: addDoctor ? doc : undefined });
      setDone({ hospital: { name: r.hospital.orgName, login: r.hospital.login, tempPassword: r.hospital.tempPassword }, doctor: r.doctor });
      onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not switch the account'); }
    finally { setBusy(false); }
  }

  if (done) return (
    <Shell title="Account switched" onClose={onClose}>
      <p className="text-sm text-slate-600">Share each sign-in on WhatsApp. These passwords are shown only now; each person is asked to choose their own at first sign-in.</p>
      <LoginCard who={`${orgType === 'clinic' ? 'Clinic' : 'Hospital'} admin login`} name={done.hospital.name} login={done.hospital.login} password={done.hospital.tempPassword} />
      {done.doctor && <LoginCard who="Doctor login" name={done.doctor.name} login={done.doctor.login} password={done.doctor.tempPassword} />}
      <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>Done</button>
    </Shell>
  );

  return (
    <Shell title="Switch to a hospital account" onClose={onClose}>
      <p className="text-sm text-slate-600">This login becomes the admin account of the hospital. It leaves the public doctor list, and the doctor on the certificate gets a login of their own under the hospital.</p>
      <TypePick value={orgType} onChange={setOrgType} />
      <Input label={orgType === 'clinic' ? 'Clinic name' : 'Hospital name'} value={orgName} onChange={setOrgName} wide />
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 pt-1">
        <input type="checkbox" checked={addDoctor} onChange={e => setAddDoctor(e.target.checked)} /> Add the doctor from the uploaded certificate
      </label>
      {addDoctor && (
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-3">
          <Input label="Doctor's name (as on certificate)" value={doc.name} onChange={v => setDoc(d => ({ ...d, name: v }))} placeholder="Dr. …" wide />
          <Input label="Registration no." value={doc.regNo} onChange={v => setDoc(d => ({ ...d, regNo: v }))} />
          <Input label="Medical council" value={doc.council} onChange={v => setDoc(d => ({ ...d, council: v }))} />
          <Input label="Doctor's mobile" value={doc.phone} onChange={v => setDoc(d => ({ ...d, phone: v }))} inputMode="tel" placeholder="Their own number" />
          <Input label="Doctor's email (optional)" value={doc.email} onChange={v => setDoc(d => ({ ...d, email: v }))} inputMode="email" />
          <p className="col-span-2 text-[11px] text-slate-500">Use the doctor's own mobile or email — not the hospital's ({reg.phone || reg.email}), which stays the admin login. The certificate moves to the doctor's account.</p>
        </div>
      )}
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
    try { const r = await crmApi.createHospital(f); setDone({ name: f.adminName, login: r.login, tempPassword: r.tempPassword }); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not create it'); }
    finally { setBusy(false); }
  }
  if (done) return (
    <Shell title={`${f.orgName} is ready`} onClose={onClose}>
      <p className="text-sm text-slate-600">Share the admin's sign-in. They add their doctors, nurses and staff from My Team.</p>
      <LoginCard who="Admin login" name={done.name} login={done.login} password={done.tempPassword} />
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
