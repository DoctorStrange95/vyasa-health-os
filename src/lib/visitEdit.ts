// Editing a saved consultation. The server enforces the same rules
// (routes/visits on the backend); this mirrors them so the app only offers
// what will be accepted.
import type { VisitRecord } from '@/types';

export const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

interface Me { id?: number; name?: string }

export function isAuthor(v: VisitRecord, me: Me | null | undefined): boolean {
  if (!me) return false;
  if (v.doctorId != null && me.id != null) return v.doctorId === me.id;
  return !!me.name && v.doctorName === me.name;
}

/** When the visit was first saved — the edit window starts here. */
export function savedAt(v: VisitRecord): number {
  const t = new Date(v.createdAt ?? v.date).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Milliseconds left to edit, or 0 when locked or not the author. */
export function editTimeLeft(v: VisitRecord, me: Me | null | undefined, now = Date.now()): number {
  if (!isAuthor(v, me)) return 0;
  return Math.max(0, savedAt(v) + EDIT_WINDOW_MS - now);
}

export function formatTimeLeft(ms: number): string {
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
