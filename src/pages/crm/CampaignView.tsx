import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bell, CalendarClock, CheckCircle2, Loader2, Mail, Send, Trash2, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EmailPicture } from '@/components/crm/EmailPicture';
import {
  CAMPAIGN_STATUS, campaignApi, crmApi, ROLE_LABEL, STAGE, STARTERS,
  type Audience, type CampaignDetail, type CampaignDraft, type Channel, type CrmList, type RoleGroup, type Stage,
} from '@/lib/crm';

const LINKS: [string, string][] = [
  ['https://app.vyasaa.com', 'Open Vyasa'],
  ['https://app.vyasaa.com/patient/ask', 'Patients: consult a doctor'],
  ['https://app.vyasaa.com/patient/book', 'Patients: book a doctor'],
  ['https://app.vyasaa.com/patient/records', 'Patients: health records'],
  ['https://app.vyasaa.com/app/clinics', 'Doctors: clinic setup'],
  ['https://app.vyasaa.com/app/profile', 'Doctors: profile & consults'],
  ['https://app.vyasaa.com/partner/stock', 'Pharmacies: stock'],
  ['https://app.vyasaa.com/partner/billing', 'Pharmacies: billing'],
];
const blank: CampaignDraft = { name: '', channel: 'email', subject: '', body: '', ctaLabel: '', ctaUrl: '', audience: { segment: 'all' }, push: false, imageUrl: '', imageAlt: '' };
function personalise(t: string, name: string, city: string) {
  const bare = name.replace(/^\s*(dr\.?\s+)+/i, '').trim();
  return t.replace(/\{\s*name\s*\}/gi, name).replace(/\{\s*first_name\s*\}/gi, bare.split(/\s+/)[0] || 'there').replace(/\{\s*city\s*\}/gi, city || 'your city');
}

/** A campaign: write and send (draft), or see how it went (sent). */
export default function CampaignView() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (isNew) return;
    let alive = true;
    const load = () => campaignApi.get(Number(id)).then(r => { if (alive) setDetail(r); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load'); });
    void load();
    const t = setInterval(() => { void load(); }, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, [id, isNew]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!isNew && !detail) return <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>;
  if (detail && detail.status !== 'draft') return <Results c={detail} onChange={setDetail} />;
  return <Editor existing={detail} />;
}

// ─── Write and send ──────────────────────────────────────────────────────────
function Editor({ existing }: { existing: CampaignDetail | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [d, setD] = useState<CampaignDraft>(() => {
    if (existing) return { name: existing.name, channel: existing.channel, subject: existing.subject, body: existing.body, ctaLabel: existing.ctaLabel, ctaUrl: existing.ctaUrl, audience: existing.audience, push: !!existing.push, imageUrl: existing.imageUrl ?? '', imageAlt: existing.imageAlt ?? '' };
    const s = STARTERS.find(x => x.key === params.get('starter'));
    return s ? { name: s.name, channel: s.channel, subject: s.subject, body: s.body, ctaLabel: s.ctaLabel, ctaUrl: s.ctaUrl, audience: s.audience } : blank;
  });
  const [id, setId] = useState<number | null>(existing?.id ?? null);
  const [opts, setOpts] = useState<CrmList | null>(null);
  const [aud, setAud] = useState<Awaited<ReturnType<typeof campaignApi.audience>> | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [schedule, setSchedule] = useState('');
  const set = (patch: Partial<CampaignDraft>) => setD(x => ({ ...x, ...patch }));
  const setAudience = (patch: Partial<Audience>) => setD(x => ({ ...x, audience: { ...x.audience, ...patch } }));

  useEffect(() => { crmApi.people({}).then(setOpts).catch(() => {}); }, []);
  const audKey = JSON.stringify([d.audience, d.channel]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { campaignApi.audience(d.audience, d.channel).then(r => { if (alive) setAud(r); }).catch(() => {}); }, 350);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audKey]);

  const sample = aud?.sample[0];
  const preview = useMemo(() => ({
    subject: personalise(d.subject || d.name || 'Subject', sample?.name ?? 'Asha Rawat', sample?.city ?? 'Rishikesh'),
    body: personalise(d.body || 'Your message…', sample?.name ?? 'Asha Rawat', sample?.city ?? 'Rishikesh'),
  }), [d.subject, d.name, d.body, sample]);

  async function save(): Promise<number | null> {
    setError('');
    if (!d.name.trim()) { setError('Give the campaign a name (only you see it)'); return null; }
    try {
      const c = id ? await campaignApi.update(id, d) : await campaignApi.create(d);
      setId(c.id);
      // Keep editing in place; just make the address match the saved draft.
      if (!id) window.history.replaceState(window.history.state, '', `/crm/campaigns/${c.id}`);
      return c.id;
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save'); return null; }
  }
  async function act(key: string, fn: (cid: number) => Promise<void>) {
    setBusy(key); setNote('');
    try { const cid = await save(); if (cid) await fn(cid); }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(''); }
  }

  const insert = (v: string) => set({ body: `${d.body}${d.body && !d.body.endsWith(' ') ? ' ' : ''}${v}` });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/crm/campaigns" className="text-sm font-semibold text-slate-600 inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Campaigns</Link>
        {id && (
          <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => { if (window.confirm('Delete this draft?')) void campaignApi.remove(id).then(() => navigate('/crm/campaigns')); }}>
            <Trash2 className="w-4 h-4" /> Delete draft
          </button>
        )}
      </div>

      <div className="grid lg:grid-cols-[1fr_420px] gap-5 items-start">
        <div className="space-y-4">
          <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
            <input className="w-full text-xl font-extrabold text-slate-900 outline-none placeholder:text-slate-300" placeholder="Campaign name (only you see this)" value={d.name} onChange={e => set({ name: e.target.value })} aria-label="Campaign name" />
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Send as">
              {([['email', 'Email', Mail], ['inapp', 'In-app', Bell], ['both', 'Both', Send]] as const).map(([k, l, Icon]) => (
                <button key={k} type="button" role="radio" aria-checked={d.channel === k} onClick={() => set({ channel: k as Channel })}
                  className={cn('rounded-2xl border-2 p-3 text-left', d.channel === k ? 'border-teal-600 bg-teal-50' : 'border-slate-200')}>
                  <Icon className={cn('w-4 h-4', d.channel === k ? 'text-teal-700' : 'text-slate-400')} />
                  <div className="text-sm font-bold text-slate-900 mt-1">{l}</div>
                  <div className="text-[11px] text-slate-500">{k === 'email' ? 'To their inbox' : k === 'inapp' ? 'Bell inside Vyasa' : 'Inbox and bell'}</div>
                </button>
              ))}
            </div>
            <label className="flex items-start gap-3 rounded-2xl border border-slate-200 px-3 py-2.5 cursor-pointer hover:border-teal-300">
              <input type="checkbox" className="mt-1" checked={!!d.push} onChange={e => set({ push: e.target.checked })} />
              <span>
                <span className="block text-sm font-semibold text-slate-900">Also send as a phone alert</span>
                <span className="block text-[11px] text-slate-500">Buzzes the phone of everyone in this group who switched alerts on. Use for important news only — too many and people turn alerts off.</span>
              </span>
            </label>
          </section>

          <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Users className="w-4 h-4 text-teal-600" /> Who gets it</h2>
            <div className="grid sm:grid-cols-2 gap-2">
              <label className="text-xs font-semibold text-slate-500">Segment
                <select className="input mt-1" value={d.audience.segment ?? 'all'} onChange={e => setAudience({ segment: e.target.value })}>
                  {(opts?.segments ?? [{ key: 'all', label: 'Everyone', hint: '', count: 0 }]).filter(s => s.key !== 'followups').map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select></label>
              <label className="text-xs font-semibold text-slate-500">Role
                <select className="input mt-1" value={d.audience.role ?? ''} onChange={e => setAudience({ role: e.target.value as RoleGroup | '' })}>
                  <option value="">Any role</option>
                  {(['patient', 'doctor', 'staff', 'pharmacy', 'lab'] as RoleGroup[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select></label>
              <label className="text-xs font-semibold text-slate-500">Stage
                <select className="input mt-1" value={d.audience.stage ?? ''} onChange={e => setAudience({ stage: e.target.value as Stage | '' })}>
                  <option value="">Any stage</option>
                  {(Object.keys(STAGE) as Stage[]).filter(s => s !== 'blocked').map(s => <option key={s} value={s}>{STAGE[s][0]}</option>)}
                </select></label>
              <label className="text-xs font-semibold text-slate-500">City
                <input className="input mt-1" placeholder="Any city" value={d.audience.city ?? ''} onChange={e => setAudience({ city: e.target.value })} /></label>
              {(opts?.tags.length ?? 0) > 0 && (
                <label className="text-xs font-semibold text-slate-500 sm:col-span-2">Tag
                  <select className="input mt-1" value={d.audience.tag ?? ''} onChange={e => setAudience({ tag: e.target.value })}>
                    <option value="">Any tag</option>{opts!.tags.map(t => <option key={t.tag} value={t.tag}>#{t.tag}</option>)}
                  </select></label>
              )}
            </div>
            <div className="rounded-2xl bg-teal-50 border border-teal-100 px-4 py-3">
              {!aud ? <span className="text-sm text-slate-500 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Counting…</span> : (
                <>
                  <div className="text-sm text-slate-800">Goes to <b className="text-lg text-teal-800">{aud.count.toLocaleString('en-IN')}</b> {aud.count === 1 ? 'person' : 'people'}</div>
                  <div className="text-[11px] text-slate-600">
                    {[aud.skippedOptOut && `${aud.skippedOptOut} unsubscribed`, aud.skippedNoEmail && `${aud.skippedNoEmail} without an email`].filter(Boolean).join(' · ') || 'Everyone in this group can receive it'}
                    {aud.sample.length > 0 && <> · e.g. {aud.sample.slice(0, 3).map(s => s.name).join(', ')}</>}
                    {d.push && <> · <b>{aud.withAlerts ?? 0}</b> will get a phone alert</>}
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-slate-900">Message</h2>
            <label className="block text-xs font-semibold text-slate-500">{d.channel === 'inapp' ? 'Title' : 'Subject line'}
              <input className="input mt-1" placeholder="e.g. {first_name}, see a doctor in a few taps" value={d.subject} onChange={e => set({ subject: e.target.value })} /></label>
            <label className="block text-xs font-semibold text-slate-500">Message
              <textarea className="input mt-1 min-h-[180px] leading-relaxed" placeholder={'Hi {first_name},\n\nWrite your message. Leave a blank line between paragraphs.'} value={d.body} onChange={e => set({ body: e.target.value })} /></label>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">Add:</span>
              {['{first_name}', '{name}', '{city}'].map(v => <button key={v} type="button" onClick={() => insert(v)} className="rounded-full border border-slate-200 px-2 py-0.5 font-mono text-slate-700 hover:border-teal-400">{v}</button>)}
            </div>
            <div className="grid sm:grid-cols-[1fr_1.4fr] gap-2">
              <label className="text-xs font-semibold text-slate-500">Button text (optional)
                <input className="input mt-1" placeholder="e.g. Book now" value={d.ctaLabel} onChange={e => set({ ctaLabel: e.target.value })} /></label>
              <label className="text-xs font-semibold text-slate-500">Button opens
                <select className="input mt-1" value={LINKS.some(([u]) => u === d.ctaUrl) ? d.ctaUrl : d.ctaUrl ? 'custom' : ''} onChange={e => set({ ctaUrl: e.target.value === 'custom' ? 'https://' : e.target.value })}>
                  <option value="">No button</option>
                  {LINKS.map(([u, l]) => <option key={u} value={u}>{l}</option>)}
                  <option value="custom">Another link…</option>
                </select></label>
            </div>
            {d.ctaUrl && !LINKS.some(([u]) => u === d.ctaUrl) && (
              <input className="input" placeholder="https://…" value={d.ctaUrl} onChange={e => set({ ctaUrl: e.target.value })} aria-label="Custom link" />
            )}
            {d.channel !== 'inapp' && <EmailPicture url={d.imageUrl ?? ''} alt={d.imageAlt ?? ''} onChange={v => set({ imageUrl: v.url, imageAlt: v.alt })} />}
          </section>
        </div>

        {/* Preview + send */}
        <div className="space-y-4 lg:sticky lg:top-24">
          <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 text-xs font-bold uppercase tracking-wide text-slate-500">Preview{sample ? ` · as ${sample.name}` : ''}</div>
            {d.channel !== 'inapp' && (
              <div className="p-4 bg-slate-50">
                <div className="rounded-2xl bg-white shadow-sm border border-slate-100 overflow-hidden">
                  <div className="bg-[#0f2040] px-4 py-3 text-white text-sm font-bold">Vyasa</div>
                  {d.imageUrl && <img src={d.imageUrl} alt={d.imageAlt ?? ''} className="block w-full" />}
                  <div className="p-4 space-y-2">
                    <div className="font-bold text-slate-900">{preview.subject}</div>
                    {preview.body.split(/\n{2,}/).map((p, k) => <p key={k} className="text-sm text-slate-700 whitespace-pre-line">{p}</p>)}
                    {d.ctaLabel && d.ctaUrl && <span className="inline-block mt-2 rounded-lg bg-teal-600 text-white text-sm font-bold px-4 py-2">{d.ctaLabel}</span>}
                    <p className="text-[10px] text-slate-400 pt-3">Unsubscribe from updates — added automatically</p>
                  </div>
                </div>
              </div>
            )}
            {d.channel !== 'email' && (
              <div className="p-4 border-t border-slate-100">
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5 flex items-center gap-1"><Bell className="w-3.5 h-3.5" /> In the bell</div>
                <div className="rounded-xl border border-slate-200 px-3 py-2.5">
                  <div className="text-sm font-semibold text-slate-900">{preview.subject}</div>
                  <div className="text-xs text-slate-600 line-clamp-3 whitespace-pre-line">{preview.body}</div>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2.5">
            {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
            {note && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{note}</p>}
            {d.channel !== 'inapp' && (
              <button type="button" className="btn-secondary w-full justify-center" disabled={!!busy}
                onClick={() => { void act('test', async cid => { const r = await campaignApi.test(cid); setNote(`Test sent to ${r.to}`); }); }}>
                {busy === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Send a test to me
              </button>
            )}
            <div className="flex gap-2">
              <input type="datetime-local" className="input !py-2 text-sm flex-1" value={schedule} onChange={e => setSchedule(e.target.value)} aria-label="Schedule for" />
              <button type="button" className="btn-secondary" disabled={!!busy || !schedule}
                onClick={() => { void act('schedule', async cid => { await campaignApi.send(cid, new Date(schedule).toISOString()); navigate(`/crm/campaigns/${cid}?sent=1`, { replace: true }); }); }}>
                <CalendarClock className="w-4 h-4" /> Schedule
              </button>
            </div>
            <button type="button" className="btn-primary w-full justify-center !py-3" disabled={!!busy || !aud?.count}
              onClick={() => {
                if (!window.confirm(`Send “${d.name}” to ${aud?.count ?? 0} people now?`)) return;
                void act('send', async cid => { await campaignApi.send(cid); navigate(`/crm/campaigns/${cid}?sent=1`, { replace: true }); });
              }}>
              {busy === 'send' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send now to {aud?.count ?? 0}
            </button>
            <button type="button" className="btn-ghost w-full justify-center text-sm" disabled={!!busy} onClick={() => { void act('save', async () => { setNote('Draft saved'); }); }}>Save draft</button>
          </section>
        </div>
      </div>
    </div>
  );
}

// ─── How it went ─────────────────────────────────────────────────────────────
function Results({ c, onChange }: { c: CampaignDetail; onChange: (c: CampaignDetail) => void }) {
  const [label, tone] = CAMPAIGN_STATUS[c.status];
  const s = c.stats;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const email = c.channel !== 'inapp';
  const tiles = [
    ['People', s.recipients, ''], ['Sent', s.sent, s.queued ? `${s.queued} waiting (daily limit)` : s.failed ? `${s.failed} failed` : ''],
    ...(email ? [['Opened', `${pct(s.opened, s.sent)}%`, `${s.opened} people · approximate`]] : []),
    ['Clicked', `${pct(s.clicked, s.sent)}%`, `${s.clicked} people`], ['Unsubscribed', s.unsubscribed, ''],
  ] as const;
  return (
    <div className="space-y-5">
      <Link to="/crm/campaigns" className="text-sm font-semibold text-slate-600 inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Campaigns</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{c.name}</h1>
          <p className="text-sm text-slate-500">{c.channel === 'both' ? 'Email + in-app' : c.channel === 'inapp' ? 'In-app' : 'Email'} · “{c.subject}”
            {c.startedAt ? ` · started ${new Date(c.startedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : c.scheduledAt ? ` · scheduled for ${new Date(c.scheduledAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn('text-xs font-semibold rounded-full px-2.5 py-1', tone)}>{label}</span>
          {(c.status === 'scheduled' || c.status === 'sending') && (
            <button type="button" className="btn-secondary btn-sm text-red-600" onClick={() => { if (window.confirm('Stop this campaign? People already reached keep their message.')) void campaignApi.cancel(c.id).then(r => onChange({ ...c, ...r })); }}>Stop</button>
          )}
        </div>
      </div>
      <div className={cn('grid gap-3', email ? 'grid-cols-2 lg:grid-cols-5' : 'grid-cols-2 lg:grid-cols-4')}>
        {tiles.map(([l, v, sub]) => (
          <div key={l} className="rounded-3xl bg-white border border-slate-200 p-4">
            <div className="text-xs font-semibold text-slate-500">{l}</div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{v}</div>
            {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
          </div>
        ))}
      </div>
      <section className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 font-bold text-slate-900 text-sm">People</div>
        <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
          {c.recipients.map(r => (
            <div key={r.userId} className="px-5 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
              <span className="font-semibold text-slate-900 min-w-[160px]">{r.name}</span>
              <span className="text-xs text-slate-500 flex-1 truncate">{r.email}</span>
              {r.clickedAt ? <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 rounded-full px-2 py-0.5">Clicked</span>
                : r.openedAt ? <span className="text-[11px] font-semibold text-sky-800 bg-sky-50 rounded-full px-2 py-0.5">Opened</span>
                : r.status === 'sent' ? <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 rounded-full px-2 py-0.5 inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Delivered</span>
                : r.status === 'failed' ? <span title={r.error} className="text-[11px] font-semibold text-red-700 bg-red-50 rounded-full px-2 py-0.5">Failed</span>
                : <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 rounded-full px-2 py-0.5">{r.status === 'skipped' ? 'Skipped' : 'Waiting'}</span>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
