import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { api, ApiError } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { showMrn } from '@/lib/mrn';
import { ScanCardButton } from '@/components/patient/ScanHealthCard';
import type { Patient } from '@/types';

/** "vy 1234 5678", "VY12345678" → "VY-1234-5678"; '' when it isn't one. */
export function normHealthId(raw: string): string {
  const d = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = /^(?:VY)?(\d{8})$/.exec(d);
  return m ? `VY-${m[1].slice(0, 4)}-${m[1].slice(4)}` : '';
}

/** Does a search box text match this Health ID (typed with or without VY and dashes)? */
export function healthIdMatches(healthId: string | null | undefined, q: string): boolean {
  const digits = q.replace(/\D/g, '');
  return !!healthId && digits.length >= 4 && /^\s*(vy)?[\s\d-]+$/i.test(q) && healthId.replace(/\D/g, '').includes(digits);
}

/**
 * A patient who has the Vyasa app tells the clinic their Health ID and mobile number.
 * - No `patient`: opens their record here (or makes it from their profile).
 * - With `patient`: connects this existing record to them.
 * Either way what the clinic writes now shows in the patient's app, and they can send reports here.
 */
export function HealthIdConnect({ patient, initialId = '', onClose, onDone }: {
  patient?: Patient; initialId?: string; onClose: () => void; onDone: (p: Patient, created: boolean) => void;
}) {
  const [hid, setHid] = useState(initialId);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [existing, setExisting] = useState<Patient | null>(null);
  const { patients, showToast } = useAppStore();

  async function go() {
    const id = normHealthId(hid);
    if (!id) { setError('A Vyasa Health ID looks like VY-1234-5678'); return; }
    if (phone.replace(/\D/g, '').length < 10) { setError("Enter the patient's 10-digit mobile number"); return; }
    setBusy(true); setError(''); setExisting(null);
    try {
      const r = await api.post<{ patient: Patient; created: boolean }>('/patients/health-id', { healthId: id, phone, patientId: patient?.id });
      useAppStore.setState(s => ({ patients: [...s.patients.filter(x => x.id !== r.patient.id), { ...(s.patients.find(x => x.id === r.patient.id) ?? {}), ...r.patient }] }));
      showToast(patient ? 'Connected to the Vyasa app' : r.created ? `${r.patient.name} added · ${showMrn(r.patient.mrn)}` : `${r.patient.name} is already here · ${showMrn(r.patient.mrn)}`, 'success');
      onDone(r.patient, r.created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check that Health ID');
      if (e instanceof ApiError && e.code === 'has_record') setExisting(patients.find(p => p.healthId === id) ?? null);
    } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} size="sm" title={patient ? 'Connect Vyasa Health ID' : 'Open by Vyasa Health ID'}
      footer={<>
        <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => { void go(); }}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {patient ? 'Connect' : 'Open record'}
        </button>
      </>}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); void go(); }}>
        <p className="text-sm text-slate-600">
          {patient
            ? <>Connect <b>{patient.name}</b> ({showMrn(patient.mrn)}) to their Vyasa app. Their prescriptions here then show in the app, and they can send you their reports.</>
            : <>For a patient who has the Vyasa app. Their Health ID is on their Vyasa health card and the first screen of their app — or scan the card. Their record opens here — or is made from their profile — and stays connected to the app.</>}
        </p>
        <div>
          <label className="label" htmlFor="hid">Vyasa Health ID</label>
          <div className="flex gap-2">
            <input id="hid" className="input font-mono tracking-wide flex-1 min-w-0" placeholder="VY-1234-5678" autoComplete="off" autoCapitalize="characters"
              value={hid} onChange={e => setHid(e.target.value)} autoFocus={!initialId} />
            <ScanCardButton className="btn-secondary flex-none" onHealthId={id => { setHid(id); setError(''); document.getElementById('hid-phone')?.focus(); }} onError={setError} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="hid-phone">Patient's mobile number</label>
          <input id="hid-phone" className="input" inputMode="tel" placeholder="10-digit mobile" autoComplete="off"
            value={phone} onChange={e => setPhone(e.target.value)} autoFocus={!!initialId} />
          <p className="text-[11px] text-slate-500 mt-1">The number on their Vyasa app — the Health ID alone never opens anyone's details.</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {existing && (
          <button type="button" className="btn-secondary btn-sm" onClick={() => onDone(existing, false)}>Open {existing.name} · {showMrn(existing.mrn)}</button>
        )}
        <button type="submit" className="hidden" aria-hidden />
      </form>
    </Modal>
  );
}
