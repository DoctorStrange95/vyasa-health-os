// ─── API client ── auto-refreshes access tokens ─────────────────────────────

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://vyasa-os-backend.onrender.com';

// Ping backend on load so Render free-tier warms up before first login attempt
fetch(`${BASE}/health`).catch(() => {});

let accessToken = localStorage.getItem('vyasa_access_token') ?? '';
let refreshToken = localStorage.getItem('vyasa_refresh_token') ?? '';

export function setTokens(at: string, rt: string) {
  accessToken = at;
  refreshToken = rt;
  localStorage.setItem('vyasa_access_token', at);
  localStorage.setItem('vyasa_refresh_token', rt);
}

export function clearTokens() {
  accessToken = '';
  refreshToken = '';
  localStorage.removeItem('vyasa_access_token');
  localStorage.removeItem('vyasa_refresh_token');
}

export function getAccessToken() { return accessToken; }

// Errors carry their HTTP status so callers can decide whether a failure is
// permanent by status code. Deciding by searching the message text for "40"
// failed whenever the server's message was plain English ("Patient not found"),
// and a rejected write was then retried forever.
export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// 4xx means the server will never accept this write as sent — except 408
// (timeout) and 429 (rate limit), which are worth retrying. Network errors and
// 5xx are transient.
// 401 is not permanent either: it means the session ended, not that the
// record is wrong — the write must be kept and sent after the next sign-in.
export function isPermanentFailure(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408 && e.status !== 429;
}

export function isSessionFailure(e: unknown): boolean {
  return e instanceof ApiError && e.status === 401;
}

// Notified only when the server genuinely rejects our credentials, so the UI
// can stop pretending to be signed in. Never fires for transient failures.
let onAuthLost: (() => void) | null = null;
export function setAuthLostHandler(fn: () => void) { onAuthLost = fn; }

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (res.ok) {
      const data = await res.json() as { accessToken: string };
      accessToken = data.accessToken;
      localStorage.setItem('vyasa_access_token', accessToken);
      return true;
    }
    // Only a genuine auth rejection may destroy the session. A 5xx (Render
    // free-tier cold start) or any other error must NOT — wiping tokens there
    // silently drops the app into local-only mode with no way back, which is
    // how unsynced data used to pile up on one device.
    if (res.status === 401 || res.status === 403) {
      clearTokens();
      onAuthLost?.();
    }
    return false;
  } catch {
    return false; // network error — keep tokens, try again later
  }
}

export async function apiFetch<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const makeReq = (token: string) => fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
    // Files go up as raw bytes (Blob); everything else as JSON.
    body: init.body ? (typeof init.body === 'string' || init.body instanceof Blob ? init.body : JSON.stringify(init.body)) : undefined,
  });

  let res = await makeReq(accessToken);

  // Token expired — refresh and retry once
  if (res.status === 401 && refreshToken) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      res = await makeReq(accessToken);
    }
  }

  // Still 401 after any refresh attempt — including when there was no refresh
  // token to try — means this device is no longer signed in to the server.
  // Raise the flag so the app says so, instead of every screen silently
  // falling back to whatever happens to be cached on this device.
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText })) as { error?: string; code?: string };
    // Only the auth middleware's own rejections mean the session is gone.
    // Other 401s carry a business meaning (wrong current password on
    // change-password, a bad Google token at sign-in) and must not sign the
    // user out.
    if (res.status === 401 && (err.error === 'Missing token' || err.error === 'Invalid or expired token')) {
      clearTokens();
      onAuthLost?.();
    }
    throw new ApiError(err.error ?? `HTTP ${res.status}`, res.status, err.code);
  }

  // Handle 204 No Content
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── Convenience methods ──────────────────────────────────────────────────────

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => apiFetch<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  del: <T>(path: string) => apiFetch<T>(path, { method: 'DELETE' }),
};

export const isApiEnabled = () => Boolean(accessToken);

// Retries a backend write with exponential backoff (1s, 2s, 4s) — handles
// Render free-tier cold starts and transient network blips. Skips retry on
// 4xx client errors (duplicate/conflict), which won't succeed on retry.
// onExhausted: transient failures outlasted every retry — worth queueing.
// onRejected: the server refused the write for good (4xx) — queueing it would
// only replay a request that can never succeed, so it is reported instead.
export function withRetry(
  op: () => Promise<unknown>,
  label: string,
  onExhausted?: (msg: string) => void,
  onRejected?: (e: unknown) => void,
): void {
  const attempt = (n: number) =>
    op().catch((e) => {
      const msg = e instanceof Error ? e.message : String(e);
      if (isPermanentFailure(e)) {
        console.warn(`[${label} sync] rejected by server:`, msg);
        onRejected?.(e);
      } else if (isSessionFailure(e)) {
        onExhausted?.(msg);   // signed out: keep it for after sign-in
      } else if (n < 3) {
        setTimeout(() => attempt(n + 1), 1000 * Math.pow(2, n));
      } else {
        console.warn(`[${label} sync] failed (all retries exhausted):`, msg);
        onExhausted?.(msg);
      }
    });
  attempt(0);
}

// Fire-and-forget event tracking — implemented in lib/analytics (auto-tags
// user/session/path, batches, captures errors). Re-exported for compatibility.
export { trackEvent, trackPageView, trackError, installAnalytics } from './analytics';
