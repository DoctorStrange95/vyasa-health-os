import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { MessageSquare, Building2, Activity, Footprints, BellRing, HeartPulse, LayoutDashboard, LayoutGrid, LogOut, MapPin, Megaphone, Search, Settings, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { approvalsApi } from '@/lib/crm';
import { useAuthStore } from '@/store/useAuthStore';

const NAV = [
  { to: '/crm', label: 'Overview', Icon: LayoutGrid, end: true },
  { to: '/crm/live', label: 'Live', Icon: Activity },
  { to: '/crm/visitors', label: 'Visitors', Icon: Footprints },
  { to: '/crm/people', label: 'People', Icon: Users },
  { to: '/crm/approvals', label: 'Approvals', Icon: ShieldCheck },
  { to: '/crm/clinics', label: 'Clinics', Icon: Building2 },
  { to: '/crm/places', label: 'Places', Icon: MapPin },
  { to: '/crm/followups', label: 'Follow-ups', Icon: BellRing },
  { to: '/crm/campaigns', label: 'Campaigns', Icon: Megaphone },
  { to: '/crm/popups', label: 'Popups', Icon: MessageSquare },
  { to: '/crm/signups', label: 'Patient sign-ups', Icon: UserPlus },
  { to: '/crm/health', label: 'Health', Icon: HeartPulse },
  { to: '/crm/settings', label: 'Settings', Icon: Settings },
];

/**
 * The super admin's workspace (CRM): its own layout — a dark rail, a search
 * that finds anyone, and the screens to understand and look after every user.
 */
export default function CrmShell() {
  const { user, logout } = useAuthStore();
  const here = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [waiting, setWaiting] = useState(0);
  // How many are waiting for approval — refreshed as you move around.
  useEffect(() => {
    let alive = true;
    approvalsApi.count().then(r => { if (alive) setWaiting(r.pending); }).catch(() => {});
    return () => { alive = false; };
  }, [here.pathname]);
  return (
    <div className="min-h-screen bg-[#f6f7fb] flex">
      <aside className="hidden md:flex w-60 flex-none flex-col bg-[#0b1324] text-slate-300 sticky top-0 h-screen">
        <div className="px-5 py-5 flex items-center gap-2.5">
          <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          <div><div className="text-white font-extrabold tracking-wide leading-none">VYASA</div><div className="text-[11px] text-teal-300 font-semibold mt-0.5">Command centre</div></div>
        </div>
        <nav className="px-3 space-y-0.5 flex-1" aria-label="CRM">
          {NAV.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn('flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
                isActive ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white hover:bg-white/5')}>
              <Icon className="w-4 h-4" /> <span className="flex-1">{label}</span>
              {to === '/crm/approvals' && waiting > 0 && <span className="text-[11px] font-bold rounded-full bg-amber-400 text-slate-900 px-1.5 min-w-[20px] text-center">{waiting}</span>}
            </NavLink>
          ))}
          <div className="pt-4 mt-4 border-t border-white/10">
            <Link to="/app/admin" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-400 hover:text-white hover:bg-white/5">
              <LayoutDashboard className="w-4 h-4" /> Classic admin
            </Link>
          </div>
        </nav>
        <div className="px-5 py-4 border-t border-white/10 text-xs">
          <div className="text-white font-semibold truncate">{user?.name}</div>
          <button type="button" onClick={() => { logout(); navigate('/login'); }} className="mt-1.5 inline-flex items-center gap-1.5 text-slate-400 hover:text-white"><LogOut className="w-3.5 h-3.5" /> Sign out</button>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 bg-[#f6f7fb]/90 backdrop-blur border-b border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
            <form className="relative flex-1 max-w-xl" onSubmit={e => { e.preventDefault(); if (q.trim()) navigate(`/crm/people?q=${encodeURIComponent(q.trim())}`); }}>
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input className="w-full rounded-2xl bg-white border border-slate-200 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                placeholder="Find anyone — name, phone, email, clinic, pharmacy…" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a person" />
            </form>
            {/* Phone: the sections as tabs */}
            <nav className="md:hidden flex gap-1 overflow-x-auto" aria-label="CRM">
              {NAV.map(({ to, label, end }) => (
                <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold', isActive ? 'bg-slate-900 text-white' : 'text-slate-600')}>{label}{to === '/crm/approvals' && waiting > 0 ? ` · ${waiting}` : ''}</NavLink>
              ))}
            </nav>
          </div>
        </header>
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          {/* Re-open the view when its address changes (e.g. a new search). */}
          <Outlet key={here.pathname + here.search} />
        </main>
      </div>
    </div>
  );
}
