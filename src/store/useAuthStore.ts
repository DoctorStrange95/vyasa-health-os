import { create } from 'zustand';
import { isPortalRole } from '@/lib/portal';
import { persist } from 'zustand/middleware';
import type { StaffUser, Role } from '@/types';
import { api, setTokens, clearTokens, setAuthLostHandler, getAccessToken } from '@/lib/api';
import { clearRef, pendingRef, pendingRefSource } from '@/lib/invites';

export interface RecentAccount {
  name: string;
  email: string;
  role: Role;
  specialty?: string;
  loginMethod: 'google' | 'email';
}

interface AuthState {
  user: StaffUser | null;
  token: string | null;
  isDemo: boolean;
  sessionExpired: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended' | null;
  consentGivenAt: string | null;
  recentAccount: RecentAccount | null;
  /** Vyasa Pro is paid up to this time — from the server (/pro/status), never set by the browser alone. */
  proUntil: string | null;
  /** What this account pays for ('doctor', 'clinic', 'pharmacy', 'lab'), or null when it never pays (staff, patients). undefined: not asked yet. */
  proPlan?: string | null;
  login: (email: string, password: string, geo?: { lat: number; lng: number; locationLabel?: string }) => Promise<void>;
  register: (data: RegisterPayload) => Promise<void>;
  loginWithGoogle: (credential: string, geo?: { lat: number; lng: number }) => Promise<GoogleResult>;
  completeGoogleRegister: (data: GoogleRegisterPayload) => Promise<void>;
  loginAsDemo: (role: Role) => void;
  logout: () => void;
  portalSignIn: (data: BackendAuthResponse) => void;
  recordConsent: () => Promise<void>;
  setProUntil: (until: string | null) => void;
  setProPlan: (plan: string | null) => void;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  role?: string;
  specialty?: string;
  degrees?: string;
  phone?: string;
  licenseNumber?: string;
}

export type GoogleResult =
  | { isNewUser: false }
  | { isNewUser: true; googleEmail: string; googleName: string };

export interface GoogleRegisterPayload {
  name: string;
  email: string;
  role?: string;
  specialty?: string;
  degrees?: string;
  phone?: string;
  licenseNumber?: string;
  medicalCouncil?: string;
  regState?: string;
  city?: string;
  state?: string;
  clinicName?: string;
  googleId?: string;
  /** Medical registration certificate (base64) — required for doctors. */
  regCertificate?: { name: string; data: string };
}

// Pro is active until the date the server recorded after a verified payment.
// Shared so the paywall gate and the sidebar's Upgrade button can never
// disagree about whether a user has paid.
export function subscriptionIsActive(proUntil: string | null): boolean {
  return !!proUntil && new Date(proUntil).getTime() > Date.now();
}

// "Remind me later" on the paywall is remembered per browser tab. Clearing it on
// every login and logout makes the paywall show again after each sign-in, instead
// of staying hidden for the rest of the tab once someone dismissed it.
/** Accounts that can pay for Vyasa: everyone else (staff, patients) never sees a payment popup. */
export function mayPay(role: string | undefined, proPlan: string | null | undefined): boolean {
  if (proPlan !== undefined) return proPlan !== null;
  return ['doctor', 'clinic_admin', 'admin', 'pharmacy', 'lab'].includes(role ?? '');
}

export const PAYWALL_DISMISSED_KEY = 'vyasa_paywall_dismissed';
function resetPaywallDismissal() {
  try { sessionStorage.removeItem(PAYWALL_DISMISSED_KEY); } catch { /* private mode */ }
}

const DEMO_STAFF: Record<Role, StaffUser> = {
  doctor:          { id: 1,  name: 'Dr. Arjun Mehta',  role: 'doctor',          email: 'arjun@vyasa.health',   specialty: 'Internal Medicine', department: 'Medicine' },
  clinic_admin:    { id: 9,  name: 'Dr. Nilanjan Roy',  role: 'clinic_admin',    email: 'nilanjan@vyasa.health', specialty: 'General Medicine',  department: 'OPD' },
  clinic_manager:  { id: 10, name: 'Aruna Roy',       role: 'clinic_manager',  email: 'aruna@vyasa.health',    department: 'Administration' },
  nurse:           { id: 2,  name: 'Priya Sharma',      role: 'nurse',           email: 'priya@vyasa.health',    department: 'ICU' },
  pharmacist:      { id: 3,  name: 'Ravi Kumar',        role: 'pharmacist',      email: 'ravi@vyasa.health',     department: 'Pharmacy' },
  labtech:         { id: 4,  name: 'Sunita Rao',        role: 'labtech',         email: 'sunita@vyasa.health',   department: 'Laboratory' },
  admin:           { id: 5,  name: 'Admin User',        role: 'admin',           email: 'admin@vyasa.health' },
  billing:         { id: 6,  name: 'Billing Staff',     role: 'billing',         email: 'billing@vyasa.health' },
  receptionist:    { id: 7,  name: 'Reception',         role: 'receptionist',    email: 'reception@vyasa.health' },
  patient:         { id: 8,  name: 'Patient Demo',      role: 'patient',         email: 'patient@vyasa.health' },
  pharmacy:        { id: 11, name: 'Pharmacy Demo',     role: 'pharmacy',        email: 'pharmacy@vyasa.health' },
  lab:             { id: 12, name: 'Lab Demo',          role: 'lab',             email: 'lab@vyasa.health' },
  superadmin:      { id: 0,  name: 'Super Admin',       role: 'superadmin',      email: 'admin@vyasa.health' },
};

export interface BackendAuthResponse {
  accessToken: string;
  refreshToken: string;
  googlePicture?: string;
  user: {
    id: number; name: string; email: string; role: string;
    clinicId: string; specialty?: string; degrees?: string;
    approvalStatus?: string;
  };
}

function toStaffUser(u: BackendAuthResponse['user']): StaffUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role as Role,
    specialty: u.specialty,
    hospital: u.clinicId,
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isDemo: false,
      sessionExpired: false,
      approvalStatus: null,
      consentGivenAt: null,
      recentAccount: null,
      proUntil: null,

      // ─── Real backend login ────────────────────────────────────────────────
      login: async (email, password, geo) => {
        const data = await api.post<BackendAuthResponse>('/auth/login', { email, password, ...geo });
        resetPaywallDismissal();
        setTokens(data.accessToken, data.refreshToken);
        const staffUser = toStaffUser(data.user);
        const backendConsent = (data.user as { consentGivenAt?: string | null }).consentGivenAt ?? null;
        set({
          user: staffUser,
          token: data.accessToken,
          isDemo: false,
          sessionExpired: false,
          approvalStatus: (data.user.approvalStatus ?? 'approved') as AuthState['approvalStatus'],
          consentGivenAt: backendConsent ?? get().consentGivenAt,
          recentAccount: { name: staffUser.name, email: staffUser.email, role: staffUser.role, specialty: staffUser.specialty, loginMethod: 'email' },
        });
        // Patients, pharmacies and labs have no clinic data to sync.
        if (isPortalRole(staffUser.role)) return;
        // Sync backend data into app store
        import('./useAppStore').then(({ useAppStore }) =>
          useAppStore.getState().syncFromBackend()
        );
        // Always sync pad settings on login so degrees/specialty are up-to-date across devices
        import('./usePadStore').then(({ usePadStore }) => {
          usePadStore.getState().syncPadFromApi();
          usePadStore.getState().syncClinicsFromApi();
        });
      },

      // ─── Patient / pharmacy / lab: signed in straight after sign-up ────────
      portalSignIn: (data) => {
        setTokens(data.accessToken, data.refreshToken);
        const u = toStaffUser(data.user);
        set({
          user: u, token: data.accessToken, isDemo: false, sessionExpired: false,
          approvalStatus: (data.user.approvalStatus ?? 'approved') as AuthState['approvalStatus'],
          recentAccount: { name: u.name, email: u.email, role: u.role, loginMethod: 'email' },
        });
      },

      // ─── Real backend register ─────────────────────────────────────────────
      register: async (payload) => {
        const data = await api.post<BackendAuthResponse>('/auth/register', { ...payload, refCode: pendingRef(), refSource: pendingRefSource() });
        clearRef();
        resetPaywallDismissal();
        setTokens(data.accessToken, data.refreshToken);
        set({
          user: toStaffUser(data.user),
          token: data.accessToken,
          isDemo: false,
          sessionExpired: false,
          approvalStatus: (data.user.approvalStatus ?? 'pending') as AuthState['approvalStatus'],
        });
        // New user — start with clean local state
        import('./useAppStore').then(({ useAppStore }) =>
          useAppStore.getState().syncFromBackend()
        );
        import('./usePadStore').then(({ usePadStore }) => {
          usePadStore.getState().syncPadFromApi();
        });
      },

      // ─── Google OAuth ──────────────────────────────────────────────────────
      loginWithGoogle: async (credential, geo) => {
        const result = await api.post<
          BackendAuthResponse & { isNewUser?: false } |
          { isNewUser: true; googleEmail: string; googleName: string }
        >('/auth/google', { accessToken: credential, ...geo });

        if ('isNewUser' in result && result.isNewUser) {
          return { isNewUser: true, googleEmail: result.googleEmail, googleName: result.googleName };
        }

        const r = result as BackendAuthResponse;
        resetPaywallDismissal();
        setTokens(r.accessToken, r.refreshToken);
        const staffUser = toStaffUser(r.user);
        const backendConsent = (r.user as { consentGivenAt?: string | null }).consentGivenAt ?? null;
        set({
          user: staffUser,
          token: r.accessToken,
          isDemo: false,
          sessionExpired: false,
          approvalStatus: (r.user.approvalStatus ?? 'approved') as AuthState['approvalStatus'],
          consentGivenAt: backendConsent ?? get().consentGivenAt,
          recentAccount: { name: staffUser.name, email: staffUser.email, role: staffUser.role, specialty: staffUser.specialty, loginMethod: 'google' },
        });
        import('./useAppStore').then(({ useAppStore }) =>
          useAppStore.getState().syncFromBackend()
        );
        import('./usePadStore').then(({ usePadStore }) => {
          usePadStore.getState().syncPadFromApi();
          usePadStore.getState().syncClinicsFromApi();
        });
        return { isNewUser: false };
      },

      // ─── Complete Google registration (new user) ──────────────────────────
      completeGoogleRegister: async (payload) => {
        resetPaywallDismissal();
        // Register with a random secure password (Google handles auth)
        const data = await api.post<BackendAuthResponse>('/auth/register', {
          ...payload,
          password: `google_${Date.now()}_${Math.random().toString(36).slice(2)}`,
          role: payload.role ?? 'clinic_admin',
          googleId: payload.googleId,
          refCode: pendingRef(), refSource: pendingRefSource(),
        });
        clearRef();
        setTokens(data.accessToken, data.refreshToken);
        set({
          user: toStaffUser(data.user),
          token: data.accessToken,
          isDemo: false,
          sessionExpired: false,
          approvalStatus: (data.user.approvalStatus ?? 'pending') as AuthState['approvalStatus'],
        });
        import('./useAppStore').then(({ useAppStore }) =>
          useAppStore.getState().syncFromBackend()
        );
      },

      // ─── Demo mode (no backend) ────────────────────────────────────────────
      loginAsDemo: (role) => {
        resetPaywallDismissal();
        clearTokens();
        set({ user: DEMO_STAFF[role], token: 'demo', isDemo: true, approvalStatus: 'approved' });
        // Restore demo clinics so the pad/prescription system works in demo mode
        import('./usePadStore').then(({ usePadStore, DEMO_CLINICS }) => {
          const s = usePadStore.getState();
          if (s.clinics.length === 0) {
            s.setSettings({ doctorName: DEMO_STAFF[role].name, specialty: DEMO_STAFF[role].specialty ?? '' });
            usePadStore.setState({ clinics: DEMO_CLINICS });
          }
        }).catch(() => {});
      },

      logout: () => {
        resetPaywallDismissal();
        // Signed out inside a clinic pharmacy / lab: also end the account it was opened from.
        void import('@/lib/clinicPartners').then(m => m.dropReturnSession());
        const rt = localStorage.getItem('vyasa_refresh_token');
        if (rt) api.post('/auth/logout', { refreshToken: rt }).catch(() => {});
        clearTokens();
        import('./useAppStore').then(({ useAppStore }) => useAppStore.getState().resetStore());
        // The Rx pad (letterhead, registration, e-signature) is this person's — not the next one's.
        void import('./usePadStore').then(({ usePadStore }) => usePadStore.getState().useFor(null));
        // recentAccount intentionally kept — used for quick re-login on the login page
        set(s => ({ user: null, token: null, isDemo: false, sessionExpired: false, approvalStatus: null, recentAccount: s.recentAccount, proUntil: null, proPlan: undefined }));
      },

      // ─── Record consent (Privacy Policy + Terms) ─────────────────────────
      recordConsent: async () => {
        try {
          const data = await api.post<{ ok: boolean; consentGivenAt: string }>('/auth/consent', {});
          set({ consentGivenAt: data.consentGivenAt });
        } catch {
          // If backend call fails, still dismiss modal locally so user isn't blocked
          set({ consentGivenAt: new Date().toISOString() });
        }
      },

      // ─── Vyasa Pro status, as the server reports it ───────────────────────
      setProUntil: (until) => set({ proUntil: until }),
      setProPlan: (plan) => set({ proPlan: plan }),
    }),
    {
      name: 'vyasa-auth',
      version: 2,  // bump forces migration for existing sessions
      migrate: (persisted: unknown) => {
        // Older saved sessions don't have proUntil — the server is asked again after loading.
        const s = (persisted ?? {}) as Record<string, unknown>;
        if (!('proUntil' in s)) s.proUntil = null;
        return s;
      },
      partialize: (s) => ({ user: s.user, token: s.token, isDemo: s.isDemo, sessionExpired: s.sessionExpired, approvalStatus: s.approvalStatus, consentGivenAt: s.consentGivenAt, recentAccount: s.recentAccount, proUntil: s.proUntil }),
    }
  )
);

// The server rejected our credentials for real (401/403), so the API layer has
// dropped the tokens. Flag it instead of calling logout(): logout() runs
// resetStore(), which would destroy local records that never reached the
// backend. Keeping the data lets the next successful login push it up.
setAuthLostHandler(() => {
  if (useAuthStore.getState().isDemo) return;
  useAuthStore.setState({ sessionExpired: true });
});

// A device can hold a saved user but no server token (storage partly cleared,
// an older build, a token dropped by a since-fixed bug). Every sync and load
// then skips quietly and the app shows an empty device as if it were the
// account. Catch that state at start-up so the sign-in banner appears.
function flagTokenlessSession() {
  const { user, isDemo, sessionExpired } = useAuthStore.getState();
  if (user && !isDemo && !sessionExpired && !getAccessToken()) {
    useAuthStore.setState({ sessionExpired: true });
  }
}
if (useAuthStore.persist.hasHydrated()) flagTokenlessSession();
else useAuthStore.persist.onFinishHydration(flagTokenlessSession);
