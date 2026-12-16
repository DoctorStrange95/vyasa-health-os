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

/** "General · Bed 5" — the bed's number from the clinic's beds, not its internal id ("bed-1797…"). */
export function useBedLabel(): (p: { ward?: string; bed?: string; clinicId?: string }) => string {
  const clinics = useClinicLocations();
  return p => {
    if (!p.bed) return p.ward ?? '';
    const own = clinics.find(c => c.id === p.clinicId)?.beds;
    const beds = Array.isArray(own) ? own : clinics.flatMap(c => (Array.isArray(c.beds) ? c.beds : []));
    const b = beds.find(x => x?.id === p.bed);
    return [p.ward || b?.ward, `Bed ${b?.number ?? p.bed}`].filter(Boolean).join(' · ');
  };
}
