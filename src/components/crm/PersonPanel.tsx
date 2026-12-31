import { useEffect, useState } from 'react';
import {
  Bell, BellRing, Building2, CalendarClock, KeyRound, Check, CheckCircle2, FileText, Loader2, LogIn, Mail, MessageCircle,
  ExternalLink, MapPin, Package, Pencil, Phone, ShoppingBag, StickyNote, Tag, Trash2, UserPlus, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ago, crmApi, isPlaceholderEmail, ROLE_ONE, STAGE, type CrmClinic, type CrmDetail, type CrmEditable, type CrmPerson, type CrmProfile } from '@/lib/crm';
import { NotifySheet } from './NotifySheet';
import { EmailSheet } from './EmailSheet';
import { AddDoctor, ConvertToHospital, TempPassword } from './HospitalSetup';

/** "Doctor", "Staff · nurse", or — for a hospital's own login — "Hospital / clinic admin". */
const roleLine = (p: CrmPerson) =>
  p.role === 'clinic_manager' ? 'Hospital / clinic admin' : `${ROLE_ONE[p.group]}${p.group === 'staff' ? ` · ${p.role.replace('_', ' ')}` : ''}`;

const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const dateLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?';

export function PersonRow({ p, onOpen, onNotify }: { p: CrmPerson; onOpen: () => void; onNotify?: () => void }) {
  const [stage, tone] = STAGE[p.stage];
  return (
    <div className="flex items-stretch hover:bg-slate-50">
    <button type="button" onClick={onOpen} className="flex-1 min-w-0 text-left px-4 py-3 flex items-start gap-3">
      <div className="w-9 h-9 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center text-xs font-bold flex-none">{initials(p.name)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-900">{p.name || '—'}</span>
          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">{roleLine(p)}</span>
          <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{stage}</span>
          {p.dueFollowups > 0 && <span className="text-[11px] font-bold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">Follow-up due</span>}
          {p.tags.map(t => <span key={t} className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 rounded-full px-1.5 py-0.5">#{t}</span>)}
          {(p.invited ?? 0) > 0 && <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 rounded-full px-2 py-0.5">🎁 Brought {p.invited}</span>}
        </div>
        <div className="text-xs text-slate-500 truncate">
          {[p.business && p.business !== p.name ? p.business : '', p.specialty, p.city].filter(Boolean).join(' · ') || '—'}
        </div>
        <div className="text-xs text-slate-500">{p.activityLabel}</div>
      </div>
      <div className="text-right text-xs text-slate-500 flex-none hidden sm:block">
        <div>Joined {ago(p.joinedAt)}</div>
        <div>Active {ago(p.lastLogin)}</div>
      </div>
    </button>
    {onNotify && (
      <button type="button" onClick={onNotify} title={`Message ${p.name} in the bell`} aria-label={`Notify ${p.name}`}
        className="self-center mr-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:border-teal-300 hover:bg-teal-50">
        <Bell className="w-3.5 h-3.5" /><span className="hidden md:inline">Notify</span>
      </button>
    )}
    </div>
  );
}

const KIND_ICON: Record<string, typeof LogIn> = {
  joined: UserPlus, approved: CheckCircle2, login: LogIn, email: Mail, booking: CalendarClock, request: CalendarClock,
  visit: FileText, order: Package, bill: ShoppingBag, notify: Bell,
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Mon–Sat 10:00–13:00, 17:00–20:00 · Sun 10:00–12:00" from a clinic's week. */
function hoursText(schedule: CrmClinic['schedule']): string {
  const open = schedule.filter(d => d.open).sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7));
  if (!open.length) return '';
  const times = (d: CrmClinic['schedule'][number]) => (d.sessions ?? []).filter(x => x.start && x.end).map(x => `${x.start}–${x.end}`).join(', ');
  const groups: { from: number; to: number; t: string }[] = [];
  for (const d of open) {
    const t = times(d); const last = groups[groups.length - 1];
    if (last && last.t === t && (last.to + 1) % 7 === d.day) last.to = d.day; else groups.push({ from: d.day, to: d.day, t });
  }
  return groups.map(g => `${DAYS[g.from]}${g.to !== g.from ? `–${DAYS[g.to]}` : ''}${g.t ? ` ${g.t}` : ''}`).join(' · ');
}

function ProfileDetails({ profile }: { profile: CrmProfile }) {
  return (
    <div className="space-y-4">
      {profile.sections.map(sec => (
        <section key={sec.title}>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">{sec.title}</h3>
          <div className="rounded-2xl bg-slate-50 p-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
            {sec.items.map(it => (
              <div key={it.label} className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500">{it.label}</div>
                <div className={cn('text-sm font-semibold break-words', it.value ? 'text-slate-900' : it.warn ? 'text-amber-700' : 'text-slate-400')}>{it.value || (it.warn ? 'Not given' : '—')}</div>
              </div>
            ))}
            {sec.text && <p className="col-span-2 text-xs text-slate-600 whitespace-pre-line border-t border-slate-200 pt-2">{sec.text}</p>}
          </div>
        </section>
      ))}
      {profile.clinics.length > 0 && (
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Clinics · {profile.clinics.length}</h3>
          <div className="space-y-2">
            {profile.clinics.map(c => {
              const hours = hoursText(c.schedule);
              return (
                <div key={c.id} className="rounded-2xl border border-slate-200 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">{c.name || 'Clinic'}</span>
                    {!c.public && <span className="text-[10px] font-semibold rounded-full bg-slate-100 text-slate-600 px-1.5 py-0.5">Hidden from patients</span>}
                    {c.fee != null && <span className="text-[11px] text-slate-500">₹{c.fee.toLocaleString('en-IN')}</span>}
                  </div>
                  <div className={cn('text-xs mt-0.5 flex items-start gap-1', c.address || c.place ? 'text-slate-600' : 'text-amber-700')}>
                    <MapPin className="w-3 h-3 mt-0.5 flex-none" /><span>{[c.address, c.place].filter(Boolean).join(', ') || 'No address'}{!c.pinned && <span className="text-amber-700"> · no map pin</span>}</span>
                  </div>
                  <div className={cn('text-xs mt-0.5', hours ? 'text-slate-600' : 'text-amber-700')}>🕘 {hours || 'No opening hours — patients can’t book here'}</div>
                  {c.phone && <div className="text-xs text-slate-500 mt-0.5">📞 {c.phone}</div>}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

const REASONS = ['as per your registration certificate', 'as per your licence', 'to correct a typing mistake'];

/** Super admin corrects what was typed wrongly; saved on the server and the person is told. */
function EditDetails({ id, onSaved, onCancel }: { id: number; onSaved: (changed: number) => void; onCancel: () => void }) {
  const [e, setE] = useState<CrmEditable | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [reason, setReason] = useState(REASONS[0]);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    crmApi.details(id).then(r => { if (alive) { setE(r); setVals(r.values); } }).catch(x => { if (alive) setErr(x instanceof Error ? x.message : 'Could not load'); });
    return () => { alive = false; };
  }, [id]);
  const changed = e ? e.fields.filter(f => (vals[f.key] ?? '') !== (e.values[f.key] ?? '')) : [];
  async function save() {
    if (!e || !changed.length) return;
    setBusy(true); setErr('');
    try {
      const r = await crmApi.saveDetails(id, Object.fromEntries(changed.map(f => [f.key, vals[f.key] ?? ''])), reason, notify);
      onSaved(r.changed);
    } catch (x) { setErr(x instanceof Error ? x.message : 'Could not save'); setBusy(false); }
  }
  return (
    <section className="rounded-2xl border-2 border-teal-200 bg-teal-50/40 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wide text-teal-800">Correct details</h3>
        <button type="button" className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={onCancel}>Cancel</button>
      </div>
      {!e && !err && <div className="py-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-teal-600" /></div>}
      {e && (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {e.fields.map(f => {
              const edited = (vals[f.key] ?? '') !== (e.values[f.key] ?? '');
              return (
                <label key={f.key} className={cn('min-w-0', ['address', 'degrees', 'languages', 'medical_council', 'clinic_name'].includes(f.key) && 'col-span-2')}>
                  <span className="text-[11px] font-semibold text-slate-600">{f.label}{edited && <span className="text-teal-700"> · changed</span>}</span>
                  <input className={cn('input !py-1.5 text-sm', edited && '!border-teal-500 !bg-white')} value={vals[f.key] ?? ''} maxLength={f.max}
                    inputMode={f.kind === 'int' || f.key === 'pincode' || f.key === 'phone' ? 'numeric' : undefined}
                    onChange={ev => setVals(v => ({ ...v, [f.key]: ev.target.value }))} />
                  {edited && <span className="block text-[11px] text-slate-500 truncate">was: {e.values[f.key] || '(empty)'}</span>}
                </label>
              );
            })}
          </div>
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-600">Why (shown to them)</span>
            <select className="input !py-1.5 text-sm" value={reason} onChange={ev => setReason(ev.target.value)}>
              {REASONS.map(r => <option key={r} value={r}>Updated {r}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2 text-xs text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={notify} onChange={ev => setNotify(ev.target.checked)} />
            <span>Tell them what changed: bell, phone alert and email</span>
          </label>
        </>
      )}
      {err && <p className="text-xs font-semibold text-red-600">{err}</p>}
      {e && (
        <button type="button" className="btn-primary w-full justify-center" disabled={busy || !changed.length} onClick={() => { void save(); }}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          {changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}${notify ? ' & notify' : ''}` : 'No changes yet'}
        </button>
      )}
    </section>
  );
}

/** Remove a test / fake account — type DELETE to confirm. */
function DeleteAccount({ id, name, onDone }: { id: number; name: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    setBusy(true); setErr('');
    try { await crmApi.removeAccount(id); onDone(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not delete'); }
    finally { setBusy(false); }
  }
  if (!open) return (
    <button type="button" className="w-full text-xs font-semibold text-slate-500 hover:text-red-600 inline-flex items-center justify-center gap-1 py-2" onClick={() => setOpen(true)}>
      <Trash2 className="w-3.5 h-3.5" /> Delete this account (test / fake profile)
    </button>
  );
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-3 space-y-2 text-sm">
      <div className="font-semibold text-red-800">Delete {name}?</div>
      <p className="text-xs text-red-800">They're signed out at once, their name, email, phone, photo and public page are removed, and they disappear from every list and search. Their email can be used again. Medical records they created stay.</p>
      <input className="input !py-1.5 text-sm" placeholder="Type DELETE to confirm" value={typed} onChange={e => setTyped(e.target.value)} />
      <div className="flex gap-2">
        <button type="button" className="btn-secondary btn-sm !bg-red-600 !text-white !border-red-600 disabled:opacity-50" disabled={typed !== 'DELETE' || busy} onClick={() => { void go(); }}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Delete account</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => { setOpen(false); setTyped(''); }}>Cancel</button>
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}

export function PersonPanel({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<CrmDetail | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [fu, setFu] = useState({ due: todayIst(), note: '' });
  const [busy, setBusy] = useState('');
  const [notifying, setNotifying] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [passwording, setPasswording] = useState(false);
  const [addingDoctor, setAddingDoctor] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    let alive = true;
    crmApi.person(id).then(r => { if (alive) setD(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [id]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setError('');
    try { await fn(); onChanged(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(''); }
  }
  const p = d?.person;
  const mail = p?.email && !isPlaceholderEmail(p.email) ? p.email : '';
  const phone = (p?.phone ?? '').replace(/\D/g, '');
  const wa = phone ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}` : '';
  // A hospital login that still carries a doctor's details (a switch not finished).
  const leftover = !!d?.profile?.sections.some(x => x.title.startsWith('Doctor details still'));
  const saveTags = (tags: string[]) => run('tags', async () => { const r = await crmApi.setTags(id, tags); setD(x => x && { ...x, person: { ...x.person, tags: r.tags } }); });

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex justify-end" onClick={onClose}>
      <div className="w-full max-w-xl h-full bg-white shadow-2xl overflow-y-auto" onClick={e => e.stopPropagation()}>
        {!d ? (
          <div className="p-6">{error ? <p className="text-sm text-red-600">{error}</p> : <Loader2 className="w-6 h-6 animate-spin text-teal-500 mx-auto mt-16" />}</div>
        ) : p && (
          <div className="p-5 space-y-5">
            <div className="flex items-start gap-3">
              {d.profile?.photoUrl
                ? <img src={d.profile.photoUrl} alt="" className="w-12 h-12 rounded-full object-cover flex-none border border-slate-200" />
                : <div className="w-12 h-12 rounded-full bg-teal-600 text-white flex items-center justify-center font-bold flex-none">{initials(p.name)}</div>}
              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-extrabold text-slate-900">{p.name}</h2>
                <div className="text-sm text-slate-600">{roleLine(p)}{p.business && p.business !== p.name ? ` · ${p.business}` : ''}{p.specialty && p.role !== 'clinic_manager' ? ` · ${p.specialty}` : ''}</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', STAGE[p.stage][1])}>{STAGE[p.stage][0]}</span>
                  <span className="text-[11px] text-slate-500">Joined {ago(p.joinedAt)} · active {ago(p.lastLogin)} · {p.logins} sign-ins</span>
                </div>
                {(p.invitedBy || (p.invited ?? 0) > 0) && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {p.invitedBy && <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 rounded-full px-2 py-0.5">Invited by {p.invitedBy.name}</span>}
                    {(p.invited ?? 0) > 0 && <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 rounded-full px-2 py-0.5">🎁 Brought {p.invited} {p.invited === 1 ? 'person' : 'people'} to Vyasa</span>}
                  </div>
                )}
              </div>
              <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
            </div>

            <button type="button" className="btn-primary w-full justify-center" onClick={() => setNotifying(true)}><Bell className="w-4 h-4" /> Send a message to their bell</button>
            <div className="grid grid-cols-3 gap-2">
              <a href={phone ? `tel:${phone}` : undefined} className={cn('btn-secondary btn-sm justify-center', !phone && 'opacity-40 pointer-events-none')}><Phone className="w-4 h-4" /> Call</a>
              <a href={wa || undefined} target="_blank" rel="noreferrer" className={cn('btn-secondary btn-sm justify-center', !wa && 'opacity-40 pointer-events-none')}><MessageCircle className="w-4 h-4" /> WhatsApp</a>
              <button type="button" disabled={!mail} onClick={() => setEmailing(true)} className={cn('btn-secondary btn-sm justify-center', !mail && 'opacity-40 pointer-events-none')}><Mail className="w-4 h-4" /> Email</button>
            </div>
            <div className="text-xs text-slate-500 space-y-0.5">
              {p.phone && <div>📱 {p.phone}</div>}
              {mail && <div>✉️ {mail}</div>}
              {(p.city || p.state) && <div>📍 {[p.city, p.state].filter(Boolean).join(', ')}</div>}
              {d.profile?.publicUrl && (
                <a href={d.profile.publicUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline">
                  Public page: {d.profile.publicUrl.replace(/^https:\/\//, '')} <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {d.stats.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {d.stats.map(s => (
                  <div key={s.label} className="rounded-xl bg-slate-50 px-3 py-2"><div className="text-[11px] text-slate-500">{s.label}</div><div className="text-sm font-semibold text-slate-900">{s.value}</div></div>
                ))}
              </div>
            )}

            {p.group !== 'patient' && (editing
              ? <EditDetails id={id} onCancel={() => setEditing(false)} onSaved={changed => {
                  setEditing(false);
                  setSaved(changed ? `${changed} detail${changed === 1 ? '' : 's'} corrected and saved` : '');
                  crmApi.person(id).then(setD).catch(() => {});
                  onChanged();
                }} />
              : (
                <div className="flex items-center justify-between gap-2">
                  {saved ? <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> {saved}</span> : <span />}
                  <span className="flex gap-1.5">
                    {p.group === 'doctor' && (
                      <button type="button" className="btn-secondary btn-sm" title="A hospital or clinic that signed up as a doctor" onClick={() => setConverting(true)}><Building2 className="w-3.5 h-3.5" /> Switch to hospital</button>
                    )}
                    {p.role === 'clinic_manager' && (
                      <button type="button" className={leftover ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setAddingDoctor(true)}>
                        <UserPlus className="w-3.5 h-3.5" /> {leftover ? 'Move to a doctor' : 'Add a doctor'}
                      </button>
                    )}
                    <button type="button" className="btn-secondary btn-sm" title="Make a temporary password to share" onClick={() => setPasswording(true)}><KeyRound className="w-3.5 h-3.5" /> Login &amp; password</button>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => { setSaved(''); setEditing(true); }}><Pencil className="w-3.5 h-3.5" /> Edit details</button>
                  </span>
                </div>
              ))}
            {passwording && <TempPassword id={id} onClose={() => setPasswording(false)} />}
            {addingDoctor && (() => {
              const item = (label: string) => d.profile?.sections.flatMap(x => x.items).find(i => i.label === label)?.value ?? '';
              return <AddDoctor id={id} reg={{ regNo: item('Registration no.'), council: item('Medical council') }} onClose={() => { setAddingDoctor(false); crmApi.person(id).then(setD).catch(() => {}); onChanged(); }} />;
            })()}
            {converting && (() => {
              const item = (label: string) => d.profile?.sections.flatMap(x => x.items).find(i => i.label === label)?.value ?? '';
              return <ConvertToHospital id={id} name={p.name} reg={{ regNo: item('Registration no.'), council: item('Medical council'), phone: p.phone, email: mail ?? '' }}
                onClose={() => setConverting(false)} onDone={() => { crmApi.person(id).then(setD).catch(() => {}); onChanged(); }} />;
            })()}
            {d.profile && <ProfileDetails profile={d.profile} />}

            {/* Tags */}
            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5 flex items-center gap-1"><Tag className="w-3.5 h-3.5" /> Tags</h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {p.tags.map(t => (
                  <span key={t} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 bg-indigo-50 rounded-full pl-2 pr-1 py-0.5">#{t}
                    <button type="button" aria-label={`Remove ${t}`} className="p-0.5 rounded-full hover:bg-indigo-100" onClick={() => { void saveTags(p.tags.filter(x => x !== t)); }}><X className="w-3 h-3" /></button>
                  </span>
                ))}
                <form className="flex gap-1" onSubmit={e => { e.preventDefault(); const t = tagInput.trim().toLowerCase().replace(/^#/, ''); if (t) { void saveTags([...p.tags, t]); setTagInput(''); } }}>
                  <input className="input !py-1 !px-2 !w-32 text-xs" placeholder="add tag, e.g. vip" value={tagInput} onChange={e => setTagInput(e.target.value)} aria-label="New tag" />
                </form>
              </div>
            </section>

            {/* Follow-ups */}
            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5 flex items-center gap-1"><BellRing className="w-3.5 h-3.5" /> Follow-ups</h3>
              <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void run('fu', async () => { const r = await crmApi.addFollowup(id, fu.due, fu.note.trim()); setD(x => x && { ...x, followups: [r, ...x.followups] }); setFu({ due: todayIst(), note: '' }); }); }}>
                <input type="date" className="input !w-auto !py-1.5 text-sm" value={fu.due} min={todayIst()} onChange={e => setFu(x => ({ ...x, due: e.target.value }))} aria-label="Follow-up date" />
                <input className="input !py-1.5 text-sm flex-1 min-w-[160px]" placeholder="e.g. Call about clinic setup" value={fu.note} onChange={e => setFu(x => ({ ...x, note: e.target.value }))} aria-label="Follow-up note" />
                <button type="submit" className="btn-primary btn-sm" disabled={busy === 'fu'}>{busy === 'fu' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Remind me</button>
              </form>
              <div className="mt-2 space-y-1">
                {d.followups.map(f => (
                  <label key={f.id} className={cn('flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm', f.done ? 'text-slate-400 line-through' : f.due <= todayIst() ? 'bg-amber-50 text-slate-800' : 'text-slate-700')}>
                    <input type="checkbox" className="mt-0.5" checked={f.done} onChange={e => { const done = e.target.checked; void run(`f${f.id}`, async () => { await crmApi.setFollowupDone(f.id, done); setD(x => x && { ...x, followups: x.followups.map(y => (y.id === f.id ? { ...y, done } : y)) }); }); }} />
                    <span><b>{dateLabel(f.due)}</b>{f.note ? ` — ${f.note}` : ''}</span>
                  </label>
                ))}
              </div>
            </section>

            {/* Notes */}
            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5 flex items-center gap-1"><StickyNote className="w-3.5 h-3.5" /> Notes <span className="font-normal normal-case text-slate-400">· only the Vyasa team sees these</span></h3>
              <form className="space-y-1.5" onSubmit={e => { e.preventDefault(); void run('note', async () => { const r = await crmApi.addNote(id, note.trim()); setD(x => x && { ...x, notes: [r, ...x.notes] }); setNote(''); }); }}>
                <textarea className="input min-h-[64px] text-sm" placeholder="e.g. Spoke on phone — will set up clinic hours this week" value={note} onChange={e => setNote(e.target.value)} aria-label="New note" />
                <button type="submit" className="btn-secondary btn-sm" disabled={busy === 'note' || note.trim().length < 2}>{busy === 'note' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Add note</button>
              </form>
              <div className="mt-2 space-y-2">
                {d.notes.map(n => (
                  <div key={n.id} className="rounded-xl bg-yellow-50 border border-yellow-100 px-3 py-2 text-sm">
                    <div className="whitespace-pre-wrap text-slate-800">{n.body}</div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">{ago(n.at)}{n.author ? ` · ${n.author}` : ''}
                      <button type="button" className="p-0.5 text-slate-400 hover:text-red-600" aria-label="Delete note" onClick={() => { if (window.confirm('Delete this note?')) void run(`n${n.id}`, async () => { await crmApi.deleteNote(n.id); setD(x => x && { ...x, notes: x.notes.filter(y => y.id !== n.id) }); }); }}><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Timeline */}
            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Timeline</h3>
              <ol className="relative border-l border-slate-200 ml-2 space-y-2.5">
                {d.timeline.map((e, k) => {
                  const Icon = KIND_ICON[e.kind] ?? CheckCircle2;
                  return (
                    <li key={k} className="ml-4">
                      <span className="absolute -left-[9px] w-[18px] h-[18px] rounded-full bg-white border border-slate-200 flex items-center justify-center"><Icon className="w-2.5 h-2.5 text-teal-700" /></span>
                      <div className="text-sm text-slate-800">{e.text}</div>
                      <div className="text-[11px] text-slate-400">{new Date(e.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                    </li>
                  );
                })}
              </ol>
            </section>
            {p.role !== 'superadmin' && <DeleteAccount id={id} name={p.name} onDone={() => { onChanged(); onClose(); }} />}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        )}
      </div>
      {emailing && p && mail && (
        <div onClick={e => e.stopPropagation()}>
          <EmailSheet person={{ id: p.id, name: p.name, email: mail, city: p.city, group: p.group }} onClose={() => setEmailing(false)}
            onSent={subject => setD(x => x && { ...x, timeline: [{ at: new Date().toISOString(), kind: 'email', text: `Emailed: ${subject}` }, ...x.timeline] })} />
        </div>
      )}
      {notifying && p && (
        <div onClick={e => e.stopPropagation()}>
          <NotifySheet person={p} onClose={() => setNotifying(false)}
            onSent={title => setD(x => x && { ...x, timeline: [{ at: new Date().toISOString(), kind: 'notify', text: `Messaged in the bell: ${title}` }, ...x.timeline] })} />
        </div>
      )}
    </div>
  );
}
