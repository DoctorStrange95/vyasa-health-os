import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Phone, Plus, UserRound, X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { showMrn } from '@/lib/mrn';
import type { Patient } from '@/types';

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

/** The patient's details, editable by the care team: name, age, sex, phone, email, blood group, allergies, area, insurance. */
export function PatientProfileEditor({ patient, onClose, focusPhone }: { patient: Patient; onClose: () => void; focusPhone?: boolean }) {
  const { upsertPatient, showToast } = useAppStore();
  const [f, setF] = useState({
    name: patient.name ?? '', age: String(patient.age ?? ''), gender: patient.gender ?? 'M', phone: patient.phone ?? '',
    email: patient.email ?? '', bloodGroup: patient.bloodGroup ?? '', allergies: (patient.allergies ?? []).join(', '),
    locality: patient.locality ?? '', insurance: patient.insurance ?? '',
  });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  function save() {
    const phone = f.phone.replace(/\D/g, '');
    if (f.name.trim().length < 2) { setErr('Enter the patient’s name'); return; }
    if (phone && phone.length !== 10 && !(phone.length === 12 && phone.startsWith('91'))) { setErr('Enter a 10-digit mobile number'); return; }
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) { setErr('Enter a valid email, or leave it empty'); return; }
    const age = Number(f.age);
    upsertPatient({
      ...patient, name: f.name.trim(), age: Number.isFinite(age) && f.age !== '' ? age : patient.age, gender: f.gender as Patient['gender'],
      phone: phone ? phone.slice(-10) : undefined, email: f.email.trim() || undefined, bloodGroup: f.bloodGroup || undefined,
      allergies: f.allergies.split(',').map(a => a.trim()).filter(Boolean), locality: f.locality.trim() || undefined, insurance: f.insurance.trim() || undefined,
    });
    showToast('Patient details saved', 'success');
    onClose();
  }
  return createPortal(
    <div className="fixed inset-0 z-[80] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><UserRound className="w-5 h-5 text-teal-600" /> Patient details</h2>
            <p className="text-xs text-slate-500">{showMrn(patient.mrn)} · the MRN stays the same</p>
          </div>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 grid grid-cols-2 gap-3">
          <label className="col-span-2 block"><span className="label">Full name</span><input className="input" value={f.name} onChange={set('name')} /></label>
          <label className="block"><span className="label">Age (years)</span><input className="input" type="number" min={0} max={120} value={f.age} onChange={set('age')} /></label>
          <label className="block"><span className="label">Sex</span>
            <select className="input" value={f.gender} onChange={set('gender')}><option value="M">Male</option><option value="F">Female</option><option value="Other">Other</option></select>
          </label>
          <label className="block"><span className="label">Mobile number</span><input className="input" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="10-digit mobile" autoFocus={focusPhone} /></label>
          <label className="block"><span className="label">Email <span className="font-normal text-slate-400">(optional)</span></span><input className="input" type="email" value={f.email} onChange={set('email')} /></label>
          <label className="block"><span className="label">Blood group</span>
            <select className="input" value={f.bloodGroup} onChange={set('bloodGroup')}><option value="">Not known</option>{BLOOD.map(b => <option key={b}>{b}</option>)}</select>
          </label>
          <label className="block"><span className="label">Area / locality</span><input className="input" value={f.locality} onChange={set('locality')} /></label>
          <label className="col-span-2 block"><span className="label">Allergies <span className="font-normal text-slate-400">(comma-separated)</span></span><input className="input" value={f.allergies} onChange={set('allergies')} placeholder="e.g. Penicillin, Sulfa" /></label>
          <label className="col-span-2 block"><span className="label">Insurance <span className="font-normal text-slate-400">(optional)</span></span><input className="input" value={f.insurance} onChange={set('insurance')} placeholder="e.g. Star Health" /></label>
          {err && <p className="col-span-2 text-sm font-semibold text-red-600">{err}</p>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={save}>Save details</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The patient's phone (tap to call) or "+ Add phone", and an edit button — for headers. */
export function PatientContactLine({ patient, compact }: { patient: Patient; compact?: boolean }) {
  const [open, setOpen] = useState<null | 'all' | 'phone'>(null);
  return (
    <>
      {patient.phone
        ? <a href={`tel:${patient.phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"><Phone className="w-3 h-3" /> {patient.phone}</a>
        : <button type="button" onClick={() => setOpen('phone')} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"><Plus className="w-3 h-3" /> Add phone</button>}
      <button type="button" onClick={() => setOpen('all')} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-teal-700" title="Edit patient details">
        <Pencil className="w-3 h-3" />{!compact && ' Edit details'}
      </button>
      {open && <PatientProfileEditor patient={patient} focusPhone={open === 'phone'} onClose={() => setOpen(null)} />}
    </>
  );
}
