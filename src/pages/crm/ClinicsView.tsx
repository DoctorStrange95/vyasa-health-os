import { useEffect, useMemo, useState } from 'react';
import {
  Building2, CalendarCheck, ExternalLink, FlaskConical, IndianRupee, Loader2, MapPin, Phone, Pill, Search, ShieldCheck, Stethoscope, Users, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ago, clinicsApi, type CrmClinicDetail, type CrmClinicRow } from '@/lib/crm';
import { PersonPanel } from '@/components/crm/PersonPanel';
import { NewHospital } from '@/components/crm/HospitalSetup';

const TONE: Record<CrmClinicRow['activity']['tone'], string> = {
  high: 'bg-emerald-600 text-white', active: 'bg-emerald-100 text-emerald-800', starting: 'bg-amber-100 text-amber-800', quiet: 'bg-slate-100 text-slate-600',
};
const SORTS: [string, string][] = [['busy', 'Busiest'], ['patients', 'Most patients'], ['money', 'Most collected'], ['new', 'Newest']];
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const ROLE: Record<string, string> = {
  clinic_admin: 'Doctor · owner', clinic_manager: 'Manager', doctor: 'Doctor', nurse: 'Nurse', receptionist: 'Reception',
  pharmacist: 'Pharmacist', labtech: 'Lab technician', billing: 'Billing', admin: 'Admin',
};

/** Every clinic and hospital on Vyasa: who runs it, how many patients it serves and how busy it is. */
export default function ClinicsView() {
  const [list, setList] = useState<CrmClinicRow[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('busy');
  const [open, setOpen] = useState<string | null>(null);
  const [person, setPerson] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    clinicsApi.list().then(r => { if (alive) setList(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load clinics'); });
    return () => { alive = false; };
  }, [reload]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const rows = (list ?? []).filter(c => !t || [c.name, c.address, c.owner?.name, c.owner?.phone, c.org?.name].some(x => (x ?? '').toLowerCase().includes(t)));
    const key: Record<string, (c: CrmClinicRow) => number> = {
      busy: c => c.visits.last30, patients: c => c.patients.total, money: c => c.money.collected30, new: c => new Date(c.createdAt).getTime(),
    };
    return [...rows].sort((a, b) => key[sort](b) - key[sort](a));
  }, [list, q, sort]);

  const totals = useMemo(() => (list ?? []).reduce((t, c) => ({
    clinics: t.clinics + 1, patients: t.patients + c.patients.total, visits: t.visits + c.visits.last30,
    money: t.money + c.money.collected30, doctors: t.doctors + c.team.doctors + (c.owner?.role === 'clinic_admin' ? 1 : 0),
  }), { clinics: 0, patients: 0, visits: 0, money: 0, doctors: 0 }), [list]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!list) return <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[240px]">
          <h1 className="text-2xl font-extrabold text-slate-900">Clinics</h1>
          <p className="text-sm text-slate-500">Every clinic and hospital on Vyasa — who runs it, its team, the patients it serves and how busy it is. Patient numbers are counts; records stay with the clinic.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setCreating(true)}><Building2 className="w-4 h-4" /> New hospital</button>
      </div>
      {creating && <NewHospital onClose={() => setCreating(false)} onDone={() => setReload(n => n + 1)} />}

      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat icon={Building2} label="Clinics & hospitals" value={totals.clinics} />
        <Stat icon={Stethoscope} label="Doctors in clinics" value={totals.doctors} />
        <Stat icon={Users} label="Patients served" value={totals.patients.toLocaleString('en-IN')} />
        <Stat icon={CalendarCheck} label="Visits, 30 days" value={totals.visits.toLocaleString('en-IN')} />
        <Stat icon={IndianRupee} label="Collected, 30 days" value={rupees(totals.money)} />
      </section>

      <div className="rounded-3xl bg-white border border-slate-200 p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input !pl-9 !py-2 text-sm" placeholder="Clinic, city, owner, phone…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="flex rounded-2xl bg-slate-100 p-1">
          {SORTS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setSort(k)}
              className={cn('rounded-xl px-3 py-1.5 text-xs font-semibold', sort === k ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500')}>{label}</button>
          ))}
        </div>
      </div>

      {!shown.length && <p className="text-sm text-slate-500 text-center py-10">{list.length ? 'No clinic matches.' : 'No clinics on Vyasa yet.'}</p>}

      <div className="grid lg:grid-cols-2 gap-3">
        {shown.map(c => (
          <button key={c.id} type="button" onClick={() => setOpen(c.id)}
            className="text-left rounded-3xl bg-white border border-slate-200 p-4 hover:border-teal-300 hover:shadow-sm transition">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none"><Building2 className="w-5 h-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-900">{c.name}</span>
                  <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', TONE[c.activity.tone])}>{c.activity.label}</span>
                </div>
                <div className="text-xs text-slate-500 truncate">{c.kind}{c.address ? ` · ${c.address}` : ''}</div>
                {c.owner && <div className="text-xs text-slate-600 mt-0.5">{c.owner.role === 'clinic_manager' ? 'Manager' : 'Owner'}: <b>{c.owner.name}</b>{c.owner.phone ? ` · ${c.owner.phone}` : ''}</div>}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2 text-center">
              <Mini label="Patients" value={c.patients.total} note={c.patients.new30 ? `+${c.patients.new30} new` : ''} />
              <Mini label="Visits 30d" value={c.visits.last30} note={c.visits.last ? `last ${ago(c.visits.last)}` : 'none yet'} />
              <Mini label="Team" value={c.team.doctors + c.team.staff} note={`${c.team.doctors} doctor${c.team.doctors === 1 ? '' : 's'}`} />
              <Mini label="Collected 30d" value={rupees(c.money.collected30)} note={c.money.dues ? `${rupees(c.money.dues)} due` : ''} />
            </div>
            {(c.partners.length > 0 || c.team.waiting > 0 || c.bookings.waiting > 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.partners.map(p => (
                  <span key={p.id} className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-indigo-50 text-indigo-800 px-2 py-0.5">
                    {p.kind === 'lab' ? <FlaskConical className="w-3 h-3" /> : <Pill className="w-3 h-3" />}{p.kind === 'lab' ? 'Lab' : 'Pharmacy'}{p.status !== 'approved' ? ' · licence check' : ` · ${p.orders30} orders`}
                  </span>
                ))}
                {c.team.waiting > 0 && <span className="text-[11px] font-semibold rounded-full bg-amber-50 text-amber-800 px-2 py-0.5">{c.team.waiting} waiting for the clinic to approve</span>}
                {c.bookings.waiting > 0 && <span className="text-[11px] font-semibold rounded-full bg-amber-50 text-amber-800 px-2 py-0.5">{c.bookings.waiting} booking{c.bookings.waiting === 1 ? '' : 's'} unanswered</span>}
              </div>
            )}
          </button>
        ))}
      </div>

      {open && <ClinicPanel id={open} onClose={() => setOpen(null)} onPerson={setPerson} />}
      {person !== null && <PersonPanel id={person} onClose={() => setPerson(null)} onChanged={() => {}} />}
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: number | string }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wide"><Icon className="w-3.5 h-3.5" />{label}</div>
      <div className="text-2xl font-extrabold text-slate-900 mt-1">{value}</div>
    </div>
  );
}

function Mini({ label, value, note }: { label: string; value: number | string; note: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-1.5 py-2">
      <div className="text-[10px] font-semibold text-slate-500 uppercase">{label}</div>
      <div className="font-extrabold text-slate-900">{value}</div>
      <div className="text-[10px] text-slate-500 truncate">{note || ' '}</div>
    </div>
  );
}

/** One series as small bars — the heading names it; hover a bar for its value. */
function Bars({ title, data }: { title: string; data: { label: string; n: number }[] }) {
  const max = Math.max(1, ...data.map(d => d.n));
  return (
    <div>
      <div className="text-xs font-semibold text-slate-600 mb-1.5">{title}</div>
      <div className="flex items-end gap-1.5 h-24">
        {data.map(d => (
          <div key={d.label} className="flex-1 flex flex-col items-center justify-end h-full" title={`${d.label}: ${d.n}`}>
            <span className="text-[10px] text-slate-600 mb-0.5">{d.n || ''}</span>
            <span className="w-full rounded-t bg-teal-500" style={{ height: `${Math.max(d.n ? 6 : 2, (d.n / max) * 72)}px`, opacity: d.n ? 1 : 0.25 }} />
            <span className="text-[10px] text-slate-500 mt-1 truncate w-full text-center">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ClinicPanel({ id, onClose, onPerson }: { id: string; onClose: () => void; onPerson: (id: number) => void }) {
  const [d, setD] = useState<CrmClinicDetail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    clinicsApi.one(id).then(r => { if (alive) setD(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [id]);
  const month = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });
  const phone = (d?.phone || d?.owner?.phone || '').replace(/\D/g, '');

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex justify-end" onClick={onClose}>
      <aside className="w-full max-w-2xl h-full bg-slate-50 overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
        {!d && !error && <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}
        {error && <p className="p-6 text-sm text-red-600">{error}</p>}
        {d && (
          <div className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center flex-none"><Building2 className="w-6 h-6" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold text-slate-900">{d.name}</h2>
                <div className="text-sm text-slate-600">{d.kind} · on Vyasa since {new Date(d.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</div>
                <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5"><MapPin className="w-3.5 h-3.5" />{d.address || 'No address yet'}{d.pinned ? ' · map pin set' : ''}</div>
              </div>
              <button type="button" className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {phone && <a href={`tel:${phone}`} className="btn-secondary btn-sm justify-center"><Phone className="w-4 h-4" /> Call the clinic</a>}
              {d.owner && <button type="button" className="btn-secondary btn-sm justify-center" onClick={() => onPerson(d.owner!.id)}><Users className="w-4 h-4" /> Open {d.owner.role === 'clinic_manager' ? 'manager' : 'owner'}'s profile</button>}
            </div>

            <section className="rounded-2xl bg-white border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Mini label="Patients served" value={d.patients.total} note={`+${d.patients.new30} in 30 days`} />
              <Mini label="Visits" value={d.visits.total} note={`${d.visits.last30} in 30 days`} />
              <Mini label="Bookings 30d" value={d.bookings.last30} note={d.bookings.waiting ? `${d.bookings.waiting} unanswered` : 'all answered'} />
              <Mini label="Collected 30d" value={rupees(d.money.collected30)} note={d.money.dues ? `${rupees(d.money.dues)} due` : 'no dues'} />
            </section>

            <section className="rounded-2xl bg-white border border-slate-200 p-4 grid sm:grid-cols-2 gap-5">
              <Bars title="Visits per month" data={d.trend.map(t => ({ label: month(t.month), n: t.visits }))} />
              <Bars title="New patients per month" data={d.trend.map(t => ({ label: month(t.month), n: t.newPatients }))} />
            </section>

            <section className="rounded-2xl bg-white border border-slate-200 p-4 grid sm:grid-cols-2 gap-5">
              <Bars title="Patients by age" data={d.mix.age.map(a => ({ label: a.label, n: a.n }))} />
              <Bars title="Patients by gender" data={d.mix.gender.map(g => ({ label: g.label, n: g.n }))} />
              <p className="sm:col-span-2 text-[11px] text-slate-500 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-teal-600" /> Counts only — patient names and records stay with the clinic.</p>
            </section>

            {d.org && (
              <section className="rounded-2xl bg-white border border-slate-200 p-4 text-sm">
                <div className="font-bold text-slate-900 mb-1">Organisation</div>
                <div className="text-slate-700">{d.org.name}{d.org.gstin ? ` · GSTIN ${d.org.gstin}` : ''}{d.org.email ? ` · ${d.org.email}` : ''}</div>
              </section>
            )}

            <section className="rounded-2xl bg-white border border-slate-200 p-4">
              <div className="font-bold text-slate-900 mb-2">People ({d.people.length})</div>
              <div className="divide-y divide-slate-100">
                {d.people.map(p => (
                  <div key={p.id} className="py-2 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <button type="button" className="font-semibold text-teal-800 hover:underline text-left" onClick={() => onPerson(p.id)}>{p.name}</button>
                      <div className="text-xs text-slate-500">
                        {ROLE[p.role] ?? p.role}{p.specialty ? ` · ${p.specialty}` : ''}{p.reg && ['doctor', 'clinic_admin'].includes(p.role) ? ` · Reg. ${p.reg}` : ''}
                        {p.status === 'pending' ? ' · waiting for the clinic' : p.status === 'suspended' ? ' · access off' : ''}
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-500">{p.lastSeen ? `active ${ago(p.lastSeen)}` : 'never active'}</span>
                    {p.publicUrl && <a href={p.publicUrl} target="_blank" rel="noreferrer" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label={`${p.name}'s public page`}><ExternalLink className="w-4 h-4" /></a>}
                  </div>
                ))}
              </div>
            </section>

            {d.partners.length > 0 && (
              <section className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
                <div className="font-bold text-slate-900">Clinic pharmacy & lab</div>
                {d.partners.map(p => (
                  <div key={p.id} className="flex items-center gap-3 text-sm">
                    {p.kind === 'lab' ? <FlaskConical className="w-4 h-4 text-teal-600" /> : <Pill className="w-4 h-4 text-teal-600" />}
                    <button type="button" className="font-semibold text-teal-800 hover:underline" onClick={() => onPerson(p.id)}>{p.name}</button>
                    <span className="text-xs text-slate-500">{p.status !== 'approved' ? 'Waiting for licence check' : `${p.orders30} orders · ${rupees(p.sales30)} sales in 30 days`}</span>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
