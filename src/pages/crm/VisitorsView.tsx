import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Link2, Loader2, Mail, MapPin, RefreshCw, Smartphone, TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { opsApi, type OpsDrafts, type OpsVisitors, type VisitGroup, type VisitStep } from '@/lib/crm';

const PERIODS: [number, string][] = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']];
const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const dayLabel = (d: string, long: boolean) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('en-IN', long ? { day: 'numeric', month: 'short' } : { weekday: 'short' });

/** Where visitors come from, and the step where most of them stop. Counts only — no names. */
export default function VisitorsView() {
  const [days, setDays] = useState(7);
  const [d, setD] = useState<OpsVisitors | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    setD(null);
    opsApi.visitors(days).then(r => { if (alive) { setD(r); setError(''); } }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    return () => { alive = false; };
  }, [days, reload]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Visitors</h1>
          <p className="text-sm text-slate-500">Where people come from, and where they stop</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Period">
            {PERIODS.map(([n, label]) => (
              <button key={n} type="button" role="tab" aria-selected={days === n} onClick={() => setDays(n)}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold', days === n ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{label}</button>
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setReload(n => n + 1)} aria-label="Refresh"><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {error && !d ? <p className="text-sm text-red-600">{error}</p>
        : !d ? <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>
        : <Report d={d} />}

      <Unfinished reload={reload} />

      <LinkMaker />
    </div>
  );
}

function Report({ d }: { d: OpsVisitors }) {
  const t = d.totals;
  const started = d.trackingSince ? new Date(d.trackingSince) : null;
  const periodStart = new Date(`${d.chart[Math.max(0, d.chart.length - d.days)]?.day ?? ''}T00:00:00+05:30`);
  return (
    <>
      {(!started || started > periodStart) && (
        <p className="rounded-2xl bg-sky-50 text-sky-900 text-sm px-4 py-3">
          {started ? `Visits have been noted since ${started.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} — days before that show nothing.` : 'No visits noted yet. They start appearing as soon as people open the website or the app.'}
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile value={t.visitors} label="Visitors" sub={t.visitors ? `${pct(t.phone, t.visitors)}% on a phone · ${t.views} pages seen` : 'Nobody yet'} />
        <Tile value={d.funnel[1]?.count ?? 0} label="Looked for a doctor" sub={`${pct(d.funnel[1]?.count ?? 0, t.visitors)}% of visitors`} />
        <Tile value={t.newPatients} label="New patient accounts" sub="Made in this period" />
        <Tile value={t.sent} label="Sent a consult request" sub={`${pct(t.sent, t.visitors)}% of visitors`} good={t.sent > 0} />
      </div>

      <Funnel title="Where patients stop" steps={d.funnel} />

      <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
        <h2 className="px-5 pt-4 pb-3 font-bold text-slate-900">Where they come from</h2>
        <GroupTable rows={d.sources} first="Came from" />
        <p className="px-5 py-3 text-[11px] text-slate-400 border-t border-slate-100">
          “Direct” means the visit didn't say where it came from — typed in, a bookmark, or a link opened from WhatsApp, which doesn't tell websites. Use the link maker below so WhatsApp shares show up by name.
        </p>
      </section>

      {d.campaigns.length > 0 && (
        <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          <h2 className="px-5 pt-4 pb-3 font-bold text-slate-900">Campaign links</h2>
          <GroupTable rows={d.campaigns} first="Campaign" />
        </section>
      )}

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="rounded-3xl bg-white border border-slate-200 p-5">
          <h2 className="font-bold text-slate-900 mb-3 flex items-center gap-2"><MapPin className="w-4 h-4 text-teal-600" /> Cities</h2>
          <Bars rows={d.cities} empty="No cities yet." />
          {d.unknownCity > 0 && <p className="mt-2 text-[11px] text-slate-400">{d.unknownCity} visitor{d.unknownCity === 1 ? '' : 's'} without a city. City is approximate — from the internet connection, never GPS.</p>}
        </section>
        <section className="rounded-3xl bg-white border border-slate-200 p-5">
          <h2 className="font-bold text-slate-900 mb-3">First page they saw</h2>
          <Bars rows={d.pages} empty="No visits yet." />
        </section>
      </div>

      <section className="rounded-3xl bg-white border border-slate-200 p-5">
        <h2 className="font-bold text-slate-900 mb-3">Visitors each day</h2>
        <Chart chart={d.chart} />
      </section>

      <Funnel title="Doctors, clinics, pharmacies & labs" steps={d.proFunnel} small />

      <p className="text-[11px] text-slate-400 flex items-start gap-1.5">
        <Smartphone className="w-3 h-3 mt-0.5 flex-none" />
        Counts only — no names. Each device gets an anonymous number; once someone signs in, their visits count toward their account. Your team's own use (doctors and staff with older accounts) is left out, and so are search-engine robots and browsers that ask not to be tracked.
      </p>
    </>
  );
}

function Tile({ value, label, sub, good }: { value: number; label: string; sub?: string; good?: boolean }) {
  return (
    <div className="rounded-3xl bg-white border border-slate-200 p-4">
      <div className={cn('text-3xl font-black tabular-nums', good ? 'text-emerald-600' : 'text-slate-900')}>{value}</div>
      <div className="text-sm font-semibold text-slate-700">{label}</div>
      {sub && <div className="text-[11px] mt-0.5 text-slate-500">{sub}</div>}
    </div>
  );
}

/** Each step, how many reached it, and the step where most people stop. */
function Funnel({ title, steps, small }: { title: string; steps: VisitStep[]; small?: boolean }) {
  const top = Math.max(1, steps[0]?.count ?? 0);
  const worst = useMemo(() => {
    let best: { i: number; lost: number; share: number } | null = null;
    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i - 1].count, lost = prev - steps[i].count;
      if (prev <= 0 || lost <= 0) continue;
      const share = lost / prev;
      if (!best || share > best.share || (share === best.share && lost > best.lost)) best = { i, lost, share };
    }
    return best;
  }, [steps]);
  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-5">
      <h2 className="font-bold text-slate-900 mb-3">{title}</h2>
      {!small && worst && (
        <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900 flex gap-2.5">
          <TrendingDown className="w-5 h-5 flex-none text-amber-600" />
          <div>
            <b>Most people stop at “{steps[worst.i].label.toLowerCase()}”.</b>{' '}
            Of {steps[worst.i - 1].count} who {steps[worst.i - 1].label.toLowerCase()}, {worst.lost} ({Math.round(worst.share * 100)}%) went no further.
          </div>
        </div>
      )}
      <ol className="space-y-3">
        {steps.map((s, i) => {
          const prev = i ? steps[i - 1].count : 0;
          const isWorst = !small && worst?.i === i;
          return (
            <li key={s.key}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-slate-800 min-w-0">{i + 1}. {s.label}</span>
                <span className="tabular-nums whitespace-nowrap">
                  <b className="text-slate-900">{s.count}</b>
                  {i > 0 && <span className={cn('ml-2 text-xs', isWorst ? 'text-amber-700 font-semibold' : 'text-slate-400')}>{pct(s.count, prev)}% of step {i}</span>}
                </span>
              </div>
              {s.hint && <div className="text-[11px] text-slate-400">{s.hint}</div>}
              <div className="mt-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div className={cn('h-full rounded-full', isWorst ? 'bg-amber-500' : 'bg-teal-500')} style={{ width: `${Math.max(s.count ? 2 : 0, pct(s.count, top))}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function GroupTable({ rows, first }: { rows: VisitGroup[]; first: string }) {
  if (!rows.length) return <p className="px-5 pb-5 text-sm text-slate-500">No visits yet.</p>;
  const pros = rows.some(r => r.proSignups > 0);
  return (
    <>
      {/* Phones: one card per row. */}
      <ul className="sm:hidden divide-y divide-slate-100 border-t border-slate-100">
        {rows.map(r => (
          <li key={r.name} className="px-5 py-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-slate-900 truncate">{r.name}</span>
              <span className="tabular-nums text-slate-900 font-bold whitespace-nowrap">{r.visitors} <span className="text-xs font-normal text-slate-500">visitors</span></span>
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {r.looked} looked for a doctor · {r.signedIn} signed in · <span className={cn(r.sent > 0 && 'text-emerald-700 font-semibold')}>{r.sent} sent a request</span>
              {r.proSignups > 0 && ` · ${r.proSignups} doctor/partner joined`}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-y border-slate-100 bg-slate-50">
            <th className="px-5 py-2 font-semibold">{first}</th>
            <th className="px-3 py-2 font-semibold text-right">Visitors</th>
            <th className="px-3 py-2 font-semibold text-right">Looked for a doctor</th>
            <th className="px-3 py-2 font-semibold text-right">Signed in</th>
            <th className="px-3 py-2 font-semibold text-right">Sent a request</th>
            {pros && <th className="px-3 py-2 font-semibold text-right">Doctors / partners joined</th>}
            <th className="px-5 py-2 font-semibold text-right">Of visitors</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {rows.map(r => (
              <tr key={r.name}>
                <td className="px-5 py-2.5 font-semibold text-slate-900">{r.name}</td>
                <td className="px-3 py-2.5 text-right font-bold text-slate-900">{r.visitors}</td>
                <td className="px-3 py-2.5 text-right text-slate-600">{r.looked}</td>
                <td className="px-3 py-2.5 text-right text-slate-600">{r.signedIn}</td>
                <td className={cn('px-3 py-2.5 text-right', r.sent ? 'text-emerald-700 font-semibold' : 'text-slate-400')}>{r.sent}</td>
                {pros && <td className="px-3 py-2.5 text-right text-slate-600">{r.proSignups || '—'}</td>}
                <td className="px-5 py-2.5 text-right text-slate-500">{pct(r.sent, r.visitors)}% sent</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Bars({ rows, empty }: { rows: VisitGroup[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  const top = Math.max(1, ...rows.map(r => r.visitors));
  return (
    <ul className="space-y-2">
      {rows.map(r => (
        <li key={r.name} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-slate-800 truncate">{r.name}</span>
            <span className="tabular-nums whitespace-nowrap"><b>{r.visitors}</b>{r.sent > 0 && <span className="ml-1.5 text-xs text-emerald-700">· {r.sent} sent</span>}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-teal-500" style={{ width: `${pct(r.visitors, top)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

function Chart({ chart }: { chart: { day: string; visitors: number }[] }) {
  const top = Math.max(1, ...chart.map(c => c.visitors));
  const long = chart.length > 7;
  const every = chart.length > 31 ? 15 : chart.length > 7 ? 5 : 1;
  return (
    <div>
      <div className="flex items-end gap-[3px] h-32" role="img" aria-label={`Visitors each day: ${chart.map(c => `${c.day} ${c.visitors}`).join(', ')}`}>
        {chart.map(c => (
          <div key={c.day} className="flex-1 flex flex-col items-center justify-end h-full group" title={`${dayLabel(c.day, true)}: ${c.visitors}`}>
            {!long && <span className="text-[10px] tabular-nums text-slate-500 mb-0.5">{c.visitors}</span>}
            <div className="w-full rounded-t bg-teal-500/80 group-hover:bg-teal-600" style={{ height: `${Math.max(c.visitors ? 4 : 1, pct(c.visitors, top))}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-[3px] mt-1">
        {chart.map((c, i) => (
          <span key={c.day} className="flex-1 text-center text-[10px] text-slate-400 whitespace-nowrap overflow-visible">
            {(i % every === 0 || i === chart.length - 1) && (long ? dayLabel(c.day, true) : dayLabel(c.day, false))}
          </span>
        ))}
      </div>
    </div>
  );
}

const SHARE_PLACES: [string, string][] = [
  ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['whatsapp', 'WhatsApp'], ['youtube', 'YouTube'],
  ['email', 'Email'], ['sms', 'SMS'], ['doctor', "Doctor's link"], ['google', 'Google'],
];
const SHARE_PAGES: [string, string][] = [
  ['https://www.vyasaa.com/', 'Website home'],
  ['https://www.vyasaa.com/find', 'Find doctors'],
  ['https://app.vyasaa.com/patient/ask', 'Ask a doctor (consult form)'],
];

/** Makes a link that shows up by name under "Where they come from" and "Campaign links". */
function LinkMaker() {
  const [place, setPlace] = useState('instagram');
  const [paid, setPaid] = useState(false);
  const [campaign, setCampaign] = useState('new-year');
  const [page, setPage] = useState(SHARE_PAGES[0][0]);
  const [copied, setCopied] = useState(false);
  const slug = campaign.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const q = new URLSearchParams({ utm_source: place, utm_medium: paid ? 'paid' : 'share' });
  if (slug) q.set('utm_campaign', slug);
  const link = `${page}?${q.toString()}`;
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt('Copy this link:', link); }
  }
  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-5">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><Link2 className="w-4 h-4 text-teal-600" /> Make a link to share</h2>
      <p className="text-sm text-slate-500 mt-0.5 mb-4">Use a different link for each place you post, so you can see here which one brings people in.</p>
      <div className="grid sm:grid-cols-3 gap-3">
        <label className="text-xs font-semibold text-slate-600">Where you'll share it
          <select className="input mt-1" value={place} onChange={e => setPlace(e.target.value)}>
            {SHARE_PLACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">Name for this post
          <input className="input mt-1" value={campaign} onChange={e => setCampaign(e.target.value)} placeholder="e.g. new-year" maxLength={60} />
        </label>
        <label className="text-xs font-semibold text-slate-600">Opens
          <select className="input mt-1" value={page} onChange={e => setPage(e.target.value)}>
            {SHARE_PAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className="mt-3 inline-flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={paid} onChange={e => setPaid(e.target.checked)} /> This is a paid ad
      </label>
      <div className="mt-3 flex flex-col sm:flex-row gap-2">
        <input readOnly value={link} onFocus={e => e.currentTarget.select()} aria-label="Link to share" className="input !text-xs font-mono text-slate-600 bg-slate-50 flex-1" />
        <button type="button" className="btn-primary btn-sm justify-center" onClick={() => void copy()}>
          {copied ? <><Check className="w-3.5 h-3.5" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy link</>}
        </button>
      </div>
    </section>
  );
}

/** Consult forms people filled and agreed to send, but left at the sign-in step. Counts only; one reminder each. */
function Unfinished({ reload }: { reload: number }) {
  const [c, setC] = useState<OpsDrafts | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { opsApi.drafts().then(setC).catch(() => setC(null)); }, [reload]);
  async function remind() {
    if (!c?.canRemind || !window.confirm(`Send one reminder email to ${c.canRemind} ${c.canRemind === 1 ? 'person' : 'people'}? Each person gets it only once.`)) return;
    setBusy(true); setNote('');
    try { const r = await opsApi.remindDrafts(); setC(r); setNote(`Sent ${r.sent} reminder${r.sent === 1 ? '' : 's'}.`); }
    catch (e) { setNote(e instanceof Error ? e.message : 'Could not send'); }
    finally { setBusy(false); }
  }
  if (!c) return null;
  return (
    <section className="rounded-3xl bg-white border border-slate-200 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Mail className="w-4 h-4 text-teal-600" /> Unfinished consult forms</h2>
          <p className="text-sm text-slate-500">Filled the form and agreed to send, but didn't finish signing in. Kept 30 days.</p>
        </div>
        <button type="button" className="btn-primary btn-sm" disabled={busy || !c.canRemind} onClick={remind}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />} Send reminders{c.canRemind ? ` (${c.canRemind})` : ''}
        </button>
      </div>
      <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile value={c.open} label="Not finished" sub="Still waiting" />
        <Tile value={c.withEmail} label="Have an email" sub={`${c.canRemind} not reminded yet`} />
        <Tile value={c.phoneOnly} label="Mobile only" sub="Left before giving an email" />
        <Tile value={c.finished} label="Finished later" sub={`${c.reminded} got a reminder`} good={c.finished > 0} />
      </div>
      {note && <p className="mt-3 text-sm font-semibold text-teal-700">{note}</p>}
      <p className="mt-3 text-[11px] text-slate-400">
        The email says only that their request isn't sent yet, with a button that opens their form filled in — no health details.
        Each person is reminded once, and never within 30 minutes of leaving the form.
      </p>
    </section>
  );
}
