import { useEffect, useRef, useState } from 'react';
import { careApi, type CareRequest } from './portal';

/**
 * What the patient wrote in their latest "Consult a doctor" request for this
 * person (the last two days), so a booking they make next starts with the same
 * problem instead of an empty box. Only for a signed-in patient.
 */
export function useRequestComplaint(profileId: string, enabled = true): string {
  const [list, setList] = useState<{ rows: CareRequest[]; since: number } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    careApi.mine().then(rows => { if (alive) setList({ rows, since: Date.now() - 2 * 86_400_000 }); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled]);
  if (!list || !profileId) return '';
  const latest = list.rows
    .filter(r => r.profileId === profileId && new Date(r.createdAt).getTime() >= list.since && r.complaint?.trim())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return latest?.complaint.trim() ?? '';
}

/**
 * A booking's problem box: starts with the patient's request complaint, and
 * follows the chosen person until the patient types in it themselves.
 */
export function useProblemBox(asked: string, value: string, set: (v: string) => void) {
  const [typed, setTyped] = useState(false);
  const filledWith = useRef('');
  useEffect(() => {
    if (typed) return;
    // Only replace what we put there ourselves (never something the patient wrote).
    if (value === '' || value === filledWith.current) { set(asked); filledWith.current = asked; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  return {
    onType: (v: string) => { setTyped(true); set(v); },
    fromRequest: !!asked && value === asked && !typed,
  };
}

export const PROBLEM_REQUIRED = 'Write the problem in a few words — the doctor sees it before the visit';
