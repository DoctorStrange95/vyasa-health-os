import { useEffect, useState } from 'react';
import { drugKey, drugWithDose } from '@/lib/rxCourse';
import { withoutTestName } from '@/lib/labs';
import { CornerDownLeft, FileText, Paperclip } from 'lucide-react';
import { cn } from '@/lib/utils';
import { docsApi, type PatientDocument } from '@/lib/visitFiles';
import { patientFilesApi, fileTitle, type DoctorFile } from '@/lib/patientFiles';
import { FileViewer } from '@/components/ui/FileViewer';
import { packetSources, referralsApi, type Referral, type ReferralPacket, type ReferralReply } from '@/lib/referrals';
import { bareDoctorName } from '@/lib/portal';

const line = (...xs: (string | undefined)[]) => xs.map(x => x?.trim()).filter(Boolean).join(' · ');

/** What the referring doctor sent along, as the other doctor reads it. */
export function PacketView({ referral, packet }: { referral: Referral; packet: ReferralPacket }) {
  const v = packet.vitals;
  // A sent document opens over the page (the consultation stays underneath).
  const [viewing, setViewing] = useState<NonNullable<ReferralPacket['files']>[number] | null>(null);
  return (
    <div className="space-y-1.5 text-xs text-slate-700">
      {!!packet.visitIds?.length && <div><b>Past visits ({packet.visitIds.length}):</b> in the patient's History, marked “Dr. {bareDoctorName(referral.referringDoctorName)} · before referral”</div>}
      {packet.note && (
        <div><b>Note{packet.note.date ? ` (${packet.note.date})` : ''}:</b> {line(packet.note.complaint, packet.note.history, packet.note.exam)}
          {packet.note.diagnosis && <div><b>Diagnosis:</b> {packet.note.diagnosis}</div>}
          {packet.note.advice && <div><b>Advice:</b> {packet.note.advice}</div>}
        </div>
      )}
      {!!packet.meds?.length && <div><b>Taking:</b> {packet.meds.map(m => line(drugWithDose(m.drug, m.dose), m.frequency)).join(', ')}</div>}
      {v && Object.keys(v).length > 0 && (
        <div><b>Vitals{v.at ? ` (${v.at})` : ''}:</b> {line(v.bp && `BP ${v.bp}`, v.pulse && `Pulse ${v.pulse}`, v.temp && `Temp ${v.temp}`, v.spo2 && `SpO₂ ${v.spo2}%`, v.weight && `Wt ${v.weight} kg`, v.sugar && `Sugar ${v.sugar}${v.sugarWhen ? ` ${({ fasting: 'fasting', pp: 'PP', random: 'random' } as const)[v.sugarWhen] ?? ''}` : ''}`)}</div>
      )}
      {!!packet.labs?.length && <div><b>Lab results:</b> {packet.labs.map(l => line([l.test, withoutTestName(l.test, l.result ?? '')].filter(Boolean).join(': '), l.date)).join('; ')}</div>}
      {!!packet.files?.length && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {packet.files.map(f => (
            <button key={f.id} type="button" onClick={() => setViewing(f)}
              className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-800">
              <Paperclip className="w-3 h-3" /> {f.title}{f.fromPatient ? <span className="font-normal text-slate-400"> · from the patient</span> : null}
            </button>
          ))}
        </div>
      )}
      {viewing && <FileViewer title={viewing.title} mime={viewing.mime} getLink={() => referralsApi.fileLink(referral.id, viewing.id)} onClose={() => setViewing(null)} />}
    </div>
  );
}

export const FOLLOW_UP_BY: Record<ReferralReply['followUpBy'], (referrer: string, specialist: string) => string> = {
  back: r => `Back to ${r} for follow-up`,
  me: (_r, s) => `${s} will follow up`,
  both: () => 'Shared care — both doctors',
};

/** The specialist's reply, as the referring doctor reads it. */
export function ReplyView({ referral, reply, onBringIn }: { referral: Referral; reply: ReferralReply; onBringIn?: (meds: ReferralReply['meds']) => void }) {
  const specialist = `Dr. ${bareDoctorName(referral.receivingDoctorName)}`;
  const referrer = `Dr. ${bareDoctorName(referral.referringDoctorName)}`;
  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-slate-700 space-y-1">
      <div className="font-semibold text-indigo-900 flex items-center gap-1.5"><CornerDownLeft className="w-3.5 h-3.5" /> Reply from {specialist}
        {referral.repliedAt && <span className="font-normal text-indigo-700/70">· {new Date(referral.repliedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>}
        {reply.updatedAt && reply.at && new Date(reply.updatedAt).getTime() > new Date(reply.at).getTime() + 60_000 && (
          <span className="font-normal text-indigo-700/70">· updated {new Date(reply.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
        )}
      </div>
      {reply.diagnosis && <div><b>Diagnosis:</b> {reply.diagnosis}</div>}
      {reply.summary && <div className="whitespace-pre-line">{reply.summary}</div>}
      {reply.meds.length > 0 && <div><b>Prescribed:</b> {reply.meds.map(m => line(drugWithDose(m.drug, m.dose), m.frequency, m.duration)).join(', ')}</div>}
      {reply.tests && <div><b>Tests:</b> {reply.tests}</div>}
      {reply.advice && <div><b>Advice:</b> {reply.advice}</div>}
      {!!reply.addenda?.length && (
        <div><b>Added later:</b>
          {reply.addenda.map((a, i) => <div key={i} className="whitespace-pre-line">{a.text}{a.at ? <span className="text-slate-400"> · {new Date(a.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span> : null}</div>)}
        </div>
      )}
      <div><b>Next:</b> {FOLLOW_UP_BY[reply.followUpBy](referrer, specialist)}{reply.followUp ? ` · in ${reply.followUp}` : ''}</div>
      {onBringIn && reply.meds.length > 0 && (
        <button type="button" onClick={() => onBringIn(reply.meds)} className="btn-secondary btn-sm mt-1">Bring these into today's prescription</button>
      )}
    </div>
  );
}

export interface SendAlongValue { packet: ReferralPacket | null; fileIds: string[]; consent: boolean; picked: boolean }

/**
 * Choosing what goes with a referral: the latest note, the medicines, the
 * vitals, lab results and documents of this patient. Nothing goes unless
 * ticked, and anything ticked needs the patient's agreement.
 */
export function SendAlong({ patientId, note, today, onChange }: {
  patientId: string;
  /** Today's note from an open consultation (instead of the last saved one). */
  note?: ReferralPacket['note'] | null;
  /** An open consultation's prescription and vitals, not saved yet: offered with the rest. */
  today?: { meds?: NonNullable<ReferralPacket['meds']>; vitals?: ReferralPacket['vitals'] | null } | null;
  onChange: (v: SendAlongValue) => void;
}) {
  const [src] = useState(() => {
    const s = packetSources(patientId);
    const mine = today?.meds ?? [];
    const k = (d: string) => drugKey(d);
    return {
      ...s,
      meds: [...mine, ...s.meds.filter(m => !mine.some(t => k(t.drug) === k(m.drug)))],
      vitals: today?.vitals ?? s.vitals,
    };
  });
  const theNote = note ?? src.note;
  const [docs, setDocs] = useState<PatientDocument[]>([]);
  // Files the patient shared with this clinic (reports, old prescriptions, scans) can go along too.
  const [shared, setShared] = useState<DoctorFile[]>([]);
  // Past consultations: each one chosen (all to begin with).
  const [visitIds, setVisitIds] = useState<Set<string>>(() => new Set(src.pastVisits.map(v => v.id)));
  const [moreVisits, setMoreVisits] = useState(false);
  const toggleVisit = (id: string) => setVisitIds(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [on, setOn] = useState({ note: !!theNote, meds: src.meds.length > 0, vitals: !!src.vitals, labs: src.labs.length > 0 });
  const [files, setFiles] = useState<Set<string>>(new Set());
  const [consent, setConsent] = useState(false);
  useEffect(() => {
    docsApi.list(patientId).then(setDocs).catch(() => {});
    patientFilesApi.forPatient(patientId).then(setShared).catch(() => {});
  }, [patientId]);
  const toggle = (id: string) => setFiles(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  useEffect(() => {
    const packet: ReferralPacket = {};
    if (visitIds.size) packet.visitIds = src.pastVisits.filter(v => visitIds.has(v.id)).map(v => v.id);
    if (on.note && theNote) packet.note = theNote;
    if (on.meds && src.meds.length) packet.meds = src.meds;
    if (on.vitals && src.vitals) packet.vitals = src.vitals;
    if (on.labs && src.labs.length) packet.labs = src.labs;
    const picked = Object.keys(packet).length > 0 || files.size > 0;
    onChange({ packet: Object.keys(packet).length ? packet : null, fileIds: [...files], consent, picked });
  }, [on, files, consent, visitIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const row = (k: keyof typeof on, label: string, enabled: boolean) => (
    <label key={k} className={cn('flex items-center gap-2 text-sm py-0.5', !enabled && 'text-slate-400')}>
      <input type="checkbox" disabled={!enabled} checked={enabled && on[k]} onChange={() => setOn(x => ({ ...x, [k]: !x[k] }))} /> {label}
    </label>
  );
  const picked = visitIds.size > 0 || (on.note && !!theNote) || (on.meds && src.meds.length > 0) || (on.vitals && !!src.vitals) || (on.labs && src.labs.length > 0) || files.size > 0;
  return (
    <div className="rounded-xl border border-slate-200 p-3 space-y-1">
      <div className="text-xs font-bold text-slate-600 mb-1">Send along — the other doctor sees only what you tick</div>
      {src.pastVisits.length === 0 ? (
        <div className="text-sm text-slate-400 py-0.5 pl-6">Past visits (none yet)</div>
      ) : (
        <div className="pb-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="text-sm text-slate-700">Past visits — {visitIds.size} of {src.pastVisits.length} chosen</span>
            <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setVisitIds(new Set(src.pastVisits.map(v => v.id)))}>All</button>
            <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setVisitIds(new Set())}>None</button>
          </div>
          <p className="text-[11px] text-slate-500 pl-0.5">The other doctor reads the ones you tick in the patient's history, with their prescriptions and tests.</p>
          {(moreVisits ? src.pastVisits : src.pastVisits.slice(0, 6)).map(v => (
            <label key={v.id} className="flex items-center gap-2 text-sm py-0.5 pl-3 min-w-0">
              <input type="checkbox" checked={visitIds.has(v.id)} onChange={() => toggleVisit(v.id)} />
              <span className="truncate">
                {new Date(v.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} — {v.what}
                {v.doctorName ? <span className="text-slate-400"> · {v.doctorName}</span> : null}
              </span>
            </label>
          ))}
          {!moreVisits && src.pastVisits.length > 6 && (
            <button type="button" className="text-xs font-semibold text-teal-700 pl-3" onClick={() => setMoreVisits(true)}>Show {src.pastVisits.length - 6} older</button>
          )}
        </div>
      )}
      {row('note', theNote ? `Consultation note${theNote.date ? ` (${theNote.date})` : ''}${theNote.diagnosis ? ` — ${theNote.diagnosis}` : ''}` : 'Consultation note (none yet)', !!theNote)}
      {row('meds', `Medicines — today's and running (${src.meds.length})`, src.meds.length > 0)}
      {row('vitals', src.vitals ? `Latest vitals (${src.vitals.at})` : 'Latest vitals (none)', !!src.vitals)}
      {row('labs', `Lab results (${src.labs.length})`, src.labs.length > 0)}
      {docs.length === 0 && shared.length === 0 && <div className="text-sm text-slate-400 py-0.5 pl-6">Documents (none on this patient's record)</div>}
      {shared.length > 0 && (
        <div className="pt-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1"><FileText className="w-3 h-3" /> Shared by the patient ({shared.length})</div>
          {shared.slice(0, 20).map(f => (
            <label key={f.id} className="flex items-center gap-2 text-sm py-0.5 min-w-0">
              <input type="checkbox" checked={files.has(`pf:${f.id}`)} onChange={() => toggle(`pf:${f.id}`)} />
              <span className="truncate">{fileTitle(f)}{f.docDate ? <span className="text-slate-400"> · {f.docDate}</span> : null}</span>
            </label>
          ))}
        </div>
      )}
      {docs.length > 0 && (
        <div className="pt-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1"><FileText className="w-3 h-3" /> On the clinic record ({docs.length})</div>
          {docs.slice(0, 20).map(d => (
            <label key={d.id} className="flex items-center gap-2 text-sm py-0.5 min-w-0">
              <input type="checkbox" checked={files.has(d.id)} onChange={() => toggle(d.id)} />
              <span className="truncate">{d.title}</span>
            </label>
          ))}
        </div>
      )}
      {picked && (
        <label className="flex items-start gap-2 text-xs text-slate-700 pt-2 border-t border-slate-100 mt-2">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={() => setConsent(c => !c)} />
          <span><b>The patient agreed</b> to share these with the other doctor. Their reply comes back to you.</span>
        </label>
      )}
    </div>
  );
}
