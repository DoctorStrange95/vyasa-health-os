import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Ban, Building2, CheckCircle2, ExternalLink, FileBadge, History, Loader2, Mail, MessageCircle,
  Phone, Search, Send, ShieldCheck, UserRound, X, XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ago, approvalsApi, isPlaceholderEmail, REJECT_REASONS, ROLE_ONE,
  type Applicant, type ApprovalStatus, type LoginSession, type RoleGroup,
} from '@/lib/crm';
import { PersonPanel } from '@/components/crm/PersonPanel';

const NMC_REGISTER = 'https://www.nmc.org.in/information-desk/indian-medical-register/';
const TABS: [ApprovalStatus | 'all', string][] = [['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['suspended', 'Blocked'], ['all', 'All']];
const KINDS: [RoleGroup | 'all', string][] = [['all', 'Everyone'], ['doctor', 'Doctors'], ['pharmacy', 'Pharmacies'], ['lab', 'Labs'], ['staff', 'Clinic staff']];
const STATUS_TONE: Record<ApprovalStatus, [string, string]> = {
  pending: ['Waiting', 'bg-amber-100 text-amber-800'],
  approved: ['Approved', 'bg-emerald-100 text-emerald-800'],
  rejected: ['Rejected', 'bg-red-100 text-red-700'],
  suspended: ['Blocked', 'bg-slate-200 text-slate-700'],
};
const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
/** A pharmacy or lab is shown by its business name. */
const shownName = (a: Applicant) => (a.partner?.name || a.name);
const bareName = (n: string) => n.replace(/^\s*(dr\.?\s+)+/i, '').trim();
const device = (ua: string | null) => (!ua ? '' : /android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /macintosh/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'Browser');

/** Every doctor, pharmacy, lab and staff member who signed up — check, then approve or reject. */
export default function ApprovalsView() {
  const [list, setList] = useState<Applicant[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<ApprovalStatus | 'all'>('pending');
  const [kind, setKind] = useState<RoleGroup | 'all'>('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<number | 'bulk' | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [rejecting, setRejecting] = useState<Applicant | null>(null);
  const [emailing, setEmailing] = useState<Applicant | null>(null);
  const [history, setHistory] = useState<Applicant | null>(null);
  const [profile, setProfile] = useState<number | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    approvalsApi.list().then(r => { if (alive) setList(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [reload]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4000); return () => clearTimeout(t); }, [toast]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0, pending: 0, approved: 0, rejected: 0, suspended: 0 };
    for (const a of list ?? []) { if (kind === 'all' || a.group === kind) { c.all += 1; c[a.status] = (c[a.status] ?? 0) + 1; } }
    return c;
  }, [list, kind]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list ?? []).filter(a => (tab === 'all' || a.status === tab) && (kind === 'all' || a.group === kind)
      && (!t || [a.name, a.email, a.phone, a.regNumber, a.medicalCouncil, a.city, a.state, a.specialty, a.partner?.name, a.partner?.licence, a.partner?.gstin]
        .some(v => v?.toLowerCase().includes(t))));
  }, [list, tab, kind, q]);
  const askable = (list ?? []).filter(a => a.status === 'pending' && a.group === 'doctor' && a.email && !a.certificateAt
    && (!a.proofAskedAt || now - new Date(a.proofAskedAt).getTime() > 2 * 86_400_000));

  const patch = (id: number, p: Partial<Applicant>) => setList(l => l && l.map(a => (a.id === id ? { ...a, ...p } : a)));
  async function act(id: number, fn: () => Promise<unknown>, after: Partial<Applicant>, text: string) {
    setBusy(id);
    try { await fn(); patch(id, after); setToast({ text }); }
    catch (e) { setToast({ text: e instanceof Error ? e.message : 'Something went wrong', bad: true }); }
    finally { setBusy(null); setConfirmBlock(null); }
  }
  /** Open the certificate in a new tab (a link that works for 5 minutes). */
  async function openCertificate(a: Applicant) {
    const tab = window.open('', '_blank'); // open now, so the browser doesn't block it
    try {
      const r = await approvalsApi.certificate(a.id);
      if (tab) tab.location.replace(r.url); else window.location.assign(r.url);
    } catch (e) {
      tab?.close();
      setToast({ text: e instanceof Error ? e.message : 'Could not open the certificate', bad: true });
    }
  }
  async function askProof(ids?: number[]) {
    setBusy(ids?.length === 1 ? ids[0] : 'bulk');
    try {
      const r = await approvalsApi.requestProof(ids);
      setToast(r.sent
        ? { text: `Asked ${r.sent} doctor${r.sent === 1 ? '' : 's'} for their certificate — replies come to support@vyasaa.com${r.failed.length ? ` · couldn't email ${r.failed.join(', ')}` : ''}` }
        : r.failed.length
          ? { text: `Couldn't email ${r.failed.join(', ')} — the email service refused it. See Health for the reason.`, bad: true }
          : { text: 'Nobody to ask — they may have uploaded a certificate already, or are no longer waiting.' });
      setReload(n => n + 1);
    } catch (e) { setToast({ text: e instanceof Error ? e.message : 'Could not send', bad: true }); }
    finally { setBusy(null); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Approvals</h1>
          <p className="text-sm text-slate-500">Check each registration, then approve or reject. They get an email either way.</p>
        </div>
        {askable.length > 0 && (
          <button type="button" className="btn-secondary" disabled={busy === 'bulk'}
            onClick={() => { if (window.confirm(`Email ${askable.length} waiting doctor${askable.length === 1 ? '' : 's'} asking for their registration certificate?`)) void askProof(); }}>
            {busy === 'bulk' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileBadge className="w-4 h-4" />} Ask {askable.length} waiting doctor{askable.length === 1 ? '' : 's'} for certificate
          </button>
        )}
      </div>

      <div className="rounded-3xl bg-white border border-slate-200 p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-2xl bg-slate-100 p-1 overflow-x-auto">
            {TABS.map(([k, label]) => (
              <button key={k} type="button" onClick={() => setTab(k)}
                className={cn('whitespace-nowrap rounded-xl px-3.5 py-1.5 text-sm font-semibold', tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>
                {label} <span className={cn('ml-0.5 tabular-nums', k === 'pending' && counts.pending ? 'text-amber-600' : 'text-slate-400')}>{counts[k] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input !pl-9" placeholder="Name, email, phone, registration no., council…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search applicants" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {KINDS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setKind(k)}
              className={cn('rounded-full px-3 py-1 text-xs font-semibold border', kind === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300')}>{label}</button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!list && !error && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {list && shown.length === 0 && (
        <div className="rounded-3xl bg-white border border-slate-200 py-14 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <p className="mt-2 font-semibold text-slate-800">{tab === 'pending' ? 'Nobody is waiting' : 'Nobody here'}</p>
        </div>
      )}

      <div className="space-y-3">
        {shown.map(a => (
          <ApplicantCard key={a.id} a={a} busy={busy === a.id} confirmingBlock={confirmBlock === a.id}
            onApprove={() => { void act(a.id, () => approvalsApi.approve(a.id), { status: 'approved', approvedAt: new Date().toISOString() }, `${shownName(a)} approved — ${a.partner?.clinic ? 'the clinic doctor has been told' : "they've been emailed"}`); }}
            onReject={() => setRejecting(a)}
            onAskProof={() => { void askProof([a.id]); }}
            onEmail={() => setEmailing(a)}
            onHistory={() => setHistory(a)}
            onProfile={() => setProfile(a.id)}
            onOpenPerson={id => setProfile(id)}
            onBlock={() => (confirmBlock === a.id
              ? void act(a.id, () => approvalsApi.block(a.id), { status: 'suspended' }, `${shownName(a)} blocked — they can't sign in`)
              : setConfirmBlock(a.id))}
            onCancelBlock={() => setConfirmBlock(null)}
            onUnblock={() => { void act(a.id, () => approvalsApi.unblock(a.id), { status: 'approved' }, `${shownName(a)} unblocked`); }}
            onListed={show => { if (a.partner) void act(a.id, () => approvalsApi.setListed(a.id, show), { partner: { ...a.partner, listed: show } },
              show ? `${shownName(a)} is shown to patients again` : `${shownName(a)} is hidden from patients — sign-in still works`); }}
            onCertificate={() => { void openCertificate(a); }}
          />
        ))}
      </div>

      {rejecting && (
        <RejectSheet a={rejecting} onClose={() => setRejecting(null)}
          onDone={reason => { patch(rejecting.id, { status: 'rejected', rejectionReason: reason, rejectedAt: new Date().toISOString() }); setToast({ text: `${shownName(rejecting)} rejected — they've been emailed the reason` }); setRejecting(null); }} />
      )}
      {emailing && <EmailSheet a={emailing} onClose={() => setEmailing(null)} onSent={() => { patch(emailing.id, { emails: emailing.emails + 1 }); setToast({ text: `Email sent to ${shownName(emailing)}` }); setEmailing(null); }} />}
      {history && <HistorySheet a={history} onClose={() => setHistory(null)} />}
      {profile != null && <PersonPanel id={profile} onClose={() => setProfile(null)} onChanged={() => setReload(n => n + 1)} />}

      {toast && (
        <div role="status" className={cn('fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-xl max-w-[92vw]', toast.bad ? 'bg-red-600 text-white' : 'bg-slate-900 text-white')}>{toast.text}</div>
      )}
    </div>
  );
}

function Detail({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-semibold text-slate-500">{label}</div>
      <div className={cn('text-sm font-semibold break-words', value ? 'text-slate-900' : warn ? 'text-amber-700' : 'text-slate-400')}>{value || (warn ? 'Not given' : '—')}</div>
    </div>
  );
}

function ApplicantCard({ a, busy, confirmingBlock, onApprove, onReject, onAskProof, onEmail, onHistory, onProfile, onOpenPerson, onBlock, onCancelBlock, onUnblock, onListed, onCertificate }: {
  a: Applicant; busy: boolean; confirmingBlock: boolean;
  onApprove: () => void; onReject: () => void; onAskProof: () => void; onEmail: () => void; onHistory: () => void; onProfile: () => void;
  onOpenPerson: (id: number) => void;
  onBlock: () => void; onCancelBlock: () => void; onUnblock: () => void; onListed: (show: boolean) => void; onCertificate: () => void;
}) {
  const [label, tone] = STATUS_TONE[a.status] ?? STATUS_TONE.pending;
  const phone = a.phone.replace(/\D/g, '');
  const wa = phone ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone.replace(/^0/, '91')}` : '';
  const isDoctor = a.group === 'doctor';
  const p = a.partner;
  const link = p?.clinic ?? null;
  const email = isPlaceholderEmail(a.email) ? '' : a.email;
  const org = a.hospital ?? null;
  const orgWord = org?.type === 'clinic' ? 'Clinic' : 'Hospital';
  const badge = org?.isAdmin ? `${orgWord} admin`
    : org && isDoctor ? `Doctor · ${org.name}`
    : a.role === 'clinic_admin' ? 'Doctor · own practice' : ROLE_ONE[a.group];

  return (
    <article className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-5">
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex-1 min-w-0 space-y-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="font-bold text-slate-900 text-base">{shownName(a)}</h2>
              <span className={cn('text-[11px] font-semibold rounded px-1.5 py-0.5', org ? 'text-indigo-800 bg-indigo-50' : 'text-slate-600 bg-slate-100')}>{badge}</span>
              <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{label}</span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Registered {when(a.joinedAt)} ·{' '}
              <button type="button" className="text-teal-700 font-semibold hover:underline" onClick={onHistory}>{a.logins} sign-in{a.logins === 1 ? '' : 's'}{a.lastLogin ? `, last ${ago(a.lastLogin)}` : ''}</button>
              {a.emails > 0 && ` · ${a.emails} email${a.emails === 1 ? '' : 's'} sent`}
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {email && <a className="text-slate-700 hover:text-teal-700 inline-flex items-center gap-1.5 min-w-0" href={`mailto:${email}`}><Mail className="w-3.5 h-3.5 text-slate-400 flex-none" /><span className="truncate">{email}</span></a>}
            {phone && <a className="text-slate-700 hover:text-teal-700 inline-flex items-center gap-1.5" href={`tel:${phone}`}><Phone className="w-3.5 h-3.5 text-slate-400" />{a.phone}</a>}
            {wa && <a className="text-emerald-700 hover:underline inline-flex items-center gap-1.5" href={wa} target="_blank" rel="noreferrer"><MessageCircle className="w-3.5 h-3.5" />WhatsApp</a>}
          </div>

          {org?.isAdmin ? (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3 text-sm space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-800">
                <Building2 className="w-3.5 h-3.5" /> {orgWord} account — the parent profile
              </div>
              <div className="font-semibold text-slate-900">{org.name}</div>
              <div>
                <div className="text-[11px] text-slate-500">Doctors in this {orgWord.toLowerCase()} · {org.doctors.length}</div>
                {org.doctors.length ? (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {org.doctors.map(d => (
                      <button key={d.id} type="button" onClick={() => onOpenPerson(d.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100">
                        {d.name}{d.specialty ? <span className="font-normal text-slate-500">· {d.specialty}</span> : null}
                        <span className="font-normal text-slate-500">· {d.reg ? `Reg. ${d.reg}` : 'no reg. no.'}</span>
                      </button>
                    ))}
                  </div>
                ) : <div className="text-xs font-semibold text-amber-700 mt-0.5">No doctors yet — use “Add a doctor” in their profile</div>}
              </div>
            </div>
          ) : isDoctor || a.group === 'staff' ? (
            <div className="rounded-2xl bg-slate-50 p-3 grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-2.5">
              <Detail label="Medical council" value={a.medicalCouncil} warn={isDoctor} />
              <Detail label="Registration no." value={a.regNumber} warn={isDoctor} />
              <Detail label="State of registration" value={a.regState} warn={isDoctor} />
              <Detail label="Degrees" value={a.degrees} warn={isDoctor} />
              <Detail label="Specialty" value={a.specialty} />
              <Detail label="Practises in" value={[a.city, a.state].filter(Boolean).join(', ')} />
              {a.clinicName && <Detail label="Clinic" value={a.clinicName} />}
            </div>
          ) : p ? (
            <div className="rounded-2xl bg-slate-50 p-3 grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-2.5">
              <Detail label={p.kind === 'lab' ? 'Lab licence / registration' : 'Drug licence no.'} value={p.licence} warn />
              {p.kind === 'lab' && <Detail label="NABL no." value={p.nabl} />}
              <Detail label="GSTIN" value={p.gstin} />
              <Detail label="Contact person" value={p.contact} />
              <Detail label="Address" value={[p.address, p.pincode].filter(Boolean).join(' · ')} warn />
              <Detail label="City" value={[a.city, a.state].filter(Boolean).join(', ')} />
            </div>
          ) : null}

          {org && !org.isAdmin && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-800"><Building2 className="w-3.5 h-3.5" /> Works in</span>
              {org.adminId
                ? <button type="button" className="font-semibold text-teal-800 hover:underline" onClick={() => onOpenPerson(org.adminId!)}>{org.name}</button>
                : <span className="font-semibold text-slate-900">{org.name}</span>}
              <span className="text-xs text-slate-600">— added and managed by the {orgWord.toLowerCase()}; its admin is the parent profile</span>
            </div>
          )}

          {link && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3 text-sm">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-800">
                <Building2 className="w-3.5 h-3.5" /> {p?.kind === 'lab' ? 'Clinic lab' : 'Clinic pharmacy'} — belongs to a clinic
              </div>
              <div className="mt-1.5 grid sm:grid-cols-2 gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Clinic</div>
                  <div className="font-semibold text-slate-900 truncate">{link.name || '—'}</div>
                  {link.address && <div className="text-xs text-slate-600">{link.address}</div>}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Clinic owner</div>
                  {link.owner ? (
                    <>
                      <button type="button" className="font-semibold text-teal-800 hover:underline text-left" onClick={() => onOpenPerson(link.owner!.id)}>{link.owner.name}</button>
                      <span className={cn('ml-1.5 text-[10px] font-semibold rounded-full px-1.5 py-0.5', (STATUS_TONE[link.owner.status as ApprovalStatus] ?? STATUS_TONE.pending)[1])}>
                        {(STATUS_TONE[link.owner.status as ApprovalStatus] ?? STATUS_TONE.pending)[0]}
                      </span>
                      <div className={cn('text-xs', link.owner.reg ? 'text-slate-600' : 'text-red-600 font-semibold')}>
                        {link.owner.reg ? `Reg. ${link.owner.reg}${link.owner.council ? ` · ${link.owner.council}` : ''}` : 'No registration number'}
                      </div>
                    </>
                  ) : <div className="text-slate-500">—</div>}
                </div>
                {link.addedBy && (
                  <div className="sm:col-span-2 text-xs text-slate-600">
                    Added by{' '}
                    <button type="button" className="font-semibold text-teal-800 hover:underline" onClick={() => onOpenPerson(link.addedBy!.id)}>{link.addedBy.name}</button>
                    {' '}({link.addedBy.role.replace('_', ' ')}){link.owner && link.addedBy.id !== link.owner.id ? ' — not the owner' : ''}
                  </div>
                )}
              </div>
              {link.owner && link.owner.status !== 'approved' && (
                <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">
                  <AlertTriangle className="w-3 h-3" /> The clinic's doctor isn't approved yet
                </div>
              )}
            </div>
          )}

          {isDoctor && (a.clinicPartners?.length ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-semibold text-slate-600">Clinic pharmacy / lab:</span>
              {a.clinicPartners!.map(c => (
                <button key={c.id} type="button" onClick={() => onOpenPerson(c.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 hover:bg-indigo-100">
                  {c.kind === 'lab' ? 'Lab' : 'Pharmacy'} · {c.name}
                  <span className="font-normal text-slate-500">· {(STATUS_TONE[c.status as ApprovalStatus] ?? STATUS_TONE.pending)[0]}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {a.sameRegAs.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-100 rounded-full px-2 py-0.5">
                <AlertTriangle className="w-3 h-3" /> Same registration no. as {a.sameRegAs.map(x => `${x.name}${x.status === 'suspended' ? ' (blocked)' : x.status === 'rejected' ? ' (rejected)' : ''}`).join(', ')}
              </span>
            )}
            {a.proofAskedAt && a.status === 'pending' && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-slate-100 rounded-full px-2 py-0.5"><FileBadge className="w-3 h-3" /> Certificate asked {ago(a.proofAskedAt)}</span>
            )}
            {a.status === 'rejected' && a.rejectionReason && (
              <span className="text-[11px] font-semibold text-red-700 bg-red-50 rounded-full px-2 py-0.5">Rejected {a.rejectedAt ? ago(a.rejectedAt) : ''}: {a.rejectionReason}</span>
            )}
            {a.status === 'approved' && a.approvedAt && <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5">Approved {ago(a.approvedAt)}</span>}
            {link && !a.certificateAt && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5"><FileBadge className="w-3 h-3" /> No licence uploaded</span>
            )}
            {isDoctor && !a.certificateAt && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5"><FileBadge className="w-3 h-3" /> No certificate uploaded</span>
            )}
            {isDoctor && (
              <a href={NMC_REGISTER} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 bg-teal-50 rounded-full px-2 py-0.5 hover:underline">
                Check NMC register <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="lg:w-60 flex-none space-y-2">
          <div className="grid grid-cols-2 gap-2">
            {a.clinicDecides && a.status === 'pending' && (
              <div className="col-span-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
                <b className="text-slate-800">The clinic decides.</b> Waiting for {a.joiningClinic || 'their clinic'}{a.invitedByName ? ` (${a.invitedByName})` : ''} to approve.
              </div>
            )}
            {!(a.clinicDecides && a.status === 'pending') && (a.status === 'pending' || a.status === 'rejected') && (
              <button type="button" className={cn('btn-primary justify-center', a.status === 'rejected' && 'col-span-2')} disabled={busy} onClick={onApprove}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Approve
              </button>
            )}
            {a.status === 'pending' && !a.clinicDecides && (
              <button type="button" className="btn-secondary justify-center !text-red-700 hover:!bg-red-50" disabled={busy} onClick={onReject}><XCircle className="w-4 h-4" /> Reject</button>
            )}
            {a.status === 'suspended' && (
              <button type="button" className="btn-primary justify-center col-span-2" disabled={busy} onClick={onUnblock}><ShieldCheck className="w-4 h-4" /> Unblock</button>
            )}
          </div>
          {a.certificateAt && (
            <button type="button" className="btn-secondary btn-sm w-full justify-center !text-teal-800 !border-teal-200 !bg-teal-50" onClick={onCertificate}>
              <FileBadge className="w-3.5 h-3.5" /> {p ? 'View licence' : 'View certificate'} <span className="text-[10px] font-normal text-slate-500">· {ago(a.certificateAt)}</span>
            </button>
          )}
          {a.status === 'pending' && isDoctor && a.email && !a.certificateAt && (
            <button type="button" className="btn-secondary btn-sm w-full justify-center" disabled={busy} onClick={onAskProof}>
              <FileBadge className="w-3.5 h-3.5" /> {a.proofAskedAt ? 'Ask again for certificate' : 'Ask for certificate'}
            </button>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" className="btn-secondary btn-sm justify-center" disabled={busy || !email} onClick={onEmail}><Mail className="w-3.5 h-3.5" /> Email</button>
            <button type="button" className="btn-secondary btn-sm justify-center" onClick={onProfile}><UserRound className="w-3.5 h-3.5" /> Profile</button>
            <button type="button" className="btn-secondary btn-sm justify-center" onClick={onHistory}><History className="w-3.5 h-3.5" /> Sign-ins</button>
            {a.status !== 'suspended' && !confirmingBlock && (
              <button type="button" className="btn-secondary btn-sm justify-center !text-amber-700" disabled={busy} onClick={onBlock}><Ban className="w-3.5 h-3.5" /> Block</button>
            )}
          </div>
          {p && !p.clinic && a.status === 'approved' && p.listed !== undefined && (
            <button type="button" role="switch" aria-checked={p.listed} disabled={busy} onClick={() => onListed(!p.listed)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-50">
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-800">{p.listed ? 'Shown to patients' : 'Hidden from patients'}</span>
                <span className="block text-[11px] text-slate-500">Website, “near me” and doctor search</span>
              </span>
              <span className={cn('relative w-10 h-6 rounded-full flex-none transition-colors', p.listed ? 'bg-teal-500' : 'bg-slate-300')}>
                <span className={cn('absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform', p.listed && 'translate-x-4')} />
              </span>
            </button>
          )}
          {confirmingBlock && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 space-y-2">
              <div className="font-semibold">Block {a.partner ? shownName(a) : bareName(a.name)}? They won't be able to sign in.</div>
              <div className="flex gap-1.5">
                <button type="button" className="rounded-lg bg-amber-600 text-white px-3 py-1 font-semibold" disabled={busy} onClick={onBlock}>Block</button>
                <button type="button" className="rounded-lg bg-white border border-amber-200 px-3 py-1 font-semibold" onClick={onCancelBlock}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/40 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0"><h2 className="font-bold text-slate-900">{title}</h2>{sub && <p className="text-xs text-slate-500 truncate">{sub}</p>}</div>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function RejectSheet({ a, onClose, onDone }: { a: Applicant; onClose: () => void; onDone: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true); setError('');
    try { await approvalsApi.reject(a.id, reason.trim()); onDone(reason.trim()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not reject'); }
    finally { setBusy(false); }
  }
  return (
    <Sheet title={`Reject ${shownName(a)}`} sub="They get an email with this reason and can reapply." onClose={onClose}>
      <div className="flex flex-wrap gap-1.5">
        {REJECT_REASONS.map(r => (
          <button key={r} type="button" onClick={() => setReason(r)}
            className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold', reason === r ? 'bg-red-50 border-red-200 text-red-700' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>{r}</button>
        ))}
      </div>
      <textarea className="input min-h-[90px]" maxLength={500} placeholder="Reason (shown to them)" value={reason} onChange={e => setReason(e.target.value)} aria-label="Reason" />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="button" className="w-full rounded-2xl bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 inline-flex items-center justify-center gap-2 disabled:opacity-50" disabled={busy || reason.trim().length < 3} onClick={() => { void submit(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />} Reject and email reason
      </button>
    </Sheet>
  );
}

function EmailSheet({ a, onClose, onSent }: { a: Applicant; onClose: () => void; onSent: () => void }) {
  const greet = a.group === 'doctor' ? `Dear Dr. ${bareName(a.name)},` : `Dear ${a.partner?.contact || a.name},`;
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState(`${greet}\n\n\n\nWarm regards,\nVyasa team`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send() {
    setBusy(true); setError('');
    try { await approvalsApi.email(a.id, subject.trim(), body.trim()); onSent(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(false); }
  }
  return (
    <Sheet title={`Email ${shownName(a)}`} sub={`${a.email} · replies come to support@vyasaa.com`} onClose={onClose}>
      <label className="block text-xs font-semibold text-slate-500">Subject
        <input className="input mt-1" maxLength={160} value={subject} onChange={e => setSubject(e.target.value)} autoFocus /></label>
      <label className="block text-xs font-semibold text-slate-500">Message
        <textarea className="input mt-1 min-h-[200px]" maxLength={5000} value={body} onChange={e => setBody(e.target.value)} /></label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="button" className="btn-primary w-full justify-center" disabled={busy || subject.trim().length < 2 || body.trim().length < 2} onClick={() => { void send(); }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send email
      </button>
    </Sheet>
  );
}

function HistorySheet({ a, onClose }: { a: Applicant; onClose: () => void }) {
  const [rows, setRows] = useState<LoginSession[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    approvalsApi.sessions(a.id).then(r => { if (alive) setRows(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [a.id]);
  return (
    <Sheet title="Sign-in history" sub={shownName(a)} onClose={onClose}>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!rows && !error && <Loader2 className="w-5 h-5 animate-spin text-teal-500 mx-auto" />}
      {rows && rows.length === 0 && <p className="text-sm text-slate-500 text-center py-6">Has never signed in.</p>}
      {rows && rows.length > 0 && (
        <ol className="divide-y divide-slate-100">
          {rows.map((s, i) => (
            <li key={i} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span className="text-slate-800">{when(s.logged_in_at)}</span>
              <span className="text-xs text-slate-500 text-right">{[device(s.user_agent), s.location_label].filter(Boolean).join(' · ') || '—'}</span>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}
