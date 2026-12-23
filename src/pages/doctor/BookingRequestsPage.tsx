import { JoinLink } from '@/components/JoinLink';
import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { localDate } from '@/lib/utils';
import { api } from '@/lib/api';
import { Phone, MessageCircle, CheckCircle, XCircle, Clock, CalendarDays, Loader2, RefreshCw, ClipboardCheck, Video, Paperclip, FileText } from 'lucide-react';
import SchedulerPage from './SchedulerPage';
import { useAuthStore } from '@/store/useAuthStore';
import { NearbyRequests } from '@/components/doctor/NearbyRequests';
import { BookingReadiness } from '@/components/doctor/BookingReadiness';
import { JitsiHostHint } from '@/components/JitsiHostHint';
import { PatientFilesModal } from '@/components/patient/PatientFilesModal';
import { onRealtime } from '@/lib/socket';

interface BookingRequest {
  id: number;
  patient_name: string;
  patient_phone: string;
  patient_email?: string;
  patient_age: number | null;
  clinic_name?: string | null;
  reason: string;
  preferred_date: string | null;
  preferred_time: string | null;
  status: 'pending' | 'confirmed' | 'cancelled';
  notes: string;
  created_at: string;
  confirmed_at: string | null;
  consultation_type?: 'offline' | 'video' | 'phone';
  /** The video room for this booking (doctor's own Meet link, or a Jitsi room made for it). */
  meeting_link?: string | null;
  /** The phone / video call inside Vyasa (no numbers shared). */
  call_room?: string | null;
  /** Longest call so far, in seconds (both joined). */
  call_secs?: number | null;
  /** The call's last connect / end — a call is going on when it connected after it last ended. */
  call_live_at?: string | null;
  call_ended_at?: string | null;
  /** Booked from the patient's own Vyasa account. */
  account_id?: number | null;
  profile_allergies?: string[] | null;
  profile_blood_group?: string | null;
  /** What happened at the visit (from the OPD): scheduled, checked-in, in-consult, completed, no-show */
  visit_status?: string | null;
  visit_patient_id?: string | null;
  /** The clinic's record for this patient (MRN). */
  patient_record_id?: string | null;
  /** Reports the patient sent for this appointment. */
  file_count?: number;
}

const isRemote = (req: BookingRequest) => req.consultation_type === 'phone' || req.consultation_type === 'video';
const callGoingOn = (req: BookingRequest) => !!req.call_live_at && (!req.call_ended_at || req.call_ended_at < req.call_live_at)
  && Date.now() - new Date(req.call_live_at).getTime() < 3 * 3600_000;
/** The call stays open until the prescription is written (or while a call is going on). */
const callOpen = (req: BookingRequest) => req.visit_status !== 'no-show' && (req.visit_status !== 'completed' || callGoingOn(req));

// A confirmed booking's real state: whether the patient was actually seen.
function visitOutcome(req: BookingRequest, today: string): { label: string; bg: string; text: string; dot: string; final: boolean } | null {
  if (req.status !== 'confirmed') return null;
  const v = req.visit_status;
  if (v === 'completed') return { label: 'Consulted', bg: '#ECFDF5', text: '#047857', dot: '#10B981', final: true };
  if (v === 'in-consult' && isRemote(req)) {
    // A phone / video consult: on the call now, or the call ended and the prescription is still to be written.
    if (callGoingOn(req)) return { label: 'On the call', bg: '#F0FDFA', text: '#0F766E', dot: '#14B8A6', final: true };
    if (Number(req.call_secs) > 0) return { label: 'Call ended', bg: '#F0F9FF', text: '#075985', dot: '#0EA5E9', final: true };
  }
  if (v === 'in-consult') return { label: 'With the doctor', bg: '#F0FDFA', text: '#0F766E', dot: '#14B8A6', final: true };
  if (v === 'checked-in') return { label: 'Arrived · waiting', bg: '#FFFBEB', text: '#B45309', dot: '#F59E0B', final: false };
  if (v === 'no-show') return { label: "Didn't come", bg: '#FEF2F2', text: '#B91C1C', dot: '#EF4444', final: true };
  if ((req.preferred_date ?? '') < today) return { label: 'Visit date passed', bg: '#F1F5F9', text: '#475569', dot: '#94A3B8', final: true };
  return null;
}

type FilterTab = 'pending' | 'confirmed' | 'cancelled' | 'all';

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  pending:   { bg: '#FFFBEB', text: '#B45309', dot: '#F59E0B' },
  confirmed: { bg: '#F0FDF4', text: '#065F46', dot: '#10B981' },
  cancelled: { bg: '#FEF2F2', text: '#991B1B', dot: '#EF4444' },
};

type PageView = 'requests' | 'schedule';

function ViewToggle({ view, setView, pendingCount, scheduleLabel }: { view: PageView; setView: (v: PageView) => void; pendingCount: number; scheduleLabel: string }) {
  return (
    <div className="flex gap-1 bg-slate-200/70 rounded-xl p-1 mb-6">
      <button onClick={() => setView('requests')}
        className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-bold transition-all ${view === 'requests' ? 'bg-white shadow text-teal-700' : 'text-slate-500 hover:text-slate-700'}`}>
        <ClipboardCheck className="w-4 h-4" /> Requests
        {pendingCount > 0 && (
          <span className="bg-amber-400 text-white text-xs font-bold rounded-full px-1.5 py-0.5">{pendingCount}</span>
        )}
      </button>
      <button onClick={() => setView('schedule')}
        className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-bold transition-all ${view === 'schedule' ? 'bg-white shadow text-teal-700' : 'text-slate-500 hover:text-slate-700'}`}>
        <CalendarDays className="w-4 h-4" /> {scheduleLabel}
      </button>
    </div>
  );
}

export default function BookingRequestsPage() {
  // ?view=schedule opens My Schedule (Dashboard 'Upcoming', 'Schedule Appointment', /app/schedule)
  const [params, setParams] = useSearchParams();
  const view: PageView = params.get('view') === 'schedule' ? 'schedule' : 'requests';
  const setView = (v: PageView) => { const n = new URLSearchParams(params); if (v === 'schedule') n.set('view', 'schedule'); else n.delete('view'); setParams(n, { replace: true }); };
  const [tab, setTab] = useState<FilterTab>('pending');
  const [requests, setRequests] = useState<BookingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<number | null>(null);
  const [notesModal, setNotesModal] = useState<{ id: number; notes: string; status: string } | null>(null);
  const [actionError, setActionError] = useState('');
  const [myMeetLink, setMyMeetLink] = useState('');
  // Doctors see their own readiness and nearby patients asking for a doctor; the clinic desk (manager, reception) doesn't.
  const role = useAuthStore(st => st.user?.role);
  const isDoctor = role === 'doctor' || role === 'clinic_admin';
  // Reports a patient sent: shown in a pop-up from the booking card.
  const [filesFor, setFilesFor] = useState<{ patientId: string; name: string } | null>(null);

  // Fetch doctor's personal Google Meet link once
  useEffect(() => {
    if (!isDoctor) return;
    api.get<{ video_meet_link?: string }>('/auth/me/public-profile')
      .then(d => setMyMeetLink(d?.video_meet_link ?? ''))
      .catch(() => {});
  }, [isDoctor]);

  const [loadError, setLoadError] = useState('');
  const today = localDate();
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const params = tab !== 'all' ? `?status=${tab}` : '';
      const rows = await api.get<BookingRequest[]>(`/booking-requests${params}`);
      setRequests(rows);
      setLoadError('');
    } catch (e) {
      // Never show "no requests" when the list simply failed to load.
      setLoadError(e instanceof Error ? e.message : 'Could not load booking requests');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);
  // A patient just sent reports: refresh so the "📎 reports" chip appears.
  useEffect(() => onRealtime('patient_files', () => { void load(true); }), [load]);
  // New requests arrive while the page is open (patients book from the app
  // and the public page) — check quietly every 30 s.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 30_000);
    return () => clearInterval(t);
  }, [load]);

  async function updateStatus(id: number, status: string, notes?: string) {
    setUpdating(id);
    try {
      const updated = await api.patch<Partial<BookingRequest>>(`/booking-requests/${id}`, { status, notes });
      setRequests(prev => prev.map(r => r.id === id ? { ...r, ...updated } : r));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update booking — please try again');
      setTimeout(() => setActionError(''), 4000);
    } finally {
      setUpdating(null);
      setNotesModal(null);
    }
  }

  const TABS: { id: FilterTab; label: string }[] = [
    { id: 'pending', label: 'Pending' },
    { id: 'confirmed', label: 'Confirmed' },
    { id: 'cancelled', label: 'Cancelled' },
    { id: 'all', label: 'All' },
  ];

  const pendingCount = requests.filter(r => r.status === 'pending').length;

  // Schedule view renders the full Scheduler inside this page
  if (view === 'schedule') {
    return (
      <div>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
          <ViewToggle view={view} setView={setView} pendingCount={pendingCount} scheduleLabel={isDoctor ? 'My Schedule' : 'Clinic schedule'} />
        </div>
        <SchedulerPage />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6">
      <ViewToggle view={view} setView={setView} pendingCount={pendingCount} scheduleLabel={isDoctor ? 'My Schedule' : 'Clinic schedule'} />

      {/* Action error banner */}
      {actionError && (
        <div className="mb-4 flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 font-medium">
          <span className="flex-1">{actionError}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Booking Requests</h1>
          <p className="text-sm text-slate-500 mt-1">Appointment requests from your public page and patients' Vyasa app</p>
        </div>
        <button onClick={() => load()} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" title="Refresh">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Accepting patients but not bookable for clinic visits yet? Say what's missing. */}
      {isDoctor && <BookingReadiness onlyIfMissing />}

      {/* Patients nearby asking for a doctor — first to accept gets the visit */}
      {isDoctor && <NearbyRequests onAccepted={() => load()} />}

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 mb-6">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex-1 py-2 px-3 rounded-lg text-sm font-semibold transition-all ${tab === t.id ? 'bg-white shadow-sm text-slate-800' : 'text-slate-500 hover:text-slate-700'}`}>
            {t.label}
            {t.id === 'pending' && pendingCount > 0 && (
              <span className="ml-1.5 bg-amber-400 text-white text-xs font-bold rounded-full px-1.5 py-0.5">{pendingCount}</span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-teal-500" />
        </div>
      ) : loadError && requests.length === 0 ? (
        <div className="text-center py-12 bg-red-50 border border-red-200 rounded-xl">
          <p className="text-red-700 font-semibold">Booking requests could not be loaded</p>
          <p className="text-red-600 text-sm mt-1">{loadError}</p>
          <button onClick={() => load()} className="btn-secondary btn-sm mt-3">Try again</button>
        </div>
      ) : requests.length === 0 ? (
        <div className="text-center py-16">
          <CalendarDays className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 font-medium">No {tab !== 'all' ? tab : ''} requests</p>
          <p className="text-slate-400 text-sm mt-1">Requests from your public page and from patients' Vyasa app appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map(req => {
            const outcome = visitOutcome(req, today);
            const colors = outcome ?? STATUS_COLORS[req.status] ?? STATUS_COLORS.pending;
            const isUpdating = updating === req.id;
            return (
              <div key={req.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="p-4">
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">{req.patient_name}</span>
                        {req.patient_age && <span className="text-xs text-slate-400">{req.patient_age} yrs</span>}
                      </div>
                      <a href={`tel:${req.patient_phone}`} className="text-sm text-teal-600 font-medium hover:underline">
                        {req.patient_phone}
                      </a>
                      {req.patient_email && (
                        <div className="text-xs text-slate-400 mt-0.5">{req.patient_email}</div>
                      )}
                      {req.clinic_name && (
                        <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-100 rounded-full px-2 py-0.5">
                          {req.clinic_name}
                        </span>
                      )}
                      {(req.file_count ?? 0) > 0 && (req.patient_record_id || req.visit_patient_id) && (
                        <button type="button" onClick={() => setFilesFor({ patientId: (req.patient_record_id || req.visit_patient_id)!, name: req.patient_name })}
                          className="inline-flex items-center gap-1 mt-1 mr-1 text-[11px] font-bold text-amber-900 bg-amber-100 border border-amber-200 rounded-full px-2 py-0.5 hover:bg-amber-200">
                          <Paperclip className="w-3 h-3" /> {req.file_count} report{req.file_count === 1 ? '' : 's'} from patient
                        </button>
                      )}
                      {req.account_id ? (
                        <span title="Booked from the patient's Vyasa account. Confirming adds them to your patients with an MRN; their prescription will appear in their app."
                          className="inline-flex items-center gap-1 mt-1 ml-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-full px-2 py-0.5">
                          Vyasa app patient
                        </span>
                      ) : null}
                    </div>
                    <span style={{ background: colors.bg, color: colors.text }}
                      className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0">
                      <span style={{ width: 7, height: 7, borderRadius: '50%', background: colors.dot, display: 'inline-block', flexShrink: 0 }} />
                      {outcome ? outcome.label : req.status.charAt(0).toUpperCase() + req.status.slice(1)}
                    </span>
                  </div>

                  {/* Details */}
                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-500 mb-3">
                    {req.reason && (
                      <div className="col-span-2">
                        <span className="font-medium text-slate-600">Reason: </span>{req.reason}
                      </div>
                    )}
                    {!!req.profile_allergies?.length && (
                      <div className="col-span-2 font-semibold text-red-700">Allergies: {req.profile_allergies.join(', ')}</div>
                    )}
                    {req.profile_blood_group && <div className="col-span-2">Blood group: {req.profile_blood_group}</div>}
                    {req.preferred_date && (
                      <div className="flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5" />
                        {fmtDate(req.preferred_date)}{req.preferred_time ? ` · ${req.preferred_time}` : ''}
                        {req.consultation_type === 'video' && (
                          <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-100 border border-indigo-200 rounded-full px-2 py-0.5">
                            <Video className="w-3 h-3" /> Video
                          </span>
                        )}
                        {req.consultation_type === 'phone' && (
                          <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-bold text-sky-800 bg-sky-100 border border-sky-200 rounded-full px-2 py-0.5">
                            <Phone className="w-3 h-3" /> Phone call
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      Received {fmtDate(req.created_at)} at {fmtTime(req.created_at)}
                    </div>
                    {req.notes && (
                      <div className="col-span-2 mt-1 bg-slate-50 rounded-lg px-3 py-2">
                        <span className="font-medium text-slate-600">Note: </span>{req.notes}
                      </div>
                    )}
                    {req.confirmed_at && (
                      <div className="col-span-2 text-emerald-600">
                        <CheckCircle className="w-3.5 h-3.5 inline mr-1" />
                        Confirmed on {fmtDate(req.confirmed_at)}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2 flex-wrap">
                    <a href={`tel:${req.patient_phone}`}
                      className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 bg-slate-100 rounded-lg hover:bg-slate-200 text-slate-700 no-underline">
                      <Phone className="w-3.5 h-3.5" /> Call
                    </a>
                    <a href={`https://wa.me/91${req.patient_phone.replace(/\D/g,'').slice(-10)}?text=${encodeURIComponent(`Hello ${req.patient_name}, regarding your appointment request...`)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg no-underline"
                      style={{ background: '#DCF8C6', color: '#1A7C41' }}>
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>

                    {req.status === 'pending' && (
                      <>
                        <button disabled={isUpdating} onClick={() => setNotesModal({ id: req.id, notes: '', status: 'confirmed' })}
                          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg ml-auto"
                          style={{ background: '#D1FAE5', color: '#065F46' }}>
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                          Confirm
                        </button>
                        <button disabled={isUpdating} onClick={() => updateStatus(req.id, 'cancelled')}
                          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg"
                          style={{ background: '#FEE2E2', color: '#991B1B' }}>
                          {isUpdating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                          Cancel
                        </button>
                      </>
                    )}
                    {req.status === 'confirmed' && (
                      <>
                        {/* The booking's own room first (a Jitsi room is made when no Meet link is set) */}
                        {req.consultation_type === 'video' && (req.meeting_link || myMeetLink) && callOpen(req) && (
                          <JoinLink href={req.meeting_link || myMeetLink}
                            title={(req.meeting_link || '').includes('meet.jit.si') ? "Join first and tap 'Log-in' once — Jitsi starts the call when the host arrives; the patient waits until then" : undefined}
                            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg no-underline bg-indigo-700 text-white">
                            <Video className="w-3.5 h-3.5" /> Join video call
                          </JoinLink>
                        )}
                        {/* A phone consult: the call inside Vyasa keeps both numbers private. */}
                        {req.consultation_type === 'phone' && req.call_room && callOpen(req) && (
                          <JoinLink href={`/call/${req.call_room}`} className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg no-underline bg-sky-700 text-white">
                            <Phone className="w-3.5 h-3.5" /> Call in Vyasa
                          </JoinLink>
                        )}
                        {req.consultation_type === 'video' && !outcome?.final && <JitsiHostHint link={req.meeting_link} className="w-full order-last" />}
                        {req.consultation_type === 'video' && !req.meeting_link && !myMeetLink && (
                          <a href="/app/profile" className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg no-underline"
                            style={{ background: '#fef9c3', color: '#854d0e' }}>
                            <Video className="w-3.5 h-3.5" /> Add Meet Link
                          </a>
                        )}
                        {/* Cancel only an upcoming visit that hasn't happened */}
                        {!outcome?.final && (
                          <button disabled={isUpdating} onClick={() => updateStatus(req.id, 'cancelled')}
                            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg ml-auto"
                            style={{ background: '#FEE2E2', color: '#991B1B' }}>
                            <XCircle className="w-3.5 h-3.5" /> Cancel
                          </button>
                        )}
                        {/* Talked on the call: the prescription is next (it completes the visit and asks for the fee if set). */}
                        {isRemote(req) && req.visit_status === 'in-consult' && req.visit_patient_id && (
                          <Link to={`/app/consult/${req.visit_patient_id}`}
                            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg ml-auto no-underline bg-teal-700 text-white">
                            <FileText className="w-3.5 h-3.5" /> Write prescription
                          </Link>
                        )}
                        {req.visit_status === 'completed' && req.visit_patient_id && (
                          <Link to={`/app/patients/${req.visit_patient_id}`}
                            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg ml-auto no-underline"
                            style={{ background: '#F0FDFA', color: '#0F766E' }}>
                            Open record
                          </Link>
                        )}
                      </>
                    )}
                    {req.status === 'cancelled' && (
                      <button disabled={isUpdating} onClick={() => updateStatus(req.id, 'pending')}
                        className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg ml-auto"
                        style={{ background: '#FFFBEB', color: '#B45309' }}>
                        <Clock className="w-3.5 h-3.5" /> Restore
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm with notes modal */}
      {notesModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-5">
            <h3 className="font-bold text-slate-800 mb-1">Confirm Appointment</h3>
            <p className="text-sm text-slate-500 mb-4">Add an optional note for the patient (e.g. confirmation time, prep instructions)</p>
            <textarea value={notesModal.notes} onChange={e => setNotesModal(m => m ? { ...m, notes: e.target.value } : m)}
              className="w-full border border-slate-200 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-teal-400"
              rows={3} placeholder="e.g. Confirmed for 10am, please arrive 15 mins early" />
            <div className="flex gap-3 mt-4">
              <button onClick={() => setNotesModal(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button onClick={() => updateStatus(notesModal.id, 'confirmed', notesModal.notes)}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white"
                style={{ background: 'linear-gradient(135deg, #0d9488, #0891b2)' }}>
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
      {filesFor && <PatientFilesModal patientId={filesFor.patientId} name={filesFor.name} onClose={() => setFilesFor(null)} />}
    </div>
  );
}
