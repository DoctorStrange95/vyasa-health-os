import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BellRing, CheckCircle2, FlaskConical, Loader2, Pill, Stethoscope, UserRound, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { crmApi, ROLE_LABEL, STAGE, type CrmOverview, type CrmPerson, type RoleGroup, type Stage } from '@/lib/crm';
import { DayBars } from '@/components/portal/DayBars';
import { PersonPanel, PersonRow } from '@/components/crm/PersonPanel';
import { NotifySheet } from '@/components/crm/NotifySheet';

const ROLE_ICON: Record<RoleGroup, typeof Users> = { patient: UserRound, doctor: Stethoscope, staff: Users, pharmacy: Pill, lab: FlaskConical };
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

/** The CRM home: every group at a glance, what needs attention, who just joined. */
export default function OverviewView() {
  const [d, setD] = useState<CrmOverview | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [notifyFor, setNotifyFor] = useState<CrmPerson | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    crmApi.overview().then(r => { if (alive) setD(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [reload]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!d) return <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>;
  const joined30 = d.signups.reduce((n, x) => n + x.total, 0);
  const needs = [...d.attention].sort((a, b) => Number(b.count > 0) - Number(a.count > 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-teal-700">{greeting()}</p>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">{d.total.toLocaleString('en-IN')} people on Vyasa</h1>
          <p className="text-sm text-slate-500">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        {d.dueFollowups > 0 && (
          <Link to="/crm/followups" className="rounded-2xl bg-amber-100 text-amber-900 px-4 py-2.5 text-sm font-bold inline-flex items-center gap-2">
            <BellRing className="w-4 h-4" /> {d.dueFollowups} follow-up{d.dueFollowups === 1 ? '' : 's'} due <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>

      {/* Each group at a glance */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {d.roles.map(r => {
          const Icon = ROLE_ICON[r.key];
          return (
            <Link key={r.key} to={`/crm/people?role=${r.key}`} className="rounded-3xl bg-white border border-slate-200 p-4 hover:shadow-md hover:border-teal-200 transition">
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center"><Icon className="w-4.5 h-4.5" /></span>
                {r.new7 > 0 && <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5">+{r.new7} this week</span>}
              </div>
              <div className="text-3xl font-black text-slate-900 mt-3 tabular-nums">{r.total.toLocaleString('en-IN')}</div>
              <div className="text-sm font-semibold text-slate-700">{ROLE_LABEL[r.key]}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {r.total ? `${Math.round((r.active / r.total) * 100)}% active` : 'none yet'}{r.inactive ? ` · ${r.inactive} inactive` : ''}{r.pending ? ` · ${r.pending} pending` : ''}
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
        <section className="rounded-3xl bg-white border border-slate-200 p-5 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-bold text-slate-900">New people per day</h2>
            <span className="text-sm text-slate-500">{joined30} in the last 30 days</span>
          </div>
          <DayBars data={d.signups.map(x => ({ day: x.day, value: x.total }))} unit="joined" />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {(Object.keys(STAGE) as Stage[]).filter(s => d.stages[s]).map(s => (
              <Link key={s} to={`/crm/people?stage=${s}`} className={cn('text-[11px] font-semibold rounded-full px-2.5 py-1', STAGE[s][1])}>{STAGE[s][0]} · {d.stages[s]}</Link>
            ))}
          </div>
        </section>

        <section className="rounded-3xl bg-white border border-slate-200 p-5">
          <h2 className="font-bold text-slate-900 mb-3">Needs attention</h2>
          <div className="space-y-2">
            {needs.map(a => (
              <Link key={a.key} to={a.key === 'pending2' ? '/crm/approvals' : `/crm/people?segment=${a.key}`}
                className={cn('flex items-center gap-3 rounded-2xl px-3 py-2.5 border transition', a.count ? 'border-slate-200 hover:border-teal-300 hover:bg-teal-50/40' : 'border-transparent opacity-60')}>
                <span className={cn('min-w-[42px] text-center rounded-xl py-1 text-sm font-black tabular-nums', a.count ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-400')}>{a.count}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-900 truncate">{a.label}</span>
                  {a.hint && <span className="block text-[11px] text-slate-500 truncate">{a.hint}</span>}
                </span>
                {a.count ? <ArrowRight className="w-4 h-4 text-slate-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
              </Link>
            ))}
          </div>
        </section>
      </div>

      <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Just joined</h2>
          <Link to="/crm/people" className="text-sm font-semibold text-teal-700 inline-flex items-center gap-1">Everyone <ArrowRight className="w-4 h-4" /></Link>
        </div>
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {d.latest.map(p => <PersonRow key={p.id} p={p} onOpen={() => setOpen(p.id)} onNotify={() => setNotifyFor(p)} />)}
        </div>
      </section>

      {open != null && <PersonPanel id={open} onClose={() => setOpen(null)} onChanged={() => setReload(n => n + 1)} />}
      {notifyFor && <NotifySheet person={notifyFor} onClose={() => setNotifyFor(null)} />}
    </div>
  );
}
