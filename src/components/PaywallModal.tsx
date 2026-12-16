import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  X, CheckCircle2, Zap, Shield, Smartphone, Users, FileText,
  Activity, FlaskConical, MessageCircle, Lock, Star,
} from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { proApi, type RazorpayResult } from '@/lib/pro';
import { useAppSettings } from '@/hooks/useAppSettings';
import { freeUntilLabel, freeUntilShort } from '@/lib/appSettings';

// ─── Razorpay types ───────────────────────────────────────────────────────────
declare global {
  interface Window {
    Razorpay: new (options: RazorpayOptions) => RazorpayInstance;
  }
}
interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color?: string };
  handler: (response: RazorpayResult) => void;
  modal?: { ondismiss?: () => void };
}
interface RazorpayInstance { open(): void; on?(event: string, cb: (r: { error?: { description?: string } }) => void): void }

const FEATURES = [
  { icon: FileText,      label: 'Smart prescription builder',   sub: 'Drug autocomplete, favourites, ready-mix' },
  { icon: Users,         label: 'Unlimited patients & staff',   sub: 'OPD, IPD, nurses, receptionists — all roles' },
  { icon: Activity,      label: 'Live vitals & IPD rounds',     sub: 'Nurse-recorded vitals sync in real time' },
  { icon: Smartphone,    label: 'Works on any device',          sub: 'Phone, tablet, desktop — fully synced' },
  { icon: FlaskConical,  label: 'Lab orders & results',         sub: 'Order tests, track results, flag criticals' },
  { icon: MessageCircle, label: 'WhatsApp PDF sharing',         sub: 'Send prescriptions directly to patients' },
  { icon: Shield,        label: 'HIPAA-style security',         sub: 'End-to-end encrypted, enterprise cloud' },
  { icon: Zap,           label: 'OPD queue & appointments',     sub: 'Token mgmt, online bookings, scheduling' },
];

interface Props {
  onClose?: () => void;
  /** Close by itself after this long, unless they start using it (the after-sign-in reminder). */
  autoCloseMs?: number;
}

export function PaywallModal({ onClose, autoCloseMs }: Props) {
  // Prelaunch: an announcement that everything is free for now — no payment.
  const { proPaymentsEnabled, freeUntil } = useAppSettings();
  const prelaunch = !proPaymentsEnabled;
  const FREE_UNTIL_LABEL = freeUntilLabel(freeUntil);
  const navigate = useNavigate();
  const { isDemo, setProUntil } = useAuthStore();
  const [paidUntil, setPaidUntil] = useState<string | null>(null);
  // The price comes from the server (it also makes the order), so the two never disagree.
  const [price, setPrice] = useState(499);
  const [listPrice, setListPrice] = useState<number | null>(999); // the usual price, struck through during the launch offer
  const [days, setDays] = useState(30);
  const [planLabel, setPlanLabel] = useState<string | null>(null);
  useEffect(() => {
    if (isDemo || prelaunch) return;
    let alive = true;
    proApi.status().then(r => { if (alive && r.price) { setPrice(r.price); setListPrice(r.listPrice ?? null); setDays(r.days || 30); setPlanLabel(r.planLabel ?? null); } }).catch(() => {});
    return () => { alive = false; };
  }, [isDemo, prelaunch]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const scriptLoaded = useRef(false);
  // Counting down to closing by itself; any tap or hover inside keeps it open.
  const [counting, setCounting] = useState(!!autoCloseMs && !!onClose);
  const stay = () => setCounting(false);
  // After paying, the account becomes Pro as the popup closes (doing it earlier would close it before the thank-you).
  const close = () => { if (paidUntil) setProUntil(paidUntil); onClose?.(); };
  const [left, setLeft] = useState(Math.round((autoCloseMs ?? 0) / 1000));
  useEffect(() => {
    if (!counting || !autoCloseMs || !onClose) return;
    const t = setTimeout(onClose, autoCloseMs);
    const tick = setInterval(() => setLeft(n => Math.max(0, n - 1)), 1000);
    return () => { clearTimeout(t); clearInterval(tick); };
  }, [counting, autoCloseMs, onClose]);

  useEffect(() => {
    if (prelaunch || scriptLoaded.current || document.getElementById('razorpay-sdk')) return;
    scriptLoaded.current = true;
    const s = document.createElement('script');
    s.id = 'razorpay-sdk';
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    document.head.appendChild(s);
  }, [prelaunch]);

  /** The server makes the order (fixed price), Razorpay takes the money, the server checks it and adds 30 days. */
  async function openRazorpay() {
    if (isDemo) { setError('This is the demo — create your free account to get Pro.'); return; }
    if (!window.Razorpay) { setError('Payment is loading — please try again in a moment.'); return; }
    setLoading(true);
    setError('');
    try {
      const o = await proApi.order();
      const rzp = new window.Razorpay({
        key: o.keyId,
        order_id: o.orderId,
        amount: o.amount,
        currency: o.currency,
        name: 'Vyasa Health OS',
        description: `Vyasa Pro — ${o.days} days`,
        image: `${window.location.origin}/logos/vyasa-logo.svg`,
        prefill: o.prefill,
        theme: { color: '#0d9488' },
        handler: (r) => {
          proApi.verify(r)
            .then(v => setPaidUntil(v.proUntil ?? new Date(Date.now() + o.days * 86_400_000).toISOString()))
            .catch(e => setError(e instanceof Error ? e.message : 'We could not confirm the payment yet. If money was taken, Pro will be added automatically.'))
            .finally(() => setLoading(false));
        },
        modal: { ondismiss: () => setLoading(false) },
      });
      rzp.on?.('payment.failed', r => setError(r.error?.description || 'The payment did not go through. No money was taken — please try again.'));
      rzp.open();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the payment — please try again.');
      setLoading(false);
    }
  }

  // Portalled to <body>: the modal is opened from places that sit inside a
  // transformed ancestor (the sidebar slides in with translate), and any
  // transform makes that ancestor the containing block for position:fixed —
  // which squeezed the full-screen paywall into the 288px sidebar.
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm" onClick={close}>
      <div
        className="relative bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
        onPointerDown={stay}
        onMouseEnter={stay}
        role="dialog" aria-modal="true" aria-label="Vyasa Pro"
      >
        {/* Closing by itself: a bar that runs down */}
        {counting && autoCloseMs && (
          <div className="absolute top-0 inset-x-0 h-1 bg-teal-100" aria-hidden>
            <div className="h-full bg-teal-500 origin-left" style={{ animation: `paywall-countdown ${autoCloseMs}ms linear forwards` }} />
            <style>{'@keyframes paywall-countdown { from { transform: scaleX(1) } to { transform: scaleX(0) } }'}</style>
          </div>
        )}

        {/* ── Header ── */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-slate-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-50 flex items-center justify-center flex-shrink-0">
              <img src="/logos/vyasa-logo.svg" alt="Vyasa" className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900 text-base leading-tight">{prelaunch ? 'Prelaunch offer' : `Vyasa Pro${planLabel ? ` · ${planLabel}` : ''}`}</div>
              <div className="text-xs text-slate-400">{prelaunch ? `Every feature, free until ${FREE_UNTIL_LABEL}` : 'Full access to all features'}</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {prelaunch ? (
              <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">Free till {freeUntilShort(freeUntil)}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                <span className="text-xs font-bold text-amber-700">
                  {listPrice && <s className="font-medium text-amber-500/80 mr-1">₹{listPrice}</s>}
                  ₹{price}<span className="font-medium text-amber-600"> / month</span>
                </span>
              </div>
            )}
            {onClose && (
              <button type="button" onClick={close} aria-label="Close"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors">
                <X className="w-4 h-4" /> Close
              </button>
            )}
          </div>
        </div>

        {paidUntil ? (
          <div className="px-6 py-10 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h2 className="text-lg font-extrabold text-slate-900">You're on Vyasa Pro</h2>
            <p className="text-sm text-slate-600">Paid until <b>{new Date(paidUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</b>. Razorpay emails you the receipt.</p>
            <button type="button" className="btn-primary mx-auto" onClick={close}>Continue</button>
          </div>
        ) : (<>
        {/* ── Body (scrollable) ── */}
        <div className="overflow-y-auto flex-1 px-5 py-4 space-y-4">

          {/* What's included label */}
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{prelaunch ? `Yours free until ${FREE_UNTIL_LABEL}` : "What's included"}</p>

          {/* Feature grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FEATURES.map(({ icon: Icon, label, sub }) => (
              <div key={label} className="flex items-start gap-3 bg-slate-50 rounded-xl px-3 py-2.5 border border-slate-100">
                <div className="w-7 h-7 rounded-lg bg-teal-50 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Icon className="w-3.5 h-3.5 text-teal-600" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800 leading-tight">{label}</div>
                  <div className="text-xs text-slate-500 mt-0.5 leading-snug">{sub}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Trust badges */}
          <div className="flex flex-wrap gap-2 pt-1">
            {(prelaunch ? ['No payment needed', 'No card required', 'Every feature unlocked'] : ['No auto-debit', 'Instant activation', 'UPI, cards & netbanking', 'Secure payment']).map(b => (
              <div key={b} className="flex items-center gap-1.5 text-xs font-medium text-teal-700 bg-teal-50 rounded-full px-3 py-1 border border-teal-100">
                <CheckCircle2 className="w-3 h-3 text-teal-500" />
                {b}
              </div>
            ))}
          </div>
        </div>

        {/* ── Footer CTA ── */}
        <div className="px-5 pb-6 pt-3 border-t border-slate-100 flex-shrink-0 space-y-2">
          {prelaunch ? (<>
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-900 text-center leading-relaxed">
              <Star className="inline w-3.5 h-3.5 fill-amber-400 text-amber-400 -mt-0.5 mr-1" />
              <b>Prelaunch offer:</b> everything is free until {FREE_UNTIL_LABEL}.<br />
              Vyasa Pro is coming soon — we'll tell you before anything changes.
            </div>
            <button type="button" onClick={close} className="btn-primary w-full py-3 text-sm font-bold flex items-center justify-center gap-2">
              Got it — start using Vyasa{counting && left > 0 ? ` · ${left}s` : ''}
            </button>
            <p className="text-center text-xs text-slate-400">
              Nothing is charged automatically — you choose if and when to take Pro. ·{' '}
              <button type="button" onClick={() => { close(); navigate('/app/plans'); }} className="font-semibold text-teal-700 hover:underline">See plans</button>
            </p>
          </>) : (<>
          {listPrice && listPrice > price && (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              Launch offer · {Math.round((1 - price / listPrice) * 100)}% off — <s className="text-amber-600/80">₹{listPrice}</s> ₹{price} a month, for a limited time
            </div>
          )}
          {error && (
            <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-2.5 text-xs text-red-600 font-medium">
              {error}
            </div>
          )}
          <button
            onClick={openRazorpay}
            disabled={loading}
            className="btn-primary w-full py-3 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <Lock className="w-4 h-4" />
            {loading ? 'Opening payment…' : `Get Pro — ₹${price} / month`}
          </button>
          {onClose && (
            <button type="button" onClick={close} className="w-full py-2 text-sm font-semibold text-slate-500 hover:text-slate-800">
              Maybe later{counting && left > 0 ? ` · closes in ${left}s` : ''}
            </button>
          )}
          <p className="text-center text-xs text-slate-400">
            Paid securely through <strong className="text-slate-500">Razorpay</strong> · one payment for {days} days · renew whenever you like
          </p>
          </>)}
        </div>

        </>)}
      </div>
    </div>
  , document.body);
}
