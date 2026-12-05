// Patient, pharmacy and lab accounts: their API and where each one lives in the app.
import { api } from '@/lib/api';
import type { Role } from '@/types';

export const PORTAL_ROLES: Role[] = ['patient', 'pharmacy', 'lab'];
export const isPortalRole = (r?: string | null) => !!r && (PORTAL_ROLES as string[]).includes(r);
/** Home page for a portal account. */
export const portalHome = (r?: string | null) => (r === 'patient' ? '/patient' : '/partner');

export type Relation = 'self' | 'spouse' | 'child' | 'parent' | 'sibling' | 'other';
export const RELATION_LABEL: Record<Relation, string> = {
  self: 'Me', spouse: 'Spouse', child: 'Child', parent: 'Parent', sibling: 'Brother / sister', other: 'Other',
};
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export interface PatientProfile {
  id: string; relation: Relation; name: string; dob: string | null; age: number | null;
  sex: 'M' | 'F' | 'Other'; bloodGroup: string; allergies: string[]; phone: string;
}
export interface LabTest { id: string; name: string; price: number; tat?: string }
export interface PartnerInfo {
  kind: 'pharmacy' | 'lab'; name: string; contactName: string; phone: string; licenceNo: string; nablNo: string; gstin: string;
  address: string; city: string; state: string; pincode: string; lat: number | null; lng: number | null;
  hours: string; homeService: boolean; radiusKm: number | null; tests: LabTest[];
}
export interface PortalAccount { id: number; name: string; email: string; role: Role; phone: string; approvalStatus: string }
export interface PortalMe { account: PortalAccount; profiles?: PatientProfile[]; partner?: PartnerInfo | null }

export interface AuthResponse {
  accessToken: string; refreshToken: string;
  user: { id: number; name: string; email: string; role: string; clinicId: string; approvalStatus?: string };
}

export const portalApi = {
  sendCode: (email: string, purpose: 'signup' | 'reset') => api.post<{ ok: true }>('/portal/email-code', { email, purpose }),
  signup: (body: Record<string, unknown>) => api.post<AuthResponse>('/portal/signup', body),
  resetPassword: (email: string, code: string, password: string) => api.post<{ ok: true }>('/portal/reset-password', { email, code, password }),
  me: () => api.get<PortalMe>('/portal/me'),
  addProfile: (p: Partial<PatientProfile>) => api.post<PatientProfile>('/portal/profiles', p),
  updateProfile: (id: string, p: Partial<PatientProfile>) => api.patch<PatientProfile>(`/portal/profiles/${id}`, p),
  removeProfile: (id: string) => api.del<{ ok: true }>(`/portal/profiles/${id}`),
  savePartner: (p: PartnerInfo) => api.patch<PartnerInfo>('/portal/partner', p),
};

export const emptyPartner = (kind: 'pharmacy' | 'lab'): PartnerInfo => ({
  kind, name: '', contactName: '', phone: '', licenceNo: '', nablNo: '', gstin: '', address: '', city: '', state: '',
  pincode: '', lat: null, lng: null, hours: '', homeService: false, radiusKm: null, tests: [],
});

/** What is missing before a pharmacy / lab can be saved, or '' if nothing. */
export function partnerProblem(p: PartnerInfo): string {
  const lab = p.kind === 'lab';
  if (p.name.trim().length < 2) return `Enter the ${lab ? 'lab' : 'pharmacy'} name`;
  if (p.contactName.trim().length < 2) return lab ? 'Enter the name of the person in charge' : 'Enter the pharmacist’s name';
  if (p.phone.replace(/\D/g, '').length < 10) return 'Enter a valid phone number';
  if (!lab && p.licenceNo.trim().length < 3) return 'Enter the drug licence number';
  if (p.address.trim().length < 5) return 'Enter the address';
  if (!p.city.trim()) return 'Enter the city';
  if (p.pincode.replace(/\D/g, '').length !== 6) return 'Enter the 6-digit pincode';
  if (p.gstin && !/^[0-9A-Z]{15}$/.test(p.gstin.trim().toUpperCase())) return 'GSTIN has 15 letters and digits';
  return '';
}

export const STATES = [
  'Andaman & Nicobar', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jammu & Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Madhya Pradesh', 'Maharashtra',
  'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];
