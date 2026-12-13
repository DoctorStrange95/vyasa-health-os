import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, CalendarCheck, Check, Copy, FlaskConical, IndianRupee, KeyRound, Link2, Loader2, MessageCircle, Phone, Pill, Plus,
  Power, Search, Stethoscope, Trash2, UserCheck, UserPlus, Users, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ago } from '@/lib/crm';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore } from '@/store/usePadStore';
import { teamApi, type TeamData, type TeamMember } from '@/lib/team';
import { ROLE_ICON, ROLE_LABEL } from '@/components/staff/roles';
import { InviteLinkModal } from '@/components/staff/InviteLinkModal';
import { ClinicBookingLink } from '@/components/admin/ClinicBookingLink';

const ROLE_CHOICES = ['doctor', 'nurse', 'receptionist', 'pharmacist', 'labtech', 'billing'];
const FILTERS: [string, string][] = [['all', 'Everyone'], ['doctor', 'Doctors'], ['nurse', 'Nurses'], ['receptionist', 'Reception'], ['pharmacist', 'Pharmacy'], ['labtech', 'Lab'], ['off', 'Access off']];
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** What this person did today, in words that fit their job. */
function todayText(m: TeamMember): string {
  const t = m.today;
  const parts = m.role === 'doctor' || m.role === 'clinic_admin'
    ? [t.consults && `${t.consults} consult${t.consults === 1 ? '' : 's'}`, t.rx && `${t.rx} Rx`]
    : m.role === 'nurse' ? [t.vitals && `${t.vitals} vitals recorded`]
    : m.role === 'receptionist' ? [t.registered && `${t.registered} patient${t.registered === 1 ? '' : 's'} registered`]
    : [];
  const shown = parts.filter(Boolean);
  if (shown.length) return shown.join(' · ');
  return t.actions ? `${t.actions} action${t.actions === 1 ? '' : 's'} today` : 'Nothing yet today';
}

/** The clinic's own CRM: who works here, what happened today, and everyone's access. */
export default function TeamPage() {
  const role = useAuthStore(s => s.user?.role);
  // Every doctor gets an empty placeholder clinic; it only counts once it has an address.
  const clinicSetUp = usePadStore(st => st.clinics).some(c => (c.address ?? '').trim());
  const [data, setData] = useState<TeamData | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [secret, setSecret] = useState<{ name: string; email: string; password: string; isNew: boolean } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(() => {
    teamApi.load().then(d => { setData(d); setError(''); }).catch(e => setError(e instanceof Error ? e.message : 'Could not load your team'));
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  async function act(id: number, fn: () => Promise<unknown>, done: string) {
    setBusy(id);
    try { await fn(); setToast({ text: done }); load(); }
    catch (e) { setToast({ text: e instanceof Error ? e.message : 'Something went wrong', bad: true }); }
    finally { setBusy(null); setConfirmRemove(null); }
  }

  const members = useMemo(() => data?.members ?? [], [data]);
  const waiting = members.filter(m => m.status === 'pending');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return members.filter(m => m.status !== 'pending'
      && (filter === 'all' || (filter === 'off' ? m.status === 'suspended' : m.role === filter || (filter === 'doctor' && m.role === 'clinic_admin')))
      && (!t || [m.name, m.email, m.phone, m.clinicName, ROLE_LABEL[m.role]].some(x => (x ?? '').toLowerCase().includes(t))));
  }, [members, filter, q]);
  // A solo doctor (no clinic set up, nobody added yet) gets the three-step start instead of empty tiles.
  const solo = !!data && (data.needsClinic || (role === 'clinic_admin' && !clinicSetUp && members.length === 0));
  const s = solo ? null : data?.summary;
  const active = members.filter(m => m.status === 'approved').length;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2"><Users className="w-6 h-6 text-teal-600" /> {solo ? 'Work as a team' : 'My Team'}</h1>
          <p className="page-subtitle">{solo
            ? 'You practise solo today. Set up your clinic to add staff and run it together on Vyasa.'
            : "Everyone who works at your clinic — who's in, what they did today, and their access."}</p>
        </div>
        {data && !solo && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => setInviting(true)}><Link2 className="w-4 h-4" /> Invite link</button>
            <button type="button" className="btn-primary" onClick={() => setAdding(true)}><UserPlus className="w-4 h-4" /> Add someone</button>
          </div>
        )}
      </div>

      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</div>}
      {!data && !error && <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-teal-500" /></div>}

      {solo && <StartClinic />}
      {!solo && role === 'clinic_admin' && !clinicSetUp && data && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>Add your clinic's address and timings so patients can find and book it.</span>
          <Link to="/app/settings?tab=clinics" className="btn-secondary btn-sm">Finish clinic setup</Link>
        </div>
      )}

      {/* The clinic's / hospital's own booking page, listing every doctor there. */}
      {(data?.clinics ?? []).map(c => <ClinicBookingLink key={c.id} clinicId={c.id} name={c.name} />)}

      {s && (
        <>
          {/* Today at a glance */}
          <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Tile icon={CalendarCheck} label="Appointments today" value={s.appointments}
              note={s.appointments ? `${s.done} done · ${s.waiting} waiting${s.inConsult ? ` · ${s.inConsult} with doctor` : ''}` : 'None booked'} to="/app/queue" />
            <Tile icon={Stethoscope} label="Consultations" value={s.consults} note="written today" />
            <Tile icon={UserPlus} label="New patients" value={s.newPatients} note="registered today" />
            <Tile icon={IndianRupee} label="Collected" value={rupees(s.collected)} note="from today's appointments" />
            <Tile icon={Activity} label="Booking requests" value={s.bookingsPending} note={s.bookingsPending ? 'waiting for a reply' : 'all answered'} warn={s.bookingsPending > 0} to="/app/bookings" />
            <Tile icon={Users} label="Team online" value={`${s.online}/${active}`} note={s.waitingApproval ? `${s.waitingApproval} waiting to join` : 'right now'} warn={s.waitingApproval > 0} />
          </section>

          <section className="grid md:grid-cols-2 gap-3">
            {(['pharmacy', 'lab'] as const).map(kind => {
              const p = s.partners.find(x => x.kind === kind);
              const Icon = kind === 'lab' ? FlaskConical : Pill;
              return (
                <Link key={kind} to="/app/clinic-partners" className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center gap-3 hover:border-teal-300">
                  <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Icon className="w-5 h-5" /></span>
                  {p ? (
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                      <div className="text-xs text-slate-600">
                        {p.status !== 'approved' ? 'Waiting for licence check' : `${p.today} order${p.today === 1 ? '' : 's'} today · ${p.open} open · ${rupees(p.sales)} completed today`}
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-700">No clinic {kind} yet</div>
                      <div className="text-xs text-slate-500">Add one to receive {kind === 'lab' ? 'test bookings' : 'prescription orders'}</div>
                    </div>
                  )}
                  {!!p?.waiting && <span className="text-[11px] font-bold text-white bg-amber-500 rounded-full px-2 py-0.5">{p.waiting} new</span>}
                </Link>
              );
            })}
          </section>

          {/* Waiting to join */}
          {waiting.length > 0 && (
            <section className="rounded-3xl bg-amber-50 border border-amber-200 p-4 space-y-2">
              <h2 className="font-bold text-amber-900 text-sm">Waiting to join ({waiting.length})</h2>
              {waiting.map(m => (
                <div key={m.id} className="rounded-2xl bg-white border border-amber-100 p-3 flex flex-wrap items-center gap-3">
                  <Avatar m={m} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900">{m.name}</div>
                    <div className="text-xs text-slate-500">{ROLE_LABEL[m.role] ?? m.role} · {m.email}{m.phone ? ` · ${m.phone}` : ''} · asked {ago(m.joinedAt)}</div>
                  </div>
                  <button type="button" className="btn-primary btn-sm" disabled={busy === m.id} onClick={() => { void act(m.id, () => teamApi.approve(m.id), `${m.name} can now sign in`); }}>
                    {busy === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />} Approve
                  </button>
                  <button type="button" className="btn-secondary btn-sm !text-red-700" disabled={busy === m.id} onClick={() => { void act(m.id, () => teamApi.decline(m.id), 'Request declined'); }}>Decline</button>
                </div>
              ))}
            </section>
          )}

          {/* The team */}
          <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex flex-wrap gap-1.5 flex-1">
                {FILTERS.map(([k, label]) => {
                  const n = k === 'all' ? members.filter(m => m.status !== 'pending').length
                    : k === 'off' ? members.filter(m => m.status === 'suspended').length
                    : members.filter(m => m.status !== 'pending' && (m.role === k || (k === 'doctor' && m.role === 'clinic_admin'))).length;
                  if (k !== 'all' && !n) return null;
                  return (
                    <button key={k} type="button" onClick={() => setFilter(k)}
                      className={cn('text-xs font-semibold rounded-full px-3 py-1.5 border', filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300')}>
                      {label} <span className="opacity-60">{n}</span>
                    </button>
                  );
                })}
              </div>
              <label className="relative md:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input className="input !pl-9 !py-2 text-sm" placeholder="Search name, phone, email…" value={q} onChange={e => setQ(e.target.value)} />
              </label>
            </div>

            {!shown.length && (
              <div className="text-center py-10 space-y-2">
                <div className="text-sm text-slate-600">{members.length ? 'Nobody matches.' : 'No one in your team yet.'}</div>
                {!members.length && <button type="button" className="btn-primary inline-flex" onClick={() => setAdding(true)}><Plus className="w-4 h-4" /> Add your first team member</button>}
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {shown.map(m => {
                const phone = m.phone.replace(/\D/g, '');
                const wa = phone ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}` : '';
                const off = m.status === 'suspended';
                // Added without a login (e.g. a doctor listed by the Vyasa team): they get in with a Sign-in link.
                const noLogin = (m.email ?? '').endsWith('.invalid') && !phone;
                return (
                  <div key={m.id} className={cn('py-3', off && 'opacity-70')}>
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="flex items-center gap-3 min-w-0 lg:w-72">
                      <Avatar m={m} />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">{m.name}</div>
                        <div className="text-xs text-slate-500 flex items-center gap-1">
                          <span className="text-teal-600">{ROLE_ICON[m.role]}</span>{ROLE_LABEL[m.role] ?? m.role}{m.clinicName && (data?.clinics.length ?? 0) > 1 ? ` · ${m.clinicName}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex-1 min-w-0 space-y-0.5 text-xs">
                      <div className={cn('font-semibold', m.online ? 'text-emerald-700' : 'text-slate-600')}>
                        {off ? <span className="text-red-700">Access off</span> : noLogin ? <span className="text-amber-700">No login yet — send a Sign-in link</span> : m.online ? 'Online now' : m.lastSeen ? `Active ${ago(m.lastSeen)}` : m.lastLogin ? `Signed in ${ago(m.lastLogin)}` : 'Never signed in'}
                      </div>
                      <div className="text-slate-600">{todayText(m)}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {phone && <a href={`tel:${phone}`} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label={`Call ${m.name}`}><Phone className="w-4 h-4" /></a>}
                      {wa && <a href={wa} target="_blank" rel="noreferrer" className="p-2 rounded-lg hover:bg-emerald-50 text-emerald-600" aria-label={`WhatsApp ${m.name}`}><MessageCircle className="w-4 h-4" /></a>}
                      {m.canManage && (
                        <>
                          <select aria-label={`Role of ${m.name}`} className="input !w-32 !py-1.5 !pl-2 !pr-7 text-xs" value={m.role} disabled={busy === m.id}
                            onChange={e => { const r = e.target.value; void act(m.id, () => teamApi.setRole(m.id, r), `${m.name} is now ${ROLE_LABEL[r] ?? r} — they'll sign in again`); }}>
                            {ROLE_CHOICES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                          </select>
                          <button type="button" className={cn('btn-secondary btn-sm', off ? '!text-emerald-700' : '!text-amber-700')} disabled={busy === m.id}
                            onClick={() => { void act(m.id, () => teamApi.access(m.id, off), off ? `${m.name} can sign in again` : `${m.name} is signed out and can't sign in`); }}>
                            {busy === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />} {off ? 'Turn access on' : 'Turn access off'}
                          </button>
                          {!noLogin && <button type="button" className="btn-secondary btn-sm" disabled={busy === m.id}
                            onClick={() => { setBusy(m.id); teamApi.resetPassword(m.id).then(r => setSecret({ name: m.name, email: r.email, password: r.tempPassword, isNew: false }))
                              .catch(e => setToast({ text: e instanceof Error ? e.message : 'Could not reset', bad: true })).finally(() => setBusy(null)); }}>
                            <KeyRound className="w-3.5 h-3.5" /> New password
                          </button>}
                          <button type="button" className={noLogin ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} disabled={busy === m.id} title="A one-time link that signs them in — send it on WhatsApp"
                            onClick={() => {
                              const w = window.open('', '_blank'); // open now so phones don't block it
                              setBusy(m.id);
                              teamApi.loginLink(m.id).then(r => {
                                const text = `Hi ${r.name.replace(/^dr\.?\s+/i, '')}, tap to sign in to ${data?.clinics[0]?.name ?? 'our clinic'} on Vyasa (works once, 14 days):\n${r.url}\n\n${noLogin ? 'You will choose your own mobile number and password.' : 'Then choose your own password from My Profile.'}`;
                                const url = `https://wa.me/${r.phone.length === 10 ? `91${r.phone}` : ''}?text=${encodeURIComponent(text)}`;
                                if (w) w.location.href = url; else window.open(url, '_blank');
                              }).catch(e => { w?.close(); setToast({ text: e instanceof Error ? e.message : 'Could not make a link', bad: true }); }).finally(() => setBusy(null));
                            }}>
                            <Link2 className="w-3.5 h-3.5" /> Sign-in link
                          </button>
                          {confirmRemove === m.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button type="button" className="btn-secondary btn-sm !text-white !bg-red-600 !border-red-600" disabled={busy === m.id}
                                onClick={() => { void act(m.id, () => teamApi.remove(m.id), `${m.name} removed — if they never signed in, you can add them again with the right email or mobile`); }}>Remove</button>
                              <button type="button" className="btn-secondary btn-sm" onClick={() => setConfirmRemove(null)}>Keep</button>
                            </span>
                          ) : (
                            <button type="button" className="p-2 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600" aria-label={`Remove ${m.name}`} onClick={() => setConfirmRemove(m.id)}><Trash2 className="w-4 h-4" /></button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {m.consult && m.canManage && m.status === 'approved' && <ConsultSwitches m={m} onSaved={c => setData(d => d && { ...d, members: d.members.map(x => x.id === m.id ? { ...x, consult: c } : x) })} />}
                  </div>
                );
              })}
            </div>
            {role === 'clinic_manager' && (
              <p className="text-xs text-slate-500">To edit details like which branch someone works at, use <Link to="/app/org/staff" className="text-teal-700 font-semibold hover:underline">Staff details</Link>.</p>
            )}
          </section>
        </>
      )}

      {adding && data && (
        <AddMember clinics={data.clinics} onClose={() => setAdding(false)}
          onAdded={r => { setAdding(false); setSecret({ name: r.name, email: r.email, password: r.tempPassword, isNew: true }); load(); }} />
      )}
      {secret && <PasswordCard {...secret} clinic={data?.clinics[0]?.name ?? 'our clinic'} onClose={() => setSecret(null)} />}
      <InviteLinkModal open={inviting} onClose={() => setInviting(false)} />

      {toast && (
        <div className={cn('fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] rounded-xl px-4 py-2.5 text-sm font-semibold shadow-lg', toast.bad ? 'bg-red-600 text-white' : 'bg-slate-900 text-white')}>{toast.text}</div>
      )}
    </div>
  );
}

function Tile({ icon: Icon, label, value, note, warn, to }: { icon: typeof Users; label: string; value: number | string; note: string; warn?: boolean; to?: string }) {
  const body = (
    <>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wide"><Icon className="w-3.5 h-3.5" /> {label}</div>
      <div className="text-2xl font-extrabold text-slate-900 mt-1">{value}</div>
      <div className={cn('text-xs', warn ? 'text-amber-700 font-semibold' : 'text-slate-500')}>{note}</div>
    </>
  );
  const cls = cn('rounded-2xl bg-white border p-3.5', warn ? 'border-amber-200' : 'border-slate-200', to && 'hover:border-teal-300');
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Avatar({ m }: { m: TeamMember }) {
  const initials = m.name.replace(/^dr\.?\s+/i, '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <span className="relative w-10 h-10 rounded-full bg-teal-50 text-teal-800 font-bold text-sm flex items-center justify-center flex-none">
      {initials}
      {m.online && m.status === 'approved' && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" aria-label="Online" />}
    </span>
  );
}

/** How patients can reach this doctor — the admin turns each on; the doctor can change them too. */
function ConsultSwitches({ m, onSaved }: { m: TeamMember; onSaved: (c: NonNullable<TeamMember['consult']>) => void }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const c = m.consult!;
  const items: { key: 'listed' | 'booking' | 'phone' | 'video'; label: string }[] = [
    { key: 'listed', label: 'Listed for patients' },
    { key: 'booking', label: 'Clinic bookings' },
    { key: 'phone', label: 'Phone consults' },
    { key: 'video', label: 'Video consults' },
  ];
  async function flip(key: typeof items[number]['key']) {
    setBusy(key); setErr('');
    try { const r = await teamApi.consult(m.id, { [key]: !c[key] }); onSaved(r.consult); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); }
    finally { setBusy(''); }
  }
  return (
    <div className="mt-2 lg:ml-[3.25rem] flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold text-slate-500 mr-1">Patients can:</span>
      {items.map(it => (
        <button key={it.key} type="button" role="switch" aria-checked={c[it.key]} disabled={!!busy} onClick={() => { void flip(it.key); }}
          className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
            c[it.key] ? 'bg-teal-50 border-teal-300 text-teal-800' : 'bg-white border-slate-200 text-slate-500')}>
          {busy === it.key ? <Loader2 className="w-3 h-3 animate-spin" /> : <span className={cn('w-2 h-2 rounded-full', c[it.key] ? 'bg-teal-500' : 'bg-slate-300')} />}
          {it.label}
        </button>
      ))}
      {c.page && (c.listed || c.booking) && <a href={c.page} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-teal-700 hover:underline ml-1">Booking page ↗</a>}
      {err && <span className="text-[11px] font-semibold text-red-600">{err}</span>}
    </div>
  );
}

function AddMember({ clinics, onClose, onAdded }: {
  clinics: { id: string; name: string }[]; onClose: () => void;
  onAdded: (r: { name: string; email: string; tempPassword: string }) => void;
}) {
  const [f, setF] = useState({ name: '', email: '', phone: '', role: 'nurse', clinicId: clinics[0]?.id ?? '', regNo: '', council: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { onAdded(await teamApi.add(f)); }
    catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Could not add them'); }
    finally { setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><UserPlus className="w-5 h-5 text-teal-600" /> Add someone to your team</h2>
          <button type="button" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <span className="label">Role</span>
            <div className="grid grid-cols-3 gap-1.5">
              {ROLE_CHOICES.map(r => (
                <button key={r} type="button" onClick={() => setF(x => ({ ...x, role: r }))}
                  className={cn('flex flex-col items-center gap-1 p-2 rounded-xl border-2 text-xs font-semibold', f.role === r ? 'border-teal-400 bg-teal-50 text-teal-700' : 'border-slate-200 text-slate-500 hover:border-slate-300')}>
                  <span className="text-teal-500">{ROLE_ICON[r]}</span>{ROLE_LABEL[r]}
                </button>
              ))}
            </div>
          </div>
          <div><label className="label" htmlFor="tm-name">{f.role === 'doctor' ? 'Name as on the registration certificate' : 'Full name'}</label><input id="tm-name" className="input" value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} placeholder={f.role === 'doctor' ? 'Dr. …' : ''} /></div>
          {f.role === 'doctor' && (
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label" htmlFor="tm-reg">Registration no.</label><input id="tm-reg" className="input" value={f.regNo} onChange={e => setF(x => ({ ...x, regNo: e.target.value }))} placeholder="From the certificate" /></div>
              <div><label className="label" htmlFor="tm-council">Medical council</label><input id="tm-council" className="input" value={f.council} onChange={e => setF(x => ({ ...x, council: e.target.value }))} placeholder="e.g. West Bengal" /></div>
            </div>
          )}
          <div><label className="label" htmlFor="tm-phone">Mobile</label><input id="tm-phone" className="input" inputMode="tel" value={f.phone} onChange={e => setF(x => ({ ...x, phone: e.target.value }))} placeholder="10-digit mobile" /></div>
          <div><label className="label" htmlFor="tm-email">Email <span className="font-normal text-slate-400">(optional if mobile given)</span></label><input id="tm-email" type="email" className="input" value={f.email} onChange={e => setF(x => ({ ...x, email: e.target.value }))} /></div>
          <p className="text-xs text-slate-500">They sign in with the email or mobile and a temporary password you share with them; they choose their own at first sign-in.</p>
          {clinics.length > 1 && (
            <div>
              <label className="label" htmlFor="tm-clinic">Works at</label>
              <select id="tm-clinic" className="input" value={f.clinicId} onChange={e => setF(x => ({ ...x, clinicId: e.target.value }))}>
                {clinics.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          {err && <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-700">{err}</div>}
        </div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add to team</button>
        </div>
      </form>
    </div>
  );
}

/** The temporary password, shown once, with a ready-to-send WhatsApp message. */
function PasswordCard({ name, email, password, isNew, clinic, onClose }: { name: string; email: string; password: string; isNew: boolean; clinic: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = `Hi ${name.replace(/^dr\.?\s+/i, '')}, ${isNew ? `you've been added to ${clinic} on Vyasa` : 'your Vyasa password has been reset'}.\n\nSign in: https://app.vyasaa.com/login\n${email.includes("@") ? "Email" : "Mobile"}: ${email}\nTemporary password: ${password}\n\nPlease change it from My Profile after you sign in.`;
  return (
    <div className="fixed inset-0 z-[65] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md shadow-2xl p-5 space-y-3">
        <h2 className="font-bold text-slate-900">{isNew ? `${name} is in your team` : `New password for ${name}`}</h2>
        <p className="text-sm text-slate-600">Send them these sign-in details. The password is shown only now{isNew ? '' : ' — they have been signed out everywhere'}.</p>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
          <div><span className="text-slate-500">{email.includes("@") ? "Email" : "Mobile"}:</span> <span className="font-semibold">{email}</span></div>
          <div><span className="text-slate-500">Password:</span> <span className="font-mono font-bold tracking-wide">{password}</span></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary justify-center" onClick={() => { void navigator.clipboard.writeText(message).then(() => setCopied(true)); }}>
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy message'}
          </button>
          <a className="btn-primary justify-center" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" /> WhatsApp</a>
        </div>
        <button type="button" className="btn-secondary w-full justify-center" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

/** A solo doctor's way into running a clinic with a team: three plain steps. */
function StartClinic() {
  const steps = [
    { n: 1, title: 'Add your clinic', text: 'Address, timings and fee. Patients can then book in-clinic visits, and you get Today’s OPD with token numbers.', to: '/app/settings?tab=clinics', cta: 'Add your clinic' },
    { n: 2, title: 'Add your team', text: 'Doctors, nurses, reception, pharmacist, lab technician — each with their own login. You control everyone’s access.' },
    { n: 3, title: 'Open your clinic pharmacy & lab', text: 'Licence-verified on Vyasa. Patients near your clinic send prescription orders and test bookings.' },
  ];
  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded px-1.5 py-px text-[10px] font-extrabold tracking-wide bg-gradient-to-r from-amber-400 to-orange-400 text-white">PRO</span>
        <span className="text-sm text-slate-600">Part of Vyasa Pro — free for you during prelaunch. <Link to="/app/plans" className="text-teal-700 font-semibold hover:underline">See what Pro adds</Link></span>
      </div>
      <ol className="grid md:grid-cols-3 gap-3">
        {steps.map(st => (
          <li key={st.n} className={cn('rounded-2xl border p-4 space-y-2', st.to ? 'border-teal-300 bg-teal-50/40' : 'border-slate-200')}>
            <span className={cn('w-7 h-7 rounded-full text-sm font-bold flex items-center justify-center', st.to ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-500')}>{st.n}</span>
            <div className="font-semibold text-slate-900">{st.title}</div>
            <p className="text-xs text-slate-600 leading-relaxed">{st.text}</p>
            {st.to && <Link to={st.to} className="btn-primary btn-sm inline-flex">{st.cta}</Link>}
          </li>
        ))}
      </ol>
      <p className="text-xs text-slate-500">Online consultations, prescriptions and your public profile keep working exactly as they do now.</p>
    </section>
  );
}
