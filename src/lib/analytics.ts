// ─── Product analytics ── fire-and-forget, never blocks or breaks the app ────
//
// Captures HOW the product is used so the super-admin can understand usage,
// engagement, feature adoption, and user issues. NEVER logs patient PHI
// (no patient names / MRN / diagnosis) — only feature-usage metadata.

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';

// Stable per-tab session id — groups a user's events into one visit.
function sessionId(): string {
  try {
    let sid = sessionStorage.getItem('vyasa_sid');
    if (!sid) {
      sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('vyasa_sid', sid);
    }
    return sid;
  } catch { return 's_anon'; }
}

// Current logged-in user, read from the persisted auth store (no import cycle).
function currentUser(): { user_id?: number; user_name?: string; role?: string } {
  try {
    const raw = localStorage.getItem('vyasa-auth');
    if (!raw) return {};
    const u = JSON.parse(raw)?.state?.user;
    if (!u) return {};
    return { user_id: u.id, user_name: u.name, role: u.role };
  } catch { return {}; }
}

// ─── Where visitors come from (CRM → Visitors) ───────────────────────────────
// One anonymous visitor id, shared with the website (vyasaa.com) through a cookie on
// .vyasaa.com, so a visit to the website and a sign-up in the app are one person.
// The source ("Instagram", "Google ads", "Direct"…) is worked out when a visit starts
// and kept for 30 minutes of activity — the same rules as the website's /v.js.

const ON_VYASA = typeof location !== 'undefined' && /(^|\.)vyasaa\.com$/.test(location.hostname);

function readCookie(name: string): string {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : '';
  } catch { return ''; }
}
function writeCookie(name: string, value: string, maxAgeSec: number) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSec}; samesite=lax`
      + (ON_VYASA ? '; domain=.vyasaa.com' : '') + (location.protocol === 'https:' ? '; secure' : '');
  } catch { /* cookies off — the visit just isn't linked */ }
}

let vid = '';
function visitorId(): string {
  if (vid) return vid;
  vid = readCookie('vy_vid');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(vid)) {
    try { vid = localStorage.getItem('vy_vid') ?? ''; } catch { vid = ''; }
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(vid)) vid = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
  writeCookie('vy_vid', vid, 395 * 86400);
  try { localStorage.setItem('vy_vid', vid); } catch { /* ignore */ }
  return vid;
}

function sourceName(raw: string): string {
  const s = raw.toLowerCase().trim();
  if (!s) return '';
  if (/^(fb|facebook)/.test(s)) return 'Facebook';
  if (/^(ig|insta)/.test(s)) return 'Instagram';
  if (/^(wa|whatsapp)/.test(s)) return 'WhatsApp';
  if (/google/.test(s)) return 'Google';
  if (/youtube|^yt$/.test(s)) return 'YouTube';
  if (/linkedin|^lnkd/.test(s)) return 'LinkedIn';
  if (/^(x|twitter|t\.co)$/.test(s)) return 'X (Twitter)';
  if (/bing/.test(s)) return 'Bing';
  if (/^(email|e-mail|mail|newsletter|brevo|gmail)/.test(s)) return 'Email';
  if (s === 'sms') return 'SMS';
  if (/^(doctor|dr)$/.test(s)) return "Doctor's link";
  return s.slice(0, 40);
}

/** Where this visit came from, from the address and the page before — or '' if it says nothing. */
function sourceFromHere(): { source: string; campaign: string } {
  const q = new URLSearchParams(location.search);
  const campaign = (q.get('utm_campaign') ?? '').slice(0, 80);
  const utm = q.get('utm_source');
  if (utm) {
    const paid = /cpc|ppc|paid|^ads?$/i.test(q.get('utm_medium') ?? '');
    return { source: sourceName(utm) + (paid ? ' ads' : ''), campaign };
  }
  const ua = navigator.userAgent;
  if (q.get('gclid')) return { source: 'Google ads', campaign };
  let host = '';
  try { host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch { host = ''; }
  if (q.get('fbclid')) return { source: /instagram/.test(host) || /Instagram/.test(ua) ? 'Instagram' : 'Facebook', campaign };
  if (host && !/(^|\.)vyasaa\.com$|\.pages\.dev$|^localhost$|^127\.0\.0\.1$/.test(host)) {
    if (/(^|\.)google\./.test(host) || host === 'com.google.android.googlequicksearchbox') return { source: 'Google', campaign };
    if (/(^|\.)(facebook|fb)\.com$/.test(host)) return { source: 'Facebook', campaign };
    if (/instagram\.com$/.test(host)) return { source: 'Instagram', campaign };
    if (/whatsapp\.com$|^wa\.me$/.test(host)) return { source: 'WhatsApp', campaign };
    if (/youtube\.com$|^youtu\.be$/.test(host)) return { source: 'YouTube', campaign };
    if (/linkedin\.com$|^lnkd\.in$/.test(host)) return { source: 'LinkedIn', campaign };
    if (/^(t\.co|twitter\.com|x\.com)$/.test(host)) return { source: 'X (Twitter)', campaign };
    if (/bing\.com$/.test(host)) return { source: 'Bing', campaign };
    if (host === 'com.google.android.gm' || /mail\./.test(host)) return { source: 'Email', campaign };
    return { source: host.slice(0, 60), campaign };
  }
  if (!host && /Instagram/.test(ua)) return { source: 'Instagram', campaign };
  if (!host && /FBAN|FBAV|FB_IAB/.test(ua)) return { source: 'Facebook', campaign };
  return { source: '', campaign };
}

let visitSrc: { source: string; campaign: string } | null = null;
function visitSource(): { source: string; campaign: string } {
  if (!visitSrc) {
    const here = sourceFromHere();
    const kept = readCookie('vy_ss');
    const [ks, kc] = kept.split('|');
    // A new source starts a new visit; otherwise carry on the visit (e.g. website → app).
    visitSrc = here.source ? here : kept ? { source: ks || 'Direct', campaign: kc || '' } : { source: 'Direct', campaign: '' };
  }
  writeCookie('vy_ss', `${visitSrc.source}|${visitSrc.campaign}`, 1800);
  return visitSrc;
}

// On app.vyasaa.com events go through the app's own edge helper (/e), and on doctor pages
// served by the website through the website's (/api/v): both add the visitor's city.
function eventsUrl(): string {
  const h = typeof location !== 'undefined' ? location.hostname : '';
  if (h === 'app.vyasaa.com') return '/e';
  if (h === 'www.vyasaa.com' || h === 'vyasaa.com') return '/api/v';
  return `${BASE}/api/events/batch`;
}

interface QueuedEvent {
  event_type: string;
  metadata: Record<string, string>;
  user_id?: number; user_name?: string; role?: string;
  path?: string; session_id?: string;
  visitor_id?: string; source?: string; campaign?: string; site?: 'app';
}

let queue: QueuedEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (queue.length === 0) return;
  const batch = queue;
  queue = [];
  const body = JSON.stringify({ events: batch });
  const url = eventsUrl();
  // The edge helpers are on this site, so plain text is enough (and never needs a CORS check).
  const type = url.startsWith('/') ? 'text/plain' : 'application/json';
  // Prefer sendBeacon so events survive tab close / navigation.
  try {
    if (navigator.sendBeacon && batch.length > 0 && navigator.sendBeacon(url, new Blob([body], { type }))) return;
  } catch { /* fall through to fetch */ }
  fetch(url, {
    method: 'POST', headers: { 'Content-Type': type }, body, keepalive: true,
  }).catch(() => {});
}

function scheduleFlush() {
  if (queue.length >= 10) { flush(); return; }
  if (!flushTimer) flushTimer = setTimeout(flush, 4000);
}

function where(): Pick<QueuedEvent, 'visitor_id' | 'source' | 'campaign' | 'site'> {
  try {
    if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return {}; // the browser asks not to be tracked
    const src = visitSource();
    return { visitor_id: visitorId(), source: src.source, campaign: src.campaign || undefined, site: 'app' };
  } catch { return {}; }
}

/** Track any product event. Safe to call anywhere — never throws. */
export function trackEvent(event_type: string, metadata: Record<string, string | number | boolean> = {}) {
  try {
    const meta: Record<string, string> = {};
    for (const [k, v] of Object.entries(metadata)) meta[k] = String(v);
    queue.push({
      event_type,
      metadata: meta,
      ...currentUser(),
      path: (typeof location !== 'undefined' ? location.pathname : '') || undefined,
      session_id: sessionId(),
      ...where(),
    });
    scheduleFlush();
  } catch { /* analytics must never break the app */ }
}

/** Record a page/route view. */
export function trackPageView(path: string) {
  trackEvent('page_view', { path });
}

/** Capture an error/user-issue so it shows up in the admin "Issues" feed. */
export function trackError(message: string, extra: Record<string, string | number | boolean> = {}) {
  trackEvent('error', { message: message.slice(0, 300), ...extra });
}

// Global error + rejection capture, and flush on tab hide. Call once at startup.
let installed = false;
export function installAnalytics() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (e) => {
    trackError(e.message || 'window.error', {
      src: e.filename ? `${e.filename}:${e.lineno ?? ''}` : '',
    });
  });
  window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    const r: any = e.reason;
    trackError(typeof r === 'string' ? r : (r?.message || 'unhandledrejection'));
  });
  // Flush whatever's queued before the tab is hidden/closed.
  window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
}

// Read where this visit came from as soon as the app loads — before any redirect
// (e.g. /patient/ask → /login) drops the link's ?utm_… tags.
if (typeof window !== 'undefined') where();
