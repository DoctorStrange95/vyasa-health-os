import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { AppFooter } from './AppFooter';
import { MobileBottomNav } from './MobileBottomNav';
import { ToastContainer } from '@/components/ui/Toast';
import { QuickRegisterModal } from '@/components/QuickRegisterModal';
import { QuickRxModal } from '@/components/QuickRxModal';
import { ConsentModal } from '@/components/ConsentModal';
import { PullToRefresh } from '@/components/PullToRefresh';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { usePadStore } from '@/store/usePadStore';
import { connectSocket } from '@/lib/socket';
import { IncomingCareRequest } from '@/components/doctor/IncomingCareRequest';
import { TempPasswordNotice } from '@/components/staff/TempPasswordNotice';
import { PaymentAlerts } from '@/components/doctor/PaymentAlerts';
import { cn } from '@/lib/utils';
import { PushPrompt } from '@/components/PushPrompt';
import { SoundPrompt } from '@/components/SoundPrompt';
import { armRinger, ringUntilSeen } from '@/lib/ringer';
import { onRealtime } from '@/lib/socket';
import { WardOrderAlert } from '@/components/ipd/WardOrderAlert';
import { useCompactChrome } from '@/store/useCompactChrome';

export function AppLayout() {
  const { sidebarCollapsed, mobileSidebarOpen, closeMobileSidebar, quickRegisterOpen, quickRxModalOpen } = useAppStore();
  const { user, isDemo, sessionExpired } = useAuthStore();
  const recoverable = useAppStore(s => s.recoverable);
  const outboxCount = useAppStore(s => s.outbox.length);
  // Phones, writing a consult note and scrolling down: the top bar and alerts bar step aside (see ConsultPage).
  const compactChrome = useCompactChrome(s => s.compact);
  const recoverUnsynced = useAppStore(s => s.recoverUnsynced);
  const dismissRecoverable = useAppStore(s => s.dismissRecoverable);
  const syncClinicsFromApi = usePadStore(s => s.syncClinicsFromApi);
  const syncPadFromApi = usePadStore(s => s.syncPadFromApi);
  const refreshAppointments = useAppStore(s => s.refreshAppointments);
  const location = useLocation();

  // Hydrate clinics, pad settings, and appointments (incl. today's pending bookings) on login
  useEffect(() => {
    syncClinicsFromApi();
    syncPadFromApi();
    refreshAppointments();
  }, [syncClinicsFromApi, syncPadFromApi, refreshAppointments]);

  // Connect socket as soon as user is authenticated so real-time events
  // (vitals, chat, patient status) start flowing immediately — not just when
  // the user navigates to a specific page.
  useEffect(() => {
    if (!user || isDemo) return;
    connectSocket();
    // patient_status_change — emitted by backend when a patient's status/priority changes.
    // Merge into the store so the doctor's patient list reflects it without a page refresh.
    const onStatusChange = (data: { patientId: string; status?: string; priority?: string }) => {
      const { patients, setPatients } = useAppStore.getState();
      if (!data?.patientId) return;
      const updated = patients.map(p =>
        p.id === data.patientId
          ? { ...p, ...(data.status && { status: data.status as never }), ...(data.priority && { priority: data.priority as never }) }
          : p
      );
      setPatients(updated);
    };
    // The connection stays for the whole visit (calls and alerts use it outside this layout too);
    // it closes on sign-out (lib/socket).
    return onRealtime('patient_status_change', onStatusChange);
  }, [user?.id, isDemo]);

  // Loud ring for a new booking while Vyasa is open (sound unlocks on the first tap).
  useEffect(() => {
    if (!user || isDemo || !['doctor', 'clinic_admin', 'receptionist', 'clinic_manager'].includes(user.role)) return;
    armRinger();
    return onRealtime<{ type?: string }>('notification', d => {
      if (d?.type === 'booking_request') ringUntilSeen('booking', 'New booking request', 30);
    });
  }, [user?.id, user?.role, isDemo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Roles that get a mobile bottom nav
  const hasMobileBottomNav = user && ['doctor', 'clinic_admin', 'nurse'].includes(user.role);

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <ConsentModal />
      {/* A patient nearby asking for a doctor pops up wherever the doctor is */}
      {/* …and at the clinic's front desk, which can give the patient a time with the doctor */}
      {!isDemo && ['doctor', 'clinic_admin', 'receptionist', 'clinic_manager'].includes(user?.role ?? '') && <IncomingCareRequest />}
      {!isDemo && (user?.role === 'doctor' || user?.role === 'clinic_admin') && <PaymentAlerts />}
      {/* A doctor's new ward medicine / test pops up in the hospital's pharmacy and lab */}
      {!isDemo && (user?.role === 'pharmacist' || user?.role === 'labtech') && <WardOrderAlert />}
      {/* Mobile sidebar backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={closeMobileSidebar}
        />
      )}

      <Sidebar />

      <div
        className={cn(
          'flex flex-col flex-1 min-w-0 transition-all duration-200',
          // Desktop: offset by sidebar width
          'lg:ml-60',
          sidebarCollapsed && 'lg:ml-16'
        )}
      >
        <div className={cn(compactChrome && 'hidden')}><Topbar /></div>
        {!isDemo && user && user.role !== 'superadmin' && (
          <>
            <TempPasswordNotice />
            <div className={cn('px-4 pt-3 lg:px-6', compactChrome && 'hidden')}><PushPrompt audience={user.role === 'doctor' || user.role === 'clinic_admin' ? 'doctor' : 'staff'} /></div>
            {['doctor', 'clinic_admin', 'receptionist', 'clinic_manager'].includes(user.role) && <div className="px-4 pt-3 lg:px-6"><SoundPrompt /></div>}
          </>
        )}
        {!isDemo && recoverable.length > 0 && (
          <div className="bg-teal-50 border-b border-teal-300 px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <span className="font-medium text-teal-900">
              {recoverable.length} record{recoverable.length > 1 ? 's' : ''} on this device{' '}
              {recoverable.length > 1 ? 'are' : 'is'} not in your account yet.
            </span>
            <button
              onClick={() => { void recoverUnsynced(); }}
              className="font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-md px-3 py-1"
            >
              Upload now
            </button>
            <button
              onClick={dismissRecoverable}
              className="text-teal-800 underline underline-offset-2 hover:text-teal-600"
            >
              Not now
            </button>
          </div>
        )}
        {!isDemo && outboxCount > 0 && (
          <div className="bg-slate-100 border-b border-slate-300 px-4 py-2 text-sm text-slate-700">
            {outboxCount} record{outboxCount > 1 ? 's' : ''} waiting to sync — retrying automatically.
          </div>
        )}
        {sessionExpired && !isDemo && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <span className="font-medium text-amber-900">
              Your session ended — new records are saving to this device only.
            </span>
            <a
              href="/login"
              className="font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700"
            >
              Sign in again to sync
            </a>
          </div>
        )}
        <PullToRefresh>
          {/* Extra bottom padding on mobile so content clears the bottom nav */}
          <div
            key={location.pathname}
            // The floating nav is ~72px tall plus its own safe-area inset, so
            // pb-20 left the last row sitting under it. pb-28 clears it.
            className={cn('p-4 md:p-5 min-h-full animate-page-enter', hasMobileBottomNav && 'pb-28 lg:pb-5')}
          >
            <Outlet />
          </div>
        </PullToRefresh>
        <AppFooter />
      </div>

      <MobileBottomNav />
      <ToastContainer />
      {quickRegisterOpen && <QuickRegisterModal />}
      {quickRxModalOpen && <QuickRxModal />}
    </div>
  );
}
