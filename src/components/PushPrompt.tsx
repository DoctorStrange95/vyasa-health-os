import { useEffect, useState } from 'react';
import { BellRing, Loader2, Share, X } from 'lucide-react';
import { enablePush, pushState, pushStateNow, sendTestPush, type PushState } from '@/lib/push';

type Audience = 'doctor' | 'staff' | 'patient' | 'partner';
const WORDS: Record<Audience, { title: string; sub: string }> = {
  doctor: { title: 'Get booking requests on this device', sub: 'A patient nearby asking for a doctor, a new booking, a payment — even when Vyasa is closed.' },
  staff: { title: 'Get alerts on this device', sub: 'New bookings and updates — even when Vyasa is closed.' },
  patient: { title: 'Get updates on this device', sub: 'When a doctor accepts, your medicines are ready, or a report arrives.' },
  partner: { title: 'Get new orders on this device', sub: 'Prescriptions and test bookings as they arrive — even when Vyasa is closed.' },
};
const SNOOZE_KEY = 'vyasa_push_prompt_snoozed';
const snoozed = () => { try { return Number(localStorage.getItem(SNOOZE_KEY) || 0) > Date.now(); } catch { return false; } };

/** Invites this person to switch on push alerts for this phone / computer. */
export function PushPrompt({ audience, className = '' }: { audience: Audience; className?: string }) {
  const [state, setState] = useState<PushState | null>(pushStateNow);
  const [hidden, setHidden] = useState(snoozed);
  const [busy, setBusy] = useState(false);
  const [justOn, setJustOn] = useState(false);
  const [tested, setTested] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    pushState().then(s => { if (alive) setState(s); }).catch(() => { if (alive) setState('unsupported'); });
    return () => { alive = false; };
  }, []);

  const snooze = () => { try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + 7 * 86_400_000)); } catch { /* ignore */ } setHidden(true); };
  async function turnOn() {
    setBusy(true); setError('');
    try {
      const s = await enablePush();
      setState(s);
      if (s === 'on') setJustOn(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not turn alerts on'); }
    finally { setBusy(false); }
  }

  if (!state || state === 'unsupported') return null;
  if (state === 'on' && !justOn) return null;
  if (hidden && !justOn) return null;
  const w = WORDS[audience];

  return (
    <div className={`rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 to-white px-3 py-2 sm:px-4 sm:py-3 flex flex-wrap items-center gap-2 sm:gap-3 ${className}`} role="region" aria-label="Alerts on this device">
      <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center flex-none"><BellRing className="w-4 h-4" /></span>
      <div className="flex-1 min-w-0">
        {justOn ? (
          <>
            <div className="text-sm font-bold text-slate-900">Alerts are on for this device ✅</div>
            <div className="text-xs text-slate-600">{tested ? 'A test alert is on its way — it may take a few seconds.' : 'Send yourself a test to see how it looks.'}</div>
          </>
        ) : state === 'needs-home-screen' ? (
          <>
            <div className="text-sm font-bold text-slate-900">{w.title}</div>
            <div className="text-xs text-slate-600">On iPhone, first tap <Share className="inline w-3.5 h-3.5 -mt-0.5" /> Share → <b>Add to Home Screen</b>, open Vyasa from there, and turn alerts on.</div>
          </>
        ) : state === 'denied' ? (
          <>
            <div className="text-sm font-bold text-slate-900">Alerts are blocked on this device</div>
            <div className="text-xs text-slate-600 hidden sm:block">Allow notifications for app.vyasaa.com in your browser or phone settings to get them.</div>
          </>
        ) : (
          <>
            <div className="text-sm font-bold text-slate-900">{w.title}</div>
            <div className="text-xs text-slate-600">{w.sub}</div>
          </>
        )}
        {error && <div className="text-xs font-semibold text-red-600 mt-0.5">{error}</div>}
      </div>
      {justOn ? (
        <>
          {!tested && <button type="button" className="btn-secondary btn-sm" onClick={() => { setTested(true); void sendTestPush().catch(() => {}); }}>Send a test</button>}
          <button type="button" className="btn-sm text-slate-500 hover:text-slate-800 font-semibold" onClick={() => setJustOn(false)}>Done</button>
        </>
      ) : (
        <>
          {state === 'off' && (
            <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => { void turnOn(); }}>
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />} Turn on alerts
            </button>
          )}
          <button type="button" onClick={snooze} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white" aria-label="Not now"><X className="w-4 h-4" /></button>
        </>
      )}
    </div>
  );
}
