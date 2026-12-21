import { useEffect, useRef, useState } from 'react';
import { careApi, type CareRequest } from './portal';

/**
 * What the patient wrote in their latest "Consult a doctor" request for this
 * person (the last two days), so a booking they make next starts with the same
 * problem instead of an empty box. Only for a signed-in patient.
 */
export function useRequestComplaint(profileId: string, enabled = true): string {
  const [list, setList] = useState<CareRequest[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    careApi.mine().then(r => { if (alive) setList(r); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled]);
  if (!list || !profileId) return '';
  const since = Date.now() - 2 * 86_400_000;
  const latest = list
    .filter(r => r.profileId === profileId && new Date(r.createdAt).getTime() >= since && r.complaint?.trim())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return latest?.complaint.trim() ?? '';
}

/**
 * A booking's problem box: starts with the patient's request complaint, and
 * follows the chosen person until the patient types in it themselves.
 */
export function useProblemBox(asked: string, value: string, set: (v: string) => void) {
  const typed = useRef(false);
  const filledWith = useRef('');
  useEffect(() => {
    if (typed.current) return;
    // Only replace what we put there ourselves (never something the patient wrote).
    if (value === '' || value === filledWith.current) { set(asked); filledWith.current = asked; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  return {
    onType: (v: string) => { typed.current = true; set(v); },
    fromRequest: !!asked && value === asked && !typed.current,
  };
}

export const PROBLEM_REQUIRED = 'Write the problem in a few words — the doctor sees it before the visit';
