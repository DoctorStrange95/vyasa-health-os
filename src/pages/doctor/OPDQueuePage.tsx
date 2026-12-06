import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Stethoscope, Plus, AlertTriangle, UserPlus, CalendarCheck, RefreshCw, CheckCircle2, XCircle, ChevronRight, Phone, PlayCircle,
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { api, isApiEnabled } from '@/lib/api';
import { cn, localDate } from '@/lib/utils';
import type { AppointmentEntry, AppointmentStatus } from '@/types';
import { tempMrn } from '@/lib/mrn';

// ─── Types ────────────────────────────────────────────────────────────────────

type DisplayStatus = 'scheduled' | 'waiting' | 'in-progress' | 'completed' | 'no-show';

interface OPDItem {
  key: string;
  aptId: string | null;
  queueId: string | null;
  patientId: string;
  name: string;
  reason: string;
  time: string | null;
  clinicName: string | null;
  token: number | null;
  status: DisplayStatus;
  assignedDoctor: string | null;
  assignedNurse: string | null;
  phone?: string;
  mrn?: string;
  age?: number | null;
  gender?: string;
  checkedInAt?: string | null;
  source: 'walk-in' | 'online' | 'app' | 'registered' | 'request';
}

// The server's appointment status is the queue — the same on every device.
const FROM_SERVER: Record<string, DisplayStatus> = {
  scheduled: 'scheduled', confirmed: 'scheduled', 'checked-in': 'waiting', 'in-consult': 'in-progress', completed: 'completed', 'no-show': 'no-show',
};
function sourceOf(id: string): OPDItem['source'] {
  if (id.startsWith('BR-')) return 'request';
  if (id.startsWith('APT-WI') ) return 'walk-in';
  if (id.startsWith('BOOK-')) return 'online';
  return 'registered';
}


// ─── Main page ────────────────────────────────────────────────────────────────

export default function OPDQueuePage() {
  const {
    queue, patients, appointments, todayAvailability,
    staff, assignNurse, showToast, upsertPatient,
    openQuickRegister, refreshAppointments, addAppointment, updateAppointment,
  } = useAppStore();
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [showAddWalkin, setShowAddWalkin] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const todayDateStr = localDate();
  const avail = todayAvailability?.date === todayDateStr ? todayAvailability : null;
  const nurses = useMemo(() => staff.filter(s => s.role === 'nurse' && s.status === 'active'), [staff]);

  // ── Load & auto-refresh ───────────────────────────────────────────────────
  const doRefresh = useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try { await refreshAppointments(); } finally { if (!silent) setRefreshing(false); }
  }, [refreshAppointments]);

  useEffect(() => {
    doRefresh();
    const t = setInterval(() => { if (document.visibilityState === 'visible') doRefresh(); }, 15000);
    const onFocus = () => doRefresh();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); };
  }, [doRefresh]);

  // Clock for "waiting 12 min" — ticks in the background, not during render.
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => { const t = setInterval(() => setNow(new Date().toISOString()), 30000); return () => clearInterval(t); }, []);

  // ── Build unified OPD item list ───────────────────────────────────────────
  const admittedIds = useMemo(
    () => new Set(patients.filter(p => p.status === 'IPD').map(p => p.id)),
    [patients]
  );

  const todayApts = useMemo(() =>
    appointments
      .filter(a => a.date === todayDateStr && a.status !== 'cancelled' && !admittedIds.has(a.patientId))
      .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')),
    [appointments, todayDateStr, admittedIds]
  );

  // Booking-derived appointments may have no patient record yet; use 'apt-{id}' as the stable key
  const aptDerivedId = (a: { patientId?: string | null; id: string }) =>
    (a.patientId && a.patientId !== 'null') ? a.patientId : `apt-${a.id}`;

  const items: OPDItem[] = useMemo(() => todayApts.map(a => {
    const pid = aptDerivedId(a);
    const p = patients.find(x => x.id === pid);
    return {
      key: `apt-${a.id}`,
      aptId: a.id,
      queueId: null,
      patientId: pid,
      name: a.patientName,
      reason: a.reason ?? '',
      time: a.time ?? null,
      clinicName: a.clinicName ?? null,
      token: a.token ?? null,
      status: FROM_SERVER[a.status] ?? 'scheduled',
      assignedDoctor: a.doctorName ?? null,
      assignedNurse: p?.assignedNurseName ?? null,
      phone: a.patientPhone,
      mrn: a.mrn || p?.mrn,
      age: a.patientAge ?? p?.age ?? null,
      gender: a.patientGender ?? p?.gender,
      checkedInAt: a.checkedInAt ?? null,
      source: sourceOf(a.id),
    };
  }), [todayApts, patients]);

  // In a clinic with several doctors, a doctor sees their own patients first;
  // the manager and reception always see everyone.
  const isDoctor = user?.role === 'doctor' || user?.role === 'clinic_admin';
  const otherDoctors = items.some(i => i.assignedDoctor && i.assignedDoctor !== user?.name);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const showMineOnly = isDoctor && otherDoctors && scope === 'mine';
  // Organisations with several clinics: filter the queue by clinic.
  const clinicNames = [...new Set(items.map(i => i.clinicName).filter((n): n is string => !!n))];
  const [clinicFilter, setClinicFilter] = useState<string>('');
  const visible = items
    .filter(i => !showMineOnly || !i.assignedDoctor || i.assignedDoctor === user?.name)
    .filter(i => !clinicFilter || i.clinicName === clinicFilter);

  const scheduled   = visible.filter(i => i.status === 'scheduled');
  const waiting     = visible.filter(i => i.status === 'waiting').sort((a, b) => (a.token ?? 999) - (b.token ?? 999));
  const inProgress  = visible.filter(i => i.status === 'in-progress');
  const done        = visible.filter(i => i.status === 'completed' || i.status === 'no-show');
  const totalActive = waiting.length + inProgress.length;
  const atLimit     = avail ? totalActive >= avail.maxPatients : false;

  // ── Status actions — saved on the server, so every device sees them ─────
  function setStatus(item: OPDItem, status: AppointmentStatus) {
    if (item.aptId) updateAppointment(item.aptId, { status });
  }

  function checkIn(item: OPDItem) {
    if (atLimit) { showToast(`Queue full — max ${avail!.maxPatients} patients`, 'warning'); return; }
    setStatus(item, 'checked-in');
    showToast(`${item.name} checked in — token is being issued`, 'success');
  }

  function markNoShow(item: OPDItem) {
    setStatus(item, 'no-show');
    showToast('Marked as no-show — use Undo if that was a mistake', 'info');
  }

  function markDone(item: OPDItem) {
    setStatus(item, 'completed');
    showToast(`${item.name} marked as done`, 'success');
  }

  function undo(item: OPDItem) {
    setStatus(item, item.checkedInAt ? 'checked-in' : 'scheduled');
    showToast(`${item.name} is back in the queue`, 'info');
  }

  function addWalkin(info: { name: string; age?: number; gender?: 'M' | 'F' | 'Other'; phone?: string; email?: string; reason: string }) {
    if (atLimit) { showToast(`Queue full — max ${avail!.maxPatients} patients`, 'warning'); return; }
    const wiId = `WI${Date.now()}`;
    // A proper patient record (the server gives it an MRN) so "Consult" works from anywhere
    upsertPatient({
      id: wiId,
      name: info.name,
      age: info.age ?? 0,
      gender: info.gender ?? 'M',
      mrn: tempMrn(),
      phone: info.phone || undefined,
      email: info.email || undefined,
      status: 'OPD',
      priority: 'Stable',
      diagnosis: info.reason || undefined,
      attendingDoctor: user?.name,
      attendingDoctorId: typeof user?.id === 'number' ? user.id : undefined,
      clinicId: avail?.clinicId ?? '',
      allergies: [],
    });
    // Here now: checked in straight away; the server issues the token.
    addAppointment({
      id: `APT-WI-${Date.now()}`,
      patientId: wiId,
      patientName: info.name,
      patientAge: info.age,
      patientGender: info.gender,
      patientPhone: info.phone || undefined,
      clinicId: avail?.clinicId ?? '',
      clinicName: avail?.clinicName ?? '',
      doctorId: typeof user?.id === 'number' ? user.id : undefined,
      doctorName: user?.name ?? '',
      date: todayDateStr,
      time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }),
      reason: info.reason || 'Walk-in',
      status: 'checked-in',
      createdAt: new Date().toISOString(),
    } as AppointmentEntry);
    showToast(`${info.name} added — token is being issued`, 'success');
    setShowAddWalkin(false);
  }

  function handleAssignNurse(patientId: string, nurseId: number, nurseName: string) {
    assignNurse(patientId, nurseId, nurseName);
    showToast(`Assigned to ${nurseName}`, 'success');
  }

  // A booking with no patient record yet gets one now, tied to the appointment,
  // so the saved consultation marks this visit done on every device.
  function goConsult(item: OPDItem) {
    const exists = patients.some(p => p.id === item.patientId);
    if (!exists) {
      const apt = appointments.find(a => item.aptId === a.id);
      upsertPatient({
        id: item.patientId,
        name: item.name,
        age: apt?.patientAge ?? 0,
        gender: (apt?.patientGender as 'M' | 'F' | 'Other') ?? 'M',
        mrn: tempMrn(),
        phone: apt?.patientPhone ?? '',
        status: 'OPD',
        priority: 'Stable',
        clinicId: apt?.clinicId ?? avail?.clinicId ?? '',
        attendingDoctor: user?.name,
        attendingDoctorId: typeof user?.id === 'number' ? user.id : undefined,
        diagnosis: item.reason,
        allergies: [],
      });
      if (item.aptId && !item.aptId.startsWith('BR-')) updateAppointment(item.aptId, { patientId: item.patientId });
    }
    navigate(`/app/consult/${item.patientId}`);
  }

  // Doctor starts the consultation: the patient is "with the doctor" for everyone.
  function startConsult(item: OPDItem) {
    if (item.status === 'scheduled' && atLimit) { showToast(`Queue full — max ${avail!.maxPatients} patients`, 'warning'); return; }
    if (item.status !== 'in-progress') setStatus(item, 'in-consult');
    goConsult(item);
  }

  // Confirm a pending booking request — it becomes a scheduled appointment.
  function confirmBooking(item: OPDItem) {
    const bookingId = item.aptId?.replace('BR-', '');
    if (!bookingId || !isApiEnabled()) return;
    api.patch(`/booking-requests/${bookingId}`, { status: 'confirmed' })
      .then(() => { showToast(`${item.name} confirmed — check them in when they arrive`, 'success'); return refreshAppointments(); })
      .catch(e => showToast(e instanceof Error ? e.message : 'Could not confirm', 'error'));
  }

  // Cancel a pending booking request
  function cancelBooking(item: OPDItem) {
    const bookingId = item.aptId?.replace('BR-', '');
    if (!bookingId || !isApiEnabled()) return;
    api.patch(`/booking-requests/${bookingId}`, { status: 'cancelled' })
      .then(() => { showToast('Booking cancelled', 'info'); return refreshAppointments(); })
      .catch(e => showToast(e instanceof Error ? e.message : 'Could not cancel', 'error'));
  }

  // One list, in the order patients will be seen: waiting (by token), then booked (by time).
  const isReception = user?.role === 'receptionist';
  const next = [...waiting, ...scheduled];
  const [showDone, setShowDone] = useState(false);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-3xl">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Today's OPD</h1>
          <p className="text-sm text-slate-500">
            {inProgress.length ? `${inProgress.length} with you · ` : ''}{next.length} to see · {done.length} done
            {refreshing && <RefreshCw className="inline w-3 h-3 ml-2 animate-spin text-slate-400" />}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isReception && (
            <button onClick={openQuickRegister} className="btn-secondary btn-sm"><UserPlus className="w-4 h-4" /> Register</button>
          )}
          <button
            onClick={() => { if (atLimit) { showToast(`Queue full — max ${avail!.maxPatients} patients`, 'warning'); return; } setShowAddWalkin(true); }}
            className="btn-primary btn-sm"><Plus className="w-4 h-4" /> Walk-in</button>
        </div>
      </div>

      {(clinicNames.length > 1 || (isDoctor && otherDoctors)) && (
        <div className="flex flex-wrap gap-2">
          {clinicNames.length > 1 && (
            <div className="inline-flex flex-wrap gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Clinic">
              {['', ...clinicNames].map(n => (
                <button key={n || 'all'} type="button" aria-pressed={clinicFilter === n} onClick={() => setClinicFilter(n)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${clinicFilter === n ? 'bg-white shadow-sm text-teal-700' : 'text-slate-500'}`}>
                  {n || 'All clinics'}
                </button>
              ))}
            </div>
          )}
          {isDoctor && otherDoctors && (
            <div className="inline-flex gap-1 bg-slate-100 rounded-xl p-1" role="group" aria-label="Whose patients">
              {(['mine', 'all'] as const).map(sc => (
                <button key={sc} type="button" aria-pressed={scope === sc} onClick={() => setScope(sc)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${scope === sc ? 'bg-white shadow-sm text-teal-700' : 'text-slate-500'}`}>
                  {sc === 'mine' ? 'My patients' : 'All doctors'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {atLimit && (
        <div className="rounded-xl px-4 py-2.5 border border-red-200 bg-red-50 text-sm text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> Today's limit of {avail!.maxPatients} patients is reached.
        </div>
      )}

      {typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1' && (
        <DebugPanel todayApts={todayApts} queue={queue} items={items} todayDateStr={todayDateStr} />
      )}

      {/* With the doctor now */}
      {inProgress.map(item => (
        <div key={item.key} className="rounded-2xl border-2 border-teal-500 bg-teal-50/60 p-4 flex items-center gap-3">
          <span className="relative flex h-3 w-3 flex-none"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" /><span className="relative inline-flex rounded-full h-3 w-3 bg-teal-500" /></span>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-teal-700">With {isReception ? 'the doctor' : 'you'} now{item.token ? ` · Token ${item.token}` : ''}</div>
            <PatientLine item={item} />
          </div>
          {!isReception && (
            <div className="flex gap-2 flex-none">
              <button onClick={() => markDone(item)} className="btn-secondary btn-sm" title="Finished without a prescription">Done</button>
              <button onClick={() => goConsult(item)} className="btn-primary btn-sm"><Stethoscope className="w-4 h-4" /> Continue</button>
            </div>
          )}
        </div>
      ))}

      {/* Next — waiting first (by token), then booked (by time) */}
      <div className="card divide-y divide-slate-100">
        {next.length === 0 ? (
          <div className="p-8 text-center">
            <CalendarCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">No one waiting.</p>
            <p className="text-xs text-slate-400 mt-1">Patients who book or are registered for today appear here.</p>
          </div>
        ) : next.map(item => (
          <OPDRow key={item.key} item={item} now={now} nurses={nurses} isReception={isReception} showClinic={clinicNames.length > 1}
            onStart={() => (isReception ? checkIn(item) : startConsult(item))}
            onArrived={() => checkIn(item)} onNoShow={() => markNoShow(item)}
            onConfirm={() => confirmBooking(item)} onDecline={() => cancelBooking(item)}
            onAssignNurse={(id, name) => handleAssignNurse(item.patientId, id, name)} />
        ))}
      </div>

      {/* Done today — out of the way */}
      {done.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowDone(v => !v)} className="text-sm font-semibold text-slate-500 flex items-center gap-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Done today ({done.length})
            <ChevronRight className={cn('w-4 h-4 transition-transform', showDone && 'rotate-90')} />
          </button>
          {showDone && (
            <div className="card divide-y divide-slate-100 mt-2">
              {done.map(item => (
                <div key={item.key} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="flex-1 min-w-0"><PatientLine item={item} compact /></div>
                  <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full', item.status === 'no-show' ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700')}>
                    {item.status === 'no-show' ? 'No-show' : 'Done'}
                  </span>
                  <button onClick={() => undo(item)} className="text-xs text-slate-400 hover:text-slate-700" title="Put back in the queue">Undo</button>
                  <Link to={`/app/patients/${item.patientId}`} className="text-xs font-semibold text-teal-700">View</Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showAddWalkin && <WalkinModal onClose={() => setShowAddWalkin(false)} onAdd={addWalkin} />}
    </div>
  );
}

// ─── One patient, one line: name, MRN, age/sex, reason ──────────────────────

function PatientLine({ item, compact }: { item: OPDItem; compact?: boolean }) {
  const meta = [item.age ? `${item.age}y` : '', item.gender, item.mrn && !item.mrn.startsWith('TMP-') ? item.mrn : ''].filter(Boolean).join(' · ');
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-2 min-w-0">
        <span className={cn('font-semibold text-slate-900 truncate', compact ? 'text-sm' : '')}>{item.name}</span>
        {meta && <span className="text-xs text-slate-500 flex-none">{meta}</span>}
      </div>
      {!compact && item.reason && <div className="text-xs text-slate-500 truncate">{item.reason}</div>}
    </div>
  );
}

// ─── A row in "Next": token or time, patient, one main action ───────────────

function OPDRow({ item, now, nurses, isReception, showClinic, onStart, onArrived, onNoShow, onConfirm, onDecline, onAssignNurse }: {
  item: OPDItem; now: string; nurses: { id: number; name: string }[]; isReception: boolean; showClinic: boolean;
  onStart: () => void; onArrived: () => void; onNoShow: () => void; onConfirm: () => void; onDecline: () => void;
  onAssignNurse: (id: number, name: string) => void;
}) {
  const [menu, setMenu] = useState(false);
  const isRequest = item.source === 'request';
  const waiting = item.status === 'waiting';
  const waitMins = waiting && item.checkedInAt ? Math.max(0, Math.round((new Date(now).getTime() - new Date(item.checkedInAt).getTime()) / 60000)) : null;

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className={cn('w-12 flex-none text-center rounded-lg py-1.5',
        waiting ? 'bg-amber-50 text-amber-800' : isRequest ? 'bg-amber-50 text-amber-700' : 'bg-slate-50 text-slate-600')}>
        {waiting
          ? <><div className="text-[9px] font-bold uppercase">Token</div><div className="text-base font-black leading-none">{item.token ?? '…'}</div></>
          : <div className="text-xs font-bold">{item.time ?? '—'}</div>}
      </div>
      <div className="flex-1 min-w-0">
        <PatientLine item={item} />
        <div className="text-[11px] mt-0.5 flex flex-wrap gap-x-2">
          {waitMins != null && <span className={cn('font-semibold', waitMins >= 30 ? 'text-red-600' : 'text-amber-700')}>Waiting {waitMins} min</span>}
          {!waiting && !isRequest && <span className="text-slate-400">Booked · not arrived</span>}
          {isRequest && <span className="text-amber-700 font-semibold">Booking request — confirm?</span>}
          {item.assignedNurse && <span className="text-blue-600">Nurse: {item.assignedNurse}</span>}
          {showClinic && item.clinicName && <span className="text-slate-400">{item.clinicName}</span>}
        </div>
      </div>
      {isRequest ? (
        <div className="flex gap-1.5 flex-none">
          <button onClick={onDecline} className="btn-ghost btn-sm text-red-500" title="Decline"><XCircle className="w-4 h-4" /></button>
          <button onClick={onConfirm} className="btn-primary btn-sm">Confirm</button>
        </div>
      ) : (
        <div className="flex items-center gap-1 flex-none relative">
          {isReception && waiting
            ? <span className="text-xs font-semibold text-amber-800 px-2">{item.token ? `Token ${item.token}` : 'Issuing…'}</span>
            : <button onClick={onStart} className="btn-primary btn-sm">{isReception ? 'Check in' : <><PlayCircle className="w-4 h-4" /> Start</>}</button>}
          <button onClick={() => setMenu(m => !m)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" aria-label="More">⋯</button>
          {menu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
              <div className="absolute right-0 top-full mt-1 z-20 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-sm">
                {!waiting && !isReception && <button className="w-full text-left px-3 py-2 hover:bg-slate-50" onClick={() => { setMenu(false); onArrived(); }}>Arrived — give token</button>}
                <button className="w-full text-left px-3 py-2 hover:bg-slate-50 text-red-600" onClick={() => { setMenu(false); onNoShow(); }}>Didn't come (no-show)</button>
                {nurses.map(n => (
                  <button key={n.id} className="w-full text-left px-3 py-2 hover:bg-slate-50" onClick={() => { setMenu(false); onAssignNurse(n.id, n.name); }}>Assign nurse: {n.name}</button>
                ))}
                <Link to={`/app/patients/${item.patientId}`} className="block px-3 py-2 hover:bg-slate-50" onClick={() => setMenu(false)}>Open record</Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Debug panel (append ?debug=1 to URL) ────────────────────────────────────

function DebugPanel({ todayApts, queue, items, todayDateStr }: {
  todayApts: any[]; queue: any[]; items: OPDItem[]; todayDateStr: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border-2 border-dashed border-purple-300 bg-purple-50 p-3 text-xs font-mono">
      <button onClick={() => setOpen(v => !v)} className="w-full text-left font-bold text-purple-700 flex items-center justify-between">
        <span>🔍 OPD Debug Panel</span>
        <span className="text-[10px] text-purple-400">
          {items.length} items · {todayApts.length} apts · {queue.length} queue · today={todayDateStr}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3 overflow-x-auto">
          <div>
            <div className="text-purple-600 font-bold mb-1">Appointments ({todayApts.length})</div>
            <table className="w-full border-collapse text-[10px]">
              <thead><tr className="bg-purple-100">
                {['id','patientId','name','date','time','status'].map(h => <th key={h} className="p-1 text-left border border-purple-200">{h}</th>)}
              </tr></thead>
              <tbody>
                {todayApts.map((a, i) => (
                  <tr key={i} className={i % 2 ? 'bg-white' : 'bg-purple-50'}>
                    <td className="p-1 border border-purple-100">{a.id}</td>
                    <td className="p-1 border border-purple-100">{a.patientId ?? <span className="text-red-500">NULL</span>}</td>
                    <td className="p-1 border border-purple-100">{a.patientName}</td>
                    <td className="p-1 border border-purple-100">{a.date}</td>
                    <td className="p-1 border border-purple-100">{a.time}</td>
                    <td className="p-1 border border-purple-100">{a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <div className="text-purple-600 font-bold mb-1">Queue entries ({queue.length})</div>
            <table className="w-full border-collapse text-[10px]">
              <thead><tr className="bg-purple-100">
                {['id','patientId','name','status','token'].map(h => <th key={h} className="p-1 text-left border border-purple-200">{h}</th>)}
              </tr></thead>
              <tbody>
                {queue.map((q, i) => (
                  <tr key={i} className={i % 2 ? 'bg-white' : 'bg-purple-50'}>
                    <td className="p-1 border border-purple-100">{q.id}</td>
                    <td className="p-1 border border-purple-100">{q.patientId}</td>
                    <td className="p-1 border border-purple-100">{q.patientName}</td>
                    <td className="p-1 border border-purple-100">{q.status}</td>
                    <td className="p-1 border border-purple-100">{q.token}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <div className="text-purple-600 font-bold mb-1">Merged items ({items.length})</div>
            <table className="w-full border-collapse text-[10px]">
              <thead><tr className="bg-purple-100">
                {['name','patientId','aptId','queueId','status','token'].map(h => <th key={h} className="p-1 text-left border border-purple-200">{h}</th>)}
              </tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i} className={i % 2 ? 'bg-white' : 'bg-purple-50'}>
                    <td className="p-1 border border-purple-100">{it.name}</td>
                    <td className="p-1 border border-purple-100">{it.patientId}</td>
                    <td className="p-1 border border-purple-100">{it.aptId ?? '—'}</td>
                    <td className="p-1 border border-purple-100">{it.queueId ?? '—'}</td>
                    <td className="p-1 border border-purple-100 font-bold">{it.status}</td>
                    <td className="p-1 border border-purple-100">{it.token ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Walk-in modal ────────────────────────────────────────────────────────────

function WalkinModal({ onClose, onAdd }: {
  onClose: () => void;
  onAdd: (info: { name: string; age?: number; gender?: 'M' | 'F' | 'Other'; phone?: string; email?: string; reason: string }) => void;
}) {
  const [form, setForm] = useState({ name: '', age: '', gender: 'M' as 'M' | 'F' | 'Other', phone: '', email: '', reason: '' });
  const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }));

  function submit() {
    if (!form.name.trim()) return;
    onAdd({
      name: form.name.trim(),
      age: form.age ? Number(form.age) : undefined,
      gender: form.gender,
      phone: form.phone || undefined,
      email: form.email || undefined,
      reason: form.reason,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-3">
        <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-teal-500" /> Add Walk-in Patient
        </h3>

        <div>
          <label className="label">Full Name *</label>
          <input className="input" autoFocus value={form.name} onChange={e => set('name', e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="Patient full name" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Age</label>
            <input className="input" type="number" min={0} max={120} value={form.age}
              onChange={e => set('age', e.target.value)} placeholder="e.g. 45" />
          </div>
          <div>
            <label className="label">Gender</label>
            <div className="flex gap-1">
              {(['M', 'F', 'Other'] as const).map(g => (
                <button key={g} type="button" onClick={() => setForm(f => ({ ...f, gender: g }))}
                  className={`flex-1 py-2 rounded-lg border-2 text-xs font-semibold transition-all ${form.gender === g ? 'border-teal-500 bg-teal-50 text-teal-700' : 'border-slate-200 text-slate-500'}`}>
                  {g}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="label">Phone</label>
          <div className="relative">
            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input className="input pl-9" value={form.phone} onChange={e => set('phone', e.target.value)}
              placeholder="10-digit mobile" type="tel" />
          </div>
        </div>

        <div>
          <label className="label">Email (optional)</label>
          <input className="input" value={form.email} onChange={e => set('email', e.target.value)}
            placeholder="patient@email.com" type="email" />
        </div>

        <div>
          <label className="label">Chief Complaint</label>
          <input className="input" value={form.reason} onChange={e => set('reason', e.target.value)}
            onKeyDown={e => e.key === 'Enter' && submit()}
            placeholder="e.g. Fever, follow-up, routine check…" />
        </div>

        <div className="flex gap-2 pt-1">
          <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button onClick={submit} className="btn-primary flex-1" disabled={!form.name.trim()}>
            Add to Queue
          </button>
        </div>
      </div>
    </div>
  );
}
