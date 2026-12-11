import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { opsApi, type OpsSettings } from '@/lib/crm';
import { setAppSettings } from '@/lib/appSettings';

type Key = keyof OpsSettings;
interface Row { key: Key; label: string; help: string; kind: 'date' | 'toggle' | 'rupees' | 'number'; warnOn?: string }
const SECTIONS: { title: string; rows: Row[] }[] = [
  { title: 'Prelaunch & Vyasa Pro', rows: [
    { key: 'freeUntil', label: 'Everything free until', help: 'Shown in the welcome popup and on the Plans page.', kind: 'date' },
    { key: 'proPaymentsEnabled', label: 'Charge for Pro', help: 'Off: the popup is a free-prelaunch announcement. On: it asks doctors to pay (needs Razorpay keys in Render).', kind: 'toggle', warnOn: 'Doctors will be asked to pay. Make sure Razorpay keys are set (see Health).' },
    { key: 'proPrice', label: 'Pro price (₹ a month)', help: 'What is charged when Pro is on.', kind: 'rupees' },
    { key: 'proListPrice', label: 'Usual price shown struck through (₹)', help: '0 to show no offer.', kind: 'rupees' },
  ] },
  { title: 'Messages', rows: [
    { key: 'campaignDailyCap', label: 'Campaign emails a day', help: "Stay within your Brevo plan's daily limit; booking emails need room too.", kind: 'number' },
  ] },
  { title: 'Sign-up rules', rows: [
    { key: 'doctorCertificateRequired', label: 'Doctors must upload their registration certificate', help: 'At sign-up. Doctors invited by a clinic can always upload later.', kind: 'toggle' },
  ] },
];

/** Every platform setting in one place. Keys and passwords stay in Render. */
export default function SettingsView() {
  const [data, setData] = useState<Awaited<ReturnType<typeof opsApi.settings>> | null>(null);
  const [draft, setDraft] = useState<Partial<Record<Key, string>>>({});
  const [busy, setBusy] = useState<Key | null>(null);
  const [saved, setSaved] = useState<Key | null>(null);
  const [error, setError] = useState<{ key?: Key; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    opsApi.settings().then(r => { if (alive) setData(r); }).catch(e => { if (alive) setError({ text: e instanceof Error ? e.message : 'Could not load' }); });
    return () => { alive = false; };
  }, []);

  async function save(key: Key, value: unknown) {
    setBusy(key); setError(null);
    try {
      const r = await opsApi.saveSetting(key, value);
      setData(d => d && { ...d, values: r.values, changed: { ...d.changed, [key]: { at: new Date().toISOString(), by: 'you' } } });
      setDraft(dr => { const n = { ...dr }; delete n[key]; return n; });
      setAppSettings({ freeUntil: r.values.freeUntil, proPaymentsEnabled: r.values.proPaymentsEnabled, doctorCertificateRequired: r.values.doctorCertificateRequired });
      setSaved(key); setTimeout(() => setSaved(s => (s === key ? null : s)), 2000);
    } catch (e) { setError({ key, text: e instanceof Error ? e.message : 'Could not save' }); }
    finally { setBusy(null); }
  }

  if (!data) return error ? <p className="text-sm text-red-600">{error.text}</p> : <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">Changes apply within a minute for everyone. Keys and passwords live in Render — their status is under <Link to="/crm/health" className="font-semibold text-teal-700 hover:underline">Health</Link>.</p>
      </div>
      {SECTIONS.map(sec => (
        <section key={sec.title} className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
          <h2 className="font-bold text-slate-900 px-5 pt-4 pb-2">{sec.title}</h2>
          <div className="divide-y divide-slate-100">
            {sec.rows.map(row => {
              const value = data.values[row.key];
              const changed = data.changed[row.key];
              const isDefault = JSON.stringify(value) === JSON.stringify(data.defaults[row.key]);
              const text = draft[row.key] ?? String(value);
              const dirty = draft[row.key] != null && draft[row.key] !== String(value);
              return (
                <div key={row.key} className="px-5 py-3.5 flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-[220px]">
                    <div className="text-sm font-semibold text-slate-900">{row.label}</div>
                    <div className="text-xs text-slate-500">{row.help}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{changed ? `Changed ${new Date(changed.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${changed.by ? ` by ${changed.by}` : ''}` : isDefault ? 'Default' : ''}</div>
                    {row.warnOn && value === true && <div className="text-[11px] font-semibold text-amber-700 mt-0.5">{row.warnOn}</div>}
                    {error?.key === row.key && <div className="text-xs font-semibold text-red-600 mt-0.5">{error.text}</div>}
                  </div>
                  {row.kind === 'toggle' ? (
                    <button type="button" role="switch" aria-checked={value === true} aria-label={row.label} disabled={busy === row.key}
                      onClick={() => {
                        if (row.key === 'proPaymentsEnabled' && value !== true && !window.confirm('Turn on charging for Pro? Doctors will be asked to pay.')) return;
                        void save(row.key, !(value === true));
                      }}
                      className={cn('relative w-12 h-7 rounded-full transition-colors flex-none', value === true ? 'bg-teal-600' : 'bg-slate-300')}>
                      <span className={cn('absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all', value === true ? 'left-6' : 'left-1')} />
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      {row.kind === 'rupees' && <span className="text-sm text-slate-500">₹</span>}
                      <input type={row.kind === 'date' ? 'date' : 'number'} className="input !w-40" value={text} aria-label={row.label}
                        onChange={e => setDraft(d => ({ ...d, [row.key]: e.target.value }))} />
                      <button type="button" className="btn-primary btn-sm" disabled={!dirty || busy === row.key}
                        onClick={() => { void save(row.key, row.kind === 'date' ? text : Number(text)); }}>
                        {busy === row.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
                      </button>
                    </div>
                  )}
                  {saved === row.key && <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Saved</span>}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
