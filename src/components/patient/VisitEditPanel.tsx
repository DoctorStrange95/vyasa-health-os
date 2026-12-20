import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CopyX, History, Lock, Pencil, Plus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { api, isApiEnabled } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { editTimeLeft, formatTimeLeft, isAuthor } from '@/lib/visitEdit';
import type { VisitRecord } from '@/types';
import { formAndDrug } from '@/lib/rxCourse';

type Version = { savedAt?: string; savedBy?: string; data: Partial<VisitRecord> };

/** Edit button with the time left, or why it is locked; plus the edit count. */
export function VisitEditBar({ visit }: { visit: VisitRecord }) {
  const { user } = useAuthStore();
  const [, tick] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Refresh the countdown every minute while the visit is open.
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60_000); return () => clearInterval(t); }, []);

  const pendingUpload = useAppStore(s => s.outbox.some(o => o.key === `visit:${visit.id}`));
  const setVisitDuplicate = useAppStore(s => s.setVisitDuplicate);
  const left = editTimeLeft(visit, user);
  const mine = isAuthor(visit, user);
  const edits = visit.editCount ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {left > 0 ? (
          <Link to={`/app/consult/${visit.patientId}?edit=${visit.id}`}
            className="flex items-center gap-1.5 bg-white text-teal-800 hover:bg-teal-50 px-3 py-1.5 rounded-xl text-xs font-bold">
            <Pencil className="w-3.5 h-3.5" /> Edit · {formatTimeLeft(left)} left
          </Link>
        ) : user?.role !== 'nurse' && (
          <span className="flex items-center gap-1.5 bg-white/15 border border-white/20 px-2.5 py-1 rounded-xl text-[11px] font-semibold"
            title={mine ? 'Consultations can be edited for 24 hours. Add an addendum below.' : 'Only the doctor who wrote this consultation can edit it.'}>
            <Lock className="w-3 h-3" /> {mine ? 'Locked after 24 h' : 'Read-only'}
          </span>
        )}
        {pendingUpload && (
          <span className="flex items-center gap-1.5 bg-amber-400/90 text-amber-950 px-2.5 py-1 rounded-xl text-[11px] font-bold"
            title="Saved on this device. It uploads automatically when the server can be reached and you are signed in.">
            ⏳ Not on server yet — uploading
          </span>
        )}
        {mine && !pendingUpload && isApiEnabled() && (
          <button type="button"
            onClick={() => {
              const when = new Date(visit.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
              if (window.confirm(`Mark the consultation of ${when} (“${visit.diagnosis || 'Consultation'}”) as a duplicate?\n\nUse this when the same consultation was saved twice. It is hidden from the timeline and from the patient's app, but kept on record — you can undo it from Visit History.`)) {
                void setVisitDuplicate(visit, true);
              }
            }}
            title="Saved twice by mistake? Hide this copy — it stays on record."
            className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-1 rounded-xl text-[11px] font-semibold">
            <CopyX className="w-3 h-3" /> Mark as duplicate
          </button>
        )}
        {edits > 0 && (
          <button type="button" onClick={() => setHistoryOpen(true)}
            className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 border border-white/20 px-2.5 py-1 rounded-xl text-[11px] font-semibold">
            <History className="w-3 h-3" /> Edited {edits}×{visit.updatedAt ? ` · ${formatDateTime(visit.updatedAt)}` : ''}
          </button>
        )}
      </div>
      {historyOpen && <VersionHistory visit={visit} onClose={() => setHistoryOpen(false)} />}
    </>
  );
}

// Fields compared between versions, in the order a doctor reads them.
const FIELDS: [keyof VisitRecord, string][] = [
  ['chiefComplaint', 'Complaint'], ['diagnosis', 'Diagnosis'], ['drugs', 'Medicines'], ['investigation', 'Investigations'],
  ['advice', 'Advice'], ['followUp', 'Follow-up'], ['generalExam', 'General exam'], ['systemicExam', 'Systemic exam'], ['hopi', 'HOPI'],
];

function show(field: keyof VisitRecord, v: Partial<VisitRecord>): string {
  if (field === 'drugs') {
    return (v.drugs ?? []).filter(d => d.drug?.trim())
      .map(d => [formAndDrug(d.form, d.drug), d.strength, d.frequency, d.duration].filter(Boolean).join(' ')).join('\n') || '—';
  }
  const x = v[field];
  return typeof x === 'string' && x.trim() ? x : '—';
}

function VersionHistory({ visit, onClose }: { visit: VisitRecord; onClose: () => void }) {
  const [versions, setVersions] = useState<Version[] | null>(isApiEnabled() ? null : []);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isApiEnabled()) return;
    api.get<Version[]>(`/visits/${visit.id}/history`)
      .then(setVersions)
      .catch(() => setError('Could not load earlier versions. Check your connection.'));
  }, [visit.id]);

  // Newest first: the current record, then each earlier version.
  const rows: { label: string; data: Partial<VisitRecord> }[] = [
    { label: `Current · ${visit.updatedAt ? formatDateTime(visit.updatedAt) : ''}`, data: visit },
    ...[...(versions ?? [])].reverse().map((v, i, arr) => ({
      label: `${i === arr.length - 1 ? 'Original' : 'Earlier'} · saved ${v.savedAt ? formatDateTime(v.savedAt) : ''}`,
      data: v.data,
    })),
  ];

  return (
    <Modal open onClose={onClose} title="Edit history"
      footer={<button onClick={onClose} className="btn-secondary">Close</button>}>
      {error ? <p className="text-sm text-red-600">{error}</p>
        : !versions ? <p className="text-sm text-slate-500">Loading…</p>
        : (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">Only what changed is shown for earlier versions.</p>
            {rows.map((r, i) => {
              const older = rows[i + 1]?.data;
              const isEnd = i === 0 || i === rows.length - 1;
              const fields = FIELDS.filter(([f]) => show(f, r.data) !== '—' || (older && show(f, older) !== '—'))
                .filter(([f]) => isEnd || !older || show(f, r.data) !== show(f, older));
              const changed = i < rows.length - 1 && older ? FIELDS.filter(([f]) => show(f, r.data) !== show(f, older)).map(([, l]) => l) : [];
              return (
                <div key={i} className={cn('rounded-xl border p-3', i === 0 ? 'border-teal-200 bg-teal-50/50' : 'border-slate-200')}>
                  <div className="text-xs font-bold text-slate-700">{r.label}</div>
                  {changed.length > 0 && <div className="text-[11px] text-amber-700 mb-1">Changed from the version below: {changed.join(', ')}</div>}
                  <dl className="mt-1 space-y-1">
                    {fields.map(([f, l]) => (
                      <div key={f} className="grid grid-cols-[96px_1fr] gap-2 text-xs">
                        <dt className="font-semibold text-slate-500">{l}</dt>
                        <dd className="text-slate-800 whitespace-pre-line">{show(f, r.data)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        )}
    </Modal>
  );
}

/** Dated notes added after the consultation, by the author or a colleague. */
export function VisitAddenda({ visit, readOnly = false }: { visit: VisitRecord; readOnly?: boolean }) {
  const { user } = useAuthStore();
  const { addVisitAddendum } = useAppStore();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const list = visit.addenda ?? [];
  const canAdd = !readOnly && !!user && user.role !== 'nurse';
  if (!list.length && !canAdd) return null;

  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-500">Addenda</div>
        {canAdd && !open && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 min-h-[30px]">
            <Plus className="w-3.5 h-3.5" /> Add addendum
          </button>
        )}
      </div>
      {list.length === 0 && !open && (
        <p className="text-xs text-slate-500 mt-1">Add a dated note later — a lab result, a phone follow-up — without changing the consultation.</p>
      )}
      <ul className="mt-1.5 space-y-2">
        {list.map(a => (
          <li key={a.id} className="text-sm text-slate-800">
            <div className="text-[11px] text-slate-500">{formatDateTime(a.at)} · {a.by}</div>
            <p className="whitespace-pre-line">{a.text}</p>
          </li>
        ))}
      </ul>
      {open && (
        <div className="mt-2 space-y-2">
          <textarea autoFocus rows={3} value={text} onChange={e => setText(e.target.value)} className="input resize-y text-sm w-full"
            placeholder="e.g. Stool H. pylori positive — added clarithromycin; patient informed by phone." />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setOpen(false); setText(''); }} className="btn-secondary btn-sm">Cancel</button>
            <button type="button" disabled={!text.trim()} className="btn-primary btn-sm disabled:opacity-50"
              onClick={() => { addVisitAddendum(visit.id, visit.patientId, text.trim(), user!.name); setText(''); setOpen(false); }}>
              Save addendum
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
