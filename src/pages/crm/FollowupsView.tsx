import { useEffect, useState } from 'react';
import { BellRing, Loader2, Phone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { crmApi } from '@/lib/crm';
import { PersonPanel } from '@/components/crm/PersonPanel';

const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const dateLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** The team's to-do list: every open follow-up, overdue first. */
export default function FollowupsView() {
  const [list, setList] = useState<Awaited<ReturnType<typeof crmApi.followups>> | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    crmApi.followups().then(r => { if (alive) setList(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [reload]);
  const t = todayIst();
  const groups = list ? [
    ['Overdue', list.filter(f => f.due < t)], ['Today', list.filter(f => f.due === t)], ['Coming up', list.filter(f => f.due > t)],
  ] as const : [];

  async function done(id: number) {
    setList(xs => xs?.filter(x => x.id !== id) ?? null);
    try { await crmApi.setFollowupDone(id, true); } catch { setReload(n => n + 1); }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Follow-ups</h1>
        <p className="text-sm text-slate-500">Reminders you set on people. Tick one off when it's done.</p>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!list && !error && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}
      {list && list.length === 0 && (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center">
          <BellRing className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="font-semibold text-slate-800">No open follow-ups</p>
          <p className="text-sm text-slate-500">Open anyone in People and set “Remind me” to plan a call or a check-in.</p>
        </div>
      )}
      {groups.map(([label, items]) => items.length > 0 && (
        <section key={label}>
          <h2 className={cn('text-xs font-bold uppercase tracking-wide mb-2', label === 'Overdue' ? 'text-red-600' : label === 'Today' ? 'text-amber-700' : 'text-slate-500')}>{label} · {items.length}</h2>
          <div className="rounded-3xl bg-white border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            {items.map(f => (
              <div key={f.id} className="flex items-center gap-3 px-4 py-3">
                <input type="checkbox" className="w-4 h-4" aria-label="Done" onChange={() => { void done(f.id); }} />
                <button type="button" className="flex-1 min-w-0 text-left" onClick={() => setOpen(f.userId)}>
                  <div className="text-sm font-semibold text-slate-900">{f.name} <span className="text-xs font-normal text-slate-500">· {f.role.replace('_', ' ')}</span></div>
                  <div className="text-xs text-slate-600 truncate">{dateLabel(f.due)}{f.note ? ` — ${f.note}` : ''}</div>
                </button>
                {f.phone && <a href={`tel:${f.phone}`} className="p-2 rounded-xl hover:bg-slate-100 text-teal-700" aria-label={`Call ${f.name}`}><Phone className="w-4 h-4" /></a>}
              </div>
            ))}
          </div>
        </section>
      ))}
      {open != null && <PersonPanel id={open} onClose={() => setOpen(null)} onChanged={() => setReload(n => n + 1)} />}
    </div>
  );
}
