import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Building2, CheckCircle2, Clock, FlaskConical, Handshake, Loader2, MapPin, Pill, Plus, ShieldCheck, Trash2, X, XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/useAuthStore';
import { CertificateUpload, type CertificateFile } from '@/components/auth/CertificateUpload';
import {
  clinicPartnersApi, switchIntoPartner,
  type ClinicForPartners, type ClinicPartner, type PartnerKind,
} from '@/lib/clinicPartners';
import { doctorPartnersApi, type PartnerLink } from '@/lib/doctorPartners';

const KIND: Record<PartnerKind, { title: string; icon: typeof Pill; orders: string; licence: string; licenceHint: string; upload: string; contact: string; service: string }> = {
  pharmacy: {
    title: 'Pharmacy', icon: Pill, orders: 'prescription orders',
    licence: 'Drug licence number', licenceHint: 'From your retail drug licence (Form 20 / 21)',
    upload: 'Upload the drug licence', contact: "Pharmacist's name", service: 'Home delivery',
  },
  lab: {
    title: 'Lab', icon: FlaskConical, orders: 'test bookings',
    licence: 'Lab licence / registration number', licenceHint: 'Clinical establishment registration or lab licence',
    upload: 'Upload the lab licence', contact: 'Person in charge', service: 'Home sample collection',
  },
};

const STATUS: Record<ClinicPartner['status'], { text: string; tone: string; icon: typeof Clock }> = {
  pending: { text: 'Waiting for licence check', tone: 'bg-amber-100 text-amber-800', icon: Clock },
  approved: { text: 'Live — patients nearby can order', tone: 'bg-emerald-100 text-emerald-800', icon: CheckCircle2 },
  rejected: { text: 'Not approved', tone: 'bg-red-100 text-red-700', icon: XCircle },
  suspended: { text: 'Paused by Vyasa', tone: 'bg-slate-200 text-slate-700', icon: AlertTriangle },
};

/** The clinic's own pharmacy and lab: open them, see their status, work in them. */
export default function ClinicPartnersPage() {
  const user = useAuthStore(s => s.user);
  const [data, setData] = useState<Awaited<ReturnType<typeof clinicPartnersApi.list>> | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<{ clinic: ClinicForPartners; kind: PartnerKind } | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [openError, setOpenError] = useState('');

  const load = useCallback(() => {
    clinicPartnersApi.list().then(d => { setData(d); setError(''); }).catch(e => setError(e instanceof Error ? e.message : 'Could not load'));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function remove(p: ClinicPartner) {
    if (!window.confirm(`Delete ${p.name}? Patients and doctors won't see it any more and anyone working in it is signed out. Past orders stay on record.`)) return;
    setOpenError('');
    try { await clinicPartnersApi.remove(p.id); load(); }
    catch (e) { setOpenError(e instanceof Error ? e.message : 'Could not delete it'); }
  }

  async function open(p: ClinicPartner) {
    setOpening(p.id); setOpenError('');
    try { await switchIntoPartner(p); }
    catch (e) { setOpenError(e instanceof Error ? e.message : 'Could not open it'); setOpening(null); }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div>
        <h1 className="page-title flex items-center gap-2"><Building2 className="w-6 h-6 text-teal-600" /> Clinic pharmacy &amp; lab</h1>
        <p className="page-subtitle">
          Run your clinic's own pharmacy and lab on Vyasa. Once we've checked the licence, patients near your clinic can find them
          and send prescription orders and test bookings — your team handles them here.
        </p>
      </div>

      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>}
      {openError && <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">{openError}</div>}
      {!data && !error && <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>}

      {data && data.clinics.length === 0 && (
        <div className="rounded-3xl bg-white border border-slate-200 p-6 text-center space-y-2">
          <div className="font-semibold text-slate-900">Add your clinic first</div>
          <p className="text-sm text-slate-600">A pharmacy or lab is opened at your clinic's address.</p>
          <Link to="/app/settings?tab=clinics" className="btn-primary inline-flex">Go to My Clinics <ArrowRight className="w-4 h-4" /></Link>
        </div>
      )}

      {data?.clinics.map(c => (
        <section key={c.id} className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-bold text-slate-900">{c.name}</h2>
              <div className="text-xs text-slate-500 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{c.address || 'No address yet'}</div>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            {(['pharmacy', 'lab'] as const).map(kind => {
              const p = data.partners.find(x => x.clinicId === c.id && x.kind === kind);
              const K = KIND[kind];
              if (p) {
                const st = STATUS[p.status] ?? STATUS.pending;
                return (
                  <div key={kind} className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                    <div className="flex items-start gap-3">
                      <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><K.icon className="w-5 h-5" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                        <div className="text-xs text-slate-500">{K.licence.split(' ')[0]} licence {p.licence || '—'}{p.hours ? ` · ${p.hours}` : ''}</div>
                      </div>
                    </div>
                    <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5', st.tone)}><st.icon className="w-3 h-3" /> {st.text}</span>
                    {p.status === 'pending' && <p className="text-xs text-slate-600">We'll check the licence and tell you here and by email. You can set up prices and stock meanwhile.</p>}
                    {p.status === 'rejected' && p.rejectionReason && <p className="text-xs text-red-700">Reason: {p.rejectionReason}. Contact the Vyasa team to fix it.</p>}
                    {p.waiting > 0 && (
                      <div className="text-xs font-semibold text-amber-800 bg-amber-50 rounded-xl px-2.5 py-1.5">{p.waiting} new {p.waiting === 1 ? K.orders.replace(/s$/, '') : K.orders} waiting for a quote</div>
                    )}
                    {p.canManage ? (
                      <label className="flex items-start gap-2 rounded-xl border border-slate-200 px-3 py-2 cursor-pointer">
                        <input type="checkbox" className="mt-0.5 w-4 h-4 accent-teal-600" checked={p.patientOrders !== false}
                          onChange={e => { const on = e.target.checked; clinicPartnersApi.patientOrders(p.id, on).then(load).catch(err => setOpenError(err instanceof Error ? err.message : 'Could not change it')); }} />
                        <span className="text-xs">
                          <span className="block font-semibold text-slate-800">Take orders from patients</span>
                          <span className="block text-slate-500">{p.patientOrders !== false ? `Patients nearby can find this ${K.title.toLowerCase()} and send ${p.kind === 'lab' ? 'test bookings' : 'prescriptions'}.` : 'Only your doctors send orders here.'}</span>
                        </span>
                      </label>
                    ) : p.patientOrders === false ? <p className="text-xs text-slate-500">Only your doctors send orders here.</p> : null}
                    <button type="button" className="btn-primary w-full justify-center" disabled={opening !== null} onClick={() => { void open(p); }}>
                      {opening === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />} Open {K.title.toLowerCase()} workspace
                    </button>
                    {c.canAdd && (
                      <button type="button" className="w-full text-xs font-semibold text-slate-500 hover:text-red-600 inline-flex items-center justify-center gap-1 pt-1" onClick={() => { void remove(p); }}>
                        <Trash2 className="w-3.5 h-3.5" /> Delete this {K.title.toLowerCase()}
                      </button>
                    )}
                  </div>
                );
              }
              return (
                <div key={kind} className="rounded-2xl border-2 border-dashed border-slate-200 p-4 flex flex-col gap-2.5">
                  <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center flex-none"><K.icon className="w-5 h-5" /></span>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800">No {K.title.toLowerCase()} yet</div>
                      <div className="text-xs text-slate-500">Receive {K.orders} from patients near {c.name}.</div>
                    </div>
                  </div>
                  {c.canAdd ? (
                    c.ready
                      ? <button type="button" className="btn-secondary justify-center" onClick={() => setAdding({ clinic: c, kind })}><Plus className="w-4 h-4" /> Add a {K.title.toLowerCase()}</button>
                      : <Link to="/app/settings?tab=clinics" className="btn-secondary justify-center">Add the clinic's full address first</Link>
                  ) : (
                    <p className="text-xs text-slate-500">Ask the doctor who owns this clinic to add it.</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {data && data.clinics.length > 0 && (
        <p className="text-xs text-slate-500 flex items-start gap-1.5">
          <ShieldCheck className="w-4 h-4 text-teal-600 flex-none" />
          Every pharmacy and lab on Vyasa is checked against its licence before patients can see it.
          {user?.role === 'pharmacist' || user?.role === 'labtech' ? '' : ' Your pharmacist / lab technician can open the workspace from their own login.'}
        </p>
      )}

      {(user?.role === 'doctor' || user?.role === 'clinic_admin') && <OutsidePartners />}

      {adding && <AddPartner clinic={adding.clinic} kind={adding.kind} onClose={() => setAdding(null)} onDone={() => { setAdding(null); load(); }} />}
    </div>
  );
}

/** Pharmacies and labs outside the clinic that this doctor works with — the same list as Grow → Pharmacy & lab partners. */
function OutsidePartners() {
  const [links, setLinks] = useState<PartnerLink[] | null>(null);
  useEffect(() => {
    let alive = true;
    doctorPartnersApi.load().then(r => { if (alive) setLinks(r.links.filter(l => !l.ownClinic && l.status !== 'declined')); }).catch(() => { if (alive) setLinks([]); });
    return () => { alive = false; };
  }, []);
  if (!links) return null;
  const linked = links.filter(l => l.status === 'linked');
  const waiting = links.length - linked.length;
  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Handshake className="w-5 h-5 text-indigo-600" /> Partner pharmacies &amp; labs</h2>
          <p className="text-xs text-slate-500">Outside pharmacies and labs you send prescriptions and test orders to, with each patient's agreement.</p>
        </div>
        <Link to="/app/partners" className="btn-secondary btn-sm">{links.length ? 'Manage partners' : 'Add a partner'} <ArrowRight className="w-3.5 h-3.5" /></Link>
      </div>
      {links.length === 0 ? (
        <p className="text-sm text-slate-600">None yet. Invite a pharmacy or lab you trust by name and phone, or find one near you.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {linked.slice(0, 8).map(l => (
            <span key={l.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm">
              {l.kind === 'lab' ? <FlaskConical className="w-3.5 h-3.5 text-indigo-600" /> : <Pill className="w-3.5 h-3.5 text-teal-600" />}
              {l.name}
              {!l.verified && <span className="text-[10px] font-bold text-amber-700">Unverified</span>}
            </span>
          ))}
          {linked.length > 8 && <span className="text-sm text-slate-500 self-center">+{linked.length - 8} more</span>}
          {waiting > 0 && <span className="text-sm text-amber-700 self-center">{waiting} waiting to accept</span>}
        </div>
      )}
    </section>
  );
}

function AddPartner({ clinic, kind, onClose, onDone }: { clinic: ClinicForPartners; kind: PartnerKind; onClose: () => void; onDone: () => void }) {
  const user = useAuthStore(s => s.user);
  const K = KIND[kind];
  const [f, setF] = useState({
    name: `${clinic.name} ${K.title}`, contactName: '', phone: '', licenceNo: '', nablNo: '', gstin: '', hours: '', homeService: false, radiusKm: '',
  });
  const [file, setFile] = useState<CertificateFile | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
    setErrors(x => (x[k] ? { ...x, [k]: '' } : x)); // the message goes once they fix it
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (f.name.trim().length < 2) err.name = 'Enter a name';
    if (f.licenceNo.trim().length < 3) err.licenceNo = `Enter the ${K.licence.toLowerCase()}`;
    if (!file) err.file = `${K.upload} — a clear photo or PDF`;
    const digits = f.phone.replace(/\D/g, '');
    if (digits && (digits.length < 10 || digits.length > 13)) err.phone = 'Enter a valid phone number';
    if (f.gstin && !/^[0-9A-Z]{15}$/i.test(f.gstin.trim())) err.gstin = 'GSTIN has 15 letters and digits';
    setErrors(err);
    if (Object.keys(err).length) return;
    setBusy(true); setFailed('');
    try {
      await clinicPartnersApi.create({
        clinicId: clinic.id, kind, name: f.name.trim(), contactName: f.contactName.trim() || (user?.name ?? ''), phone: f.phone.trim(),
        licenceNo: f.licenceNo.trim(), nablNo: f.nablNo.trim() || undefined, gstin: f.gstin.trim().toUpperCase() || undefined,
        hours: f.hours.trim() || undefined, homeService: f.homeService, radiusKm: f.homeService && f.radiusKm ? Number(f.radiusKm) : null,
        licenceFile: { name: file!.name, data: file!.data },
      });
      onDone();
    } catch (e2) { setFailed(e2 instanceof Error ? e2.message : 'Could not add it'); }
    finally { setBusy(false); }
  }

  const field = (k: string) => errors[k] && <p className="mt-1 text-xs font-semibold text-red-600">{errors[k]}</p>;
  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()}
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92svh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><K.icon className="w-5 h-5 text-teal-600" /> Add a {K.title.toLowerCase()}</h2>
            <p className="text-xs text-slate-500">At {clinic.name} · {clinic.address}</p>
          </div>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-3.5">
          <div>
            <label className="label" htmlFor="cp-name">{K.title} name</label>
            <input id="cp-name" className="input" value={f.name} onChange={set('name')} />
            {field('name')}
          </div>
          <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-3 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-teal-800 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Licence — required</div>
            <div>
              <label className="label" htmlFor="cp-lic">{K.licence}</label>
              <input id="cp-lic" className="input" value={f.licenceNo} onChange={set('licenceNo')} placeholder={K.licenceHint} />
              {field('licenceNo')}
            </div>
            <div>
              <CertificateUpload value={file} onChange={v => { setFile(v); setErrors(x => ({ ...x, file: '' })); }} error={errors.file} label={K.upload} what="licence" />
              <p className="mt-1 text-[11px] text-slate-500">Seen only by the Vyasa team, to verify it.</p>
            </div>
            {kind === 'lab' && (
              <div>
                <label className="label" htmlFor="cp-nabl">NABL number <span className="font-normal text-slate-400">(if accredited)</span></label>
                <input id="cp-nabl" className="input" value={f.nablNo} onChange={set('nablNo')} />
              </div>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="cp-contact">{K.contact}</label>
              <input id="cp-contact" className="input" value={f.contactName} onChange={set('contactName')} placeholder={user?.name ?? ''} />
            </div>
            <div>
              <label className="label" htmlFor="cp-phone">Phone <span className="font-normal text-slate-400">(else the clinic's)</span></label>
              <input id="cp-phone" className="input" inputMode="tel" value={f.phone} onChange={set('phone')} />
              {field('phone')}
            </div>
            <div>
              <label className="label" htmlFor="cp-gst">GSTIN <span className="font-normal text-slate-400">(optional)</span></label>
              <input id="cp-gst" className="input uppercase" value={f.gstin} onChange={set('gstin')} maxLength={15} />
              {field('gstin')}
            </div>
            <div>
              <label className="label" htmlFor="cp-hours">Opening hours</label>
              <input id="cp-hours" className="input" value={f.hours} onChange={set('hours')} placeholder="9 am – 9 pm, Mon–Sat" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={f.homeService} onChange={set('homeService')} className="w-4 h-4 accent-teal-600" /> {K.service}
          </label>
          {f.homeService && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-slate-600">up to</span>
              <input className="input !w-20 !py-1.5" inputMode="numeric" value={f.radiusKm} onChange={set('radiusKm')} placeholder="5" />
              <span className="text-slate-600">km</span>
            </div>
          )}
          {failed && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{failed}</div>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex gap-2 justify-end">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} Send for licence check</button>
        </div>
      </form>
    </div>
  );
}
