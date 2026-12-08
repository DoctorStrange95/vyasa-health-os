import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Loader2, Mail, Megaphone, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CAMPAIGN_STATUS, campaignApi, STARTERS, type Campaign } from '@/lib/crm';

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

/** Every campaign with how it did, and ready-made ones to start from. */
export default function CampaignsView() {
  const navigate = useNavigate();
  const [data, setData] = useState<Awaited<ReturnType<typeof campaignApi.list>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () => campaignApi.list().then(r => { if (alive) setData(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    void load();
    const t = setInterval(() => { void load(); }, 30_000); // sending progress
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Campaigns</h1>
          <p className="text-sm text-slate-500">Emails and in-app messages to any group of people — with opens, clicks and unsubscribes.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => navigate('/crm/campaigns/new')}><Plus className="w-4 h-4" /> New campaign</button>
      </div>

      {data && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-3xl bg-white border border-slate-200 p-4"><div className="text-xs font-semibold text-slate-500">Emails sent today</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{data.sentToday} <span className="text-sm font-semibold text-slate-400">/ {data.dailyCap}</span></div>
            <div className="text-[11px] text-slate-500">Daily limit — bigger campaigns continue tomorrow</div></div>
          <div className="rounded-3xl bg-white border border-slate-200 p-4"><div className="text-xs font-semibold text-slate-500">Campaigns</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{data.campaigns.length}</div></div>
          <div className="rounded-3xl bg-white border border-slate-200 p-4"><div className="text-xs font-semibold text-slate-500">Unsubscribed</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{data.unsubscribed}</div>
            <div className="text-[11px] text-slate-500">Never get campaigns; still get booking messages</div></div>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data && !error && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}

      {data && data.campaigns.length > 0 && (
        <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          <div className="divide-y divide-slate-100">
            {data.campaigns.map((c: Campaign) => {
              const [label, tone] = CAMPAIGN_STATUS[c.status];
              const s = c.stats;
              return (
                <Link key={c.id} to={`/crm/campaigns/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-slate-50">
                  <span className="w-9 h-9 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center flex-none">
                    {c.channel === 'inapp' ? <Bell className="w-4 h-4" /> : <Mail className="w-4 h-4" />}
                  </span>
                  <div className="flex-1 min-w-[200px]">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500">{c.channel === 'both' ? 'Email + in-app' : c.channel === 'inapp' ? 'In-app' : 'Email'} · {s.recipients ? `${s.recipients} people` : 'not sent'}{c.scheduledAt && c.status === 'scheduled' ? ` · ${new Date(c.scheduledAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</div>
                  </div>
                  {s.recipients > 0 && (
                    <div className="flex gap-4 text-xs text-slate-600 tabular-nums">
                      <span><b className="text-slate-900">{s.sent}</b> sent{s.queued ? ` · ${s.queued} waiting` : ''}</span>
                      {c.channel !== 'inapp' && <span><b className="text-slate-900">{pct(s.opened, s.sent)}</b> opened</span>}
                      <span><b className="text-slate-900">{pct(s.clicked, s.sent)}</b> clicked</span>
                    </div>
                  )}
                  <span className={cn('text-[11px] font-semibold rounded-full px-2 py-0.5', tone)}>{label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">Start from a ready-made campaign</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {STARTERS.map(t => (
            <button key={t.key} type="button" onClick={() => navigate(`/crm/campaigns/new?starter=${t.key}`)}
              className="text-left rounded-3xl bg-white border border-slate-200 p-4 hover:border-teal-300 hover:shadow-sm transition">
              <Megaphone className="w-5 h-5 text-teal-600" />
              <div className="font-semibold text-slate-900 mt-2">{t.name}</div>
              <div className="text-xs text-slate-500">{t.why}</div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
