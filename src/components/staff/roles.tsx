import { ClipboardList, FlaskConical, Pill, ReceiptText, Stethoscope, Users, Wrench } from 'lucide-react';
import type { Role } from '@/types';

/** Roles a clinic can give the people who work there. */
export const CLINIC_ROLES: Role[] = ['nurse', 'receptionist', 'doctor', 'labtech', 'pharmacist'];

export const ROLE_ICON: Record<string, React.ReactNode> = {
  doctor:       <Stethoscope className="w-4 h-4" />,
  nurse:        <ClipboardList className="w-4 h-4" />,
  pharmacist:   <Pill className="w-4 h-4" />,
  labtech:      <FlaskConical className="w-4 h-4" />,
  admin:        <Wrench className="w-4 h-4" />,
  billing:      <ReceiptText className="w-4 h-4" />,
  receptionist: <Users className="w-4 h-4" />,
};

export const ROLE_LABEL: Record<string, string> = {
  doctor: 'Doctor', nurse: 'Nurse', receptionist: 'Reception', pharmacist: 'Pharmacist', labtech: 'Lab technician',
  billing: 'Billing', admin: 'Admin', clinic_admin: 'Clinic owner', clinic_manager: 'Clinic manager',
};
