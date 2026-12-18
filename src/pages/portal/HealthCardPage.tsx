import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, Download, ExternalLink, Link2, Loader2, Pencil, Printer, QrCode, Share2, UserRound } from 'lucide-react';
import { PortalHeader } from './PortalParts';
import { CARD_H, CARD_W, HealthCardFace } from '@/components/portal/HealthCardFace';
import { CardEditModal } from '@/components/portal/CardEditModal';
import { healthCardApi, portalApi, type HealthCardData, type PatientProfile, type RecordShare } from '@/lib/portal';
import { pickActiveProfile, setActiveProfileId } from '@/lib/activeProfile';
import { cn } from '@/lib/utils';

const dmy = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const wa = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** The card as a picture (PNG, ≈400 dpi at wallet size), drawn from the card itself. */
async function cardPicture(svg: SVGSVGElement): Promise<Blob> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('style'); // the screen's size and shadow
  copy.setAttribute('width', String(CARD_W * 4));
  copy.setAttribute('height', String(CARD_H * 4));
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('Could not make the picture')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W * 4;
    canvas.height = CARD_H * 4;
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('Could not make the picture'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The health card of one person in the account: see it, edit it, share it as a picture, print it
 * (wallet size), choose what the QR's emergency page shows, and share the full record with
 * someone for a time.
 */
export default function HealthCardPage() {
  const [params, setParams] = useSearchParams();
  const [profiles, setProfiles] = useState<PatientProfile[] | null>(null);
  const [data, setData] = useState<HealthCardData | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const cardRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => { if (alive) setProfiles(m.profiles ?? []); }).catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);
  const list = profiles ?? [];
  const member = list.find(p => p.id === params.get('member')) ?? pickActiveProfile(list) ?? list[0];
  const load = useCallback(() => {
    if (!member) return;
    setData(null);
    healthCardApi.get(member.id).then(setData).catch(e => setError(e instanceof Error ? e.message : 'Could not load the card'));
  }, [member?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const choose = (id: string) => { setActiveProfileId(id); const p = new URLSearchParams(params); p.set('member', id); setParams(p, { replace: true }); };
  const flash = (m: string) => { setNote(m); setTimeout(() => setNote(''), 2500); };

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setError('');
    try { await fn(); } catch (e) { if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : 'Something went wrong'); }
    finally { setBusy(''); }
  }
  const update = (p: PatientProfile) => {
    setProfiles(xs => (xs ?? []).map(x => (x.id === p.id ? p : x)));
    setData(d => (d ? { ...d, profile: p } : d));
  };
  const save = (patch: Partial<PatientProfile>) => run('save', async () => { update(await portalApi.updateProfile(data!.profile.id, patch)); load(); });

  const fileName = `${(data?.profile.name ?? 'health').replace(/\s+/g, '-')}-health-card.png`;
  const shareCard = () => run('share', async () => {
    const blob = await cardPicture(cardRef.current!);
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: `${data!.profile.name}'s health card` }); return; }
    download(blob);
  });
  const download = (blob: Blob) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const saveImage = () => run('save-img', async () => download(await cardPicture(cardRef.current!)));
  const print = () => run('print', async () => {
    const blob = await cardPicture(cardRef.current!);
    const url = await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(blob); });
    const w = window.open('', '_blank');
    if (!w) { setError('Allow pop-ups to print the card'); return; }
    w.document.write(`<!DOCTYPE html><html><head><title>${data!.profile.name} — health card</title><style>@page{margin:12mm}body{margin:0}.cut{display:inline-block;padding:2.5mm;border:0.3mm dashed #94a3b8;border-radius:5mm}img{width:85.6mm;height:54mm;display:block;border-radius:3mm}p{font:11px Arial;color:#64748b;margin:3mm 0 0}</style></head><body><div class="cut"><img src="${url}"/></div><p>Cut along the dotted line. A clear tape cover or lamination keeps it safe in your wallet.</p><script>setTimeout(()=>print(),400)</script></body></html>`);
    w.document.close();
  });

  const p = data?.profile;
  const face = p && { name: p.name, age: p.age, sex: p.sex, bloodGroup: p.bloodGroup, allergies: p.allergies, conditions: p.conditions ?? [],
    emergencyName: p.emergencyName ?? '', emergencyPhone: p.emergencyPhone ?? '', healthId: p.healthId ?? '' };
  const sug = data?.suggestions;

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-2xl mx-auto px-4 py-5 space-y-4">
        <div className="flex items-center gap-3">
          <Link to="/patient" className="p-2 -ml-2 rounded-lg hover:bg-slate-100 text-slate-600" aria-label="Back to home"><ArrowLeft className="w-5 h-5" /></Link>
          <h1 className="text-xl font-extrabold text-slate-900">Health card</h1>
        </div>

        {list.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Family member">
            {list.map(x => (
              <button key={x.id} type="button" role="tab" aria-selected={member?.id === x.id} onClick={() => choose(x.id)}
                className={cn('flex-none flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold',
                  member?.id === x.id ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300')}>
                <UserRound className="w-4 h-4" /> {x.relation === 'self' ? `${x.name.split(' ')[0]} (me)` : x.name.split(' ')[0]}
              </button>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        {!data || !face ? (
          !error && <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>
        ) : (
          <>
            <div className="flex justify-center"><HealthCardFace ref={cardRef} face={face} qrUrl={p!.cardOff ? undefined : data.cardUrl} /></div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button type="button" className="btn-secondary justify-center" onClick={() => setEditing(true)}><Pencil className="w-4 h-4" /> Edit card</button>
              <button type="button" className="btn-primary justify-center" disabled={!!busy} onClick={() => { void shareCard(); }}>
                {busy === 'share' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />} Share card
              </button>
              <button type="button" className="btn-secondary justify-center" disabled={!!busy} onClick={() => { void saveImage(); }}>
                {busy === 'save-img' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Save picture
              </button>
              <button type="button" className="btn-secondary justify-center" disabled={!!busy} onClick={() => { void print(); }}>
                {busy === 'print' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Print
              </button>
            </div>

            {sug && (sug.allergies.length > 0 || sug.conditions.length > 0) && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                <h2 className="text-sm font-bold text-amber-900">Your doctors noted these — add them to the card?</h2>
                <div className="flex flex-wrap gap-2">
                  {sug.allergies.map(a => (
                    <button key={`a-${a}`} type="button" disabled={!!busy} onClick={() => { void save({ allergies: [...p!.allergies, a] }); }}
                      className="text-xs font-semibold rounded-full bg-white border border-red-200 text-red-700 px-2.5 py-1 hover:bg-red-50">+ Allergy: {a}</button>
                  ))}
                  {sug.conditions.map(c => (
                    <button key={`c-${c}`} type="button" disabled={!!busy} onClick={() => { void save({ conditions: [...(p!.conditions ?? []), c] }); }}
                      className="text-xs font-semibold rounded-full bg-white border border-teal-200 text-teal-800 px-2.5 py-1 hover:bg-teal-50">+ Condition: {c}</button>
                  ))}
                </div>
              </section>
            )}

            <QrSection data={data} busy={busy} onSave={save} onNewQr={() => run('qr', async () => {
              if (!window.confirm('Make a new QR? Cards you already printed or shared will stop opening the emergency page.')) return;
              const r = await healthCardApi.newQr(p!.id); setData(d => (d ? { ...d, cardUrl: r.cardUrl } : d)); flash('New QR made — share or print the card again');
            })} />

            <ShareRecords data={data} onChange={shares => setData(d => (d ? { ...d, shares } : d))} />
            {note && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-slate-900 text-white text-sm px-4 py-2 shadow-lg">{note}</div>}
          </>
        )}
      </main>
      {editing && p && <CardEditModal profile={p} onClose={() => setEditing(false)} onSaved={x => { setEditing(false); update(x); load(); }} />}
    </div>
  );
}

/** What anyone who scans the QR sees, and the switches for it. */
function QrSection({ data, busy, onSave, onNewQr }: { data: HealthCardData; busy: string; onSave: (p: Partial<PatientProfile>) => void; onNewQr: () => void }) {
  const p = data.profile;
  return (
    <section className="card p-4 sm:p-5 space-y-3">
      <div className="flex items-start gap-3">
        <QrCode className="w-5 h-5 text-teal-600 flex-none mt-0.5" />
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900">When someone scans the QR</h2>
          <p className="text-sm text-slate-600">They see an emergency page with only what is on the card{p.cardMeds !== false ? ', and the medicines taken now' : ''}. Never prescriptions or reports.</p>
        </div>
      </div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
        <span className="text-sm text-slate-800">Show the medicines {p.relation === 'self' ? 'I take' : `${p.name.split(' ')[0]} takes`} now{data.meds.length ? ` (${data.meds.length})` : ''}</span>
        <input type="checkbox" className="w-5 h-5 accent-teal-600" checked={p.cardMeds !== false} disabled={!!busy} onChange={e => onSave({ cardMeds: e.target.checked })} />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
        <span className="text-sm text-slate-800">QR works {p.cardOff ? <b className="text-red-600">— off</b> : ''}</span>
        <input type="checkbox" className="w-5 h-5 accent-teal-600" checked={!p.cardOff} disabled={!!busy} onChange={e => onSave({ cardOff: !e.target.checked })} />
      </label>
      <div className="flex flex-wrap gap-2">
        {!p.cardOff && <a href={data.cardUrl} target="_blank" rel="noreferrer" className="btn-secondary btn-sm"><ExternalLink className="w-4 h-4" /> See what they see</a>}
        <button type="button" className="btn-ghost btn-sm" disabled={!!busy} onClick={onNewQr}>{busy === 'qr' ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />} Make a new QR</button>
      </div>
    </section>
  );
}

/** The full record, shared with someone for 1, 7 or 30 days — cancel any time, see how often it was opened. */
function ShareRecords({ data, onChange }: { data: HealthCardData; onChange: (s: RecordShare[]) => void }) {
  const p = data.profile;
  const [label, setLabel] = useState('');
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [made, setMade] = useState<RecordShare | null>(null);
  const message = (s: RecordShare) => `${p.name}'s health records on Vyasa (prescriptions, reports, results) — open till ${dmy(s.expiresAt)}:\n${s.url}`;

  async function make() {
    setBusy('make'); setError('');
    try { const s = await healthCardApi.share(p.id, days, label.trim()); setMade(s); setLabel(''); onChange([s, ...data.shares]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not make the link'); }
    finally { setBusy(''); }
  }
  async function cancel(s: RecordShare) {
    if (!window.confirm(`Stop this link${s.label ? ` (${s.label})` : ''}? It stops opening at once.`)) return;
    setBusy(s.token); setError('');
    try { const x = await healthCardApi.cancelShare(s.token); onChange(data.shares.map(y => (y.token === s.token ? x : y))); if (made?.token === s.token) setMade(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not stop the link'); }
    finally { setBusy(''); }
  }
  async function copy(s: RecordShare) {
    try { await navigator.clipboard.writeText(s.url); setCopied(s.token); setTimeout(() => setCopied(''), 1500); } catch { /* not allowed */ }
  }

  return (
    <section className="card p-4 sm:p-5 space-y-3">
      <div className="flex items-start gap-3">
        <Link2 className="w-5 h-5 text-teal-600 flex-none mt-0.5" />
        <div className="min-w-0">
          <h2 className="font-bold text-slate-900">Share full records</h2>
          <p className="text-sm text-slate-600">For a doctor not on Vyasa, an insurer or family: a link to {p.relation === 'self' ? 'your' : `${p.name.split(' ')[0]}'s`} prescriptions, reports and results that works only for the time you choose. Stop it any time.</p>
        </div>
      </div>
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
        <input className="input" placeholder="For whom? e.g. Dr Rao, insurer" value={label} onChange={e => setLabel(e.target.value)} aria-label="Who is it for" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">Works for</span>
          {([1, 7, 30] as const).map(d => (
            <button key={d} type="button" onClick={() => setDays(d)}
              className={cn('text-sm font-semibold rounded-full border px-3 py-1', days === d ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white border-slate-200 text-slate-700')}>
              {d === 1 ? '1 day' : `${d} days`}
            </button>
          ))}
          <button type="button" className="btn-primary btn-sm w-full sm:w-auto sm:ml-auto justify-center" disabled={!!busy} onClick={() => { void make(); }}>
            {busy === 'make' && <Loader2 className="w-4 h-4 animate-spin" />} Make link
          </button>
        </div>
      </div>
      {made && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 space-y-2">
          <div className="text-sm font-semibold text-teal-900">Link ready — works till {dmy(made.expiresAt)}</div>
          <div className="text-xs font-mono break-all text-slate-700 bg-white rounded-lg border border-teal-100 px-2 py-1.5">{made.url}</div>
          <div className="grid grid-cols-2 gap-2">
            <a href={wa(message(made))} target="_blank" rel="noreferrer" className="btn-primary btn-sm justify-center">Send on WhatsApp</a>
            <button type="button" className="btn-secondary btn-sm justify-center" onClick={() => { void copy(made); }}>{copied === made.token ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied === made.token ? 'Copied' : 'Copy link'}</button>
          </div>
        </div>
      )}
      {data.shares.length > 0 && (
        <div className="divide-y divide-slate-100">
          {data.shares.map(s => (
            <div key={s.token} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="flex-1 min-w-[180px]">
                <div className="text-sm font-semibold text-slate-900">{s.label || 'Records link'}</div>
                <div className="text-xs text-slate-500">
                  {s.active ? `Works till ${dmy(s.expiresAt)}` : s.cancelled ? 'Stopped' : `Ended ${dmy(s.expiresAt)}`}
                  {' · '}{s.views ? `opened ${s.views} time${s.views === 1 ? '' : 's'}${s.lastViewedAt ? `, last ${dmy(s.lastViewedAt)}` : ''}` : 'not opened yet'}
                </div>
              </div>
              {s.active && (
                <div className="flex gap-1.5">
                  <a href={wa(message(s))} target="_blank" rel="noreferrer" className="btn-ghost btn-sm">WhatsApp</a>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => { void copy(s); }}>{copied === s.token ? 'Copied' : 'Copy'}</button>
                  <button type="button" className="btn-ghost btn-sm text-red-600" disabled={!!busy} onClick={() => { void cancel(s); }}>Stop</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
