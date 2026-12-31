import { IncomingCall } from '@/components/IncomingCall';
import { CallProvider } from '@/components/call/CallProvider';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { lazyPage } from '@/lib/staleBuild';
import { Suspense, useEffect, useState } from 'react';
import { useAppSettings } from '@/hooks/useAppSettings';
import { appSettingsKnown, loadAppSettings } from '@/lib/appSettings';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { AppLayout } from '@/components/layout/AppLayout';
import { PWAUpdateBanner } from '@/components/PWAUpdateBanner';
import { AccountPopups } from '@/components/AccountPopups';
import { installAnalytics, trackPageView } from '@/lib/analytics';
import { Loader2 } from 'lucide-react';
import { isPortalRole, portalHome } from '@/lib/portal';
import { getAccessToken, tokenUserId } from '@/lib/api';

// Installs global error capture once, then logs a page_view on every route change.
function AnalyticsTracker() {
  const location = useLocation();
  useEffect(() => { installAnalytics(); }, []);
  useEffect(() => { trackPageView(location.pathname); }, [location.pathname]);
  return null;
}

import { ReferralLinkClaimer } from '@/components/referrals/ReferralLinkClaimer';
const LoginPage = lazyPage(() => import('@/pages/auth/LoginPage'));
const RegisterPage = lazyPage(() => import('@/pages/auth/RegisterPage'));
const PendingApprovalPage = lazyPage(() => import('@/pages/auth/PendingApprovalPage'));
const JoinPage = lazyPage(() => import('@/pages/auth/JoinPage'));
const DashboardPage = lazyPage(() => import('@/pages/doctor/DashboardPage'));
const PatientListPage = lazyPage(() => import('@/pages/doctor/PatientListPage'));
const PatientDetailPage = lazyPage(() => import('@/pages/doctor/PatientDetailPage'));
const OPDQueuePage = lazyPage(() => import('@/pages/doctor/OPDQueuePage'));
const AlertsPage = lazyPage(() => import('@/pages/shared/AlertsPage'));
const VitalsPage = lazyPage(() => import('@/pages/nurse/VitalsPage'));
const PharmacyPage = lazyPage(() => import('@/pages/pharmacy/PharmacyPage'));
const BedsPage = lazyPage(() => import('@/pages/admin/BedsPage'));
const SuperAdminPage = lazyPage(() => import('@/pages/admin/SuperAdminPage'));
const CrmShell = lazyPage(() => import('@/pages/crm/CrmShell'));
const CallPage = lazyPage(() => import('@/pages/call/CallPage'));
const CrmOverview = lazyPage(() => import('@/pages/crm/OverviewView'));
const CrmPeople = lazyPage(() => import('@/pages/crm/PeopleView'));
const CrmFollowups = lazyPage(() => import('@/pages/crm/FollowupsView'));
const CrmSignups = lazyPage(() => import('@/pages/crm/SignupsView'));
const CrmCampaigns = lazyPage(() => import('@/pages/crm/CampaignsView'));
const CrmCampaign = lazyPage(() => import('@/pages/crm/CampaignView'));
const CrmApprovals = lazyPage(() => import('@/pages/crm/ApprovalsView'));
const CrmLive = lazyPage(() => import('@/pages/crm/LiveView'));
const CrmVisitors = lazyPage(() => import('@/pages/crm/VisitorsView'));
const CrmPlaces = lazyPage(() => import('@/pages/crm/PlacesView'));
const CrmClinics = lazyPage(() => import('@/pages/crm/ClinicsView'));
const CrmHealth = lazyPage(() => import('@/pages/crm/HealthView'));
const CrmSettings = lazyPage(() => import('@/pages/crm/SettingsView'));
const CrmPopups = lazyPage(() => import('@/pages/crm/PopupsView'));
const InviteLandingPage = lazyPage(() => import('@/pages/public/InviteLandingPage'));
const InvitePage = lazyPage(() => import('@/pages/shared/InvitePage'));
const PlansPage = lazyPage(() => import('@/pages/shared/PlansPage'));
const PatientInvitePage = lazyPage(() => import('@/pages/portal/PatientInvitePage'));
const PartnerInvitePage = lazyPage(() => import('@/pages/portal/partner/PartnerInvitePage'));
const StaffPage = lazyPage(() => import('@/pages/admin/StaffPage'));
const BillingPage = lazyPage(() => import('@/pages/billing/BillingPage'));
const PlaceholderPage = lazyPage(() => import('@/pages/shared/PlaceholderPage'));
const NurseMARPage = lazyPage(() => import('@/pages/nurse/NurseMARPage'));
const NurseNotesPage = lazyPage(() => import('@/pages/nurse/NurseNotesPage'));
const PrescriptionsPage = lazyPage(() => import('@/pages/doctor/PrescriptionsPage'));
const LabOrdersPage = lazyPage(() => import('@/pages/doctor/LabOrdersPage'));
const AdmitPage = lazyPage(() => import('@/pages/doctor/AdmitPage'));
const DischargePage = lazyPage(() => import('@/pages/doctor/DischargePage'));
const NetworkPage = lazyPage(() => import('@/pages/doctor/NetworkPage'));
const ReferralsPage = lazyPage(() => import('@/pages/doctor/ReferralsPage'));
const ClinicPartnersPage = lazyPage(() => import('@/pages/doctor/ClinicPartnersPage'));
const TeamPage = lazyPage(() => import('@/pages/doctor/TeamPage'));
const ClinicsPage = lazyPage(() => import('@/pages/doctor/ClinicsPage'));
const PartnersPage = lazyPage(() => import('@/pages/doctor/PartnersPage'));
const LabTestsPage = lazyPage(() => import('@/pages/lab/LabTestsPage'));
const AnalyticsPage = lazyPage(() => import('@/pages/doctor/AnalyticsPage'));
const ProfilePage = lazyPage(() => import('@/pages/shared/ProfilePage'));
const FeedbackPage = lazyPage(() => import('@/pages/shared/FeedbackPage'));
const ConsultPage = lazyPage(() => import('@/pages/doctor/ConsultPage'));
const RoundPage = lazyPage(() => import('@/pages/doctor/RoundPage'));
const PadSettingsPage = lazyPage(() => import('@/pages/shared/PadSettingsPage'));
const SettingsPage = lazyPage(() => import('@/pages/shared/SettingsPage'));
const NursePatientsPage = lazyPage(() => import('@/pages/nurse/NursePatientsPage'));
const PublicBookingPage = lazyPage(() => import('@/pages/public/ClinicBookingPage'));
const DoctorPublicPage = lazyPage(() => import('@/pages/public/DoctorPublicPage'));
const DoctorsDirectoryPage = lazyPage(() => import('@/pages/public/DoctorsDirectoryPage'));
const BookingRequestsPage = lazyPage(() => import('@/pages/doctor/BookingRequestsPage'));
const OrgRegisterPage = lazyPage(() => import('@/pages/public/OrgRegisterPage'));
const PatientLinkPage = lazyPage(() => import('@/pages/public/PatientLinkPage'));
const EmergencyCardPage = lazyPage(() => import('@/pages/public/EmergencyCardPage'));
const NotFoundPage = lazyPage(() => import('@/pages/public/NotFoundPage'));
const SharedRecordsPage = lazyPage(() => import('@/pages/public/SharedRecordsPage'));
const RxLinkPage = lazyPage(() => import('@/pages/public/RxLinkPage'));
const ReadingsSummaryPage = lazyPage(() => import('@/pages/public/ReadingsSummaryPage'));
const ReadingsPage = lazyPage(() => import('@/pages/portal/ReadingsPage'));
const ReceptionistDashboard = lazyPage(() => import('@/pages/receptionist/ReceptionistDashboard'));
const RegisterPatientPage = lazyPage(() => import('@/pages/receptionist/RegisterPatientPage'));
const PrescriptionViewerPage = lazyPage(() => import('@/pages/receptionist/PrescriptionViewerPage'));
const PatientSignupPage = lazyPage(() => import('@/pages/portal/PatientSignupPage'));
const PartnerSignupPage = lazyPage(() => import('@/pages/portal/PartnerSignupPage'));
const PartnerJoinPage = lazyPage(() => import('@/pages/public/PartnerInvitePage'));
const LoginLinkPage = lazyPage(() => import('@/pages/public/LoginLinkPage'));
const PartnerSetupPage = lazyPage(() => import('@/pages/portal/partner/PartnerSetupPage'));
const PartnerDoctorsPage = lazyPage(() => import('@/pages/portal/partner/PartnerDoctorsPage'));
const ForgotPasswordPage = lazyPage(() => import('@/pages/portal/ForgotPasswordPage'));
const PatientHomePage = lazyPage(() => import('@/pages/portal/PatientHomePage'));
const PatientRecordsPage = lazyPage(() => import('@/pages/portal/PatientRecordsPage'));
const HealthCardPage = lazyPage(() => import('@/pages/portal/HealthCardPage'));
const PatientOrdersPage = lazyPage(() => import('@/pages/portal/PatientOrdersPage'));
const PartnerLayout = lazyPage(() => import('@/pages/portal/partner/PartnerLayout'));
const PartnerDashboard = lazyPage(() => import('@/pages/portal/partner/PartnerDashboard'));
const PartnerOrdersPage = lazyPage(() => import('@/pages/portal/partner/PartnerOrdersPage'));
const PartnerProfilePage = lazyPage(() => import('@/pages/portal/partner/PartnerProfilePage'));
const PartnerTestsPage = lazyPage(() => import('@/pages/portal/partner/PartnerTestsPage'));
const PartnerStockPage = lazyPage(() => import('@/pages/portal/partner/PartnerStockPage'));
const PartnerIndentsPage = lazyPage(() => import('@/pages/portal/partner/PartnerIndentsPage'));
const PartnerAnalyticsPage = lazyPage(() => import('@/pages/portal/partner/PartnerAnalyticsPage'));
const PartnerBillingPage = lazyPage(() => import('@/pages/portal/partner/PartnerBillingPage'));
const BookDoctorPage = lazyPage(() => import('@/pages/portal/BookDoctorPage'));
const AskDoctorsPage = lazyPage(() => import('@/pages/portal/AskDoctorsPage'));

function Spinner() {
  return (
    <div className="flex items-center justify-center h-64">
      <Loader2 className="w-8 h-8 animate-spin text-teal-500" />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, isDemo } = useAuthStore();
  const here = useLocation();
  const { patients, loadDemo } = useAppStore();
  useEffect(() => {
    if (!user) return;
    if (isDemo) {
      // Demo mode only: restore sample data after a page refresh
      if (patients.length === 0) loadDemo(user.name, user.id);
      return;
    }
    // Real login: NEVER seed demo data. Purge demo remnants persisted from
    // older sessions (demo ids: P001…, A1…), then pull real data from the backend.
    const state = useAppStore.getState();
    const hasDemoData =
      state.patients.some(p => /^P\d{3}$/.test(p.id)) ||
      state.alerts.some(a => /^A\d$/.test(a.id)) ||
      state.queue.some(q => /^Q[1-9]$/.test(q.id ?? ''));  // demo IDs are Q1–Q9, real ones are Q+timestamp
    if (hasDemoData) state.resetStore();
    state.syncFromBackend();
  }, [isDemo, patients.length, loadDemo, user?.id, user?.name, user]);

  // The saved sign-in must belong to the person on screen. (Signing in as another
  // account in another tab used to leave this one showing the doctor while its
  // requests went out as a pharmacy: "Not available for this account".)
  useEffect(() => {
    if (!user || isDemo) return;
    const owner = tokenUserId(getAccessToken());
    if (owner !== null && Number(user.id) > 0 && owner !== Number(user.id)) useAuthStore.getState().logout();
  }, [user, isDemo]);

  // Re-pull backend data when the user returns to the tab, so work done by staff
  // (receptionist-registered patients, new appointments) shows up without re-login.
  // Throttled to once per 5s; real logins only. Also polls every 30s actively.
  useEffect(() => {
    if (!user || isDemo) return;
    let last = 0;
    const resync = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - last < 5000) return;
      const ae = document.activeElement as HTMLElement | null;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
      last = Date.now();
      useAppStore.getState().syncFromBackend();
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    // Back online: send anything saved while offline straight away.
    const onOnline = () => { void useAppStore.getState().flushOutbox(); };
    window.addEventListener('online', onOnline);
    // Active poll every 30s — catches new patients/appointments even when the
    // user never switches tabs (e.g. doctor has the app open on desktop all day)
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') {
        last = Date.now();
        useAppStore.getState().syncFromBackend();
      }
    }, 30000);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', resync);
      clearInterval(poll);
    };
  }, [user, isDemo]);

  // Signed out: after signing in, come back to the page that was opened (e.g. a referral link).
  if (!user) return <Navigate to={here.pathname === '/app' || here.pathname === '/app/dashboard' ? '/login' : `/login?next=${encodeURIComponent(here.pathname + here.search)}`} replace />;
  return (
    <>
      {children}
      <AccountPopups />
    </>
  );
}

// The clinic app is for clinic staff and doctors. Patients, pharmacies and
// labs are sent to their own home before any clinic data is loaded.
function StaffOnly({ children }: { children: React.ReactNode }) {
  const role = useAuthStore(s => s.user?.role);
  const approvalStatus = useAuthStore(s => s.approvalStatus);
  if (isPortalRole(role)) return <Navigate to={portalHome(role)} replace />;
  // A doctor waiting for approval, or asked to correct their application, works on that first.
  if ((role === 'doctor' || role === 'clinic_admin') && (approvalStatus === 'pending' || approvalStatus === 'rejected')) return <Navigate to="/pending-approval" replace />;
  return <>{children}</>;
}

// Patient / pharmacy / lab home pages — only for that kind of account.
/** A phone / video consult: for the booking's doctor or patient, signed in (the page checks which). */
function SignedIn({ children }: { children: React.ReactNode }) {
  const user = useAuthStore(s => s.user);
  const here = useLocation();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(here.pathname)}`} replace />;
  return <>{children}</>;
}

function PortalOnly({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const user = useAuthStore(s => s.user);
  const sessionExpired = useAuthStore(s => s.sessionExpired);
  const isDemo = useAuthStore(s => s.isDemo);
  const here = useLocation();
  // Signed out on the server (password reset, blocked, 30 days unused): back to sign in.
  useEffect(() => { if (sessionExpired && !isDemo) useAuthStore.getState().logout(); }, [sessionExpired, isDemo]);
  if (!user || (sessionExpired && !isDemo)) {
    // Remember where they were going (e.g. "Consult now"), so sign-in brings them back there.
    const next = here.pathname + here.search;
    const back = next !== `/${roles[0] === 'patient' ? 'patient' : 'partner'}` ? `&next=${encodeURIComponent(next)}` : '';
    return <Navigate to={`/login?as=${roles[0]}${back}`} replace />;
  }
  if (!roles.includes(user.role)) return <Navigate to={isPortalRole(user.role) ? portalHome(user.role) : '/app'} replace />;
  return <>{children}</>;
}

/**
 * "Consult a doctor" (/patient/ask). With CRM → Settings → "Patients fill the consult form before signing in"
 * on, a signed-out visitor sees the form and signs in at its last step. Off, or for links that need the
 * account (live status, change an earlier request): sign in first, as before.
 */
function ConsultGate({ children }: { children: React.ReactNode }) {
  const user = useAuthStore(s => s.user);
  const sessionExpired = useAuthStore(s => s.sessionExpired);
  const isDemo = useAuthStore(s => s.isDemo);
  const here = useLocation();
  const settings = useAppSettings();
  const q = new URLSearchParams(here.search);
  const guest = !user && !sessionExpired && !q.get('watch') && !q.get('from');
  const known = appSettingsKnown();
  // Not loaded on this device yet: wait for it once. If it can't load, sign-in first (as before).
  const [tried, setTried] = useState(false);
  useEffect(() => { if (guest && !known) void loadAppSettings().finally(() => setTried(true)); }, [guest, known]);
  if (guest && !known && !tried) return <div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>;
  // The same element for a guest and a signed-in patient, so signing in at the last step keeps the form as it is.
  const patient = !!user && user.role === 'patient' && !(sessionExpired && !isDemo);
  if (patient || (guest && settings.guestConsult && !isDemo)) return <>{children}</>;
  return <PortalOnly roles={['patient']}>{children}</PortalOnly>;
}

// Redirect to the correct home page based on role
function RoleIndex() {
  const { user } = useAuthStore();
  if (user?.role === 'receptionist') return <Navigate to="/app/reception" replace />;
  if (user?.role === 'nurse')        return <Navigate to="/app/dashboard" replace />;
  if (user?.role === 'labtech')      return <Navigate to="/app/labtech" replace />;
  if (user?.role === 'pharmacist')   return <Navigate to="/app/pharmacy" replace />;
  if (user?.role === 'billing')      return <Navigate to="/app/billing" replace />;
  if (user?.role === 'admin')        return <Navigate to="/app/staff" replace />;
  if (user?.role === 'superadmin')   return <Navigate to="/crm" replace />;
  return <Navigate to="/app/dashboard" replace />;
}

// A lab tech works from the lab's work list: no patient list, no patient pages,
// no consultations or bills. Anything else under /app opens the work list.
// (The server refuses those records to lab techs too.)
const LABTECH_PAGES = ['/app/labtech', '/app/results', '/app/clinic-partners', '/app/profile', '/app/feedback', '/app/invite', '/app/alerts'];
function LabtechScope({ children }: { children: React.ReactNode }) {
  const role = useAuthStore(s => s.user?.role);
  const { pathname } = useLocation();
  if (role === 'labtech' && pathname !== '/app' && pathname !== '/app/' && !LABTECH_PAGES.some(p => pathname === p || pathname.startsWith(`${p}/`))) {
    return <Navigate to="/app/labtech" replace />;
  }
  return <>{children}</>;
}

// Block receptionist from doctor-only pages
function DoctorOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  if (user?.role === 'receptionist') return <Navigate to="/app/reception" replace />;
  return <>{children}</>;
}

// Examining, prescribing and rounds are for doctors. The hospital admin, nurses
// and desk staff land on the patient's page instead (view, ask a specialist, transfer).
function ClinicalOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  const { patientId, id } = useParams();
  if (user && user.role !== 'doctor' && user.role !== 'clinic_admin') {
    const pid = patientId ?? id;
    return <Navigate to={pid ? `/app/patients/${pid}` : '/app/patients'} replace />;
  }
  return <>{children}</>;
}

// Superadmin-only guard — any non-superadmin hitting /app/admin gets redirected
function SuperAdminOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuthStore();
  if (user?.role !== 'superadmin') return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
}

/**
 * Doctor pages are also served on www.vyasaa.com/dr/… (the website borrows them).
 * Anything else a visitor moves to from there — Phone consult, Sign in, Book — lives on
 * app.vyasaa.com, where their sign-in is kept and a refresh works: go there.
 */
function StayOnApp() {
  const loc = useLocation();
  useEffect(() => {
    const h = window.location.hostname;
    if ((h === 'www.vyasaa.com' || h === 'vyasaa.com') && !loc.pathname.startsWith('/dr/')) {
      window.location.replace(`https://app.vyasaa.com${loc.pathname}${loc.search}${loc.hash}`);
    }
  }, [loc]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <StayOnApp />
      <IncomingCall />
      <AnalyticsTracker />
      <ReferralLinkClaimer />
      <PWAUpdateBanner />
      {/* The phone / video call lives above the pages, so it carries on whatever page is open or loading. */}
      <CallProvider>
      <Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/call/:room" element={<SignedIn><Suspense fallback={<Spinner />}><CallPage /></Suspense></SignedIn>} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/pending-approval" element={<Suspense fallback={null}><PendingApprovalPage /></Suspense>} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/r/:code" element={<Suspense fallback={<Spinner />}><InviteLandingPage /></Suspense>} />
          {/* The clinic's WhatsApp sign-in link for a patient */}
          <Route path="/p/:token" element={<Suspense fallback={<Spinner />}><PatientLinkPage /></Suspense>} />
          {/* A health card's QR (emergency page) and a records link the patient made: open to anyone with the link. */}
          <Route path="/health-card/:token" element={<Suspense fallback={<Spinner />}><EmergencyCardPage /></Suspense>} />
          <Route path="/shared/:token" element={<Suspense fallback={<Spinner />}><SharedRecordsPage /></Suspense>} />
          <Route path="/rx/:token" element={<Suspense fallback={<Spinner />}><RxLinkPage /></Suspense>} />
          <Route path="/v/:token" element={<Suspense fallback={<Spinner />}><ReadingsSummaryPage /></Suspense>} />
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/book/:clinicId" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PublicBookingPage /></Suspense>} />
          <Route path="/org-register" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><OrgRegisterPage /></Suspense>} />
          <Route path="/dr/:slug" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><DoctorPublicPage /></Suspense>} />
          <Route path="/doctors" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><DoctorsDirectoryPage /></Suspense>} />

          <Route path="/signup/patient" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PatientSignupPage /></Suspense>} />
          <Route path="/signup/pharmacy" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PartnerSignupPage kind="pharmacy" /></Suspense>} />
          <Route path="/go/:token" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><LoginLinkPage /></Suspense>} />
          <Route path="/partner-invite/:token" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PartnerJoinPage /></Suspense>} />
          <Route path="/signup/lab" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PartnerSignupPage kind="lab" /></Suspense>} />
          <Route path="/forgot-password" element={<Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><ForgotPasswordPage /></Suspense>} />
          <Route path="/patient" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PatientHomePage /></Suspense></PortalOnly>} />
          <Route path="/patient/records" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PatientRecordsPage /></Suspense></PortalOnly>} />
          <Route path="/patient/readings" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><ReadingsPage /></Suspense></PortalOnly>} />
          <Route path="/patient/card" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><HealthCardPage /></Suspense></PortalOnly>} />
          <Route path="/patient/orders" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PatientOrdersPage /></Suspense></PortalOnly>} />
          <Route path="/patient/ask" element={<ConsultGate><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><AskDoctorsPage /></Suspense></ConsultGate>} />
          <Route path="/patient/book" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><BookDoctorPage /></Suspense></PortalOnly>} />
          <Route path="/patient/invite" element={<PortalOnly roles={['patient']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PatientInvitePage /></Suspense></PortalOnly>} />
          <Route path="/partner" element={<PortalOnly roles={['pharmacy', 'lab']}><Suspense fallback={<div className="flex items-center justify-center h-screen"><Loader2 className="w-10 h-10 animate-spin text-teal-500" /></div>}><PartnerLayout /></Suspense></PortalOnly>}>
            <Route index element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerDashboard /></Suspense>} />
            <Route path="orders" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerOrdersPage /></Suspense>} />
            <Route path="profile" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerProfilePage /></Suspense>} />
            <Route path="stock" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerStockPage /></Suspense>} />
            <Route path="indents" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerIndentsPage /></Suspense>} />
            <Route path="tests" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerTestsPage /></Suspense>} />
            <Route path="billing" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerBillingPage /></Suspense>} />
            <Route path="invite" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerInvitePage /></Suspense>} />
            <Route path="analytics" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerAnalyticsPage /></Suspense>} />
            <Route path="setup" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerSetupPage /></Suspense>} />
            <Route path="doctors" element={<Suspense fallback={<div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}><PartnerDoctorsPage /></Suspense>} />
          </Route>

          {/* Super admin's own workspace (CRM) — its own layout, outside the clinic app. */}
          <Route path="/crm" element={<StaffOnly><RequireAuth><SuperAdminOnly><Suspense fallback={<Spinner />}><CrmShell /></Suspense></SuperAdminOnly></RequireAuth></StaffOnly>}>
            <Route index element={<Suspense fallback={<Spinner />}><CrmOverview /></Suspense>} />
            <Route path="people" element={<Suspense fallback={<Spinner />}><CrmPeople /></Suspense>} />
            <Route path="approvals" element={<Suspense fallback={<Spinner />}><CrmApprovals /></Suspense>} />
            <Route path="live" element={<Suspense fallback={<Spinner />}><CrmLive /></Suspense>} />
            <Route path="visitors" element={<Suspense fallback={<Spinner />}><CrmVisitors /></Suspense>} />
            <Route path="places" element={<Suspense fallback={<Spinner />}><CrmPlaces /></Suspense>} />
            <Route path="clinics" element={<Suspense fallback={<Spinner />}><CrmClinics /></Suspense>} />
            <Route path="health" element={<Suspense fallback={<Spinner />}><CrmHealth /></Suspense>} />
            <Route path="settings" element={<Suspense fallback={<Spinner />}><CrmSettings /></Suspense>} />
            <Route path="popups" element={<Suspense fallback={<Spinner />}><CrmPopups /></Suspense>} />
            <Route path="followups" element={<Suspense fallback={<Spinner />}><CrmFollowups /></Suspense>} />
            <Route path="signups" element={<Suspense fallback={<Spinner />}><CrmSignups /></Suspense>} />
            <Route path="campaigns" element={<Suspense fallback={<Spinner />}><CrmCampaigns /></Suspense>} />
            <Route path="campaigns/:id" element={<Suspense fallback={<Spinner />}><CrmCampaign /></Suspense>} />
          </Route>

          <Route path="/app" element={<StaffOnly><RequireAuth><LabtechScope><AppLayout /></LabtechScope></RequireAuth></StaffOnly>}>
            {/* Role-aware home redirect */}
            <Route index element={<RoleIndex />} />

            {/* Receptionist portal */}
            <Route path="reception" element={<Suspense fallback={<Spinner />}><ReceptionistDashboard /></Suspense>} />
            <Route path="collect-payment" element={<Suspense fallback={<Spinner />}><ReceptionistDashboard /></Suspense>} />

            {/* Doctor / shared */}
            <Route path="dashboard" element={<Suspense fallback={<Spinner />}><DoctorOnly><DashboardPage /></DoctorOnly></Suspense>} />
            <Route path="patients" element={<Suspense fallback={<Spinner />}><PatientListPage /></Suspense>} />
            {/* Opening by Vyasa Health ID (card scan, the card's emergency page, the top search) lands here. */}
            <Route path="connect" element={<Suspense fallback={<Spinner />}><PatientListPage /></Suspense>} />
            <Route path="patients/:id" element={<Suspense fallback={<Spinner />}><PatientDetailPage /></Suspense>} />
            <Route path="queue" element={<Suspense fallback={<Spinner />}><OPDQueuePage /></Suspense>} />
            <Route path="alerts" element={<Suspense fallback={<Spinner />}><AlertsPage /></Suspense>} />

            {/* Nurse */}
            <Route path="nurse-patients" element={<Suspense fallback={<Spinner />}><NursePatientsPage /></Suspense>} />
            <Route path="vitals" element={<Suspense fallback={<Spinner />}><VitalsPage /></Suspense>} />
            <Route path="mar" element={<Suspense fallback={<Spinner />}><NurseMARPage /></Suspense>} />
            <Route path="notes" element={<Suspense fallback={<Spinner />}><NurseNotesPage /></Suspense>} />

            {/* Doctor extended */}
            <Route path="prescriptions" element={<Suspense fallback={<Spinner />}><PrescriptionsPage /></Suspense>} />
            <Route path="labs" element={<Suspense fallback={<Spinner />}><LabOrdersPage /></Suspense>} />
            <Route path="admit" element={<Suspense fallback={<Spinner />}><AdmitPage /></Suspense>} />
            <Route path="discharge" element={<Suspense fallback={<Spinner />}><ClinicalOnly><DischargePage /></ClinicalOnly></Suspense>} />
            <Route path="network" element={<Suspense fallback={<Spinner />}><NetworkPage /></Suspense>} />
            <Route path="referrals" element={<Suspense fallback={<Spinner />}><ReferralsPage /></Suspense>} />
            <Route path="invite" element={<Suspense fallback={<Spinner />}><InvitePage /></Suspense>} />
            <Route path="plans" element={<Suspense fallback={<Spinner />}><PlansPage /></Suspense>} />
            <Route path="analytics" element={<Suspense fallback={<Spinner />}><AnalyticsPage /></Suspense>} />
            <Route path="profile" element={<Suspense fallback={<Spinner />}><ProfilePage /></Suspense>} />
            <Route path="feedback" element={<Suspense fallback={<Spinner />}><FeedbackPage /></Suspense>} />
            <Route path="consult/:patientId" element={<Suspense fallback={<Spinner />}><ClinicalOnly><ConsultPage /></ClinicalOnly></Suspense>} />
            <Route path="round/:id" element={<Suspense fallback={<Spinner />}><ClinicalOnly><RoundPage /></ClinicalOnly></Suspense>} />
            <Route path="pad-settings" element={<Suspense fallback={<Spinner />}><PadSettingsPage /></Suspense>} />
            <Route path="settings" element={<Suspense fallback={<Spinner />}><SettingsPage /></Suspense>} />
            <Route path="schedule" element={<Navigate to="/app/bookings?view=schedule" replace />} />
            <Route path="bookings" element={<Suspense fallback={<Spinner />}><BookingRequestsPage /></Suspense>} />
            <Route path="admin" element={<Suspense fallback={<Spinner />}><SuperAdminOnly><SuperAdminPage /></SuperAdminOnly></Suspense>} />

            {/* Pharmacy */}
            <Route path="pharmacy" element={<Suspense fallback={<Spinner />}><PharmacyPage /></Suspense>} />
            <Route path="team" element={<Suspense fallback={<Spinner />}><TeamPage /></Suspense>} />
            <Route path="clinics" element={<Suspense fallback={<Spinner />}><ClinicsPage /></Suspense>} />
            <Route path="partners" element={<Suspense fallback={<Spinner />}><PartnersPage /></Suspense>} />
            <Route path="clinic-partners" element={<Suspense fallback={<Spinner />}><ClinicPartnersPage /></Suspense>} />
            <Route path="inventory" element={<Suspense fallback={<Spinner />}><ClinicPartnersPage /></Suspense>} />

            {/* Lab */}
            <Route path="labtech" element={<Suspense fallback={<Spinner />}><LabTestsPage /></Suspense>} />
            <Route path="results" element={<Suspense fallback={<Spinner />}><LabTestsPage /></Suspense>} />

            {/* Org staff management */}
            {/* The old staff details page: everything is in My Team now. */}
            <Route path="org/staff" element={<Navigate to="/app/team" replace />} />

            {/* Admin */}
            <Route path="staff" element={<Suspense fallback={<Spinner />}><StaffPage /></Suspense>} />
            <Route path="beds" element={<Suspense fallback={<Spinner />}><BedsPage /></Suspense>} />
            <Route path="integration" element={<Suspense fallback={<Spinner />}><PlaceholderPage title="Integration" /></Suspense>} />
            <Route path="audit" element={<Suspense fallback={<Spinner />}><PlaceholderPage title="Audit Log" /></Suspense>} />
            <Route path="workload" element={<Suspense fallback={<Spinner />}><PlaceholderPage title="Workload" /></Suspense>} />

            {/* Billing */}
            <Route path="billing" element={<Suspense fallback={<Spinner />}><BillingPage /></Suspense>} />
            <Route path="bills" element={<Navigate to="/app/billing" replace />} />

            {/* Receptionist */}
            <Route path="register" element={<Suspense fallback={<Spinner />}><RegisterPatientPage /></Suspense>} />
            <Route path="rx-view" element={<Suspense fallback={<Spinner />}><PrescriptionViewerPage /></Suspense>} />

            {/* Patient portal */}
            <Route path="patient-rx" element={<Suspense fallback={<Spinner />}><PlaceholderPage title="My Prescriptions" /></Suspense>} />
            <Route path="patient-discharge" element={<Suspense fallback={<Spinner />}><PlaceholderPage title="Discharge Summary" /></Suspense>} />
          </Route>
          {/* Any other address: get the newest version (it may be a newer page), else say it isn't here. */}
          <Route path="*" element={<Suspense fallback={<Spinner />}><NotFoundPage /></Suspense>} />
        </Routes>
      </Suspense>
      </CallProvider>
    </BrowserRouter>
  );
}
