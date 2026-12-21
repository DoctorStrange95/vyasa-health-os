import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Crosshair, FlaskConical, Loader2, Pill, ShieldCheck, Stethoscope } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { CertificateUpload, type CertificateFile } from '@/components/auth/CertificateUpload';
import { partnerInviteApi } from '@/lib/doctorPartners';
import { locateShop } from '@/lib/locateShop';

/** A pharmacy / lab invited by a doctor: a short sign-up that signs them straight in. */
export default function PartnerInvitePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const portalSignIn = useAuthStore(s => s.portalSignIn);
  const [inv, setInv] = useState<Awaited<ReturnType<typeof partnerInviteApi.get>> | null>(null);
  const [missing, setMissing] = useState('');
  const [f, setF] = useState({ name: '', contactName: '', phone: '', email: '', password: '', licenceNo: '', nablNo: '', address: '', city: '', state: '', pincode: '', hours: '', homeService: false });
  const [file, setFile] = useState<CertificateFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState('');

  async function pinLocation() {
    setLocating(true); setLocNote('');
    try {
      const { lat, lng, found } = await locateShop();
      setPin({ lat, lng });
      if (found) {
        // Don't overwrite what they typed; city, state and pincode come from the pin.
        setF(x => ({ ...x, address: x.address.trim() ? x.address : found.street, city: found.city || x.city, state: found.state || x.state,
          pincode: found.pincode.length === 6 ? found.pincode : x.pincode }));
        setLocNote('Filled from your location — check the address and correct anything that’s off.');
      } else setLocNote('Location pinned. The address couldn’t be looked up — please type it.');
    } catch (e) { setLocNote(e instanceof Error ? e.message : 'Location was not shared — type the address.'); }
    finally { setLocating(false); }
  }

  useEffect(() => {
    let alive = true;
    partnerInviteApi.get(token)
      .then(r => { if (!alive) return; setInv(r); setF(x => ({ ...x, name: r.name, phone: r.phone, email: r.email })); })
      .catch(e => { if (alive) setMissing(e instanceof Error ? e.message : 'This invite is not valid'); });
    return () => { alive = false; };
  }, [token]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { setErr(`Upload a photo or PDF of your ${inv?.kind === 'lab' ? 'lab licence' : 'drug licence'}`); return; }
    if (!pin) { setErr(`Set the ${inv?.kind === 'lab' ? 'lab' : 'shop'}'s location — tap "Use my current location" while you are there`); return; }
    setBusy(true); setErr('');
    try {
      const data = await partnerInviteApi.join(token, { ...f, lat: pin.lat, lng: pin.lng, licenceFile: { name: file.name, data: file.data } });
      portalSignIn(data);
      navigate('/partner', { replace: true });
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Could not create your account'); }
    finally { setBusy(false); }
  }

  if (missing) return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-3">
        <h1 className="text-lg font-bold text-slate-900">Invite not available</h1>
        <p className="text-sm text-slate-600">{missing}</p>
        <Link to="/login?as=pharmacy" className="btn-primary inline-flex">Sign in</Link>
      </div>
    </div>
  );
  if (!inv) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>;

  const lab = inv.kind === 'lab';
  const Icon = lab ? FlaskConical : Pill;
  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <form onSubmit={submit} className="max-w-lg mx-auto space-y-4">
        <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-2">
          <div className="flex items-center gap-2 text-teal-700 font-bold"><Icon className="w-5 h-5" /> Vyasa for {lab ? 'labs' : 'pharmacies'}</div>
          <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-indigo-600" /> {inv.doctorName} invited {inv.name}</h1>
          <p className="text-sm text-slate-600">
            {inv.doctorName}{inv.clinic ? ` (${inv.clinic})` : ''} wants to send {lab ? 'test orders' : 'prescriptions'} for their patients to you. You'll open each one exactly as the doctor wrote it, {lab ? 'mark the sample collected and upload the report' : 'and mark the medicines ready, delivered or dispensed'}. Free to use.
          </p>
        </div>

        <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><label className="label" htmlFor="pi-name">{lab ? 'Lab' : 'Pharmacy'} name</label><input id="pi-name" className="input" value={f.name} onChange={set('name')} /></div>
            <div><label className="label" htmlFor="pi-contact">{lab ? 'Person in charge' : "Pharmacist's name"}</label><input id="pi-contact" className="input" value={f.contactName} onChange={set('contactName')} /></div>
            <div><label className="label" htmlFor="pi-phone">Mobile</label><input id="pi-phone" className="input" inputMode="tel" value={f.phone} onChange={set('phone')} /></div>
            <div><label className="label" htmlFor="pi-email">Email (you sign in with it)</label><input id="pi-email" type="email" className="input" value={f.email} onChange={set('email')} /></div>
            <div><label className="label" htmlFor="pi-pass">Choose a password</label><input id="pi-pass" type="password" className="input" value={f.password} onChange={set('password')} placeholder="8 characters or more" /></div>
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-teal-200 p-5 space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-teal-800 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Licence — required</div>
          <div><label className="label" htmlFor="pi-lic">{lab ? 'Lab licence / clinical establishment registration no.' : 'Drug licence number'}</label><input id="pi-lic" className="input" value={f.licenceNo} onChange={set('licenceNo')} /></div>
          {lab && <div><label className="label" htmlFor="pi-nabl">NABL number <span className="font-normal text-slate-400">(if accredited)</span></label><input id="pi-nabl" className="input" value={f.nablNo} onChange={set('nablNo')} /></div>}
          <CertificateUpload value={file} onChange={setFile} label={lab ? 'Upload the lab licence' : 'Upload the drug licence'} what="licence" />
          <p className="text-xs text-slate-500">Seen only by the Vyasa team. {inv.doctorName}'s {lab ? 'orders' : 'prescriptions'} reach you once it's checked — usually within a day. You can set up meanwhile.</p>
        </div>

        <div className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-800">Location<span className="text-red-500 ml-0.5" aria-hidden="true">*</span></div>
              <div className="text-xs text-slate-500">Patients nearby find you by this. Best done at the {lab ? 'lab' : 'shop'}.</div>
            </div>
            <button type="button" className={pin ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} onClick={() => { void pinLocation(); }} disabled={locating}>
              {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : pin ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Crosshair className="w-4 h-4" />}
              {locating ? 'Finding you…' : pin ? 'Pinned — update' : 'Use my current location'}
            </button>
          </div>
          {locNote && <p className={`text-xs rounded-lg px-2.5 py-1.5 ${locNote.startsWith('Filled') ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{locNote}</p>}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><label className="label" htmlFor="pi-addr">Shop address</label><input id="pi-addr" className="input" value={f.address} onChange={set('address')} /></div>
            <div><label className="label" htmlFor="pi-city">City</label><input id="pi-city" className="input" value={f.city} onChange={set('city')} /></div>
            <div><label className="label" htmlFor="pi-state">State</label><input id="pi-state" className="input" value={f.state} onChange={set('state')} /></div>
            <div><label className="label" htmlFor="pi-pin">Pincode</label><input id="pi-pin" className="input" inputMode="numeric" maxLength={6} value={f.pincode} onChange={set('pincode')} /></div>
            <div><label className="label" htmlFor="pi-hours">Opening hours</label><input id="pi-hours" className="input" value={f.hours} onChange={set('hours')} placeholder="9 am – 9 pm" /></div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="w-4 h-4" checked={f.homeService} onChange={set('homeService')} /> {lab ? 'We collect samples at home' : 'We deliver medicines at home'}</label>
        </div>

        {err && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{err}</div>}
        <button type="submit" className="btn-primary w-full justify-center !py-3" disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Join and open my {lab ? 'lab' : 'pharmacy'}</button>
        <p className="text-center text-xs text-slate-500">Already on Vyasa? <Link to={`/login?as=${inv.kind}`} className="text-teal-700 font-semibold">Sign in</Link> and accept {inv.doctorName}'s request on your dashboard.</p>
      </form>
    </div>
  );
}
