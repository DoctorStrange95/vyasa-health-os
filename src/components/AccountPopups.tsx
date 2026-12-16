import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuthStore, subscriptionIsActive, mayPay, PAYWALL_DISMISSED_KEY } from '@/store/useAuthStore';
import { useAppSettings } from '@/hooks/useAppSettings';
import { proApi } from '@/lib/pro';
import { PaywallModal } from '@/components/PaywallModal';
import { api, isApiEnabled } from '@/lib/api';

export interface Announcement {
  id: number; title: string; body: string; imageUrl: string; ctaLabel: string; ctaUrl: string;
}

/**
 * The popups shown after sign-in, one at a time:
 *  1. the Vyasa Pro reminder — only for accounts that pay (a doctor, clinic,
 *     pharmacy or lab), never staff or patients, and only while it is switched
 *     on in CRM → Settings;
 *  2. popups the super admin writes in CRM → Popups.
 * Every popup can be closed.
 */
export function AccountPopups() {
  const { user, isDemo, proUntil, setProUntil, proPlan, setProPlan } = useAuthStore();
  const { proPaymentsEnabled, proPopupEnabled } = useAppSettings();

  // Shown once per browsing session once closed (sessionStorage), not on every page.
  const [paywallDismissed, setPaywallDismissed] = useState(
    () => { try { return sessionStorage.getItem(PAYWALL_DISMISSED_KEY) === '1'; } catch { return false; } }
  );
  const dismissPaywall = () => {
    try { sessionStorage.setItem(PAYWALL_DISMISSED_KEY, '1'); } catch { /* private mode */ }
    setPaywallDismissed(true);
  };

  // Ask the server what this account pays for and until when. The reminder waits
  // for the answer, so people who paid (or never pay) never see it flash up.
  const [proChecked, setProChecked] = useState(false);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    proApi.status()
      .then(r => { if (alive) { setProUntil(r.proUntil); if (r.plan !== undefined) setProPlan(r.plan ?? null); } })
      .catch(() => { /* offline or old server: use what we last knew */ })
      .finally(() => { if (alive) setProChecked(true); });
    return () => { alive = false; };
  }, [user?.id, isDemo, setProUntil, setProPlan, proPaymentsEnabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const needsPaywall = !!user && user.role !== 'superadmin' && proPopupEnabled !== false && (isDemo || proChecked)
    && mayPay(user.role, proPlan) && !subscriptionIsActive(proUntil) && !paywallDismissed;

  // Popups from Vyasa: fetched once per sign-in.
  const [news, setNews] = useState<Announcement[]>([]);
  useEffect(() => {
    if (!user || isDemo || user.role === 'superadmin' || !isApiEnabled()) return;
    let alive = true;
    api.get<Announcement[]>('/announcements').then(r => { if (alive && Array.isArray(r)) setNews(r); }).catch(() => {});
    return () => { alive = false; };
  }, [user?.id, isDemo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return null;
  if (needsPaywall) return <PaywallModal onClose={dismissPaywall} autoCloseMs={4000} />;
  const current = news[0];
  if (!current) return null;
  return <AnnouncementModal key={current.id} a={current} onDone={() => setNews(n => n.slice(1))} />;
}

const mark = (id: number, what: 'seen' | 'close' | 'click') => { api.post(`/announcements/${id}/${what}`, {}).catch(() => {}); };

export function AnnouncementModal({ a, onDone, preview }: { a: Pick<Announcement, 'id' | 'title' | 'body' | 'imageUrl' | 'ctaLabel' | 'ctaUrl'>; onDone: () => void; preview?: boolean }) {
  const navigate = useNavigate();
  useEffect(() => { if (!preview) mark(a.id, 'seen'); }, [a.id, preview]);
  const close = () => { if (!preview) mark(a.id, 'close'); onDone(); };
  const go = () => {
    if (!preview) mark(a.id, 'click');
    onDone();
    if (!a.ctaUrl) return;
    if (a.ctaUrl.startsWith('/')) navigate(a.ctaUrl);
    else window.open(a.ctaUrl, '_blank', 'noopener,noreferrer');
  };
  return createPortal(
    <div className="fixed inset-0 z-[99998] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm" onClick={close}>
      <div className="relative bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={a.title}>
        <button type="button" onClick={close} aria-label="Close"
          className="absolute top-3 right-3 z-10 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">
          <X className="w-4 h-4" /> Close
        </button>
        {a.imageUrl && <img src={a.imageUrl} alt="" className="w-full max-h-56 object-cover" />}
        <div className="px-5 pt-5 pb-5 overflow-y-auto space-y-3">
          <div className="flex items-center gap-2 pr-20">
            <img src="/logos/vyasa-logo.svg" alt="" className="w-6 h-6" />
            <h2 className="font-extrabold text-slate-900 text-lg leading-tight">{a.title}</h2>
          </div>
          <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">{a.body}</p>
          <div className="flex gap-2 pt-1">
            {a.ctaLabel && <button type="button" className="btn-primary flex-1" onClick={go}>{a.ctaLabel}</button>}
            <button type="button" className={a.ctaLabel ? 'btn-secondary' : 'btn-primary flex-1'} onClick={close}>{a.ctaLabel ? 'Not now' : 'Got it'}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
