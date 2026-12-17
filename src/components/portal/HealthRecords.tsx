import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, FileText, FlaskConical, Loader2, Printer } from 'lucide-react';
import { benchApi, printReportFrom } from '@/lib/labBench';
import { api } from '@/lib/api';
import { bookingApi, type OrderKind, type PatientProfile, type PortalRecords, type RecordVisit } from '@/lib/portal';
import { cn } from '@/lib/utils';
import { IssuedPrescription } from './PatientActivity';
import { OrderSheet } from './OrderSheet';
import { LabValuesTable } from './LabValuesTable';

const dayLabel = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** Prescriptions, newest first, with "Order medicines" / "Book these tests" on each. */
export function ConsultationList({ data, profiles, profileId }: { data: PortalRecords; profiles: PatientProfile[]; profileId: string | null }) {
  const [open, setOpen] = useState<RecordVisit | null>(null);
  const [ordering, setOrdering] = useState<{ kind: OrderKind; visit: RecordVisit } | null>(null);
  const visits = data.visits.filter(v => !profileId || v.profileId === profileId);
  const phoneFor = (pid: string | null) => profiles.find(p => p.id === pid)?.phone || profiles.find(p => p.relation === 'self')?.phone || '';

  if (!visits.length) {
    return <p className="text-sm text-slate-500 py-3">No consultations yet. Prescriptions appear here after a visit booked through this account.</p>;
  }
  return (
    <>
      <div className="divide-y divide-slate-100">
        {visits.map(v => (
          <div key={v.id} className="py-2.5">
            <button type="button" onClick={() => setOpen(v)} className="w-full text-left flex items-center gap-3 hover:bg-slate-50 rounded-lg px-1 py-1">
              <div className="w-11 flex-none text-center rounded-lg bg-teal-50 py-1">
                <div className="text-[10px] font-bold text-teal-700 uppercase">{new Date(v.date).toLocaleDateString('en-IN', { month: 'short' })}</div>
                <div className="text-base font-black text-slate-900 leading-none">{new Date(v.date).getDate()}</div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900 truncate">{v.diagnosis || v.chiefComplaint || 'Consultation'}</div>
                <div className="text-xs text-slate-500 truncate">{v.doctorName}{v.specialty ? ` · ${v.specialty}` : ''}{v.clinicName ? ` · ${v.clinicName}` : ''}</div>
                {v.drugs.length > 0 && <div className="text-xs text-slate-600 truncate">💊 {v.drugs.map(d => d.drug).join(', ')}</div>}
              </div>
              <span className="text-xs font-semibold text-teal-700 flex-none">View</span>
            </button>
            {(v.drugs.length > 0 || v.investigation.trim()) && (
              <div className="flex flex-wrap gap-2 pl-[3.75rem] pt-1">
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
      {ordering && <OrderSheet kind={ordering.kind} visit={ordering.visit} defaultPhone={phoneFor(ordering.visit.profileId)} onClose={() => setOrdering(null)} />}
      {open && (() => {
        const who = profiles.find(p => p.id === open.profileId);
        const fallbackPatient = {
          name: who?.name ?? '', age: who?.age ?? null, gender: who?.sex ?? '', allergies: who?.allergies ?? [],
          mrn: data.clinics.find(c => c.profileId === open.profileId)?.mrn ?? '',
        };
        return <IssuedPrescription visit={open} fallbackPatient={fallbackPatient}
          issuer={open.doctorId != null ? data.issuers?.[String(open.doctorId)] : undefined} onClose={() => setOpen(null)} />;
      })()}
    </>
  );
}

/** Lab results and uploaded reports. */
const DOC_LABEL: Record<string, string> = { lab: 'Lab report', scan: 'X-ray / scan', prescription: 'Prescription', discharge: 'Discharge papers', photo: 'Photo', other: 'Document' };

/** Reports, scans and papers the doctor added to this person's record. */
function DoctorDocuments({ data, profileId }: { data: PortalRecords; profileId: string | null }) {
  const docs = (data.documents ?? []).filter(d => !profileId || d.profileId === profileId);
  if (!docs.length) return null;
  function open(id: string) {
    const w = window.open('', '_blank');
    api.get<{ url: string }>(`/portal/records/documents/${encodeURIComponent(id)}/link`)
      .then(r => { if (w) w.location.href = r.url; else window.location.href = r.url; })
      .catch(e => { w?.close(); window.alert(e instanceof Error ? e.message : 'Could not open the document'); });
  }
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-bold text-slate-800">From your doctor</h4>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {docs.map(d => (
          <li key={d.id} className="flex items-center gap-3 px-3 py-2.5">
            <FileText className="w-5 h-5 text-teal-600 flex-none" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900 truncate">{d.title}</div>
              <div className="text-xs text-slate-500">{DOC_LABEL[d.kind] ?? 'Document'}{d.docDate ? ` · ${dayLabel(d.docDate)}` : ` · ${dayLabel(d.uploadedAt)}`}{d.uploadedBy ? ` · ${d.uploadedBy}` : ''}</div>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={() => open(d.id)}>Open</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReportList({ data, profileId }: { data: PortalRecords; profileId: string | null }) {
  const labs = data.labs.filter(l => !profileId || l.profileId === profileId);
  async function openReport(id: string) {
    try {
      const { reportDataUrl } = await bookingApi.labReport(id);
      const blob = await (await fetch(reportDataUrl)).blob();
      window.open(URL.createObjectURL(blob), '_blank');
    } catch (e) { window.alert(e instanceof Error ? e.message : 'Could not open the report'); }
  }
  const hasDocs = (data.documents ?? []).some(d => !profileId || d.profileId === profileId);
  if (!labs.length) return (
    <div className="space-y-3">
      <DoctorDocuments data={data} profileId={profileId} />
      {!hasDocs && <p className="text-sm text-slate-500 py-3">No reports yet. Results from your doctor's clinic and from labs you book through Vyasa appear here.</p>}
    </div>
  );
  return (
    <div className="space-y-3">
    <DoctorDocuments data={data} profileId={profileId} />
    <LabValuesTable labs={labs} />
    <div className="divide-y divide-slate-100">
      {labs.map(l => {
        const ready = !!(l.result || l.params?.length || l.hasReport);
        return (
          <div key={l.id} className="py-2.5 flex gap-3">
            <FlaskConical className="w-5 h-5 text-violet-500 flex-none mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-slate-900">{l.testName}
                <span className={cn('ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full', ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800')}>
                  {ready ? 'Result ready' : 'Awaiting result'}
                </span>
              </div>
              <div className="text-xs text-slate-500">{dayLabel(l.orderedAt)}{l.labName ? ` · ${l.labName}` : ''}</div>
              {l.result && <div className="text-sm text-slate-800 mt-0.5">{l.result} {l.unit}{l.refRange ? <span className="text-xs text-slate-500"> (normal {l.refRange})</span> : null}</div>}
              {l.params && l.params.length > 0 && (
                <div className="text-xs text-slate-700 mt-1 grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-0.5">
                  {l.params.filter(p => p.value).map(p => <div key={p.name}><span className="text-slate-500">{p.name}:</span> <b>{p.value}</b> {p.unit}</div>)}
                </div>
              )}
              {l.labReport && (
                <button type="button" className="btn-secondary btn-sm mt-1.5" onClick={() => {
                  void printReportFrom(() => benchApi.report({ lab: l.id }), 'vyasa').then(e => { if (e) window.alert(e); });
                }}><Printer className="w-3.5 h-3.5" /> Lab report</button>
              )}
              {l.hasReport && <button type="button" className="btn-secondary btn-sm mt-1.5" onClick={() => openReport(l.id)}><FileText className="w-3.5 h-3.5" /> Open report</button>}
            </div>
          </div>
        );
      })}
    </div>
    </div>
  );
}

/** Home page: the member's latest prescriptions and a way into their full records. */
export function RecentRecords({ data, profiles, profileId }: { data: PortalRecords | null; profiles: PatientProfile[]; profileId: string | null }) {
  if (!data) return null;
  const latest = data.visits.filter(v => !profileId || v.profileId === profileId).slice(0, 2);
  const who = profiles.find(p => p.id === profileId);
  const link = `/patient/records${profileId ? `?member=${encodeURIComponent(profileId)}` : ''}`;
  return (
    <section className="card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 mb-1">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><FileText className="w-5 h-5 text-teal-600" /> Recent prescriptions</h2>
        <Link to={link} className="text-sm font-semibold text-teal-700 inline-flex items-center">All records <ChevronRight className="w-4 h-4" /></Link>
      </div>
      {latest.length === 0 ? (
        <p className="text-sm text-slate-500">{who?.relation === 'self' || !who ? 'Your' : `${who.name.split(' ')[0]}'s`} prescriptions and reports will appear here after a visit booked through Vyasa.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {latest.map(v => (
            <Link key={v.id} to={link} className="flex items-center gap-3 py-2.5 hover:bg-slate-50 rounded-lg px-1">
              <FileText className="w-5 h-5 text-slate-400 flex-none" />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-slate-900 truncate">{v.diagnosis || v.chiefComplaint || 'Consultation'}</div>
                <div className="text-xs text-slate-500 truncate">{dayLabel(v.date)} · {v.doctorName}</div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function RecordsLoading({ error }: { error: string }) {
  return error ? <p className="text-sm text-red-600">{error}</p> : <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>;
}
