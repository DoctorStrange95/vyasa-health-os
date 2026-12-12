import type { Role } from '@/types';

/**
 * What to show under someone's name: true to their situation rather than one
 * fixed word. A doctor with no clinic yet is a solo doctor (online presence);
 * once they add a clinic they are its owner.
 */
export function practiceLabel(role: Role | undefined, opts: { specialty?: string; clinicNames?: string[] } = {}): string {
  const clinics = (opts.clinicNames ?? []).filter(Boolean);
  switch (role) {
    case 'clinic_admin':
      // No clinic yet: a solo doctor (online consultations). With a clinic: its owner.
      return clinics.length === 0 ? 'Solo doctor' : clinics.length === 1 ? `Clinic owner · ${clinics[0]}` : `Clinic owner · ${clinics.length} clinics`;
    case 'clinic_manager': return clinics.length === 1 ? `${clinics[0]} · manager` : 'Clinic manager';
    case 'doctor':         return opts.specialty || 'Doctor';
    case 'nurse':          return 'Nurse';
    case 'receptionist':   return 'Reception';
    case 'pharmacist':     return 'Pharmacist';
    case 'labtech':        return 'Lab technician';
    case 'billing':        return 'Billing';
    case 'admin':          return 'Admin';
    case 'superadmin':     return 'Super admin';
    default:               return role ?? '';
  }
}
