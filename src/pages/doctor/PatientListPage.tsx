import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, UserPlus, FileSpreadsheet, CheckCircle2, IdCard } from 'lucide-react';
import { ContactButtons } from '@/components/ContactButtons';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore } from '@/store/usePadStore';
import { StatusBadge } from '@/components/ui/Badge';
import { localDate } from '@/lib/utils';
import type { PatientStatus } from '@/types';
import { showMrn, mrnMatches } from '@/lib/mrn';
import { HealthIdConnect, healthIdMatches, normHealthId } from '@/components/patient/HealthIdConnect';
import { canTreat } from '@/lib/ipd';
import { useBedLabel } from '@/lib/useClinicLocations';
import { drugWithDose } from '@/lib/rxCourse';

type Filter = 'all' | PatientStatus;

function exportToCSV(
  patients: ReturnType<typeof useAppStore.getState>['patients'],
  visits: ReturnType<typeof useAppStore.getState>['visits'],
  vitals: ReturnType<typeof useAppStore.getState>['vitals'],
) {
  const headers = [
    'MRN', 'Name', 'Age', 'Gender', 'Phone', 'Email', 'Blood Group',
    'Status', 'Priority',
    'Ward', 'Bed', 'Admit Date',
    'Death Date', 'Death Cause',
    'Diagnosis', 'Allergies',
    'Insurance', 'Attending Doctor', 'Assigned Nurse',
    // Latest vitals
    'Latest Vitals Date', 'BP', 'Pulse', 'Temp (°C)', 'SpO2 (%)', 'RR', 'Weight (kg)', 'Height (cm)', 'Sugar (mg/dL)',
    // Most recent visit
    'Last Visit Date', 'Chief Complaint', 'HOPI / History',
    'Examination', 'Assessment / Diagnosis', 'ICD Code',
    'Medications', 'Advice', 'Follow-Up', 'Referral',
    'Vaccines', 'Procedures', 'Private Note',
  ];

  function esc(v: unknown): string {
    if (v == null || v === '') return '';
    const s = String(v).replace(/"/g, '""');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s}"` : s;
  }

  const rows = patients.map(p => {
    const pVitals = (vitals[p.id] ?? [])[0];
    const pVisits = visits[p.id] ?? [];
    const lastVisit = pVisits[0]; // newest first

    const meds = lastVisit?.drugs?.map(d =>
      `${drugWithDose(d.drug, d.dose)} ${d.route} ${d.frequency} × ${d.duration}`
    ).join('; ') ?? '';

    const vaccines = lastVisit?.vaccines?.map(v => `${v.name} (${v.givenDate})`).join('; ') ?? '';
    const procedures = lastVisit?.procedures?.map(pr => pr.name).join('; ') ?? '';

    const referral = lastVisit?.referral
      ? `${lastVisit.referral.specialty} – ${lastVisit.referral.reason} (${lastVisit.referral.urgency})`
      : '';

    return [
      p.mrn, p.name, p.age, p.gender === 'M' ? 'Male' : p.gender === 'F' ? 'Female' : 'Other',
      p.phone ?? '', p.email ?? '', p.bloodGroup ?? '',
      p.status, p.priority,
      p.ward ?? '', p.bed ?? '', p.admitDate ?? '',
      p.deathDate ?? '', p.deathCause ?? '',
      p.diagnosis ?? '', (p.allergies ?? []).join(', '),
      p.insurance ?? '', p.attendingDoctor ?? '', p.assignedNurseName ?? '',
      // vitals
      pVitals ? new Date(pVitals.time).toLocaleString('en-IN') : '',
      pVitals?.bp ?? '', pVitals?.pulse ?? '', pVitals?.temp ?? '',
      pVitals?.spo2 ?? '', pVitals?.rr ?? '', pVitals?.weight ?? '', pVitals?.height ?? '', pVitals?.sugar ?? '',
      // visit
      lastVisit ? new Date(lastVisit.date).toLocaleString('en-IN') : '',
      lastVisit?.chiefComplaint ?? '',
      lastVisit?.hopi ?? '',
      lastVisit?.generalExam ?? '',
      lastVisit?.diagnosis ?? '',
      lastVisit?.icdCode ?? '',
      meds, lastVisit?.advice ?? '', lastVisit?.followUp ?? '', referral,
      vaccines, procedures, lastVisit?.privateNote ?? '',
    ].map(esc).join(',');
  });

  const csv = '﻿' + [headers.map(esc).join(','), ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vyasa-patients-${localDate()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PatientListPage() {
  const bedOf = useBedLabel();
  const { patients, visits, vitals, appointments, openQuickRegister } = useAppStore();
  const { user } = useAuthStore();
  const { clinics } = usePadStore();
  // Rounds and consultations are for doctors; the admin and desk staff view.
  const treats = canTreat(user?.role);

  // Lookup: patient → clinic name (direct clinicId first, then from appointments)
  const patientClinic = (p: { id: string; clinicId?: string }): string => {
    if (p.clinicId) {
      const name = clinics.find(c => c.id === p.clinicId)?.name;
      if (name) return name;
    }
    const apt = appointments
      .filter(a => a.patientId === p.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (apt?.clinicName) return apt.clinicName;
    if (apt?.clinicId) return clinics.find(c => c.id === apt.clinicId)?.name ?? '—';
    return '—';
  };
  const [search, setSearch] = useState('');
  // Opened with a Health ID (the card's emergency page, a scan, or the top search): /app/connect?hid=VY-…
  const [params] = useSearchParams();
  const qrId = params.get('hid') ?? '';
  const [byHealthId, setByHealthId] = useState(!!qrId);
  const navigate = useNavigate();
  // Already a patient here: straight to their record (no need to ask for their mobile number).
  const known = qrId ? patients.find(p => p.healthId && p.healthId === normHealthId(qrId)) : undefined;
  useEffect(() => { if (known) navigate(`/app/patients/${known.id}`, { replace: true }); }, [known, navigate]);
  const [filter, setFilter] = useState<Filter>('all');
  const [clinicFilter, setClinicFilter] = useState<string>('all');

  const filtered = patients.filter(p => {
    const matchSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      mrnMatches(p.mrn, search) ||
      healthIdMatches(p.healthId, search) ||
      (p.diagnosis || '').toLowerCase().includes(search.toLowerCase()) ||
      (search.replace(/\D/g, '').length >= 4 && (p.phone ?? '').replace(/\D/g, '').includes(search.replace(/\D/g, '')));
    const matchFilter = filter === 'all' || p.status === filter;
    const matchClinic = clinicFilter === 'all' || p.clinicId === clinicFilter;
    return matchSearch && matchFilter && matchClinic;
  }).sort((a, b) => {
    const aDate = (visits[a.id] ?? [])[0]?.date ?? '';
    const bDate = (visits[b.id] ?? [])[0]?.date ?? '';
    if (bDate && !aDate) return 1;
    if (aDate && !bDate) return -1;
    return bDate.localeCompare(aDate);
  });

  const counts: Record<string, number> = {
    all: patients.length,
    IPD: patients.filter(p => p.status === 'IPD').length,
    OPD: patients.filter(p => p.status === 'OPD').length,
    Critical: patients.filter(p => p.status === 'Critical').length,
    Discharged: patients.filter(p => p.status === 'Discharged').length,
    Deceased: patients.filter(p => p.status === 'Deceased').length,
    Referred: patients.filter(p => p.status === 'Referred').length,
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="page-title">Patients</h1>
          <p className="page-subtitle">{patients.length} patients · {patients.filter(p => p.status === 'IPD').length} admitted</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => exportToCSV(patients, visits, vitals)}
            className="btn-secondary flex items-center gap-2 hidden sm:flex"
            title="Export all patients to Excel/CSV"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export
          </button>
          {/* A patient with the Vyasa app: their Health ID opens (or makes) their record here. */}
          <button onClick={() => setByHealthId(true)} className="btn-secondary flex items-center gap-2" title="Open a patient by their Vyasa Health ID">
            <IdCard className="w-4 h-4" />
            <span className="hidden sm:inline">Vyasa Health ID</span><span className="sm:hidden">Vyasa ID</span>
          </button>
          {/* Primary: opens unified QuickRegisterModal (with payment + slip) */}
          <button
            onClick={openQuickRegister}
            className="btn-primary flex items-center gap-2 flex-1 sm:flex-none"
          >
            <UserPlus className="w-4 h-4" />
            Register Patient
          </button>
          {/* Mobile: export icon only */}
          <button
            onClick={() => exportToCSV(patients, visits, vitals)}
            className="btn-secondary p-2 sm:hidden"
            title="Export CSV"
          >
            <FileSpreadsheet className="w-4 h-4" />
          </button>
        </div>
      </div>

      {byHealthId && !known && (
        <HealthIdConnect initialId={qrId} onClose={() => setByHealthId(false)} onDone={p => { setByHealthId(false); navigate(`/app/patients/${p.id}`); }} />
      )}

      {/* Filters */}
      <div className="card p-4 mb-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Name, MRN, Vyasa ID or mobile…"
              className="input pl-9"
            />
          </div>
          {clinics.length > 1 && (
            <select
              value={clinicFilter}
              onChange={e => setClinicFilter(e.target.value)}
              className="input text-sm py-1.5 px-3 w-auto min-w-[140px]"
            >
              <option value="all">All Clinics</option>
              {clinics.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
          <div className="flex gap-2 flex-wrap overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
            {(['all', 'IPD', 'OPD', 'Critical', 'Discharged', 'Referred', 'Deceased'] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f as Filter)}
                className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`}
              >
                {f === 'all' ? 'All' : f}
                <span className={`ml-1 px-1.5 py-0 rounded-full text-[10px] ${filter === f ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {counts[f] ?? 0}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Mobile card view (< md) ── */}
      <div className="md:hidden space-y-3">
        {filtered.map(p => {
          const lastVisit = (visits[p.id] ?? [])[0];
          const todayStr = localDate();
          const consultedToday = (visits[p.id] ?? []).some(v => v.date.startsWith(todayStr));
          return (
            <div key={p.id} className="mobile-patient-card">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-teal-500/10 flex items-center justify-center text-teal-700 text-sm font-bold flex-shrink-0">
                  {p.name.split(' ').map(w => w[0]).join('').slice(0, 2)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-900">{p.name}</span>
                    <span className="text-xs text-slate-400">{p.age}y {p.gender === 'M' ? '♂' : p.gender === 'F' ? '♀' : '⚧'}</span>
                    {p.priority === 'Critical' && (
                      <span className="text-[10px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full">Critical</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 font-mono">{showMrn(p.mrn)}</div>
                  {(lastVisit?.chiefComplaint || p.diagnosis) && (
                    <div className="text-xs text-slate-500 mt-0.5 truncate">{lastVisit?.chiefComplaint || p.diagnosis}</div>
                  )}
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <StatusBadge status={p.status} />
                    {(p.ward || p.bed) && <span className="text-xs text-slate-400">{bedOf(p)}</span>}
                  </div>
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <ContactButtons phone={p.phone} name={p.name} from={user?.name} />
                <Link to={`/app/patients/${p.id}`} className="btn-secondary btn-sm flex-1 justify-center">View</Link>
                {treats && (p.status === 'IPD' || p.status === 'Critical') && (
                  <Link to={`/app/consult/${p.id}`} className="btn-primary btn-sm flex-1 justify-center">Take Round</Link>
                )}
                {treats && p.status === 'OPD' && (
                  consultedToday ? (
                    <Link to={`/app/consult/${p.id}`}
                      className="flex-1 inline-flex items-center justify-center gap-1 text-xs bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1.5 rounded-lg font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> Edit Consult
                    </Link>
                  ) : (
                    <Link to={`/app/consult/${p.id}`} className="btn-primary btn-sm flex-1 justify-center">Consult</Link>
                  )
                )}
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="text-center py-12 text-slate-400 text-sm">No patients found</div>
        )}
      </div>

      {/* ── Desktop table (≥ md) — 5 merged columns, no horizontal scroll ── */}
      <div className="hidden md:block table-wrapper">
        <table className="data-table w-full table-fixed">
          <colgroup>
            <col className="w-[26%]" />
            <col className="w-[12%]" />
            <col className="w-[14%] hidden lg:table-column" />
            <col />
            {/* Call · WhatsApp · View · Consult */}
            <col className="w-[240px]" />
          </colgroup>
          <thead>
            <tr>
              <th>Patient</th>
              <th>Status</th>
              <th className="hidden lg:table-cell">Last Visit</th>
              <th>Diagnosis / Complaint</th>
              <th className="text-right pr-4"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(p => {
              const lastVisit = (visits[p.id] ?? [])[0];
              const todayStr = localDate();
              const consultedToday = (visits[p.id] ?? []).some(v => v.date.startsWith(todayStr));
              return (
                <tr key={p.id}>
                  {/* Patient — name + MRN + age/sex merged */}
                  <td>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-teal-500/10 flex items-center justify-center text-teal-700 text-xs font-bold flex-shrink-0">
                        {p.name.split(' ').map(w => w[0]).join('').slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 text-sm truncate">{p.name}</div>
                        <div className="text-xs text-slate-400">
                          {p.age}y {p.gender === 'M' ? '♂' : p.gender === 'F' ? '♀' : '⚧'}
                          <span className="hidden lg:inline font-mono ml-1.5">{showMrn(p.mrn)}</span>
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Status + location merged */}
                  <td>
                    <StatusBadge status={p.status} />
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {p.status === 'Deceased' && p.deathDate ? p.deathDate
                        : p.status === 'Referred' ? (p.referredHospital || 'Referred')
                        : p.ward ? bedOf(p)
                        : patientClinic(p)}
                    </div>
                  </td>

                  {/* Last visit — hidden on tablet, shown on lg */}
                  <td className="hidden lg:table-cell">
                    {lastVisit ? (
                      <div>
                        <div className="text-xs font-medium text-slate-700">
                          {new Date(lastVisit.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">{lastVisit.doctorName}</div>
                      </div>
                    ) : <span className="text-slate-400 text-xs">No visits</span>}
                  </td>

                  {/* Complaint / Dx — takes the space left; long text is cut with … (full text on hover) */}
                  <td>
                    <div className="text-sm text-slate-700 truncate" title={lastVisit?.diagnosis || lastVisit?.chiefComplaint || p.diagnosis || ''}>
                      {lastVisit?.diagnosis || lastVisit?.chiefComplaint || p.diagnosis || '—'}
                    </div>
                    {p.priority === 'Critical' && (
                      <span className="text-[10px] font-bold text-red-600">Critical</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td>
                    <div className="flex items-center gap-1.5 justify-end pr-1">
                      <ContactButtons phone={p.phone} name={p.name} from={user?.name} />
                      <Link to={`/app/patients/${p.id}`} className="btn-secondary btn-sm">View</Link>
                      {treats && (p.status === 'IPD' || p.status === 'Critical') && (
                        <Link to={`/app/consult/${p.id}`} className="btn-primary btn-sm whitespace-nowrap">Take Round</Link>
                      )}
                      {treats && p.status === 'OPD' && (
                        consultedToday ? (
                          <Link to={`/app/consult/${p.id}`}
                            className="inline-flex items-center gap-1 text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1.5 rounded-lg font-semibold whitespace-nowrap">
                            <CheckCircle2 className="w-3 h-3" /> Done
                          </Link>
                        ) : (
                          <Link to={`/app/consult/${p.id}`} className="btn-primary btn-sm whitespace-nowrap">
                            Consult
                          </Link>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div className="text-center py-12 text-slate-400 text-sm">No patients found</div>
        )}
      </div>
    </div>
  );
}

