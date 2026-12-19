import { useEffect, useMemo, useState } from 'react';
import { BedDouble, CheckCircle2, ScrollText, Search, Send } from 'lucide-react';
import { useAppStore, uid, nowIso } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { emitChatMessage } from '@/lib/socket';
import { api, isApiEnabled } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import type { NursingNote, Patient } from '@/types';
import { useBedLabel } from '@/lib/useClinicLocations';
import { healthIdMatches } from '@/components/patient/HealthIdConnect';

/** One tap adds a common line; the nurse edits or adds to it. */
const QUICK = [
  'Resting comfortably', 'Took oral feeds', 'Passed urine', 'Bowels opened', 'IV line patent',
  'Complains of pain — doctor informed', 'Fever spike — doctor informed', 'Vomited once', 'Slept well', 'Dressing changed',
];

const isAdmitted = (p: Patient) => p.status === 'IPD' || p.status === 'Critical';

// Nursing notes are for admitted patients: pick the patient (by ward and bed), write
// or tap the note, and it is saved to their file and sent to the care-team chat.
export default function NurseNotesPage() {
  const { patients, nursingNotes, setNursingNotes, showToast, addNursingNote } = useAppStore();
  const user = useAuthStore(s => s.user);
  const [patientId, setPatientId] = useState('');
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const bedOf = useBedLabel();

  const admitted = useMemo(() => patients.filter(isAdmitted)
    .sort((a, b) => Number(b.status === 'Critical') - Number(a.status === 'Critical') || `${a.ward ?? ''}${a.bed ?? ''}`.localeCompare(`${b.ward ?? ''}${b.bed ?? ''}`, undefined, { numeric: true })), [patients]);
  const ql = q.trim().toLowerCase();
  const shown = ql ? admitted.filter(p => [p.name, p.mrn, p.ward, p.bed].some(x => x?.toLowerCase().includes(ql)) || healthIdMatches(p.healthId, q)) : admitted;
  const picked = admitted.find(p => p.id === patientId);
  const notes = (nursingNotes[patientId] ?? []).filter(n => n.type === 'note' || !n.type).slice().sort((a, b) => b.time.localeCompare(a.time)).slice(0, 8);

  // The picked patient's earlier notes, from every nurse of the clinic.
  useEffect(() => {
    if (!patientId || !isApiEnabled()) return;
    api.get<NursingNote[]>(`/nursing-notes/patient/${patientId}`).then(rows => { if (rows.length) setNursingNotes(patientId, rows); }).catch(() => {});
  }, [patientId, setNursingNotes]);

  function addQuick(t: string) { setNote(n => (n.trim() ? `${n.trim().replace(/[.,]$/, '')}. ${t}` : t)); }

  function send() {
    if (!patientId || !note.trim()) return;
    addNursingNote({ id: uid(), patientId, time: nowIso(), by: user?.name ?? 'Nurse', type: 'note', note: note.trim() });
    emitChatMessage(patientId, `📝 ${note.trim()}`);
    showToast('Note saved and sent to the care team', 'success');
    setNote(''); setSent(true);
    setTimeout(() => setSent(false), 2500);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title flex items-center gap-2"><ScrollText className="w-6 h-6 text-teal-500" /> Nursing notes</h1>
        <p className="page-subtitle">For admitted patients — saved in their file and sent to the doctor in the care-team chat</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="card p-3 space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !pl-9" placeholder="Name, MRN, ward or bed" value={q} onChange={e => setQ(e.target.value)} aria-label="Find patient" />
          </div>
          {admitted.length === 0 && <p className="text-sm text-slate-500 p-2">No admitted patients right now.</p>}
          <ul className="space-y-1.5 max-h-[60vh] overflow-y-auto">
            {shown.map(p => (
              <li key={p.id}>
                <button type="button" onClick={() => setPatientId(p.id)}
                  className={cn('w-full text-left rounded-xl border px-3 py-2 transition-colors', p.id === patientId ? 'border-teal-500 bg-teal-50' : 'border-slate-200 hover:bg-slate-50')}>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 truncate flex-1">{p.name}</span>
                    {p.status === 'Critical' && <span className="text-[10px] font-bold uppercase rounded-full bg-red-100 text-red-700 px-2 py-0.5">Critical</span>}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1"><BedDouble className="w-3.5 h-3.5" /> {bedOf(p) || 'No bed yet'} · {p.age}y {p.gender}</div>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-4 space-y-3">
          {!picked ? <p className="text-sm text-slate-500">Choose a patient to write a note.</p> : <>
            <div>
              <div className="font-bold text-slate-900">{picked.name}</div>
              <div className="text-xs text-slate-500">{[bedOf(picked), picked.attendingDoctor].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map(t => (
                <button key={t} type="button" onClick={() => addQuick(t)} className="text-xs font-medium rounded-full border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 px-2.5 py-1">{t}</button>
              ))}
            </div>
            <textarea className="input resize-none" rows={4} value={note} onChange={e => setNote(e.target.value)}
              placeholder="Write what you observed…" aria-label="Note" />
            <div className="flex items-center justify-between">
              {sent ? <span className="text-sm text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Sent</span> : <span />}
              <button type="button" onClick={send} disabled={!note.trim()} className="btn-primary"><Send className="w-4 h-4" /> Save note</button>
            </div>
            {notes.length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Earlier notes</h3>
                <ul className="space-y-2">
                  {notes.map(n => (
                    <li key={n.id} className="text-sm"><div className="text-slate-800">{n.note}</div><div className="text-[11px] text-slate-500">{n.by} · {formatDateTime(n.time)}</div></li>
                  ))}
                </ul>
              </div>
            )}
          </>}
        </section>
      </div>
    </div>
  );
}
