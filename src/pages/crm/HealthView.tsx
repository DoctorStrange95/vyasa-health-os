import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Server, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ago, FAILURE_LABEL, opsApi, type OpsHealth } from '@/lib/crm';

/** What's set up, what's failing, and what has been left waiting too long. */
export default function HealthView() {
  const [d, setD] = useState<OpsHealth | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    opsApi.health().then(r => { if (alive) { setD(r); setError(''); } }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [reload]);

  if (error && !d) return <p className="text-sm text-red-600">{error}</p>;
  if (!d) return <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>;
  const w = d.waiting;
  const failing24 = d.failures.reduce((n, f) => n + f.last24h, 0);
  const waits: [string, number, string, string][] = [
    ['Patient requests nobody answered (7 days)', w.unanswered_requests_7d, 'Add doctors in those places', '/crm/places'],
    ['Bookings waiting over 2 hours', w.bookings_waiting_2h, 'Nudge those doctors', '/crm/live'],
    ['Pharmacy / lab orders unanswered over 2 hours', w.orders_unanswered_2h, 'Call the partner', '/crm/people?role=pharmacy'],
    ['Approvals waiting over 2 days', w.approvals_waiting_2d, 'Review in Approvals', '/crm/approvals'],
    ['Campaign emails that failed', w.campaign_emails_failed, 'See Campaigns', '/crm/campaigns'],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Health</h1>
          <p className="text-sm text-slate-500">{failing24 ? `${failing24} problem${failing24 === 1 ? '' : 's'} in the last 24 hours` : 'No problems recorded in the last 24 hours'}</p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setReload(n => n + 1)}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>

      {/* Set-up */}
      <section className="rounded-3xl bg-white border border-slate-200 p-5">
        <h2 className="font-bold text-slate-900 mb-3">Connected services</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          {d.setup.map(s => (
            <div key={s.key} className={cn('flex items-start gap-3 rounded-2xl p-3', s.ok ? 'bg-emerald-50/60' : 'bg-red-50')}>
              {s.ok ? <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-none" /> : <XCircle className="w-5 h-5 text-red-600 flex-none" />}
              <div><div className="text-sm font-semibold text-slate-900">{s.label}</div><div className={cn('text-xs', s.ok ? 'text-slate-600' : 'text-red-700 font-semibold')}>{s.detail}</div></div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-400 flex items-center gap-1"><Server className="w-3 h-3" /> Server running since {ago(d.server.upSince)} · {d.server.memoryMb} MB memory</p>
      </section>

      {/* Waiting too long */}
      <section className="rounded-3xl bg-white border border-slate-200 p-5">
        <h2 className="font-bold text-slate-900 mb-3">Left waiting</h2>
        <div className="divide-y divide-slate-100">
          {waits.map(([label, n, action, to]) => (
            <div key={label} className="py-2.5 flex items-center gap-3">
              <span className={cn('min-w-[44px] text-center rounded-xl py-1 text-sm font-black tabular-nums', n ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-400')}>{n}</span>
              <span className="flex-1 text-sm text-slate-800">{label}</span>
              {n > 0 && <Link to={to} className="text-xs font-semibold text-teal-700 hover:underline">{action}</Link>}
            </div>
          ))}
        </div>
      </section>

      {/* Failures */}
      <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 pt-4 pb-3">
          <h2 className="font-bold text-slate-900">Failures</h2>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {d.failures.length === 0 && <span className="text-xs text-slate-500">Nothing has failed.</span>}
            {d.failures.map(f => (
              <span key={f.kind} className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', f.last24h ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-slate-100 text-slate-600')}>
                {FAILURE_LABEL[f.kind] ?? f.kind} · {f.last24h} today · {f.last7d} this week
              </span>
            ))}
          </div>
        </div>
        {d.latest.length > 0 && (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {d.latest.map(e => (
              <li key={e.id} className="px-5 py-2.5 flex items-start gap-3 text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-500 flex-none mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-slate-800 break-words">{e.message}</div>
                  <div className="text-[11px] text-slate-500">
                    {FAILURE_LABEL[e.kind] ?? e.kind} · {new Date(e.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                    {e.detail && typeof e.detail.reason === 'string' ? ` · ${e.detail.reason}` : ''}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">Failures are kept for 60 days. Recording started with this update, so older ones aren't listed.</p>
      </section>
    </div>
  );
}
