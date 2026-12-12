import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, KeyRound, Loader2, MapPin, ShieldCheck } from 'lucide-react';
import { usePartner } from '@/lib/partnerContext';
import { api } from '@/lib/api';
import { partnerLinksApi } from '@/lib/doctorPartners';
import { CertificateUpload, type CertificateFile } from '@/components/auth/CertificateUpload';

/** Change the password (needs the current one). */
function ChangePassword() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ cur: '', next: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function save() {
    if (f.next.length < 8) { setMsg('Choose a new password of at least 8 characters'); return; }
    setBusy(true); setMsg('');
    try { await api.patch('/auth/me/change-password', { currentPassword: f.cur, newPassword: f.next }); setMsg('Password changed'); setF({ cur: '', next: '' }); setOpen(false); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not change it'); }
    finally { setBusy(false); }
  }
  if (!open) return (
    <div className="flex flex-wrap items-center gap-3">
      <Done text="Password set — sign in with your email" />
      <button type="button" className="btn-secondary btn-sm" onClick={() => { setOpen(true); setMsg(''); }}>Change password</button>
      {msg && <span className="text-sm text-emerald-700">{msg}</span>}
    </div>
  );
  return (
    <div className="space-y-2">
      <div className="grid sm:grid-cols-2 gap-2">
        <input type="password" className="input" placeholder="Current password" aria-label="Current password" value={f.cur} onChange={e => setF(x => ({ ...x, cur: e.target.value }))} />
        <input type="password" className="input" placeholder="New password (8+ characters)" aria-label="New password" value={f.next} onChange={e => setF(x => ({ ...x, next: e.target.value }))} />
      </div>
      <div className="flex gap-2">
        <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => { void save(); }}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {msg && <p className="text-sm text-red-600">{msg}</p>}
      <p className="text-xs text-slate-500">Forgot it? Sign out and use “Forgot password” with your email.</p>
    </div>
  );
}

function Done({ text }: { text: string }) {
  return <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 className="w-4 h-4" /> {text}</div>;
}

/** Finish setting up: a password, the shop address (unlocks billing, stock, analytics) and the licence (the Verified badge). */
export default function PartnerSetupPage() {
  const { account, partner, lab, verified, setupDone, refreshAccount } = usePartner();
  const [password, setPassword] = useState('');
  const [pwDone, setPwDone] = useState(account.passwordSet !== false);
  const [licenceNo, setLicenceNo] = useState(partner?.licenceNo ?? '');
  const [nablNo, setNablNo] = useState('');
  const [file, setFile] = useState<CertificateFile | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const hasAddress = !!partner?.address?.trim() && !!partner?.pincode;

  async function savePassword() {
    if (password.length < 8) { setErr('Choose a password of at least 8 characters'); return; }
    setBusy('pw'); setErr('');
    try { await partnerLinksApi.setup({ password }); setPwDone(true); setPassword(''); await refreshAccount(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(''); }
  }
  async function sendLicence() {
    if (licenceNo.trim().length < 3) { setErr(`Enter the ${lab ? 'licence / registration' : 'drug licence'} number`); return; }
    if (!file) { setErr('Add a clear photo or PDF of the licence'); return; }
    setBusy('lic'); setErr('');
    try { await partnerLinksApi.setup({ licenceNo: licenceNo.trim(), nablNo: nablNo.trim() || undefined, licenceFile: { name: file.name, data: file.data } }); setSent(true); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(''); }
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">{setupDone && verified ? 'Password & licence' : setupDone ? 'Get verified' : 'Finish setting up'}</h1>
        <p className="text-sm text-slate-500">{setupDone && verified ? 'Your sign-in and your licence.' : 'You can already take orders. These steps unlock the rest and earn the Verified badge doctors and patients look for.'}</p>
      </div>

      <section className="card p-4 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><KeyRound className="w-4 h-4 text-teal-600" /> 1. {pwDone ? 'Password' : 'Your password'}</h2>
        {pwDone ? <ChangePassword /> : (
          <div className="flex flex-wrap gap-2">
            <input type="password" className="input flex-1 min-w-[200px]" placeholder="8 characters or more" value={password} onChange={e => setPassword(e.target.value)} aria-label="New password" />
            <button type="button" className="btn-primary" disabled={busy === 'pw'} onClick={() => { void savePassword(); }}>{busy === 'pw' && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
          </div>
        )}
        <p className="text-xs text-slate-500">You sign in as <b>{account.email}</b>.</p>
      </section>

      <section className="card p-4 space-y-2">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><MapPin className="w-4 h-4 text-teal-600" /> 2. Shop address & hours</h2>
        {hasAddress ? <Done text="Address added — billing, stock and analytics are unlocked" /> : (
          <>
            <p className="text-sm text-slate-600">So patients nearby can find you — and it unlocks billing, stock, indent and analytics.</p>
            <Link to="/partner/profile" className="btn-primary btn-sm inline-flex">Add address</Link>
          </>
        )}
      </section>

      <section className="card p-4 space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-teal-600" /> 3. Licence — for the Verified badge</h2>
        {verified ? <Done text="Verified by Vyasa" /> : sent ? <Done text="Sent — we'll check it, usually within a day. You keep working meanwhile." /> : (
          <>
            <div>
              <label className="label" htmlFor="su-lic">{lab ? 'Lab licence / clinical establishment registration no.' : 'Drug licence number'}</label>
              <input id="su-lic" className="input" value={licenceNo} onChange={e => setLicenceNo(e.target.value)} />
            </div>
            {lab && <div><label className="label" htmlFor="su-nabl">NABL number <span className="font-normal text-slate-400">(if accredited)</span></label><input id="su-nabl" className="input" value={nablNo} onChange={e => setNablNo(e.target.value)} /></div>}
            <CertificateUpload value={file} onChange={setFile} label={lab ? 'Upload the lab licence' : 'Upload the drug licence'} what="licence" />
            <button type="button" className="btn-primary" disabled={busy === 'lic'} onClick={() => { void sendLicence(); }}>{busy === 'lic' && <Loader2 className="w-4 h-4 animate-spin" />} Send for verification</button>
            <p className="text-xs text-slate-500">Seen only by the Vyasa team.</p>
          </>
        )}
      </section>
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
