import { api } from './api';

// ─── Push alerts on this device ──────────────────────────────────────────────
export type PushState = 'unsupported' | 'needs-home-screen' | 'denied' | 'off' | 'on';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyBytes(base64url: string): Uint8Array {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  // The app's service worker is registered on load; wait for it, briefly.
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>(r => setTimeout(() => r(null), 4000))]);
}

/**
 * The answer when it can be told at once — no alerts here, blocked, or not
 * allowed yet — so the prompt is on screen from the first paint instead of
 * pushing the page down a moment later. null: only pushState() can tell
 * (alerts allowed: are they on?).
 */
export function pushStateNow(): PushState | null {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) return isIos() && !isInstalled() ? 'needs-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'default') return 'off';
  return null;
}

/** Can this device get alerts, and are they on? */
export async function pushState(): Promise<PushState> {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported) return isIos() && !isInstalled() ? 'needs-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') return 'on';
  // Allowed before, but this device lost its alert link (browser update, cleared data): link it
  // again quietly — the person already said yes, so don't ask on every visit.
  if (Notification.permission === 'granted') {
    try {
      const { publicKey } = await api.get<{ publicKey: string }>('/push/key');
      const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource });
      await api.post('/push/subscribe', { subscription: fresh.toJSON() });
      return 'on';
    } catch { /* fall through: ask with the button */ }
  }
  return 'off';
}

/** Ask permission and switch alerts on for this device (call from a tap). */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  if (!reg) throw new Error('Alerts need the app to finish loading — please try again in a moment');
  const { publicKey } = await api.get<{ publicKey: string }>('/push/key');
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource });
  await api.post('/push/subscribe', { subscription: sub.toJSON() });
  return 'on';
}

export async function disablePush(): Promise<void> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

export const sendTestPush = () => api.post<{ ok: true }>('/push/test', {});
