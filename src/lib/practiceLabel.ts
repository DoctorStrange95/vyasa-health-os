import type { Role } from '@/types';

/**
 * What to show under someone's name: true to their situation rather than one
 * fixed word. A doctor with no clinic yet runs an online practice; once they
 * add a clinic they are its owner.
 */
export function practiceLabel(role: Role | undefined, opts: { specialty?: string; clinicNames?: string[] } = {}): string {
  const clinics = (opts.clinicNames ?? []).filter(Boolean);
  switch (role) {
    case 'clinic_admin':
      return clinics.length === 0 ? 'Online practice' : clinics.length === 1 ? `${clinics[0]} · owner` : `${clinics.length} clinics · owner`;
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
