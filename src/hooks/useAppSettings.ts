import { useEffect, useSyncExternalStore } from 'react';
import { getAppSettings, loadAppSettings, subscribeAppSettings, type PublicSettings } from '@/lib/appSettings';

/** The free-until date and whether Pro is on — from CRM → Settings. */
export function useAppSettings(): PublicSettings {
  useEffect(() => { void loadAppSettings(); }, []);
  return useSyncExternalStore(subscribeAppSettings, getAppSettings);
}
