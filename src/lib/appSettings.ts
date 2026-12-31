import { api } from './api';

// ─── Platform settings every screen needs (set in CRM → Settings) ────────────
// Kept on the device so screens don't wait for them; refreshed once per visit.
export interface PublicSettings { freeUntil: string; proPaymentsEnabled: boolean; doctorCertificateRequired: boolean; proPopupEnabled?: boolean;
  /** A signed-out visitor fills the consult form first and signs in at its last step. Unknown until loaded once. */
  guestConsult?: boolean }

const KEY = 'vyasa_app_settings';
const DEFAULT: PublicSettings = { freeUntil: '2026-12-31', proPaymentsEnabled: false, doctorCertificateRequired: true };
let current: PublicSettings = (() => {
  try { return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<PublicSettings>) }; } catch { return DEFAULT; }
})();
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

export const getAppSettings = () => current;
export function subscribeAppSettings(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function setAppSettings(next: Partial<PublicSettings>) {
  current = { ...current, ...next };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ }
  listeners.forEach(fn => fn());
}
/** True once the settings have come from the server on this device (or in this visit). */
export const appSettingsKnown = () => typeof current.guestConsult === 'boolean';
export function loadAppSettings(): Promise<void> {
  loading ??= api.get<PublicSettings>('/public/app-settings').then(setAppSettings).catch(() => { /* keep what we have */ });
  return loading;
}

/** "31 December" */
export const freeUntilLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
/** "31 Dec" */
export const freeUntilShort = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
