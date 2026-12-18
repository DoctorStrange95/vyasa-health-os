import { useState, useEffect, useCallback } from 'react';
import {
  ArrowRightLeft, Send, Inbox, Clock, CheckCircle2,
  XCircle, AlertTriangle, Loader2, User, RefreshCw, ChevronDown,
  Stethoscope, ArrowRight, X, MessageCircle, Copy,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { cn } from '@/lib/utils';
import { bareDoctorName } from '@/lib/portal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { referralLink, referralMessage, referralsApi, sentAlongWords, waTo, type DoctorChoice, type Referral, type ReferralInvite, type ReferralPacket } from '@/lib/referrals';
import { DoctorPicker } from '@/components/referrals/DoctorPicker';
import { PacketView, ReplyView, SendAlong, type SendAlongValue } from '@/components/referrals/ReferralParts';

/* ── Types ──────────────────────────────────────────────────────────────────── */
type Chosen = Pick<DoctorChoice, 'id' | 'name' | 'specialty' | 'city' | 'profilePhotoUrl' | 'where'>;

const URGENCY_COLOR = {
  routine: 'bg-slate-100 text-slate-600',
  urgent: 'bg-amber-100 text-amber-700',
  emergency: 'bg-red-100 text-red-700',
};

const STATUS_CONFIG = {
  pending: { icon: Clock, color: 'bg-amber-100 text-amber-700', label: 'Pending' },
  accepted: { icon: CheckCircle2, color: 'bg-emerald-100 text-emerald-700', label: 'Accepted' },
  declined: { icon: XCircle, color: 'bg-red-100 text-red-700', label: 'Declined' },
  cancelled: { icon: X, color: 'bg-slate-100 text-slate-500', label: 'Cancelled' },
};

function DoctorAvatar({ name, photo, size = 36 }: { name: string; photo?: string | null; size?: number }) {
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  if (photo) return (
    <img src={photo} alt={name} className="rounded-full object-cover flex-shrink-0"
      style={{ width: size, height: size }} />
  );
  return (
    <div className="rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0 text-teal-700 font-bold"
      style={{ width: size, height: size, fontSize: size * 0.35 }}>
      {initials}
    </div>
  );
}

/* ── Send Referral Modal ─────────────────────────────────────────────────────── */
export function SendReferralModal({ onClose, onSent, initialPatientId = '', initialReason = '', initialNotes = '', note, today, initialDoctor, initialInvite, initialUrgency }: {
  onClose: () => void; onSent: () => void;
  /** Opened from a consultation: the patient, the reason written there, and today's note. */
  initialPatientId?: string; initialReason?: string; note?: ReferralPacket['note'] | null;
  /** A doctor already chosen there (on Vyasa), or one to invite on WhatsApp. */
  initialDoctor?: Chosen | null; initialInvite?: { name: string; specialty?: string } | null;
  initialUrgency?: Referral['urgency'];
  /** Clinical notes already written for the specialist. */
  initialNotes?: string;
  /** The open consultation's prescription and vitals (not saved yet), offered to send along. */
  today?: { meds?: NonNullable<ReferralPacket['meds']>; vitals?: ReferralPacket['vitals'] | null } | null;
}) {
  const { patients } = useAppStore();
  const me = useAuthStore(s => s.user?.name ?? '');
  const [along, setAlong] = useState<SendAlongValue | null>(null);
  const [doctorQuery, setDoctorQuery] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState<Chosen | null>(initialDoctor ?? null);
  // A doctor not on Vyasa: the referral waits for them behind a link sent on WhatsApp.
  const [invite, setInvite] = useState<{ name: string; phone: string; specialty: string } | null>(
    initialInvite ? { name: initialInvite.name, phone: '', specialty: initialInvite.specialty ?? '' } : null);
  const [sentLink, setSentLink] = useState<{ text: string; phone: string; onVyasa: boolean } | null>(null);
  const [selectedPatientId, setSelectedPatientId] = useState(initialPatientId);
  const [form, setForm] = useState({
    patientName: '', patientAge: '', patientGender: 'M', patientPhone: '',
    reason: initialReason, notes: initialNotes, clinicalInfo: '', urgency: (initialUrgency ?? 'routine') as Referral['urgency'],
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Auto-fill patient fields when a patient is selected
  useEffect(() => {
    const p = patients.find(p => p.id === selectedPatientId);
    if (p) setForm(f => ({
      ...f,
      patientName: p.name,
      patientAge: String(p.age ?? ''),
      patientGender: p.gender ?? 'M',
      patientPhone: p.phone ?? '',
    }));
  }, [selectedPatientId, patients]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDoctor && !invite) { setError('Choose the doctor to refer to'); return; }
    if (invite && !invite.name.trim()) { setError("Enter the doctor's name"); return; }
    if (!form.patientName.trim() || !form.reason.trim()) {
      setError('Patient name and referral reason are required'); return;
    }
    if (along?.picked && !along.consent) { setError('Tick that the patient agreed to share what you are sending along'); return; }
    setSubmitting(true); setError('');
    try {
      const r = await api.post<{ ok: true; id?: number; doctorPhone?: string; invite?: { token: string; link: string } }>('/referrals', {
        ...(invite ? { invite: { name: invite.name.trim(), phone: invite.phone.trim(), specialty: invite.specialty.trim() } } : { receivingDoctorId: selectedDoctor!.id }),
        patientId: selectedPatientId || null,
        patientName: form.patientName.trim(),
        patientAge: form.patientAge ? Number(form.patientAge) : null,
        patientGender: form.patientGender,
        patientPhone: form.patientPhone,
        reason: form.reason.trim(),
        notes: form.notes.trim(),
        clinicalInfo: form.clinicalInfo.trim(),
        urgency: form.urgency,
        ...(selectedPatientId && along?.picked ? { packet: along.packet, fileIds: along.fileIds, consent: along.consent } : {}),
      });
      onSent();
      const n = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
      const picked = along?.picked ? [along.packet?.note && 'consultation note', along.packet?.meds?.length && n(along.packet.meds.length, 'medicine'), along.packet?.vitals && 'vitals', along.packet?.labs?.length && n(along.packet.labs.length, 'lab result'), along.fileIds.length && n(along.fileIds.length, 'document')].filter(Boolean) as string[] : [];
      if (r.id && selectedDoctor) {
        // Sent on Vyasa; a WhatsApp message tells them at once (their chat opens directly when the number is known).
        setSentLink({ phone: r.doctorPhone ?? '', onVyasa: true, text: referralMessage({
          toName: selectedDoctor.name, fromName: me, patientName: form.patientName.trim(), patientAge: form.patientAge, patientGender: form.patientGender,
          reason: form.reason.trim(), urgency: form.urgency, link: referralLink(r.id), newToVyasa: false, sentAlong: picked,
        }) });
        return;
      }
      if (r.invite && invite) {
        // Ready to send: the doctor taps "Send on WhatsApp" (a tap, so the phone opens WhatsApp).
        setSentLink({ phone: invite.phone, onVyasa: false, text: referralMessage({
          toName: invite.name, fromName: me, patientName: form.patientName.trim(), patientAge: form.patientAge, patientGender: form.patientGender,
          reason: form.reason.trim(), urgency: form.urgency, link: r.invite.link, newToVyasa: true, sentAlong: picked,
        }) });
        return;
      }
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to send referral');
    } finally { setSubmitting(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[92svh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">Refer a Patient</h2>
            <p className="text-xs text-slate-500 mt-0.5">Send a secure clinical referral to another doctor</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        {sentLink ? (
          <div className="px-5 py-6 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto"><MessageCircle className="w-6 h-6" /></div>
            <div>
              <div className="font-bold text-slate-900">{sentLink.onVyasa ? 'Referral sent on Vyasa' : 'Referral ready — send it on WhatsApp'}</div>
              <p className="text-sm text-slate-500 mt-1">{sentLink.onVyasa
                ? `Dr. ${bareDoctorName(selectedDoctor?.name ?? '')} has it under Referrals and got an alert. Tell them on WhatsApp too — the link opens this referral.`
                : `When Dr. ${bareDoctorName(invite?.name ?? '')} opens the link and joins (or signs in), the referral is theirs and you're told. It stays under Referrals → Waiting to join.`}</p>
            </div>
            <div className="text-left whitespace-pre-wrap break-words text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-52 overflow-y-auto">{sentLink.text}</div>
            <div className="flex flex-col sm:flex-row gap-2">
              <a href={waTo(sentLink.phone, sentLink.text)} target="_blank" rel="noreferrer" className="btn-primary flex-1 justify-center !bg-emerald-600 hover:!bg-emerald-700"><MessageCircle className="w-4 h-4" /> Send on WhatsApp</a>
              <button type="button" className="btn-secondary flex-1 justify-center" onClick={() => { void navigator.clipboard?.writeText(sentLink.text); }}><Copy className="w-4 h-4" /> Copy message</button>
            </div>
            <button type="button" className="text-sm font-semibold text-slate-500" onClick={onClose}>Done</button>
          </div>
        ) : (<>
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-5 py-4 space-y-4">
          {/* Receiving doctor */}
          <div>
            <label className="label">Receiving Doctor *</label>
            {selectedDoctor ? (
              <div className="flex items-center gap-3 p-3 bg-teal-50 border border-teal-200 rounded-xl">
                <DoctorAvatar name={selectedDoctor.name} photo={selectedDoctor.profilePhotoUrl} size={40} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-slate-900">Dr. {bareDoctorName(selectedDoctor.name)}</div>
                  <div className="text-xs text-slate-500">{[selectedDoctor.specialty, selectedDoctor.city, selectedDoctor.where === 'hospital' ? 'your hospital' : 'on Vyasa'].filter(Boolean).join(' · ')}</div>
                </div>
                <button type="button" onClick={() => { setSelectedDoctor(null); setDoctorQuery(''); }} aria-label="Choose another doctor"
                  className="p-1.5 rounded-lg hover:bg-teal-100 text-teal-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : invite ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-700" />
                  <span className="text-sm font-semibold text-emerald-900 flex-1">Not on Vyasa — you'll send this on WhatsApp</span>
                  <button type="button" onClick={() => setInvite(null)} className="text-xs font-semibold text-emerald-700 hover:underline">Search again</button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input className="input bg-white sm:col-span-2" placeholder="Doctor's name" value={invite.name} onChange={e => setInvite(v => v && ({ ...v, name: e.target.value }))} aria-label="Doctor's name" />
                  <input className="input bg-white" type="tel" inputMode="tel" placeholder="WhatsApp number" value={invite.phone} onChange={e => setInvite(v => v && ({ ...v, phone: e.target.value }))} aria-label="Doctor's WhatsApp number" />
                  <input className="input bg-white" placeholder="Specialty" value={invite.specialty} onChange={e => setInvite(v => v && ({ ...v, specialty: e.target.value }))} aria-label="Specialty" />
                </div>
                <p className="text-[11px] text-emerald-800">They get a link: after joining Vyasa free (or signing in) they see this referral and can reply to you. Nothing about the patient shows before that.</p>
              </div>
            ) : (
              <DoctorPicker value={doctorQuery} onText={setDoctorQuery} autoFocus={!initialDoctor}
                onPick={d => { setSelectedDoctor(d); setDoctorQuery(''); }}
                onInvite={name => setInvite({ name, phone: '', specialty: '' })} />
            )}
          </div>

          {/* Patient selection */}
          <div>
            <label className="label">Patient</label>
            <select className="input" value={selectedPatientId} onChange={e => setSelectedPatientId(e.target.value)}>
              <option value="">— Enter manually —</option>
              {patients.map(p => <option key={p.id} value={p.id}>{p.name} ({showMrn(p.mrn)})</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Patient Name *</label>
              <input className="input" placeholder="Full name" value={form.patientName}
                onChange={e => setForm(f => ({ ...f, patientName: e.target.value }))} />
            </div>
            <div>
              <label className="label">Age</label>
              <input className="input" type="number" placeholder="Years" min={0} max={120}
                value={form.patientAge} onChange={e => setForm(f => ({ ...f, patientAge: e.target.value }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Gender</label>
              <select className="input" value={form.patientGender} onChange={e => setForm(f => ({ ...f, patientGender: e.target.value }))}>
                <option value="M">Male</option><option value="F">Female</option><option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" type="tel" placeholder="Mobile number"
                value={form.patientPhone} onChange={e => setForm(f => ({ ...f, patientPhone: e.target.value }))} />
            </div>
          </div>

          <div>
            <label className="label">Urgency</label>
            <div className="flex gap-2">
              {(['routine', 'urgent', 'emergency'] as const).map(u => (
                <button key={u} type="button" onClick={() => setForm(f => ({ ...f, urgency: u }))}
                  className={cn('flex-1 py-2 rounded-lg text-xs font-bold border capitalize transition-all',
                    form.urgency === u
                      ? u === 'routine' ? 'bg-slate-700 border-slate-700 text-white'
                        : u === 'urgent' ? 'bg-amber-500 border-amber-500 text-white'
                        : 'bg-red-500 border-red-500 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50')}>
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Referral Reason *</label>
            <input className="input" placeholder="e.g. Requires specialist consultation for…"
              value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
          </div>

          <div>
            <label className="label">Clinical Notes</label>
            <textarea className="input min-h-[72px] resize-none" placeholder="Relevant clinical history, investigations, current medications…"
              value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
          </div>

          {selectedPatientId && <SendAlong key={selectedPatientId} patientId={selectedPatientId} note={selectedPatientId === initialPatientId ? note : undefined} today={selectedPatientId === initialPatientId ? today : undefined} onChange={setAlong} />}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">{error}</div>
          )}
        </form>

        <div className="px-5 py-4 border-t border-slate-100">
          <button onClick={handleSubmit as unknown as React.MouseEventHandler} disabled={submitting}
            className="btn-primary w-full justify-center gap-2">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {submitting ? 'Sending…' : invite ? 'Create referral & get WhatsApp link' : 'Send Referral'}
          </button>
        </div>
        </>)}
      </div>
    </div>
  );
}

/* ── Referral Card ───────────────────────────────────────────────────────────── */
function ReferralCard({
  referral, userId, onAction,
}: { referral: Referral; userId: number; onAction: (id: number, action: string, reason?: string) => void }) {
  const isSent = referral.referringDoctorId === userId;
  const myName = useAuthStore(s => s.user?.name ?? '');
  const otherDoctor = isSent ? referral.receivingDoctorName : referral.referringDoctorName;
  const otherPhoto = isSent ? referral.receivingDoctorPhoto : referral.referringDoctorPhoto;
  const otherSpec = isSent ? referral.receivingDoctorSpecialty : referral.referringDoctorSpecialty;
  const cfg = STATUS_CONFIG[referral.status];
  const StatusIcon = cfg.icon;
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [showPacket, setShowPacket] = useState(false);
  const navigate = useNavigate();
  const sa = referral.sentAlong;
  const sentWords = sentAlongWords(sa).join(', ');

  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <DoctorAvatar name={otherDoctor} photo={otherPhoto} size={44} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-sm font-bold text-slate-900">Dr. {bareDoctorName(otherDoctor)}</span>
            <span className="text-xs text-slate-500">{otherSpec}</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={cn('badge text-xs', cfg.color)}>
              <StatusIcon className="w-3 h-3" /> {cfg.label}
            </span>
            <span className={cn('badge text-xs capitalize', URGENCY_COLOR[referral.urgency])}>
              {referral.urgency}
            </span>
            <span className="badge bg-slate-100 text-slate-500 text-xs">
              {isSent ? 'Sent' : 'Received'}
            </span>
          </div>
        </div>
        <div className="text-[11px] text-slate-400 flex-shrink-0">
          {new Date(referral.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
        </div>
      </div>

      {/* Patient info */}
      <div className="mt-3 bg-slate-50 rounded-xl px-3 py-2.5 flex items-center gap-2">
        <User className="w-4 h-4 text-slate-400 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-semibold text-slate-800">{referral.patientName}</span>
          {referral.patientAge && <span className="text-xs text-slate-500 ml-1">{referral.patientAge}y · {referral.patientGender}</span>}
          {referral.patientPhone && <span className="text-xs text-slate-500 ml-1">· {referral.patientPhone}</span>}
        </div>
        {isSent && (
          <div className="flex items-center gap-1 text-xs text-teal-600">
            <Send className="w-3 h-3" />
          </div>
        )}
      </div>

      {/* Reason */}
      <div className="mt-2.5">
        <p className="text-sm text-slate-700 font-medium">{referral.reason}</p>
        {referral.notes && (
          <button onClick={() => setExpanded(e => !e)}
            className="flex items-center gap-1 text-xs text-teal-600 mt-1 font-medium">
            {expanded ? 'Hide notes' : 'View clinical notes'}
            <ChevronDown className={cn('w-3 h-3 transition-transform', expanded && 'rotate-180')} />
          </button>
        )}
        {expanded && referral.notes && (
          <div className="mt-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
            {referral.notes}
          </div>
        )}
        {sentWords && (
          <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="text-slate-600 min-w-0"><b>Sent along:</b> {sentWords}</span>
              {referral.packet
                ? <button type="button" onClick={() => setShowPacket(v => !v)} className="ml-auto font-semibold text-teal-700">{showPacket ? 'Hide' : 'View'}</button>
                : !isSent && referral.status === 'pending' && <span className="basis-full sm:basis-auto sm:ml-auto text-slate-400">Opens when you accept</span>}
            </div>
            {showPacket && referral.packet && <div className="mt-2"><PacketView referral={referral} packet={referral.packet} /></div>}
          </div>
        )}
        {isSent && referral.reply && <div className="mt-2"><ReplyView referral={referral} reply={referral.reply} /></div>}
        {!isSent && referral.status === 'accepted' && referral.patientId && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" onClick={() => navigate(`/app/consult/${encodeURIComponent(referral.patientId!)}`)}>
              <Stethoscope className="w-3.5 h-3.5" /> {referral.reply ? 'Open consultation' : 'Start consultation'}
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => navigate(`/app/patients/${encodeURIComponent(referral.patientId!)}`)}>
              <User className="w-3.5 h-3.5" /> Patient record
            </button>
            {referral.reply && <span className="text-[11px] text-emerald-700 font-semibold self-center">✓ Reply sent to Dr. {bareDoctorName(referral.referringDoctorName)}</span>}
          </div>
        )}
        {referral.status === 'declined' && referral.declinedReason && (
          <div className="mt-2 bg-red-50 border border-red-100 rounded-lg px-3 py-2 text-xs text-red-700">
            <strong>Reason for decline:</strong> {referral.declinedReason}
          </div>
        )}
      </div>

      {/* Actions for receiving doctor on pending referrals */}
      {!isSent && referral.status === 'pending' && (
        <div className="mt-3">
          {declining ? (
            <div className="space-y-2">
              <input className="input text-sm" placeholder="Reason for declining (optional)"
                value={declineReason} onChange={e => setDeclineReason(e.target.value)} />
              <div className="flex gap-2">
                <button onClick={() => onAction(referral.id, 'decline', declineReason)}
                  className="flex-1 btn-danger text-xs py-1.5 justify-center">Confirm Decline</button>
                <button onClick={() => setDeclining(false)}
                  className="flex-1 btn-secondary text-xs py-1.5 justify-center">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => onAction(referral.id, 'accept')}
                className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl py-2.5 transition-colors">
                <CheckCircle2 className="w-3.5 h-3.5" /> Accept Patient
              </button>
              <button onClick={() => setDeclining(true)}
                className="flex-1 flex items-center justify-center gap-1.5 text-xs font-bold bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl py-2.5 transition-colors">
                <XCircle className="w-3.5 h-3.5" /> Decline
              </button>
            </div>
          )}
        </div>
      )}

      {/* Cancel for referring doctor on pending; a nudge on WhatsApp if they have not seen it */}
      {isSent && referral.status === 'pending' && (
        <div className="mt-3 flex gap-2">
          <a href={waTo(referral.receivingDoctorPhone, referralMessage({ toName: referral.receivingDoctorName, fromName: myName, patientName: referral.patientName, patientAge: referral.patientAge, patientGender: referral.patientGender, reason: referral.reason, urgency: referral.urgency, link: referralLink(referral.id), newToVyasa: false, sentAlong: sentAlongWords(referral.sentAlong) }))}
            target="_blank" rel="noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-xs font-semibold text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded-xl py-2">
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp them
          </a>
          <button onClick={() => onAction(referral.id, 'cancel')}
            className="flex-1 whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-red-600 hover:bg-red-50 border border-slate-200 rounded-xl py-2 transition-colors">
            Cancel Referral
          </button>
        </div>
      )}
    </div>
  );
}

/* ── Main Page ───────────────────────────────────────────────────────────────── */
import { useAuthStore } from '@/store/useAuthStore';
import { showMrn } from '@/lib/mrn';

export default function ReferralsPage() {
  const user = useAuthStore(s => s.user);
  return <ReferralsPageInner userId={user?.id ?? 0} />;
}

function ReferralsPageInner({ userId }: { userId: number }) {
  const [params] = useSearchParams();
  const asked = params.get('tab');
  const [tab, setTab] = useState<'received' | 'sent' | 'all'>(asked === 'sent' || asked === 'all' ? asked : 'received');
  useEffect(() => { if (asked === 'received' || asked === 'sent' || asked === 'all') setTab(asked); }, [asked]);
  const myName = useAuthStore(s => s.user?.name ?? '');
  // A link to one referral (from WhatsApp or an alert): it is brought into view and marked.
  const openId = Number(params.get('open')) || 0;
  const [marked, setMarked] = useState(0);
  // Referrals sent to doctors who have not joined Vyasa yet.
  const [invites, setInvites] = useState<ReferralInvite[]>([]);
  const loadInvites = useCallback(() => { referralsApi.invites().then(setInvites).catch(() => setInvites([])); }, []);
  useEffect(() => { loadInvites(); }, [loadInvites]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showSend, setShowSend] = useState(false);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const { showToast } = useAppStore();

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const qs = tab !== 'all' ? `?direction=${tab}` : '';
      const rows = await api.get<Referral[]>(`/referrals${qs}`);
      setReferrals(rows);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load referrals');
    } finally { setLoading(false); }
  }, [tab]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!openId || loading || !referrals.some(r => r.id === openId)) return;
    setMarked(openId);
    setTimeout(() => document.getElementById(`ref-${openId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    const t = setTimeout(() => setMarked(0), 4000);
    return () => clearTimeout(t);
  }, [openId, loading, referrals]);
  // A referral link just opened by this doctor (see ReferralLinkClaimer).
  useEffect(() => { const f = () => { void load(); }; window.addEventListener('vyasa:referrals-changed', f); return () => window.removeEventListener('vyasa:referrals-changed', f); }, [load]);

  async function handleAction(id: number, action: string, declinedReason?: string) {
    setActionLoading(id);
    try {
      await api.patch(`/referrals/${id}`, { action, declinedReason });
      // Accepting gives this doctor their own record of the patient: fetch it so it opens at once.
      if (action === 'accept') await useAppStore.getState().syncFromBackend({ force: true }).catch(() => {});
      const label = action === 'accept' ? 'Referral accepted' : action === 'decline' ? 'Referral declined' : 'Referral cancelled';
      showToast(label, action === 'accept' ? 'success' : 'info');
      load();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Action failed', 'error');
    } finally { setActionLoading(null); }
  }

  const pending = referrals.filter(r => r.status === 'pending' && r.receivingDoctorId === userId).length;

  return (
    <div className="animate-page-enter">
      {showSend && <SendReferralModal onClose={() => setShowSend(false)} onSent={() => { load(); loadInvites(); }} />}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-teal-500" />
            Patient Referrals
          </h1>
          <p className="page-subtitle">Doctor-to-doctor clinical referral network</p>
        </div>
        <button onClick={() => setShowSend(true)} className="btn-primary gap-2">
          <Send className="w-4 h-4" /> Refer a Patient
        </button>
      </div>

      {/* Tabs */}
      <div className="tab-bar mb-4">
        {([
          { key: 'received', label: 'Incoming', icon: Inbox },
          { key: 'sent', label: 'Sent', icon: Send },
          { key: 'all', label: 'All', icon: ArrowRightLeft },
        ] as const).map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setTab(key)}
            className={cn('tab-btn flex items-center gap-1.5', tab === key && 'active')}>
            <Icon className="w-3.5 h-3.5" />
            {label}
            {key === 'received' && pending > 0 && (
              <span className="ml-1 bg-red-500 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">{pending}</span>
            )}
          </button>
        ))}
      </div>

      {tab !== 'received' && invites.length > 0 && (
        <div className="mb-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-700 flex items-center gap-2"><MessageCircle className="w-3.5 h-3.5" /> Waiting to join Vyasa ({invites.length})</h3>
          {invites.map(i => (
            <div key={i.token} className="card p-3 sm:p-4">
              {/* Phones: who and why on top, the three actions in one row underneath */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900">Dr. {bareDoctorName(i.doctorName)}{i.doctorSpecialty ? <span className="font-normal text-slate-500"> · {i.doctorSpecialty}</span> : null}</div>
                  <div className="text-sm text-slate-700 mt-0.5"><b className="font-semibold">{i.patientName}</b> — {i.reason}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Sent {new Date(i.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · reaches them when they open the link and join or sign in</div>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-shrink-0">
                  <a className="btn-secondary btn-sm justify-center !text-emerald-700" target="_blank" rel="noreferrer"
                    href={waTo(i.doctorPhone, referralMessage({ toName: i.doctorName, fromName: myName, patientName: i.patientName, patientAge: i.patientAge, patientGender: i.patientGender, reason: i.reason, urgency: i.urgency, link: i.link, newToVyasa: true }))}>
                    <MessageCircle className="w-3.5 h-3.5" /> Resend
                  </a>
                  <button type="button" className="btn-secondary btn-sm justify-center" onClick={() => { void navigator.clipboard?.writeText(i.link); showToast('Link copied', 'success'); }}><Copy className="w-3.5 h-3.5" /> Link</button>
                  <button type="button" className="btn-secondary btn-sm justify-center !text-red-700" onClick={() => {
                    if (!window.confirm(`Cancel the referral to Dr. ${bareDoctorName(i.doctorName)}? The link will stop working.`)) return;
                    referralsApi.cancelInvite(i.token).then(() => { showToast('Referral cancelled', 'info'); loadInvites(); }).catch(e => showToast(e instanceof Error ? e.message : 'Could not cancel', 'error'));
                  }}>Cancel</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center h-48 gap-3 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading referrals…</span>
        </div>
      )}

      {!loading && error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-4 flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-red-500 flex-shrink-0" />
          <div className="flex-1 text-sm text-red-700">{error}</div>
          <button onClick={load} className="btn-secondary btn-sm gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !error && referrals.length === 0 && (
        <div className="flex flex-col items-center justify-center h-64 text-slate-400 gap-3">
          <ArrowRightLeft className="w-10 h-10 opacity-20" />
          <div className="text-center">
            <div className="font-semibold text-slate-600">
              {tab === 'received' ? 'No incoming referrals' : tab === 'sent' ? 'No sent referrals' : 'No referrals yet'}
            </div>
            <div className="text-sm mt-1">
              {tab === 'received' ? 'Patient referrals from other doctors will appear here.' :
               tab === 'sent' ? 'Patients you refer to colleagues will appear here.' :
               'Start by referring a patient to a colleague.'}
            </div>
          </div>
          {tab !== 'received' && (
            <button onClick={() => setShowSend(true)} className="btn-primary gap-2 mt-2">
              <Send className="w-4 h-4" /> Refer a Patient
            </button>
          )}
        </div>
      )}

      {!loading && !error && referrals.length > 0 && (
        <div className="space-y-3">
          {/* Pending first */}
          {referrals.filter(r => r.status === 'pending').length > 0 && (
            <>
              <h3 className="text-xs font-bold uppercase tracking-wide text-amber-600 flex items-center gap-2">
                <Clock className="w-3.5 h-3.5" /> Pending ({referrals.filter(r => r.status === 'pending').length})
              </h3>
              {referrals.filter(r => r.status === 'pending').map(r => (
                <div key={r.id} id={`ref-${r.id}`} className={cn('rounded-2xl transition-shadow', actionLoading === r.id && 'opacity-50 pointer-events-none', marked === r.id && 'ring-4 ring-teal-300')}>
                  <ReferralCard referral={r} userId={userId} onAction={handleAction} />
                </div>
              ))}
            </>
          )}

          {/* Completed */}
          {referrals.filter(r => r.status !== 'pending').length > 0 && (
            <>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 flex items-center gap-2 mt-4">
                <CheckCircle2 className="w-3.5 h-3.5" /> Completed ({referrals.filter(r => r.status !== 'pending').length})
              </h3>
              {referrals.filter(r => r.status !== 'pending').map(r => (
                <div key={r.id} id={`ref-${r.id}`} className={cn('rounded-2xl transition-shadow', marked === r.id && 'ring-4 ring-teal-300')}>
                  <ReferralCard referral={r} userId={userId} onAction={handleAction} />
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* Quick tip at bottom */}
      {!loading && !error && (
        <div className="mt-6 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex items-start gap-3">
          <Stethoscope className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-blue-700 leading-relaxed">
            <strong>Clinical referrals are private</strong> — only you and the receiving doctor can see the patient information,
            and only what the referring doctor chose to send, with the patient's agreement. Accepting adds the patient to your
            records; your consultation can be sent back to the referring doctor.
            <button onClick={() => setShowSend(true)} className="ml-2 font-bold text-blue-800 underline underline-offset-2">
              Refer a patient <ArrowRight className="w-3 h-3 inline" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
