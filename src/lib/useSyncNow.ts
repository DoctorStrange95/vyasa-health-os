import { useCallback, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';

// One sync routine shared by the topbar button and the pull-to-refresh
// gesture, so the two can never drift apart in what they actually refresh.
export function useSyncNow() {
  const [syncing, setSyncing] = useState(false);
  const inFlight = useRef(false);
  const showToast = useAppStore(s => s.showToast);
  const refreshAppointments = useAppStore(s => s.refreshAppointments);

  const sync = useCallback(async (opts?: { silent?: boolean }) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSyncing(true);
    try {
      const { usePadStore } = await import('@/store/usePadStore');
      await Promise.all([
        useAppStore.getState().syncFromBackend({ force: true }),
        refreshAppointments(),
        usePadStore.getState().syncPadFromApi(),
        usePadStore.getState().syncClinicsFromApi(),
      ]);
      if (!opts?.silent) showToast('Synced', 'success');
    } catch (e) {
      showToast(`Sync failed: ${e instanceof Error ? e.message : 'check connection'}`, 'error');
    } finally {
      inFlight.current = false;
      setSyncing(false);
    }
  }, [showToast, refreshAppointments]);

  return { syncing, sync };
}
