import { useEffect } from 'react';
import { usePadStore, type ClinicDoctor } from '@/store/usePadStore';
import { useAuthStore } from '@/store/useAuthStore';

const DOCTOR_ROLES = ['doctor', 'clinic_admin'];

/**
 * The doctor a newly registered patient goes to. A doctor registering their
 * own patient gets themselves by default; the clinic manager and reception
 * must pick one of the clinic's doctors, so the patient lands in that
 * doctor's queue and list.
 */
export function useDoctorChoices() {
  const { clinicDoctors, loadClinicDoctors } = usePadStore();
  const user = useAuthStore(s => s.user);
  useEffect(() => { void loadClinicDoctors(); }, [loadClinicDoctors]);
  const iAmDoctor = !!user && DOCTOR_ROLES.includes(user.role);
  const list: ClinicDoctor[] = [...clinicDoctors];
  if (iAmDoctor && user && !list.some(d => d.id === user.id)) list.unshift({ id: user.id, name: user.name, specialty: user.specialty });
  return { doctors: list, defaultId: iAmDoctor ? user!.id : (list.length === 1 ? list[0].id : null), mustChoose: !iAmDoctor };
}

