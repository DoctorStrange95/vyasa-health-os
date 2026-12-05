import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, FileText, FlaskConical, Loader2, MapPin, Phone, Printer, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { bookingApi, time12, type PatientProfile, type PortalBooking, type PortalRecords, type RecordVisit } from '@/lib/portal';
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
              <button key={v.id} type="button" onClick={() => setOpen(v)} className="w-full text-left py-2.5 flex items-center gap-3 hover:bg-slate-50 rounded-lg px-1">
                <FileText className="w-5 h-5 text-slate-400 flex-none" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{v.diagnosis || v.chiefComplaint || 'Consultation'}</div>
                  <div className="text-xs text-slate-500 truncate">{dayLabel(v.date)} · {v.doctorName}{name(v.profileId) ? ` · ${name(v.profileId)}` : ''}</div>
                </div>
                <span className="text-xs font-semibold text-teal-700 flex-none">View</span>
              </button>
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
      {open && <PrescriptionModal visit={open} patientName={name(open.profileId)} onClose={() => setOpen(null)} />}
    </section>
  );
}

function esc(s: string) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

function drugLine(d: RecordVisit['drugs'][number]) {
  return {
    name: [d.form, d.drug, d.strength].filter(Boolean).join(' '),
    how: [d.dose, d.route, d.frequency, d.duration].filter(Boolean).join(' · '),
    note: d.instructions ?? '',
  };
}

function PrescriptionModal({ visit: v, patientName, onClose }: { visit: RecordVisit; patientName: string; onClose: () => void }) {
  function print() {
    const meds = v.drugs.map((d, i) => { const x = drugLine(d); return `<tr><td>${i + 1}.</td><td><b>${esc(x.name)}</b><div>${esc(x.how)}</div>${x.note ? `<div class="m">${esc(x.note)}</div>` : ''}</td></tr>`; }).join('');
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) { window.alert('Allow pop-ups to print'); return; }
    w.document.write(`<!doctype html><html><head><title>Prescription — ${esc(v.date)}</title><style>
      body{font-family:Arial,sans-serif;margin:28px;color:#0f172a;font-size:13px} h1{font-size:18px;margin:0} .m{color:#475569;font-size:12px}
      table{width:100%;border-collapse:collapse;margin-top:6px} td{padding:5px 4px;vertical-align:top;border-bottom:1px solid #e2e8f0} h3{font-size:13px;margin:16px 0 4px}
    </style></head><body>
      <h1>${esc(v.doctorName)}</h1><div class="m">${esc([v.degrees, v.specialty].filter(Boolean).join(' · '))}${v.regNumber ? ` · Reg. ${esc(v.regNumber)}` : ''}</div>
      <div class="m">${esc(v.clinicName)}${v.clinicAddress ? `, ${esc(v.clinicAddress)}` : ''}${v.clinicPhone ? ` · ${esc(v.clinicPhone)}` : ''}</div><hr/>
      <div><b>${esc(patientName)}</b> · ${esc(new Date(v.date).toLocaleDateString('en-IN'))}${v.consultationType === 'video' ? ' · Teleconsultation' : ''}</div>
      ${v.diagnosis ? `<h3>Diagnosis</h3><div>${esc(v.diagnosis)}${v.secondaryDx ? `; ${esc(v.secondaryDx)}` : ''}</div>` : ''}
      ${meds ? `<h3>Rx</h3><table>${meds}</table>` : ''}
      ${v.investigation ? `<h3>Tests advised</h3><div>${esc(v.investigation)}</div>` : ''}
      ${v.advice ? `<h3>Advice</h3><div style="white-space:pre-wrap">${esc(v.advice)}</div>` : ''}
      ${v.followUp ? `<h3>Follow-up</h3><div>${esc(v.followUp)}</div>` : ''}
      <p class="m" style="margin-top:28px">Copy from the patient's Vyasa account</p>
      <script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  }

  return (
    <Modal open onClose={onClose} title={`Prescription · ${dayLabel(v.date)}`}
      footer={<><button onClick={onClose} className="btn-secondary"><X className="w-4 h-4" /> Close</button><button onClick={print} className="btn-primary"><Printer className="w-4 h-4" /> Print / save PDF</button></>}>
      <div className="space-y-3 text-sm">
        <div>
          <div className="font-bold text-slate-900">{v.doctorName}</div>
          <div className="text-xs text-slate-500">{[v.degrees, v.specialty, v.regNumber && `Reg. ${v.regNumber}`].filter(Boolean).join(' · ')}</div>
          <div className="text-xs text-slate-500">{v.clinicName}</div>
        </div>
        {patientName && <div className="text-xs text-slate-600">For <b>{patientName}</b>{v.consultationType === 'video' ? ' · Teleconsultation' : ''}</div>}
        {v.diagnosis && <div><div className="text-xs font-bold text-slate-500 uppercase">Diagnosis</div>{v.diagnosis}{v.secondaryDx ? `; ${v.secondaryDx}` : ''}</div>}
        {v.drugs.length > 0 && (
          <div>
            <div className="text-xs font-bold text-slate-500 uppercase">Medicines</div>
            <ol className="space-y-1.5 mt-1">
              {v.drugs.map((d, i) => { const x = drugLine(d); return (
                <li key={i} className="rounded-lg bg-slate-50 px-3 py-2"><div className="font-semibold text-slate-900">{i + 1}. {x.name}</div>
                  {x.how && <div className="text-xs text-slate-700">{x.how}</div>}{x.note && <div className="text-xs text-slate-500">{x.note}</div>}</li>
              ); })}
            </ol>
          </div>
        )}
        {v.investigation && <div><div className="text-xs font-bold text-slate-500 uppercase">Tests advised</div>{v.investigation}</div>}
        {v.advice && <div><div className="text-xs font-bold text-slate-500 uppercase">Advice</div><div className="whitespace-pre-wrap">{v.advice}</div></div>}
        {v.followUp && <div><div className="text-xs font-bold text-slate-500 uppercase">Follow-up</div>{v.followUp}</div>}
        {v.referral?.specialty && <div><div className="text-xs font-bold text-slate-500 uppercase">Referred to</div>{v.referral.specialty}{v.referral.doctorName ? ` — ${v.referral.doctorName}` : ''}</div>}
      </div>
    </Modal>
  );
}
