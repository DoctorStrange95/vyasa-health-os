import { useState, useEffect } from 'react';
import { usePadStore } from '@/store/usePadStore';
import { Link } from 'react-router-dom';
import { useAppStore, uid } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { emitChatMessage } from '@/lib/socket';
import { Pill, CheckCircle2, ChevronRight, ClipboardList } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Patient } from '@/types';
import { useBedLabel } from '@/lib/useClinicLocations';

// Store lookups must return the same value when nothing changed: a new [] on every
// read makes the page redraw forever (React error 185, "Maximum update depth").
const NO_IDS: string[] = [];

// Medication Administration Record — the nurse sees the doctor's active
// medicines per patient and records each dose. Doses are stored on the server,
// so every nurse and doctor sees what was given, when and by whom (and the
// care-team chat is told in real time). Giving the same medicine again within
// two hours asks for confirmation.
const RECENT_MS = 2 * 60 * 60 * 1000;
const msSince = (iso: string) => Date.now() - new Date(iso).getTime();
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

export default function NurseMARPage() {
  const bedOf = useBedLabel();
  const { patients, prescriptions, showToast, marEntries, addMAREntry, loadClinicMAR } = useAppStore();
  const user = useAuthStore(s => s.user);
  const [posting, setPosting] = useState<string>('');

  // Doses recorded by other nurses appear without reloading.
  useEffect(() => {
    void loadClinicMAR();
    const iv = setInterval(() => { if (document.visibilityState === 'visible') void loadClinicMAR(); }, 30_000);
    return () => clearInterval(iv);
  }, [loadClinicMAR]);

  useEffect(() => {
    import('@/lib/api').then(({ isApiEnabled, api }) => {
      if (isApiEnabled()) api.get<{ department?: string }>('/auth/me').then(me => setPosting(me.department || '')).catch(() => {});
    });
  }, []);

  // Medicines are given on the ward: only admitted patients (IPD or critical)
  // have a medication chart. OPD patients take their prescription home.
  const isAdmitted = (p: Patient) => p.status === 'IPD' || p.status === 'Critical';
  // Nurses assigned to particular clinics see those clinics' patients.
  const myClinicIds = usePadStore(s => s.org?.myClinicIds ?? NO_IDS);
  const inMyClinics = (p: Patient) => !myClinicIds.length || !p.clinicId || myClinicIds.includes(p.clinicId);
  const mine = posting === 'OPD' ? [] : patients.filter(p => isAdmitted(p) && inMyClinics(p));

  /** Today's records for one medicine of one patient, newest first. */
  const dosesToday = (p: Patient, med: { id: string; drug: string }) => {
    const today = new Date().toDateString();
    return (marEntries[p.id] ?? []).filter(e =>
      (e.rxId === med.id || e.drug.toLowerCase() === med.drug.toLowerCase())
      && new Date(e.givenTime ?? e.scheduledTime).toDateString() === today);
  };

  function record(p: Patient, med: { id: string; drug: string; dose?: string; route?: string }, status: 'given' | 'held' | 'refused') {
    const lastGiven = dosesToday(p, med).find(e => e.status === 'given');
    if (status === 'given' && lastGiven) {
      const ago = msSince(lastGiven.givenTime ?? lastGiven.scheduledTime);
      if (ago < RECENT_MS && !window.confirm(`${med.drug} was already given at ${timeOf(lastGiven.givenTime ?? lastGiven.scheduledTime)} by ${lastGiven.givenBy ?? 'a nurse'}. Record another dose?`)) return;
    }
    let notes = '';
    if (status !== 'given') {
      notes = window.prompt(status === 'held' ? 'Why was the dose held? (e.g. low BP, NPO)' : 'Reason the patient refused (optional)') ?? '';
      if (status === 'held' && !notes.trim()) return;
    }
    const now = new Date().toISOString();
    addMAREntry({ id: uid(), patientId: p.id, rxId: med.id, drug: med.drug, dose: med.dose ?? '', route: med.route ?? '',
      scheduledTime: now, givenTime: now, givenBy: user?.name ?? 'Nurse', status, notes: notes.trim() });
    const verb = status === 'given' ? 'Administered' : status === 'held' ? 'Held' : 'Patient refused';
    emitChatMessage(p.id, `💊 ${verb} ${med.drug}${med.dose ? ` ${med.dose}` : ''}${notes.trim() ? ` — ${notes.trim()}` : ''}`);
    showToast(`${med.drug}: ${status}`, 'success');
  }

  const withMeds = mine
    .map(p => ({ p, meds: (prescriptions[p.id] ?? []).filter((m: { status?: string }) => (m.status ?? 'active') === 'active') }))
    .filter(x => x.meds.length > 0);

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-teal-600" /> Medication MAR
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">Admitted patients only · tap a medicine to record it as given</p>
      </div>

      {withMeds.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 py-14 text-center">
          <Pill className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-400">{posting === 'OPD'
            ? 'You are posted in OPD. The medication chart is for admitted patients only.'
            : 'No admitted patient has active medicines right now.'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {withMeds.map(({ p, meds }) => (
            <div key={p.id} className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-slate-900 truncate">{p.name}</span>
                  <span className="text-xs text-slate-400">{p.age}Y/{p.gender}</span>
                  {(p.ward || p.bed) && <span className="text-xs text-slate-400">· {bedOf(p)}</span>}
                </div>
                <Link to={`/app/patients/${p.id}`} className="text-xs text-teal-600 font-semibold flex items-center gap-0.5 flex-shrink-0">
                  View <ChevronRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="divide-y divide-slate-50">
                {meds.map((m: { id: string; drug: string; dose?: string; frequency?: string; route?: string }) => {
                  const doses = dosesToday(p, m);
                  const last = doses[0];
                  const givenCount = doses.filter(d => d.status === 'given').length;
                  return (
                    <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                          <Pill className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> {m.drug}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {[m.dose, m.route, m.frequency].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        {last && (
                          <span className={cn('text-[11px] font-semibold flex items-center gap-1',
                            last.status === 'given' ? 'text-emerald-700' : 'text-amber-700')}>
                            {last.status === 'given' && <CheckCircle2 className="w-3.5 h-3.5" />}
                            {last.status === 'given' ? `Given ${givenCount > 1 ? `${givenCount}× today, last ` : ''}` : last.status === 'held' ? 'Held ' : 'Refused '}
                            {timeOf(last.givenTime ?? last.scheduledTime)} · {last.givenBy}
                          </span>
                        )}
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => record(p, m, 'held')} className="text-xs font-semibold text-slate-500 hover:text-amber-700 px-2 py-1">Hold</button>
                          <button onClick={() => record(p, m, 'refused')} className="text-xs font-semibold text-slate-500 hover:text-amber-700 px-2 py-1">Refused</button>
                          <button onClick={() => record(p, m, 'given')} className="btn-primary btn-sm flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> {givenCount ? 'Give again' : 'Given'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
