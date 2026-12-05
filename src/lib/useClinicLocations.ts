import { usePadStore } from '@/store/usePadStore';
import type { Clinic } from '@/types';

/**
 * Locations a patient can be registered at. In a clinic/hospital these are
 * the organisation's own locations (main first) — not the clinics of
 * whoever is signed in, which for a receptionist or clinic doctor is none,
 * and for the manager could include old, unrelated entries.
 */
export function useClinicLocations(): Clinic[] {
  const { org, clinics } = usePadStore();
  if (!org?.locations?.length) return clinics;
  return [...org.locations]
    .sort((a, b) => Number(!!b.main) - Number(!!a.main))
    .map(l => {
      const own = clinics.find(c => c.id === l.id);
      return {
        ...(own ?? {}),
        id: l.id, name: l.name, address: l.address ?? own?.address ?? '', phone: l.phone || own?.phone || '',
        fee: l.fee || own?.fee || 0, maxPatients: l.maxPatients ?? own?.maxPatients ?? 30,
        timings: l.timings ?? own?.timings ?? '',
        schedule: (l.schedule?.length ? l.schedule : own?.schedule) ?? [],
        beds: (l.beds?.length ? l.beds : own?.beds) ?? [],
      } as Clinic;
    });
}
