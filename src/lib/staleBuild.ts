import { lazy, type ComponentType } from 'react';

// After a deploy, a tab still running the previous version asks for page files
// that no longer exist (the server answers with the app's HTML instead). Rather
// than showing "App crashed", fetch the new version and reload — once a minute
// at most, so a real outage can't cause a reload loop.

const KEY = 'vyasa-stale-reload-at';

/** Errors that mean "this tab's files were replaced by a newer version". */
export function isStaleBuildError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Expected a JavaScript-or-Wasm module script|MIME type|ChunkLoadError|Loading chunk \S+ failed/i.test(msg);
}

/** Get the latest version and reload. Returns false if we already tried in the last minute. */
export function recoverFromStaleBuild(): boolean {
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < 60_000) return false;
  sessionStorage.setItem(KEY, String(Date.now()));
  // Make the offline copy (service worker) pick up the new version first, so
  // the reload doesn't come back to the old one.
  const update = navigator.serviceWorker?.getRegistration?.()
    .then(r => r?.update())
    .catch(() => undefined) ?? Promise.resolve();
  const timeout = new Promise(resolve => setTimeout(resolve, 2500));
  void Promise.race([update, timeout]).then(() => window.location.reload());
  return true;
}

/** React.lazy that recovers from a replaced build instead of crashing. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch(err => {
    if (isStaleBuildError(err) && recoverFromStaleBuild()) {
      return new Promise<{ default: T }>(() => {}); // the page reloads
    }
    throw err;
  }));
}
