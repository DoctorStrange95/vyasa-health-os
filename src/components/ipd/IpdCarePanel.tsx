import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, Clock, Loader2, Stethoscope, UserPlus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { canCoordinate, ipdApi, type CrossConsult, type HospitalDoctor, type PatientTransfer } from '@/lib/ipd';
import { freeBeds, wardsOf } from '@/lib/beds';
import { useClinicLocations } from '@/lib/useClinicLocations';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { Patient } from '@/types';

const when = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const URGENCY_STYLE = { routine: 'bg-slate-100 text-slate-600', urgent: 'bg-amber-100 text-amber-800', emergency: 'bg-red-100 text-red-700' } as const;

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">{title}</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">{children}</div>
      </div>
    </div>
  );
}

/** Ask a specialist of the hospital to see the patient — from the patient's page or mid-round. */
export function AskSpecialist({ patient, onClose, onDone }: { patient: Patient; onClose: () => void; onDone?: (c: CrossConsult) => void }) {
  const me = useAuthStore(s => s.user?.id);
  const [doctors, setDoctors] = useState<HospitalDoctor[] | null>(null);
  const [doctorId, setDoctorId] = useState(0);
  const [reason, setReason] = useState('');
  const [urgency, setUrgency] = useState<'routine' | 'urgent' | 'emergency'>('routine');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    ipdApi.doctors().then(r => setDoctors(r.doctors.filter(d => d.id !== me && d.id !== patient.attendingDoctorId))).catch(() => setDoctors([]));
  }, [me, patient.attendingDoctorId]);
  async function send() {
    setBusy(true); setErr('');
    try { const c = await ipdApi.ask(patient.id, { specialistId: doctorId, reason: reason.trim(), urgency }); onDone?.(c); onClose(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(false); }
  }
  return (
    <Sheet title="Ask a specialist" onClose={onClose}>
      <p className="text-sm text-slate-600">{patient.name} stays under {patient.attendingDoctor || 'their consultant'}. The specialist is told at once and writes their opinion here.</p>
      <label className="block">
        <span className="label">Specialist</span>
        {!doctors ? <Loader2 className="w-5 h-5 animate-spin text-teal-500" /> : doctors.length === 0 ? <p className="text-sm text-amber-700">No other doctors in this hospital yet. The admin adds them in My Team.</p> : (
          <select className="input" value={doctorId} onChange={e => setDoctorId(Number(e.target.value))}>
            <option value={0}>Choose a doctor</option>
            {[...doctors].sort((a, b) => (a.specialty ?? '').localeCompare(b.specialty ?? '') || a.name.localeCompare(b.name)).map(d => (
              <option key={d.id} value={d.id}>{d.name}{d.specialty ? ` — ${d.specialty}` : ''}{d.department ? ` (${d.department})` : ''}</option>
            ))}
          </select>
        )}
      </label>
      <label className="block">
        <span className="label">What should they look at?</span>
        <textarea className="input resize-y" rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Chest pain since morning, ECG changes — cardiology opinion please" />
      </label>
      <div className="grid grid-cols-3 gap-1.5">
        {(['routine', 'urgent', 'emergency'] as const).map(u => (
          <button key={u} type="button" onClick={() => setUrgency(u)} className={cn('rounded-xl border-2 py-1.5 text-sm font-semibold capitalize', urgency === u ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600')}>{u}</button>
        ))}
      </div>
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || !doctorId || reason.trim().length < 3} onClick={() => { void send(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Ask for opinion
      </button>
    </Sheet>
  );
}

/** Move the patient to another consultant, ward or bed. */
function Transfer({ patient, onClose, onDone }: { patient: Patient; onClose: () => void; onDone: (p: Partial<Patient>) => void }) {
  const clinics = useClinicLocations();
  const patients = useAppStore(s => s.patients);
  const clinic = clinics.find(c => c.id === patient.clinicId) ?? clinics[0];
  const [doctors, setDoctors] = useState<HospitalDoctor[]>([]);
  const [doctorId, setDoctorId] = useState(0);
  const [ward, setWard] = useState(patient.ward ?? '');
  const [bed, setBed] = useState(patient.bed ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { ipdApi.doctors().then(r => setDoctors(r.doctors)).catch(() => {}); }, []);
  const wards = wardsOf(clinic);
  const beds = useMemo(() => freeBeds(clinic, patients, ward || undefined), [clinic, patients, ward]);
  async function go() {
    setBusy(true); setErr('');
    try {
      const r = await ipdApi.transfer(patient.id, { doctorId: doctorId || undefined, ward, bed, reason: reason.trim() });
      onDone({ attendingDoctor: r.attendingDoctor, attendingDoctorId: r.attendingDoctorId, ward: r.ward, bed: r.bed });
      onClose();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not transfer'); }
    finally { setBusy(false); }
  }
  return (
    <Sheet title="Transfer patient" onClose={onClose}>
      <p className="text-sm text-slate-600">Now: {patient.attendingDoctor || 'no consultant set'}{patient.ward ? ` · ${patient.ward}` : ''}{patient.bed ? ` · bed ${clinic?.beds?.find(b => b.id === patient.bed)?.number ?? patient.bed}` : ''}</p>
      <label className="block">
        <span className="label">New consultant</span>
        <select className="input" value={doctorId} onChange={e => setDoctorId(Number(e.target.value))}>
          <option value={0}>Keep {patient.attendingDoctor || 'as is'}</option>
          {doctors.filter(d => d.id !== patient.attendingDoctorId).map(d => <option key={d.id} value={d.id}>{d.name}{d.specialty ? ` — ${d.specialty}` : ''}</option>)}
        </select>
      </label>
      {wards.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block"><span className="label">Ward / department</span>
            <select className="input" value={ward} onChange={e => { setWard(e.target.value); setBed(''); }}>
              {wards.map(w => <option key={w} value={w}>{w}</option>)}
            </select>
          </label>
          <label className="block"><span className="label">Bed</span>
            <select className="input" value={bed} onChange={e => setBed(e.target.value)}>
              {patient.bed && ward === (patient.ward ?? '') && <option value={patient.bed}>Keep current bed</option>}
              {!patient.bed && <option value="">No bed</option>}
              {beds.map(b => <option key={b.id} value={b.id}>{b.number}{b.type ? ` (${b.type})` : ''}</option>)}
            </select>
          </label>
        </div>
      )}
      <label className="block">
        <span className="label">Reason</span>
        <textarea className="input resize-y" rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Needs cardiac care — moved to ICU under cardiology" />
      </label>
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || reason.trim().length < 3} onClick={() => { void go(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRightLeft className="w-4 h-4" />} Transfer
      </button>
    </Sheet>
  );
}

/**
 * The admitted patient's care team: their consultant, specialist opinions
 * asked for (and answered), and transfers. Doctors and the hospital admin can
 * ask a specialist and transfer; the specialist answers here.
 */
export function IpdCarePanel({ patient }: { patient: Patient }) {
  const user = useAuthStore(s => s.user);
  const { patients, setPatients, showToast } = useAppStore();
  const [data, setData] = useState<{ consults: CrossConsult[]; transfers: PatientTransfer[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [answer, setAnswer] = useState<Record<number, string>>({});
  const load = useCallback(() => { ipdApi.load(patient.id).then(setData).catch(() => setData({ consults: [], transfers: [] })); }, [patient.id]);
  useEffect(() => { load(); }, [load]);
  const coordinate = canCoordinate(user?.role);
  const admitted = patient.status === 'IPD' || patient.status === 'Critical';
  if (!admitted && !data?.consults.length && !data?.transfers.length) return null;

  async function give(c: CrossConsult) {
    try { await ipdApi.answer(c.id, (answer[c.id] ?? '').trim()); showToast('Opinion saved — the consultant is told', 'success'); load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not save', 'error'); }
  }

  return (
    <section className="card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope className="w-4 h-4 text-teal-600" /> Care team</h2>
          <p className="text-xs text-slate-500">Consultant: <b className="text-slate-700">{patient.attendingDoctor || 'not set'}</b>{patient.ward ? ` · ${patient.ward}` : ''}</p>
        </div>
        {coordinate && admitted && (
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAsking(true)}><UserPlus className="w-4 h-4" /> Ask specialist</button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setMoving(true)}><ArrowRightLeft className="w-4 h-4" /> Transfer</button>
          </div>
        )}
      </div>

      {!data ? <Loader2 className="w-5 h-5 animate-spin text-teal-500" /> : (
        <>
          {data.consults.length > 0 && (
            <ul className="space-y-2">
              {data.consults.map(c => (
                <li key={c.id} className="rounded-xl border border-slate-200 p-3 text-sm space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-slate-900">{c.specialist.name}</b>{c.specialist.specialty && <span className="text-slate-500">· {c.specialist.specialty}</span>}
                    <span className={cn('text-[10px] font-bold uppercase rounded-full px-1.5 py-0.5', URGENCY_STYLE[c.urgency])}>{c.urgency}</span>
                    <span className={cn('ml-auto inline-flex items-center gap-1 text-[11px] font-semibold', c.status === 'seen' ? 'text-emerald-700' : c.status === 'cancelled' ? 'text-slate-400' : 'text-amber-700')}>
                      {c.status === 'seen' ? <><CheckCircle2 className="w-3.5 h-3.5" /> Seen {c.seenAt ? when(c.seenAt) : ''}</> : c.status === 'cancelled' ? 'Cancelled' : <><Clock className="w-3.5 h-3.5" /> Waiting</>}
                    </span>
                  </div>
                  <div className="text-slate-600"><span className="text-slate-400">Asked by {c.requestedBy.name} · {when(c.createdAt)}:</span> {c.reason}</div>
                  {c.status === 'seen' && <div className="rounded-lg bg-emerald-50 border border-emerald-100 px-2.5 py-1.5 text-slate-800 whitespace-pre-line"><b className="text-emerald-800">Opinion:</b> {c.opinion}</div>}
                  {c.status === 'requested' && c.specialist.id === user?.id && (
                    <div className="space-y-1.5">
                      <textarea className="input resize-y text-sm" rows={3} value={answer[c.id] ?? ''} onChange={e => setAnswer(a => ({ ...a, [c.id]: e.target.value }))} placeholder="Your findings and advice. Orders go through the consultant, or write a round note." />
                      <button type="button" className="btn-primary btn-sm" disabled={(answer[c.id] ?? '').trim().length < 3} onClick={() => { void give(c); }}><CheckCircle2 className="w-4 h-4" /> Save opinion</button>
                    </div>
                  )}
                  {c.status === 'requested' && c.requestedBy.id === user?.id && (
                    <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-600" onClick={() => { void ipdApi.cancel(c.id).then(load); }}>Cancel request</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data.transfers.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Transfers</div>
              {data.transfers.map(t => (
                <div key={t.id} className="text-xs text-slate-600 flex items-start gap-1.5">
                  <ArrowRightLeft className="w-3.5 h-3.5 mt-0.5 text-slate-400 flex-none" />
                  <span>{when(t.at)} · {[t.from.doctor !== t.to.doctor && `${t.from.doctor || '—'} → ${t.to.doctor}`, t.from.ward !== t.to.ward && `${t.from.ward || '—'} → ${t.to.ward}`, t.from.bed !== t.to.bed && 'bed changed'].filter(Boolean).join(' · ')} · by {t.by}: {t.reason}</span>
                </div>
              ))}
            </div>
          )}
          {data.consults.length === 0 && data.transfers.length === 0 && <p className="text-xs text-slate-500">No specialist opinions asked for yet.</p>}
        </>
      )}

      {asking && <AskSpecialist patient={patient} onClose={() => setAsking(false)} onDone={() => { showToast('The specialist has been asked', 'success'); load(); }} />}
      {moving && <Transfer patient={patient} onClose={() => setMoving(false)} onDone={patch => { setPatients(patients.map(x => (x.id === patient.id ? { ...x, ...patch } : x))); showToast('Patient transferred', 'success'); load(); }} />}
    </section>
  );
}
