import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FileText, FlaskConical, Loader2, Pill, Printer } from 'lucide-react';
import { HealthCardFace } from '@/components/portal/HealthCardFace';
import { IssuedPrescription } from '@/components/portal/PatientActivity';
import { LabValuesTable } from '@/components/portal/LabValuesTable';
import { healthCardApi, type RecordVisit, type SharedRecord } from '@/lib/portal';
import { openFile } from '@/lib/patientFiles';
import { printDischarge } from '@/lib/dischargeDoc';

const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * A patient's full record, opened from a link they made for someone (it works only for the time
 * they chose, and they can stop it). Read-only: prescriptions, results, discharge summaries,
 * the doctor's documents and the patient's own uploads.
 */
export default function SharedRecordsPage() {
  const { token = '' } = useParams();
  const [data, setData] = useState<SharedRecord | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<RecordVisit | null>(null);
  useEffect(() => {
    healthCardApi.shared(token).then(setData).catch(e => setError(e instanceof Error ? e.message : 'These records could not be opened'));
  }, [token]);
  const alertErr = (e: unknown) => window.alert(e instanceof Error ? e.message : 'Could not open it');
  async function labReport(id: string) {
    try {
      const { reportDataUrl } = await healthCardApi.sharedLabReport(token, id);
      window.open(URL.createObjectURL(await (await fetch(reportDataUrl)).blob()), '_blank');
    } catch (e) { alertErr(e); }
  }

  const r = data?.records;
  const first = data?.person.name.split(' ')[0] ?? '';
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-2">
          <img src="/logo.svg" alt="" className="w-7 h-7 rounded-lg" />
          <div className="min-w-0">
            <div className="font-bold text-slate-900 leading-tight">Health records</div>
            <div className="text-xs text-slate-500">Shared by the patient through Vyasa{data ? ` · works till ${day(data.expiresAt)}` : ''}</div>
          </div>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        {error ? (
          <div className="card p-5 text-center"><p className="font-semibold text-slate-900">{error}</p></div>
        ) : !data || !r ? (
          <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>
        ) : (
          <>
            <div className="flex justify-center"><HealthCardFace face={data.person} /></div>

            {data.meds.length > 0 && (
              <section className="card p-4">
                <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><Pill className="w-4 h-4 text-teal-600" /> Medicines taken now</h2>
                <ul className="divide-y divide-slate-100">
                  {data.meds.map(m => (
                    <li key={m.drug} className="py-1.5 text-sm"><b className="text-slate-900">{m.drug}</b> {[m.dose, m.frequency, m.route].filter(Boolean).join(' · ')}{m.by && <span className="text-xs text-slate-500"> — {m.by}</span>}</li>
                  ))}
                </ul>
              </section>
            )}

            <section className="card p-4">
              <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-1"><FileText className="w-4 h-4 text-teal-600" /> Consultations ({r.visits.length})</h2>
              {(r.discharges ?? []).map(d => (
                <div key={d.id} className="flex items-center gap-3 rounded-xl bg-teal-50 border border-teal-100 px-3 py-2 my-2">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">Discharge: {d.finalDiagnosis || 'Hospital stay'}</div>
                    <div className="text-xs text-slate-500">{d.doc.hospital.name} · {day(d.dischargeDate)}</div>
                  </div>
                  <button type="button" className="btn-secondary btn-sm flex-none" onClick={() => { if (!printDischarge(d.doc)) window.alert('Allow pop-ups to open the summary'); }}><Printer className="w-4 h-4" /> View</button>
                </div>
              ))}
              {r.visits.length === 0 ? <p className="text-sm text-slate-500 py-2">No consultations on Vyasa yet.</p> : (
                <div className="divide-y divide-slate-100">
                  {r.visits.map(v => (
                    <button key={v.id} type="button" onClick={() => setOpen(v)} className="w-full text-left flex items-center gap-3 hover:bg-slate-50 rounded-lg px-1 py-2.5">
                      <div className="w-11 flex-none text-center rounded-lg bg-teal-50 py-1">
                        <div className="text-[10px] font-bold text-teal-700 uppercase">{new Date(v.date).toLocaleDateString('en-IN', { month: 'short' })}</div>
                        <div className="text-base font-black text-slate-900 leading-none">{new Date(v.date).getDate()}</div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{v.diagnosis || v.chiefComplaint || 'Consultation'}</div>
                        <div className="text-xs text-slate-500 truncate">{v.doctorName}{v.specialty ? ` · ${v.specialty}` : ''}{v.clinicName ? ` · ${v.clinicName}` : ''} · {new Date(v.date).getFullYear()}</div>
                        {v.drugs.length > 0 && <div className="text-xs text-slate-600 truncate">💊 {v.drugs.map(d => d.drug).join(', ')}</div>}
                      </div>
                      <span className="text-xs font-semibold text-teal-700 flex-none">View</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="card p-4 space-y-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><FlaskConical className="w-4 h-4 text-violet-600" /> Results and reports</h2>
              {r.labs.length > 0 && <LabValuesTable labs={r.labs} />}
              <div className="divide-y divide-slate-100">
                {r.labs.filter(l => l.hasReport).map(l => (
                  <div key={l.id} className="py-2 flex items-center gap-3">
                    <div className="flex-1 min-w-0"><div className="text-sm font-semibold text-slate-900">{l.testName}</div><div className="text-xs text-slate-500">{day(l.orderedAt)}{l.labName ? ` · ${l.labName}` : ''}</div></div>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => { void labReport(l.id); }}>Open report</button>
                  </div>
                ))}
                {(r.documents ?? []).map(d => (
                  <div key={d.id} className="py-2 flex items-center gap-3">
                    <div className="flex-1 min-w-0"><div className="text-sm font-semibold text-slate-900 truncate">{d.title}</div><div className="text-xs text-slate-500">From the doctor{d.docDate ? ` · ${d.docDate}` : ''}</div></div>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => { void openFile(() => healthCardApi.sharedDocLink(token, d.id)).catch(alertErr); }}>Open</button>
                  </div>
                ))}
                {data.files.map(f => (
                  <div key={f.id} className="py-2 flex items-center gap-3">
                    <div className="flex-1 min-w-0"><div className="text-sm font-semibold text-slate-900 truncate">{f.title || f.fileName}</div><div className="text-xs text-slate-500">Added by {first}{f.docDate ? ` · ${f.docDate}` : ''}</div></div>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => { void openFile(() => healthCardApi.sharedFileLink(token, f.id)).catch(alertErr); }}>Open</button>
                  </div>
                ))}
              </div>
              {!r.labs.length && !(r.documents ?? []).length && !data.files.length && <p className="text-sm text-slate-500">No results or reports yet.</p>}
            </section>
            <p className="text-xs text-slate-500 text-center">{first} shared these records with you. The link stops working on {day(data.expiresAt)}, or earlier if {first} stops it.</p>
          </>
        )}
      </main>
      {open && data && (
        <IssuedPrescription visit={open} issuer={open.doctorId != null ? r?.issuers?.[String(open.doctorId)] : undefined} onClose={() => setOpen(null)}
          fallbackPatient={{ name: data.person.name, age: data.person.age, gender: data.person.sex, allergies: data.person.allergies, mrn: '' }} />
      )}
    </div>
  );
}
