import { lazy, type ComponentType } from 'react';

// After a deploy, a tab still running the previous version asks for page files
// that no longer exist (the server answers with the app's HTML instead). Rather
// than showing "App crashed", fetch the new version and reload — once a minute
// at most, so a real outage can't cause a reload loop.

const KEY = 'vyasa-stale-recover';
const MAX_TRIES = 4;
const WINDOW_MS = 3 * 60_000;

/** Errors that mean "this tab's files were replaced by a newer version". */
export function isStaleBuildError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Expected a JavaScript-or-Wasm module script|MIME type|ChunkLoadError|Loading chunk \S+ failed/i.test(msg);
}

/** The app files named in the error (e.g. https://app.vyasaa.com/assets/PatientDetailPage-xyz.js). */
function filesIn(err: unknown): string[] {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return [...new Set((msg.match(/https?:\/\/[^\s'"]+?\.(?:js|css)/g) ?? []).filter(u => u.startsWith(window.location.origin)))];
}

/**
 * Put the real files back in place of a wrong copy. Right after a deploy,
 * Cloudflare can briefly answer a new file's address with the app's page, and
 * the phone may have kept that answer (files are cached for a year) — a plain
 * reload would hit the same copy. So: drop the file from the offline copy, and
 * fetch it fresh from the network, which also replaces the phone's saved copy.
 */
export async function repairFiles(err: unknown): Promise<void> {
  const urls = filesIn(err);
  try {
    if ('caches' in window) {
      for (const name of await caches.keys()) {
        const c = await caches.open(name);
        for (const u of urls) await c.delete(u, { ignoreSearch: true });
      }
    }
  } catch { /* no access to the offline copy: the network fetch below still helps */ }
  await Promise.all(urls.map(u => fetch(u, { cache: 'reload' }).catch(() => undefined)));
  // Make the offline copy (service worker) pick up the new version too.
  try { await Promise.race([navigator.serviceWorker?.getRegistration?.().then(r => r?.update()), new Promise(r => setTimeout(r, 2500))]); }
  catch { /* ignore */ }
}

/**
 * Repair and reload. Tries up to four times within three minutes, waiting a
 * little longer each time (the new files may still be reaching Cloudflare's
 * servers). Returns false once those tries are used up, so a real outage shows
 * the error card instead of reloading for ever.
 */
let scheduled = false; // a repair-and-reload is already on its way for this page
export function recoverFromStaleBuild(err?: unknown): boolean {
  if (scheduled) return true;
  let st: { at: number; n: number };
  try { st = JSON.parse(sessionStorage.getItem(KEY) || '') as { at: number; n: number }; } catch { st = { at: 0, n: 0 }; }
  if (Date.now() - st.at > WINDOW_MS) st = { at: Date.now(), n: 0 };
  if (st.n >= MAX_TRIES) return false;
  st.n += 1;
  sessionStorage.setItem(KEY, JSON.stringify(st));
  scheduled = true;
  const wait = st.n === 1 ? 0 : 2000 * st.n;
  void new Promise(r => setTimeout(r, wait)).then(() => repairFiles(err)).then(() => window.location.reload());
  return true;
}

/** React.lazy that recovers from a replaced build instead of crashing. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch(err => {
    if (isStaleBuildError(err) && recoverFromStaleBuild(err)) {
      return new Promise<{ default: T }>(() => {}); // the page reloads
    }
    throw err;
  }));
}

/**
 * Get the newest version of the app and open the same address again — once per address
 * every two minutes. A phone running a saved older copy doesn't know pages added since
 * (e.g. a health card's QR opened from the camera): it gets them this way.
 * Returns false when it was tried just now, so the page says "not found" instead of looping.
 */
export function openInLatestVersion(): boolean {
  const key = `vyasa-latest:${window.location.pathname}`;
  const last = Number(sessionStorage.getItem(key) || 0);
  if (Date.now() - last < 2 * 60_000) return false;
  sessionStorage.setItem(key, String(Date.now()));
  void (async () => {
    try {
      const reg = await navigator.serviceWorker?.getRegistration?.();
      if (reg) {
        await Promise.race([reg.update().catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
        // A new version is still downloading (all its files, which can take a minute on a phone):
        // wait until it has taken over (skipWaiting), at most a minute, then open the address in it.
        const next = reg.installing || reg.waiting;
        if (next) {
          await Promise.race([
            new Promise<void>(done => {
              const check = () => { if (next.state === 'activated' || next.state === 'redundant') done(); };
              next.addEventListener('statechange', check);
              check();
            }),
            new Promise(r => setTimeout(r, 60_000)),
          ]);
        }
      }
    } catch { /* no offline copy, or it can't update: a plain reload still fetches the page */ }
    window.location.reload();
  })();
  return true;
}
