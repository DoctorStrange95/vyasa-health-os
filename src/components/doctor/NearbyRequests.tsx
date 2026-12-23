import { JoinLink } from '@/components/JoinLink';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Phone, X } from 'lucide-react';
import { api } from '@/lib/api';
import { time12 } from '@/lib/portal';
import { onRealtime } from '@/lib/socket';
import { Modal } from '@/components/ui/Modal';

interface NearbyRequest {
  id: number; mode?: 'clinic' | 'phone' | 'video'; age: number | null; sex: string; specialty: string; complaint: string; date: string; window: string; windowLabel: string;
  distanceKm: number | null; area: string; clinicId: string | null; clinicName: string; expiresAt: string; createdAt: string;
  /** The front desk's view: the clinic's doctors it went to (the desk accepts for one of them). */
  doctors?: { id: number; name: string }[];
}
interface Accepted { patientName: string; patientPhone: string; date: string; time: string; mode?: 'clinic' | 'phone' | 'video'; meetingLink?: string | null; callLink?: string | null }

const SEX = (s: string) => (s === 'F' ? 'Female' : s === 'M' ? 'Male' : s ? 'Other' : '');
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const DEFAULT_TIME: Record<string, string> = { morning: '10:00', afternoon: '14:00', evening: '18:00', any: '18:00' };
/** About ten minutes from now, India time, rounded to 5 minutes. */
function nowPlus10(): string {
  const t = new Date(Date.now() + 5.5 * 3_600_000 + 10 * 60_000);
  const m = Math.ceil(t.getUTCMinutes() / 5) * 5;
  const h = t.getUTCHours() + Math.floor(m / 60);
  if (h >= 24 || t.getUTCDate() !== new Date(Date.now() + 5.5 * 3_600_000).getUTCDate()) return '23:55'; // stay on today
  return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Patients near the doctor's clinics asking for a doctor of their speciality.
 * The first doctor to accept gets the visit; it becomes a confirmed booking
 * in Today's OPD with the patient's record.
 */
export function NearbyRequests({ onAccepted }: { onAccepted?: () => void }) {
  const [list, setList] = useState<NearbyRequest[]>([]);
  const [clinics, setClinics] = useState<{ id: string; name: string }[]>([]);
  const [desk, setDesk] = useState(false);
  const [accepting, setAccepting] = useState<NearbyRequest | null>(null);
  const [done, setDone] = useState<Accepted | null>(null);
  const [note, setNote] = useState('');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(n => n + 1), []);

  useEffect(() => {
    let alive = true;
    api.get<{ requests: NearbyRequest[]; clinics: { id: string; name: string }[]; desk?: boolean }>('/care-requests')
      .then(r => { if (alive) { setList(r.requests); setClinics(r.clinics); setDesk(!!r.desk); } })
      .catch(() => { /* doctors only; others simply see nothing */ });
    return () => { alive = false; };
  }, [tick]);

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30_000);
    const offNew = onRealtime('care_request', load);
    const offClosed = onRealtime('care_request_closed', load);
    return () => { clearInterval(t); offNew(); offClosed(); };
  }, [load]);

  async function decline(r: NearbyRequest) {
    setList(xs => xs.filter(x => x.id !== r.id));
    await api.post(`/care-requests/${r.id}/decline`, {}).catch(() => {});
  }

  if (!list.length && !done && !note) return null;
  return (
    <section className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3">
      <div>
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><MapPin className="w-5 h-5 text-indigo-600" /> Patients near you looking for a doctor</h2>
        <p className="text-xs text-slate-600">{desk ? "Sent to your clinic's doctors. Give the patient a time with one of them — the doctor is told at once." : 'The first doctor to accept gets the appointment. Name and phone are shown once you accept.'}</p>
      </div>
      {note && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{note}</p>}
      {done && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm flex gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-none" />
          <div className="flex-1">
            <b>{done.patientName}</b> is booked{desk ? '' : ' with you'}{done.mode === 'phone' ? ' for a phone call' : done.mode === 'video' ? ' for a video call' : ''} on {dayLabel(done.date)} at {time12(done.time)}. It is in Today's OPD on that day.
            {done.mode === 'video' && done.meetingLink && <JoinLink href={done.meetingLink} className="ml-2 text-violet-700 font-semibold">Join video</JoinLink>}
            {done.mode === 'phone' && done.callLink && !desk && <JoinLink href={done.callLink} className="ml-2 text-violet-700 font-semibold">Call in Vyasa</JoinLink>}
            {done.patientPhone && <a href={`tel:${done.patientPhone}`} className="ml-2 text-teal-700 font-semibold inline-flex items-center gap-1"><Phone className="w-3 h-3" />{done.mode === 'phone' ? 'Call patient' : done.patientPhone}</a>}
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setDone(null)}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
      )}
      {list.map(r => (
        <div key={r.id} className="rounded-xl bg-white border border-slate-200 p-3 flex flex-wrap gap-3 items-start">
          <div className="flex-1 min-w-[14rem]">
            <div className="font-semibold text-slate-900">
              {r.mode === 'phone' && <span className="mr-1.5 text-[10px] font-bold uppercase bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded">Phone</span>}
              {r.mode === 'video' && <span className="mr-1.5 text-[10px] font-bold uppercase bg-violet-100 text-violet-800 px-1.5 py-0.5 rounded">Video</span>}
              {r.complaint}
            </div>
            <div className="text-xs text-slate-600">{[r.age != null ? `${r.age} yrs` : '', SEX(r.sex), r.specialty].filter(Boolean).join(' · ')}</div>
            {desk && r.doctors?.length ? <div className="text-xs text-slate-700 mt-0.5">For {r.doctors.map(d => `Dr. ${d.name.replace(/^\s*dr\.?\s*/i, '')}`).join(' or ')}</div> : null}
            <div className="text-xs text-slate-500 mt-0.5">
              Wants: <b>{r.window === 'now' ? 'Now' : dayLabel(r.date)}</b>{r.window === 'now' ? ' (within 30 min)' : `, ${r.windowLabel.toLowerCase()}`}
              {(r.mode ?? 'clinic') === 'clinic' && <> · {r.distanceKm != null ? `about ${r.distanceKm < 1 ? '<1' : Math.round(r.distanceKm)} km from ${r.clinicName}` : `in ${r.area || 'your area'}`}</>}
            </div>
          </div>
          <div className="flex gap-2">
            {!desk && <button type="button" className="btn-secondary btn-sm" onClick={() => decline(r)}>Not now</button>}
            <button type="button" className="btn-primary btn-sm" onClick={() => { setNote(''); setAccepting(r); }}>Accept</button>
          </div>
        </div>
      ))}
      {accepting && (
        <AcceptModal request={accepting} clinics={clinics} desk={desk} onClose={() => setAccepting(null)}
          onDone={a => { setAccepting(null); setDone(a); load(); onAccepted?.(); }}
          onTaken={msg => { setAccepting(null); setNote(msg); load(); }} />
      )}
    </section>
  );
}

function AcceptModal({ request: r, clinics, desk, onClose, onDone, onTaken }: {
  request: NearbyRequest; clinics: { id: string; name: string }[]; desk: boolean; onClose: () => void; onDone: (a: Accepted) => void; onTaken: (msg: string) => void;
}) {
  const [clinicId, setClinicId] = useState(r.clinicId && clinics.some(c => c.id === r.clinicId) ? r.clinicId : clinics[0]?.id ?? '');
  const [time, setTime] = useState(() => (r.window === 'now' ? nowPlus10() : DEFAULT_TIME[r.window] ?? '18:00'));
  const remote = r.mode === 'phone' || r.mode === 'video';
  const [doctorId, setDoctorId] = useState<number>(r.doctors?.[0]?.id ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function accept() {
    if (!clinicId) { setError('Choose the clinic'); return; }
    setBusy(true); setError('');
    try {
      onDone(await api.post<Accepted>(`/care-requests/${r.id}/accept`, desk ? { doctorId, time } : { clinicId, time }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not accept';
      if (/already accepted|withdrawn/i.test(msg)) onTaken(msg); else setError(msg);
    } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title="Give this patient a time"
      footer={<><button onClick={onClose} className="btn-secondary">Cancel</button>
        <button onClick={accept} disabled={busy} className="btn-primary">{busy && <Loader2 className="w-4 h-4 animate-spin" />} Accept & book</button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-700"><b>{r.complaint}</b> · {[r.age != null ? `${r.age} yrs` : '', SEX(r.sex)].filter(Boolean).join(', ')} · {dayLabel(r.date)}, {r.windowLabel.toLowerCase()}</p>
        {desk && (r.doctors?.length ?? 0) > 0 && (
          <div>
            <label className="label">Doctor</label>
            <select className="input" value={doctorId} onChange={e => setDoctorId(Number(e.target.value))}>
              {r.doctors!.map(d => <option key={d.id} value={d.id}>Dr. {d.name.replace(/^\s*dr\.?\s*/i, '')}</option>)}
            </select>
          </div>
        )}
        <div className={remote || desk ? 'hidden' : ''}>
          <label className="label">Clinic</label>
          <select className="input" value={clinicId} onChange={e => setClinicId(e.target.value)}>
            {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Time on {dayLabel(r.date)}</label>
          <input className="input" type="time" value={time} onChange={e => setTime(e.target.value)} />
        </div>
        <p className="text-xs text-slate-500">The patient gets an email with the clinic's address and phone.{desk ? ' The doctor is told at once.' : ''} They're added to your patients with an MRN, and the prescription you write reaches their app.</p>
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </div>
    </Modal>
  );
}
