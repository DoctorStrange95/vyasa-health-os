import { useAuthStore } from '@/store/useAuthStore';
import type { PatientProfile } from '@/lib/portal';

// The family member the patient is acting for ("switch profile"). Remembered
// per account on this device, so booking, consulting and records all start
// with the same person.

const key = () => `vyasa-active-profile:${useAuthStore.getState().user?.id ?? ''}`;

export function setActiveProfileId(id: string) {
  try { localStorage.setItem(key(), id); } catch { /* private mode: just not remembered */ }
}

/** The remembered member if they're still on the account, otherwise "me". */
export function pickActiveProfile(profiles: PatientProfile[]): PatientProfile | null {
  let id = '';
  try { id = localStorage.getItem(key()) ?? ''; } catch { /* ignore */ }
  return profiles.find(p => p.id === id) ?? profiles.find(p => p.relation === 'self') ?? profiles[0] ?? null;
}
