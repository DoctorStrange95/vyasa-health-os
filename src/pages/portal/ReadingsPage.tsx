import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, ArrowLeft, Droplet, HeartPulse, Loader2, MessageCircle, Scale, Share2, X } from 'lucide-react';
import { portalApi, type PatientProfile } from '@/lib/portal';
import { pickActiveProfile, setActiveProfileId } from '@/lib/activeProfile';
import { readingsApi, SUGAR_LABEL, type Reading, type SharingClinic, type SugarWhen } from '@/lib/readings';
import { cn } from '@/lib/utils';
import { PortalHeader } from './PortalParts';
import { ReadingsBoard } from '@/components/readings/ReadingsBoard';

type Kind = Reading['kind'];
const ADD: { kind: Kind; title: string; Icon: typeof HeartPulse }[] = [
  { kind: 'bp', title: 'BP', Icon: HeartPulse },
  { kind: 'sugar', title: 'Sugar', Icon: Droplet },
  { kind: 'weight', title: 'Weight', Icon: Scale },
  { kind: 'spo2', title: 'SpO₂', Icon: Activity },
];
const localNow = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const first = (n: string) => n.split(' ')[0];

/** Home readings for each family member: record, see over time, share with the doctor. */
export default function ReadingsPage() {
  const [params, setParams] = useSearchParams();
  const [profiles, setProfiles] = useState<PatientProfile[] | null>(null);
  const [activeId, setActiveId] = useState('');
  const [readings, setReadings] = useState<Reading[] | null>(null);
  const [sharing, setSharing] = useState<SharingClinic[]>([]);
  const [days, setDays] = useState(30);
  const [adding, setAdding] = useState<Kind | null>(null);
  const [err, setErr] = useState('');
  const [shareMsg, setShareMsg] = useState('');

  useEffect(() => {
    portalApi.me().then(m => {
      const ps = m.profiles ?? [];
      setProfiles(ps);
      const asked = params.get('member');
      setActiveId(ps.find(p => p.id === asked)?.id ?? pickActiveProfile(ps)?.id ?? '');
    }).catch(e => setErr(e instanceof Error ? e.message : 'Could not load your account'));
  }, [params]);

  const load = useCallback(() => {
    if (!activeId) return;
    readingsApi.list(activeId, 90).then(r => { setReadings(r.readings); setSharing(r.sharing); }).catch(e => setErr(e instanceof Error ? e.message : 'Could not load readings'));
  }, [activeId]);
  useEffect(() => { load(); }, [load]);

  const active = profiles?.find(p => p.id === activeId) ?? null;
  function choose(p: PatientProfile) { if (p.id !== activeId) setReadings(null); setActiveId(p.id); setActiveProfileId(p.id); setParams({ member: p.id }, { replace: true }); }

  async function toggleShare(c: SharingClinic) {
    try { await readingsApi.share(activeId, c.patientId, !c.live); setSharing(xs => xs.map(x => (x.patientId === c.patientId ? { ...x, live: !c.live } : x))); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not change sharing'); }
  }
  async function sendSummary() {
    const w = window.open('', '_blank'); // open now so phones don't block it
    try {
      const r = await readingsApi.summary(activeId, days);
      const text = `${active ? `${active.name}'s` : 'My'} home readings (last ${r.days} days) — BP, sugar and more:\n${r.url}`;
      const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
      if (w) w.location.href = url; else window.open(url, '_blank');
      setShareMsg('Summary link made — choose the doctor in WhatsApp. It works for 30 days.');
    } catch (e) { w?.close(); setErr(e instanceof Error ? e.message : 'Could not make the summary'); }
  }
  async function remove(r: Reading) {
    if (!window.confirm('Delete this reading?')) return;
    try { await readingsApi.remove(r.id); setReadings(xs => (xs ?? []).filter(x => x.id !== r.id)); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not delete'); }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader subtitle="Patient account" />
      <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        <Link to="/patient" className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700"><ArrowLeft className="w-4 h-4" /> Home</Link>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Health readings</h1>
          <p className="text-sm text-slate-600">BP, sugar, weight and oxygen over time for {active ? first(active.name) : 'you'} — from home and from your clinic visits.</p>
        </div>

        {(profiles?.length ?? 0) > 1 && (
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Family member">
            {profiles!.map(p => (
              <button key={p.id} type="button" role="tab" aria-selected={p.id === activeId} onClick={() => choose(p)}
                className={cn('rounded-full border px-4 py-2 text-sm font-semibold', p.id === activeId ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-300 bg-white text-slate-700')}>
                {first(p.name)}{p.relation === 'self' ? ' (me)' : ''}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-4 gap-2">
          {ADD.map(a => (
            <button key={a.kind} type="button" onClick={() => setAdding(a.kind)} disabled={!activeId}
              className="rounded-2xl border border-slate-200 bg-white py-3 flex flex-col items-center gap-1 text-sm font-bold text-slate-800 hover:border-teal-400 disabled:opacity-50">
              <a.Icon className="w-6 h-6 text-teal-600" /> + {a.title}
            </button>
          ))}
        </div>

        {err && <p className="text-sm font-semibold text-red-600">{err}</p>}

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-sm font-semibold" role="tablist" aria-label="Period">
            {[7, 30, 90].map(d => (
              <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => setDays(d)}
                className={cn('px-3 py-1.5 rounded-md', days === d ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600')}>{d} days</button>
            ))}
          </div>
        </div>

        {readings == null ? <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>
          : <ReadingsBoard readings={readings} days={days} onDelete={remove} />}

        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2"><Share2 className="w-4 h-4 text-teal-600" /> Share with your doctor</h2>
          {sharing.length > 0 ? (
            <ul className="space-y-2">
              {sharing.map(c => (
                <li key={c.patientId} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-slate-800"><b>{c.name}</b><span className="block text-xs text-slate-500">{c.live ? 'Their doctors see these readings as you add them' : 'Not shared'}</span></span>
                  <button type="button" role="switch" aria-checked={c.live} aria-label={`Share live with ${c.name}`} onClick={() => { void toggleShare(c); }}
                    className={cn('relative w-12 h-7 rounded-full transition-colors flex-none', c.live ? 'bg-teal-600' : 'bg-slate-300')}>
                    <span className={cn('absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all', c.live ? 'left-6' : 'left-1')} />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">When a hospital or clinic record is in your account, you can share readings with it live here.</p>}
          <button type="button" onClick={() => { void sendSummary(); }} disabled={!readings?.length}
            className="btn-secondary w-full justify-center text-emerald-700 border-emerald-300 disabled:opacity-50">
            <MessageCircle className="w-4 h-4" /> Send a summary ({days} days) on WhatsApp
          </button>
          {shareMsg && <p className="text-xs text-slate-600">{shareMsg}</p>}
        </section>
      </main>

      {adding && activeId && <AddReading kind={adding} profileId={activeId} who={active ? first(active.name) : ''} onClose={() => setAdding(null)} onSaved={() => { setAdding(null); load(); }} />}
    </div>
  );
}

function AddReading({ kind, profileId, who, onClose, onSaved }: { kind: Kind; profileId: string; who: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ systolic: '', diastolic: '', pulse: '', value: '', sugarWhen: 'fasting' as SugarWhen, at: localNow(), note: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const title = { bp: 'Blood pressure', sugar: 'Blood sugar', weight: 'Weight', spo2: 'Oxygen (SpO₂)' }[kind];
  async function save() {
    setBusy(true); setErr('');
    try {
      await readingsApi.add({
        profileId, kind, takenAt: new Date(f.at).toISOString(), note: f.note,
        ...(kind === 'bp' ? { systolic: f.systolic, diastolic: f.diastolic, pulse: f.pulse } : { value: f.value }),
        ...(kind === 'sugar' ? { sugarWhen: f.sugarWhen } : {}),
      });
      onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save'); setBusy(false); }
  }
  const num = 'input !py-3 text-2xl font-bold text-center';
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">{title}{who ? ` — ${who}` : ''}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        {kind === 'bp' ? (
          <div className="grid grid-cols-3 gap-2 items-end">
            <label className="block"><span className="text-xs font-semibold text-slate-600">Top (systolic)</span><input className={num} inputMode="numeric" placeholder="120" value={f.systolic} onChange={set('systolic')} autoFocus /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Bottom (diastolic)</span><input className={num} inputMode="numeric" placeholder="80" value={f.diastolic} onChange={set('diastolic')} /></label>
            <label className="block"><span className="text-xs font-semibold text-slate-600">Pulse (optional)</span><input className={num} inputMode="numeric" placeholder="72" value={f.pulse} onChange={set('pulse')} /></label>
          </div>
        ) : (
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">{kind === 'sugar' ? 'Sugar (mg/dL)' : kind === 'weight' ? 'Weight (kg)' : 'SpO₂ (%)'}</span>
            <input className={num} inputMode="decimal" placeholder={kind === 'sugar' ? '110' : kind === 'weight' ? '65' : '97'} value={f.value} onChange={set('value')} autoFocus />
          </label>
        )}
        {kind === 'sugar' && (
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="When">
            {(Object.keys(SUGAR_LABEL) as SugarWhen[]).map(w => (
              <button key={w} type="button" role="radio" aria-checked={f.sugarWhen === w} onClick={() => setF(x => ({ ...x, sugarWhen: w }))}
                className={cn('rounded-xl border-2 px-2 py-2 text-sm font-semibold', f.sugarWhen === w ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600')}>{SUGAR_LABEL[w]}</button>
            ))}
          </div>
        )}
        <label className="block"><span className="text-xs font-semibold text-slate-600">When</span><input type="datetime-local" className="input" value={f.at} max={localNow()} onChange={set('at')} /></label>
        <label className="block"><span className="text-xs font-semibold text-slate-600">Note (optional)</span><input className="input" placeholder="e.g. after walk, missed medicine" value={f.note} onChange={set('note')} /></label>
        {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
        <button type="button" className="btn-primary w-full justify-center !py-3 text-base" disabled={busy} onClick={() => { void save(); }}>
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : null} Save
        </button>
      </div>
    </div>
  );
}
