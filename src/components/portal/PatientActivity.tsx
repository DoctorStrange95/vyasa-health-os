import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, FileText, FlaskConical, Loader2, MapPin, Phone, Stethoscope, Video } from 'lucide-react';
import { PrintPreview } from '@/components/PrintPreview';
import { DEFAULT_PAD } from '@/store/usePadStore';
import { visitToPrintDraft, visitVaccines, visitProcedures } from '@/lib/printDraft';
import { bookingApi, careApi, CARE_WINDOWS, paymentsApi, time12, upiLink, type CareRequest, type PatientProfile, type OrderKind, type PaymentDue, type PortalBooking, type PortalRecords, type PrescriptionIssuer, type RecordVisit } from '@/lib/portal';
import { OrderSheet } from './OrderSheet';
import type { VisitRecord } from '@/types';
import { cn } from '@/lib/utils';

const dayLabel = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const STATUS: Record<PortalBooking['status'], [string, string]> = {
  pending: ['Waiting for clinic', 'bg-amber-50 text-amber-800'],
  confirmed: ['Confirmed', 'bg-emerald-50 text-emerald-700'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500'],
};

/** Upcoming and past bookings made from the account. */
export function MyAppointments({ profiles }: { profiles: PatientProfile[] }) {
  const [list, setList] = useState<PortalBooking[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    bookingApi.mine().then(b => { if (alive) setList(b); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load appointments'); });
    return () => { alive = false; };
  }, []);

  async function cancel(b: PortalBooking) {
    if (!window.confirm(`Cancel the visit with ${b.doctorName} on ${dayLabel(b.date)}?`)) return;
    setBusy(b.id);
    try {
      await bookingApi.cancel(b.id);
      setList(xs => xs?.map(x => x.id === b.id ? { ...x, status: 'cancelled' } : x) ?? null);
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not cancel'); }
    finally { setBusy(null); }
  }

  const t = today();
  const upcoming = (list ?? []).filter(b => b.date >= t && b.status !== 'cancelled').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const past = (list ?? []).filter(b => !upcoming.includes(b)).slice(0, 10);
  const who = (b: PortalBooking) => profiles.find(p => p.id === b.profileId)?.name ?? b.patientName;

  const row = (b: PortalBooking, canCancel: boolean) => (
    <div key={b.id} className="py-3 flex gap-3">
      <div className="w-14 flex-none text-center rounded-xl bg-teal-50 py-1.5">
        <div className="text-[10px] font-bold text-teal-700 uppercase">{new Date(`${b.date}T00:00:00`).toLocaleDateString('en-IN', { month: 'short' })}</div>
        <div className="text-lg font-black text-slate-900 leading-none">{Number(b.date.slice(8, 10))}</div>
        <div className="text-[10px] text-slate-500">{time12(b.time)}</div>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-900">{b.doctorName}</span>
          <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full', STATUS[b.status][1])}>{STATUS[b.status][0]}</span>
        </div>
        <div className="text-xs text-slate-600">{b.specialty ? `${b.specialty} · ` : ''}for {who(b)}</div>
        {b.clinicName && <div className="text-xs text-slate-500 flex items-start gap-1 mt-0.5"><MapPin className="w-3 h-3 mt-0.5 flex-none" />{b.clinicName}{b.clinicAddress ? `, ${b.clinicAddress}` : ''}</div>}
        {b.status === 'confirmed' && b.clinicPhone && <a href={`tel:${b.clinicPhone}`} className="text-xs text-teal-700 font-semibold inline-flex items-center gap-1 mt-0.5"><Phone className="w-3 h-3" />{b.clinicPhone}</a>}
        {b.status === 'confirmed' && b.consultationType === 'video' && b.meetingLink && (
          <a href={b.meetingLink} target="_blank" rel="noreferrer" className="btn-primary btn-sm mt-1 w-fit"><Video className="w-3.5 h-3.5" /> Join video call</a>
        )}
        {b.status === 'confirmed' && b.consultationType === 'phone' && <div className="text-xs text-slate-600 mt-0.5">📞 The doctor will call you on your registered number.</div>}
        {b.notes && <div className="text-xs text-slate-600 mt-1 bg-slate-50 rounded-lg px-2 py-1">Clinic: {b.notes}</div>}
      </div>
      {canCancel && (
        <button type="button" className="self-start text-xs font-semibold text-red-600 disabled:text-slate-400" disabled={busy === b.id} onClick={() => cancel(b)}>
          {busy === b.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Cancel'}
        </button>
      )}
    </div>
  );

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><CalendarClock className="w-5 h-5 text-teal-600" /> My appointments</h2>
        <Link to="/patient/book" className="btn-secondary btn-sm">Book</Link>
      </div>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      {!list && !error && <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {list && list.length === 0 && <p className="text-sm text-slate-500 mt-2">No appointments yet. <Link to="/patient/book" className="text-teal-700 font-semibold">Book a doctor</Link></p>}
      {upcoming.length > 0 && <div className="divide-y divide-slate-100">{upcoming.map(b => row(b, true))}</div>}
      {past.length > 0 && (
        <details className="mt-2">
          <summary className="text-xs font-semibold text-slate-500 cursor-pointer">Past and cancelled ({past.length})</summary>
          <div className="divide-y divide-slate-100">{past.map(b => row(b, false))}</div>
        </details>
      )}
    </section>
  );
}

/** Prescriptions and lab results from clinics this account booked through. */
export function MyRecords({ profiles }: { profiles: PatientProfile[] }) {
  const [data, setData] = useState<PortalRecords | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<RecordVisit | null>(null);
  const [ordering, setOrdering] = useState<{ kind: OrderKind; visit: RecordVisit } | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    let alive = true;
    bookingApi.records().then(r => { if (alive) setData(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load records'); });
    return () => { alive = false; };
  }, []);

  const name = (id: string | null) => profiles.find(p => p.id === id)?.name ?? '';
  const visits = (data?.visits ?? []).filter(v => !filter || v.profileId === filter);
  const labs = (data?.labs ?? []).filter(l => !filter || l.profileId === filter);

  async function openReport(id: string) {
    try {
      const { reportDataUrl } = await bookingApi.labReport(id);
      const blob = await (await fetch(reportDataUrl)).blob();
      window.open(URL.createObjectURL(blob), '_blank');
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not open the report'); }
  }

  return (
    <section className="card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><FileText className="w-5 h-5 text-teal-600" /> My records</h2>
        {profiles.length > 1 && (
          <select className="input !w-auto !py-1.5 text-sm" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Family member">
            <option value="">Everyone</option>
            {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data && !error && <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500" /></div>}
      {data && visits.length === 0 && labs.length === 0 && (
        <p className="text-sm text-slate-500">Prescriptions and lab reports appear here after a visit you booked through your account.</p>
      )}
      {data && data.clinics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {data.clinics.filter(c => !filter || c.profileId === filter).map(c => (
            <span key={c.patientId} className="text-[11px] rounded-full bg-slate-100 text-slate-600 px-2 py-0.5">{name(c.profileId) || 'Patient'} · {c.clinicName} · <b className="font-mono">{c.mrn}</b></span>
          ))}
        </div>
      )}

      {visits.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1">Prescriptions</h3>
          <div className="divide-y divide-slate-100">
            {visits.map(v => (
              <div key={v.id} className="py-1.5">
                <button type="button" onClick={() => setOpen(v)} className="w-full text-left py-1 flex items-center gap-3 hover:bg-slate-50 rounded-lg px-1">
                  <FileText className="w-5 h-5 text-slate-400 flex-none" />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{v.diagnosis || v.chiefComplaint || 'Consultation'}</div>
                    <div className="text-xs text-slate-500 truncate">{dayLabel(v.date)} · {v.doctorName}{name(v.profileId) ? ` · ${name(v.profileId)}` : ''}</div>
                  </div>
                  <span className="text-xs font-semibold text-teal-700 flex-none">View</span>
                </button>
                {(v.drugs.length > 0 || v.investigation.trim()) && (
                  <div className="flex flex-wrap gap-2 pl-9 pt-1">
                    {v.drugs.length > 0 && (
                      <button type="button" className="text-xs font-semibold rounded-lg border border-teal-200 bg-teal-50 text-teal-800 px-2.5 py-1 hover:bg-teal-100"
                        onClick={() => setOrdering({ kind: 'pharmacy', visit: v })}>💊 Order medicines</button>
                    )}
                    {v.investigation.trim() && (
                      <button type="button" className="text-xs font-semibold rounded-lg border border-violet-200 bg-violet-50 text-violet-800 px-2.5 py-1 hover:bg-violet-100"
                        onClick={() => setOrdering({ kind: 'lab', visit: v })}>🧪 Book these tests</button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {labs.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1">Lab tests</h3>
          <div className="divide-y divide-slate-100">
            {labs.map(l => (
              <div key={l.id} className="py-2.5 flex gap-3">
                <FlaskConical className="w-5 h-5 text-slate-400 flex-none mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900">{l.testName}
                    <span className={cn('ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full', l.result || l.params?.length || l.hasReport ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800')}>
                      {l.result || l.params?.length || l.hasReport ? 'Result ready' : 'Awaiting result'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">{dayLabel(l.orderedAt)}{name(l.profileId) ? ` · ${name(l.profileId)}` : ''}{l.labName ? ` · ${l.labName}` : ''}</div>
                  {l.result && <div className="text-sm text-slate-800 mt-0.5">{l.result} {l.unit}{l.refRange ? <span className="text-xs text-slate-500"> (normal {l.refRange})</span> : null}</div>}
                  {l.params && l.params.length > 0 && (
                    <div className="text-xs text-slate-700 mt-1 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-0.5">
                      {l.params.filter(p => p.value).map(p => <div key={p.name}><span className="text-slate-500">{p.name}:</span> <b>{p.value}</b> {p.unit}</div>)}
                    </div>
                  )}
                  {l.hasReport && <button type="button" className="text-xs font-semibold text-teal-700 mt-1" onClick={() => openReport(l.id)}>Open report</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {ordering && (
        <OrderSheet kind={ordering.kind} visit={ordering.visit} onClose={() => setOrdering(null)}
          defaultPhone={profiles.find(p => p.id === ordering.visit.profileId)?.phone || profiles.find(p => p.relation === 'self')?.phone || ''} />
      )}
      {open && (() => {
        const who = profiles.find(p => p.id === open.profileId);
        const fallbackPatient = {
          name: who?.name ?? '', age: who?.age ?? null, gender: who?.sex ?? '', allergies: who?.allergies ?? [],
          mrn: data?.clinics.find(c => c.profileId === open.profileId)?.mrn ?? '',
        };
        return <IssuedPrescription visit={open} fallbackPatient={fallbackPatient}
          issuer={open.doctorId != null ? data?.issuers?.[String(open.doctorId)] : undefined} onClose={() => setOpen(null)} />;
      })()}
    </section>
  );
}

/**
 * The prescription exactly as the doctor issued it: the doctor's own pad,
 * clinic letterhead, signature and QR — the same component the doctor prints.
 */
export function IssuedPrescription({ visit: v, issuer, fallbackPatient, onClose }: {
  visit: RecordVisit; issuer?: PrescriptionIssuer; fallbackPatient: RecordVisit['patient']; onClose: () => void;
}) {
  const pad = { ...DEFAULT_PAD, ...(issuer?.pad ?? { doctorName: v.doctorName, degrees: v.degrees, specialty: v.specialty, regNumber: v.regNumber }) };
  // Built from the summary fields if the server didn't send the full printed visit.
  const printed = (v.printed ?? {
    chiefComplaint: v.chiefComplaint, diagnosis: v.diagnosis, secondaryDx: v.secondaryDx, drugs: v.drugs,
    vitalsSnapshot: v.vitals ?? undefined, investigation: v.investigation, advice: v.advice, followUp: v.followUp,
    referral: v.referral ?? undefined, consultationType: v.consultationType,
  }) as Partial<VisitRecord>;
  return (
    <PrintPreview
      patient={v.patient ?? fallbackPatient}
      draft={visitToPrintDraft(printed)}
      pad={pad}
      vaccines={visitVaccines(printed)}
      procedures={visitProcedures(printed)}
      visitDate={v.date}
      revisedAt={v.revisedAt ?? undefined}
      clinicName={v.printClinicName || undefined}
      clinicAddress={v.clinicAddress || undefined}
      clinicPhone={v.clinicPhone || undefined}
      issuer={{ org: issuer?.org ?? null, eSignUrl: issuer?.eSignUrl ?? '', bookingUrl: issuer?.bookingUrl ?? '' }}
      patientCopy
      onClose={onClose}
    />
  );
}

const CARE_STATUS: Record<CareRequest['status'], [string, string]> = {
  open: ['Waiting for a doctor', 'bg-amber-50 text-amber-800'],
  accepted: ['Accepted', 'bg-emerald-50 text-emerald-700'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-500'],
  expired: ['No doctor accepted', 'bg-slate-100 text-slate-500'],
};

/** Requests sent to nearby doctors, and who accepted. */
export function MyCareRequests() {
  const [list, setList] = useState<CareRequest[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => careApi.mine().then(r => { if (alive) setList(r); }).catch(() => { if (alive) setList(l => l ?? []); });
    load();
    // A doctor may accept while the page is open.
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  async function cancel(r: CareRequest) {
    if (!window.confirm('Withdraw this request?')) return;
    setBusy(r.id);
    try { await careApi.cancel(r.id); setList(xs => xs?.map(x => x.id === r.id ? { ...x, status: 'cancelled' } : x) ?? null); }
    catch (e) { window.alert(e instanceof Error ? e.message : 'Could not cancel'); }
    finally { setBusy(null); }
  }

  if (!list || list.length === 0) return null;
  // Active (waiting / accepted) first; the rest — cancelled, expired, old — folded under "Earlier".
  const active = list.filter(r => r.status === 'open' || (r.status === 'accepted' && r.date >= today()));
  const earlier = list.filter(r => !active.includes(r)).slice(0, 15);
  const modeLabel = (r: CareRequest) => (r.mode === 'phone' ? 'Phone call' : r.mode === 'video' ? 'Video call' : 'At the clinic');
  const ModeIcon = ({ r }: { r: CareRequest }) => (r.mode === 'phone' ? <Phone className="w-3.5 h-3.5" /> : r.mode === 'video' ? <Video className="w-3.5 h-3.5" /> : <MapPin className="w-3.5 h-3.5" />);

  const row = (r: CareRequest, compact = false) => (
    <div key={r.id} className={cn('flex gap-3', compact ? 'py-2' : 'py-3')}>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600"><ModeIcon r={r} /> {modeLabel(r)}</span>
          <span className="font-semibold text-slate-900">{r.specialty || 'Any doctor'}</span>
          <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full', CARE_STATUS[r.status][1])}>{CARE_STATUS[r.status][0]}</span>
        </div>
        <div className="text-xs text-slate-600">{r.complaint} · for {r.patientName}</div>
        {!compact && <div className="text-xs text-slate-500">{dayLabel(r.date)} · {CARE_WINDOWS.find(([w]) => w === r.window)?.[1]}{r.status === 'open' ? ` · sent to ${r.sentTo} doctor${r.sentTo === 1 ? '' : 's'}` : ''}</div>}
        {r.accepted && !compact && (
          <div className="mt-1.5 rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2 text-sm">
            <div><b>{r.accepted.doctorName}</b>{r.accepted.specialty ? ` · ${r.accepted.specialty}` : ''} {r.mode === 'phone' ? 'will call you' : r.mode === 'video' ? 'will see you on video' : 'will see you'} at <b>{time12(r.accepted.time)}</b></div>
            {(r.mode ?? 'clinic') === 'clinic' && <div className="text-xs text-slate-600">{r.accepted.clinicName}{r.accepted.clinicAddress ? `, ${r.accepted.clinicAddress}` : ''}</div>}
            {r.mode === 'phone' && <div className="text-xs text-slate-600">On your registered mobile number — keep your phone with you.</div>}
            <div className="flex flex-wrap gap-3 mt-1">
              {r.mode === 'video' && r.meetingLink && (
                <a href={r.meetingLink} target="_blank" rel="noreferrer" className="btn-primary btn-sm" title="If it says the meeting hasn't started, keep the page open — it starts when the doctor joins"><Video className="w-3.5 h-3.5" /> Join video call</a>
              )}
              {r.accepted.clinicPhone && <a href={`tel:${r.accepted.clinicPhone}`} className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1"><Phone className="w-3 h-3" />Call clinic</a>}
              {(r.mode ?? 'clinic') === 'clinic' && (r.accepted.lat != null || r.accepted.clinicAddress) && (
                <a target="_blank" rel="noreferrer" className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1"
                  href={r.accepted.lat != null ? `https://www.google.com/maps?q=${r.accepted.lat},${r.accepted.lng}` : `https://www.google.com/maps/search/${encodeURIComponent(`${r.accepted.clinicName} ${r.accepted.clinicAddress}`)}`}>
                  <MapPin className="w-3 h-3" />Directions
                </a>
              )}
            </div>
          </div>
        )}
      </div>
      {r.status === 'open' && (
        <Link to={`/patient/ask?watch=${r.id}`} className="self-start text-xs font-semibold text-teal-700 whitespace-nowrap">Live status</Link>
      )}
      {r.status === 'open' && (
        <button type="button" className="self-start text-xs font-semibold text-red-600" disabled={busy === r.id} onClick={() => cancel(r)}>
          {busy === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Withdraw'}
        </button>
      )}
    </div>
  );

  return (
    <section className="card p-4 sm:p-5">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-teal-600" /> Consult requests</h2>
      {active.length > 0
        ? <div className="divide-y divide-slate-100">{active.map(r => row(r))}</div>
        : <p className="text-sm text-slate-500 mt-1">No requests waiting. <Link to="/patient/ask" className="text-teal-700 font-semibold">Consult a doctor</Link></p>}
      {earlier.length > 0 && (
        <details className="mt-2">
          <summary className="text-xs font-semibold text-slate-500 cursor-pointer">Earlier ({earlier.length})</summary>
          <div className="divide-y divide-slate-100">{earlier.map(r => row(r, true))}</div>
        </details>
      )}
    </section>
  );
}

/** After a phone / video consult: pay the doctor, then the prescription arrives. */
export function PaymentsDue() {
  const [list, setList] = useState<PaymentDue[] | null>(null);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => paymentsApi.due().then(r => { if (alive) setList(Array.isArray(r) ? r : []); }).catch(() => {});
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  async function paid(p: PaymentDue) {
    setBusy(p.appointmentId);
    try {
      await paymentsApi.reportPaid(p.appointmentId, refs[p.appointmentId] ?? '');
      setList(xs => xs?.map(x => x.appointmentId === p.appointmentId ? { ...x, status: 'reported', ref: refs[p.appointmentId] ?? '' } : x) ?? null);
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(null); }
  }

  if (!list || list.length === 0) return null;
  return (
    <section className="card p-4 sm:p-5 border-2 border-amber-300 bg-amber-50/40 space-y-3">
      <h2 className="font-bold text-slate-900">💳 Payment due — your prescription is ready</h2>
      {list.map(p => (
        <div key={p.appointmentId} className="rounded-xl bg-white border border-amber-200 p-3 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900">{p.doctorName} · {p.mode === 'phone' ? 'Phone' : 'Video'} consultation</div>
              <div className="text-xs text-slate-500">{dayLabel(p.date)} · for {p.patientName}</div>
            </div>
            <div className="text-xl font-black text-slate-900">₹{p.amount}</div>
          </div>
          {p.status === 'reported' ? (
            <p className="text-sm text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2">
              ✓ You told the doctor you've paid{p.ref ? ` (ref ${p.ref})` : ''}. The prescription appears in My records as soon as they confirm.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                {p.upiId && (
                  <a href={upiLink(p)} className="btn-primary">Pay ₹{p.amount} by UPI</a>
                )}
                {p.qrUrl && <img src={p.qrUrl} alt="Doctor's UPI QR code" className="w-28 h-28 rounded-lg border border-slate-200 object-contain bg-white" />}
                {p.upiId && <span className="text-xs text-slate-500">UPI ID: <b className="font-mono">{p.upiId}</b></span>}
                {!p.upiId && !p.qrUrl && <span className="text-sm text-slate-600">Pay the doctor as they told you on the call, then tap below.</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input className="input !w-56 !py-1.5 text-sm" placeholder="UPI reference / UTR (optional)" value={refs[p.appointmentId] ?? ''}
                  onChange={e => setRefs(r => ({ ...r, [p.appointmentId]: e.target.value }))} aria-label="Payment reference" />
                <button type="button" className="btn-secondary btn-sm" disabled={busy === p.appointmentId} onClick={() => paid(p)}>
                  {busy === p.appointmentId ? <Loader2 className="w-4 h-4 animate-spin" /> : "I've paid"}
                </button>
              </div>
            </>
          )}
        </div>
      ))}
    </section>
  );
}
