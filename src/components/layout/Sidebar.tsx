import { useState } from 'react';
import { useAuthStore, subscriptionIsActive, mayPay } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { cn } from '@/lib/utils';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Handshake, MapPin, LayoutDashboard, Users, UserPlus, Pill, FlaskConical, Bell, LogOut, FileText, ListOrdered, Network, User, Activity, ClipboardList, Package, TestTube, DollarSign, Receipt, UserCheck, BedDouble, BarChart3, ScrollText, Settings2, CalendarDays, ClipboardCheck, ShieldCheck, MessageSquare, Building2, HelpCircle, ChevronDown, Menu, X, ArrowRightLeft, Zap, Contact, Gift,
} from 'lucide-react';
import type { Role } from '@/types';
import { PaywallModal } from '@/components/PaywallModal';
import { useAppSettings } from '@/hooks/useAppSettings';
import { freeUntilShort } from '@/lib/appSettings';
import { practiceLabel } from '@/lib/practiceLabel';
import { usePadStore } from '@/store/usePadStore';

interface NavItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  to: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
  /** Part of Vyasa Pro: a small PRO tag beside the heading (free during prelaunch). */
  pro?: boolean;
}

// ─── Navigation groups by role ────────────────────────────────────────────────

const CLINIC_ADMIN_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard',        to: '/app/dashboard' },
      { icon: ListOrdered,     label: "Today's OPD",      to: '/app/queue' },
      { icon: Users,           label: 'My Patients',      to: '/app/patients' },
    ],
  },
  {
    label: 'Consultation',
    items: [
      { icon: ClipboardCheck,  label: 'Booking Requests', to: '/app/bookings' },
      { icon: Pill,            label: 'Prescriptions',    to: '/app/prescriptions' },
      { icon: FlaskConical,    label: 'Lab Orders',       to: '/app/labs' },
      { icon: ArrowRightLeft,  label: 'Referrals',        to: '/app/referrals' },
    ],
  },
  {
    // Everything for running a clinic, in one place.
    label: 'My Clinic',
    pro: true,
    items: [
      { icon: UserCheck,       label: 'My Team',          to: '/app/team' },
      { icon: Building2,       label: 'Pharmacy & Lab',   to: '/app/clinic-partners' },
      { icon: DollarSign,      label: 'Billing',          to: '/app/billing' },
      { icon: MapPin,          label: 'Clinics & branches', to: '/app/settings?tab=clinics' },
    ],
  },
  {
    label: 'More',
    items: [
      { icon: BarChart3,       label: 'Analytics',        to: '/app/analytics' },
      { icon: Settings2,       label: 'Settings',         to: '/app/settings' },
    ],
  },
];

const CLINIC_MANAGER_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard',        to: '/app/dashboard' },
      { icon: CalendarDays,    label: 'Appointments',     to: '/app/schedule' },
      { icon: Users,           label: 'Patients',         to: '/app/patients' },
      { icon: ClipboardCheck,  label: 'Booking Requests', to: '/app/bookings' },
    ],
  },
  {
    label: 'My Clinic',
    pro: true,
    items: [
      { icon: UserCheck,       label: 'My Team',          to: '/app/team' },
      { icon: Building2,       label: 'Pharmacy & Lab',   to: '/app/clinic-partners' },
      { icon: BedDouble,       label: 'Beds & Wards',     to: '/app/beds' },
      { icon: DollarSign,      label: 'Billing',          to: '/app/billing' },
    ],
  },
  {
    label: 'More',
    items: [
      { icon: BarChart3,       label: 'Analytics',        to: '/app/analytics' },
      { icon: Building2,       label: 'Organisation',     to: '/app/settings' },
    ],
  },
];

const DOCTOR_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard',   to: '/app/dashboard' },
      { icon: ListOrdered,     label: 'OPD Queue',   to: '/app/queue' },
      { icon: Users,           label: 'My Patients', to: '/app/patients' },
    ],
  },
  {
    label: 'Consultation',
    items: [
      { icon: Pill,            label: 'Prescriptions',    to: '/app/prescriptions' },
      { icon: FlaskConical,    label: 'Lab Orders',       to: '/app/labs' },
      { icon: ArrowRightLeft,  label: 'Referrals',        to: '/app/referrals' },
      { icon: BedDouble,       label: 'Admit patient',    to: '/app/admit' },
      { icon: FileText,        label: 'Discharge',        to: '/app/discharge' },
      { icon: Bell,            label: 'Alerts',           to: '/app/alerts' },
    ],
  },
  {
    label: 'More',
    items: [
      { icon: Network,   label: 'Dr. Network',    to: '/app/network' },
      { icon: DollarSign, label: 'Billing',       to: '/app/billing' },
      { icon: BarChart3, label: 'Analytics',      to: '/app/analytics' },
      { icon: BedDouble, label: 'Beds & Wards',   to: '/app/beds' },
      { icon: Building2, label: 'Pharmacy & Lab', to: '/app/clinic-partners' },
      { icon: Settings2, label: 'Rx Pad Settings', to: '/app/pad-settings' },
    ],
  },
];

const NURSE_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      { icon: LayoutDashboard, label: 'Home',           to: '/app/dashboard' },
      { icon: Users,           label: 'My Patients',    to: '/app/nurse-patients' },
      { icon: BedDouble,       label: 'Beds & Wards',   to: '/app/beds' },
    ],
  },
  {
    label: 'Clinical',
    items: [
      { icon: Activity,      label: 'Vitals Entry',   to: '/app/vitals' },
      { icon: ClipboardList, label: 'Medication MAR', to: '/app/mar' },
      { icon: ScrollText,    label: 'Nursing Notes',  to: '/app/notes' },
      { icon: FlaskConical,  label: 'Lab Orders',     to: '/app/labs' },
    ],
  },
];

const RECEPTIONIST_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard',        to: '/app/reception' },
      { icon: UserCheck,       label: 'Register Patient', to: '/app/register' },
      { icon: CalendarDays,    label: 'Appointments',     to: '/app/queue' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { icon: ClipboardCheck, label: 'Prescriptions',    to: '/app/rx-view' },
      { icon: DollarSign,     label: 'Collect Payment',  to: '/app/collect-payment' },
      { icon: Receipt,        label: 'Patient Bills',    to: '/app/billing' },
      { icon: BedDouble,      label: 'Beds & Wards',     to: '/app/beds' },
      { icon: Bell,           label: 'Booking Requests', to: '/app/bookings' },
    ],
  },
];

const SUPERADMIN_GROUPS: NavGroup[] = [
  {
    label: 'Admin',
    items: [
      { icon: ShieldCheck,     label: 'Approvals & Users', to: '/app/admin' },
      { icon: Contact,         label: 'CRM',               to: '/crm' },
      { icon: LayoutDashboard, label: 'Dashboard',          to: '/app/dashboard' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { icon: Users,     label: 'Patients',   to: '/app/patients' },
      { icon: BarChart3, label: 'Analytics',  to: '/app/analytics' },
      { icon: Settings2, label: 'Settings',   to: '/app/settings' },
    ],
  },
];

/** Everyone except the super admin can invite people to Vyasa. Doctors also grow through partner pharmacies & labs. */
const INVITE_GROUP: NavGroup = { label: 'Grow', items: [{ icon: Gift, label: 'Invite & share', to: '/app/invite' }] };
const DOCTOR_GROW_GROUP: NavGroup = { label: 'Grow', items: [{ icon: Handshake, label: 'Pharmacy & lab partners', to: '/app/partners' }, ...INVITE_GROUP.items] };
function getNavGroups(role: Role, hasClinic: boolean): NavGroup[] {
  // A solo doctor (no clinic yet) sees one step instead of clinic tools that
  // would all say "add your clinic first".
  const groups = navGroupsFor(role).map(g => (role === 'clinic_admin' && g.pro && !hasClinic
    ? { label: 'Work as a team', pro: true, items: [{ icon: UserPlus, label: 'Set up clinic & team', to: '/app/team' }] }
    : g));
  return role === 'superadmin' || groups.length === 0 ? groups : [...groups, role === 'doctor' || role === 'clinic_admin' ? DOCTOR_GROW_GROUP : INVITE_GROUP];
}
function navGroupsFor(role: Role): NavGroup[] {
  switch (role) {
    case 'clinic_admin':    return CLINIC_ADMIN_GROUPS;
    case 'clinic_manager':  return CLINIC_MANAGER_GROUPS;
    case 'doctor':          return DOCTOR_GROUPS;
    case 'nurse':           return NURSE_GROUPS;
    case 'receptionist':    return RECEPTIONIST_GROUPS;
    case 'superadmin':      return SUPERADMIN_GROUPS;
    case 'pharmacist':      return [{ label: 'Main', items: [{ icon: Pill, label: 'Prescriptions', to: '/app/pharmacy' }, { icon: Package, label: 'Clinic Pharmacy', to: '/app/clinic-partners' }] }];
    case 'labtech':         return [{ label: 'Main', items: [{ icon: TestTube, label: 'Tests to do', to: '/app/labtech' }, { icon: FlaskConical, label: 'Clinic Lab', to: '/app/clinic-partners' }] }];
    case 'billing':         return [{ label: 'Main', items: [{ icon: DollarSign, label: 'Billing', to: '/app/billing' }, { icon: Users, label: 'Patients', to: '/app/patients' }] }];
    case 'admin':           return [{ label: 'Main', items: [{ icon: Users, label: 'Staff', to: '/app/staff' }, { icon: BedDouble, label: 'Beds & Wards', to: '/app/beds' }, { icon: BarChart3, label: 'Analytics', to: '/app/analytics' }] }];
    default:                return [];
  }
}


export function Sidebar() {
  const { user, logout, proUntil, proPlan } = useAuthStore();
  const [showPaywall, setShowPaywall] = useState(false);
  const subscriptionActive = subscriptionIsActive(proUntil);
  const { proPaymentsEnabled, freeUntil } = useAppSettings();
  const { alerts, openQuickRegister, mobileSidebarOpen, closeMobileSidebar, sidebarCollapsed, toggleSidebar } = useAppStore();
  const location = useLocation();
  const clinicNames = usePadStore(st => st.clinics).filter(c => (c.address ?? '').trim()).map(c => c.name); // a clinic counts once it has an address (every doctor gets an empty placeholder)
  const navigate = useNavigate();
  const [profileOpen, setProfileOpen] = useState(false);

  if (!user) return null;

  const groups = getNavGroups(user.role, clinicNames.length > 0);
  const feedbackItem: NavItem = { icon: MessageSquare, label: 'Feedback', to: '/app/feedback' };
  const unackAlerts = alerts.filter(a => !a.acknowledged).length;
  const initials = user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  const isActive = (to: string) => {
    if (to.includes('?')) return (location.pathname + location.search) === to;
    if (to === '/app/settings' && location.search.includes('tab=clinics')) return false;
    return location.pathname === to || location.pathname.startsWith(to + '/');
  };

  const canRegisterPatient = (['clinic_admin', 'doctor', 'receptionist', 'clinic_manager'] as Role[]).includes(user.role);

  return (
    <>
      {/* Mobile backdrop */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={closeMobileSidebar} />
      )}

      <aside className={cn(
        // z-50 on mobile: the bottom nav is also fixed at z-40 and painted
        // later, so at equal z it covered the bottom of the open drawer —
        // exactly where Logout and Need help live. 100dvh, not 100vh, so the
        // drawer fits the visible area under mobile browser chrome.
        'fixed left-0 top-0 h-[100dvh] flex flex-col z-50 lg:z-40 transition-all duration-200',
        'bg-white border-r border-slate-100',
        sidebarCollapsed ? 'lg:w-16' : 'lg:w-60',
        'w-72',
        mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      )}>

        {/* ── Logo ── */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-slate-100">
          <img src="/logo.svg" alt="Vyasa" className="w-8 h-8 rounded-lg flex-shrink-0" />
          <div className={cn('min-w-0 flex-1', sidebarCollapsed && 'lg:hidden')}>
            <div className="font-bold text-slate-900 text-base leading-tight">Vyasa</div>
            <div className="text-teal-600 text-[10px] font-semibold">Integrated Healthcare</div>
          </div>
          {/* Mobile close */}
          <button onClick={closeMobileSidebar} className="lg:hidden text-slate-400 hover:text-slate-600 p-1">
            <X className="w-4 h-4" />
          </button>
          {/* Desktop collapse */}
          <button onClick={toggleSidebar} className="hidden lg:block text-slate-400 hover:text-slate-600 p-1 ml-auto">
            <Menu className="w-4 h-4" />
          </button>
        </div>

        {/* ── User profile card ── */}
        <div className={cn('px-3 py-3 border-b border-slate-100', sidebarCollapsed && 'lg:hidden')}>
          <button
            onClick={() => setProfileOpen(o => !o)}
            className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition-colors text-left"
          >
            <div className="w-9 h-9 rounded-full bg-teal-500 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 truncate">{user.name}</div>
              <div className="text-[11px] text-slate-500 truncate">{practiceLabel(user.role, { specialty: user.specialty, clinicNames })}</div>
            </div>
            <ChevronDown className={cn('w-3.5 h-3.5 text-slate-400 transition-transform flex-shrink-0', profileOpen && 'rotate-180')} />
          </button>
          {profileOpen && (
            <div className="mt-1 bg-slate-50 rounded-xl overflow-hidden border border-slate-100">
              <Link to="/app/profile" onClick={() => { setProfileOpen(false); closeMobileSidebar(); }}
                className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100 transition-colors">
                <User className="w-3.5 h-3.5 text-slate-400" />
                My Profile
              </Link>
              <Link to="/app/settings" onClick={() => { setProfileOpen(false); closeMobileSidebar(); }}
                className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100 transition-colors">
                <Settings2 className="w-3.5 h-3.5 text-slate-400" />
                Settings
              </Link>
            </div>
          )}
        </div>

        {/* ── Nav groups ── */}
        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-4">
          {groups.map(group => (
            <div key={group.label}>
              {!sidebarCollapsed && (
                <div className={cn('px-2 mb-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider items-center gap-1.5', group.pro ? 'flex' : 'lg:flex hidden')}>
                  {group.label}
                  {group.pro && (
                    <Link to="/app/plans" onClick={closeMobileSidebar} title={`Part of Vyasa Pro — free for you until ${freeUntilShort(freeUntil)}`}
                      className="rounded px-1.5 py-px text-[9px] font-extrabold tracking-wide bg-gradient-to-r from-amber-400 to-orange-400 text-white hover:opacity-90">
                      PRO
                    </Link>
                  )}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map(item => {
                  const active = isActive(item.to);
                  const isAlerts = item.to === '/app/alerts';
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={closeMobileSidebar}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                        active
                          ? 'bg-teal-50 text-teal-700 font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                        sidebarCollapsed && 'lg:justify-center lg:px-2',
                      )}
                    >
                      <div className="relative flex-shrink-0">
                        <item.icon className={cn('w-4.5 h-4.5', active ? 'text-teal-600' : 'text-slate-400')} />
                        {isAlerts && unackAlerts > 0 && (
                          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 rounded-full text-[9px] text-white flex items-center justify-center font-bold">
                            {unackAlerts > 9 ? '9+' : unackAlerts}
                          </span>
                        )}
                      </div>
                      <span className={cn(sidebarCollapsed && 'lg:hidden')}>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Feedback — always last */}
          <div>
            <div className="space-y-0.5">
              <Link
                to={feedbackItem.to}
                onClick={closeMobileSidebar}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                  isActive(feedbackItem.to)
                    ? 'bg-teal-50 text-teal-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                  sidebarCollapsed && 'lg:justify-center lg:px-2',
                )}
              >
                <feedbackItem.icon className="w-4.5 h-4.5 text-slate-400 flex-shrink-0" />
                <span className={cn(sidebarCollapsed && 'lg:hidden')}>{feedbackItem.label}</span>
              </Link>
            </div>
          </div>
        </nav>

        {showPaywall && <PaywallModal onClose={() => setShowPaywall(false)} />}

        {/* ── Upgrade CTA (hidden in prelaunch: everything is free until 31 December) ── */}
        {proPaymentsEnabled && !subscriptionActive && mayPay(user.role, proPlan) && (
          <div className={cn('px-3 pb-3', sidebarCollapsed && 'lg:px-2')}>
            <button
              onClick={() => { setShowPaywall(true); closeMobileSidebar(); }}
              title="Upgrade to Vyasa Pro"
              className={cn(
                'w-full flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold',
                'bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-500 hover:to-orange-500',
                'text-white transition-all shadow-sm active:scale-[0.98]',
                sidebarCollapsed && 'lg:justify-center lg:px-2',
              )}
            >
              <Zap className="w-4 h-4 flex-shrink-0" fill="white" />
              <span className={cn(sidebarCollapsed && 'lg:hidden')}>Upgrade to Pro</span>
            </button>
          </div>
        )}

        {/* ── Prelaunch: free for now — see plans ── */}
        {/* Plans are the owner's business, not the team's. */}
        {!proPaymentsEnabled && (user?.role === 'clinic_admin' || user?.role === 'clinic_manager') && (
          <div className={cn('px-3 pb-3', sidebarCollapsed && 'lg:px-2')}>
            <Link to="/app/plans" onClick={closeMobileSidebar} title="Plans"
              className={cn(
                'w-full flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold',
                'bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-500 hover:to-orange-500 text-white shadow-sm',
                sidebarCollapsed && 'lg:justify-center lg:px-2',
              )}>
              <Zap className="w-4 h-4 flex-shrink-0" fill="white" />
              <span className={cn('flex-1 text-left', sidebarCollapsed && 'lg:hidden')}>Plans</span>
              <span className={cn('text-[10px] font-semibold bg-white/25 rounded-full px-1.5 py-0.5 whitespace-nowrap', sidebarCollapsed && 'lg:hidden')}>Free till {freeUntilShort(freeUntil)}</span>
            </Link>
          </div>
        )}

        {/* ── Register Patient CTA ── */}
        {canRegisterPatient && (
          <div className={cn('px-3 pb-3', sidebarCollapsed && 'lg:px-2')}>
            <button
              onClick={() => { openQuickRegister(); closeMobileSidebar(); }}
              className={cn(
                'w-full flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-semibold',
                'bg-teal-500 hover:bg-teal-600 active:scale-[0.98] text-white transition-all shadow-sm',
                sidebarCollapsed && 'lg:justify-center lg:px-2',
              )}
            >
              <UserPlus className="w-4 h-4 flex-shrink-0" />
              <span className={cn(sidebarCollapsed && 'lg:hidden')}>+ New Patient</span>
            </button>
          </div>
        )}

        {/* ── Need help ── */}
        <div className={cn('px-3 pb-3 border-t border-slate-100 pt-3', sidebarCollapsed && 'lg:hidden')}>
          <button
            onClick={() => navigate('/app/feedback')}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 transition-colors text-left"
          >
            <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0">
              <HelpCircle className="w-4 h-4 text-slate-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-700">Need help?</div>
              <div className="text-[10px] text-slate-400">View guides & support</div>
            </div>
          </button>
        </div>

        {/* ── Logout ── */}
        <div className="px-3 pb-4 border-t border-slate-100 pt-3" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
          <button
            onClick={() => {
              // Logging out clears this device's local store. Anything that
              // never reached the server would be destroyed, so say so first.
              const { outbox, recoverable } = useAppStore.getState();
              const unsynced = outbox.length + recoverable.length;
              if (unsynced > 0 && !window.confirm(
                `${unsynced} record${unsynced > 1 ? 's' : ''} on this device ${unsynced > 1 ? 'have' : 'has'} not reached the server yet. ` +
                'Logging out will delete them from this device.\n\nSign in again instead to keep them. Log out anyway?'
              )) return;
              logout();
              closeMobileSidebar();
            }}
            className={cn(
              'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
              'text-red-500 hover:bg-red-50 hover:text-red-600',
              sidebarCollapsed && 'lg:justify-center',
            )}
          >
            <LogOut className="w-4.5 h-4.5 flex-shrink-0" />
            <span className={cn(sidebarCollapsed && 'lg:hidden')}>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
