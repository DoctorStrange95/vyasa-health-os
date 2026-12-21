import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AccountPopups } from '@/components/AccountPopups';
import { ArrowLeft, Handshake, Lock, ShieldCheck, BarChart3, BellRing, Boxes, Gift, ClipboardList, FlaskConical, Inbox, LayoutDashboard, Loader2, MoreHorizontal, ReceiptText, Store, X } from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { onRealtime } from '@/lib/socket';
import { cn } from '@/lib/utils';
import { FULFIL_LABEL, ordersApi, portalApi, shopDetailsMissing, type ActingAs, type PartnerInfo, type PartnerOrder, type PortalAccount } from '@/lib/portal';
import { PartnerContext, type PartnerCtx } from '@/lib/partnerContext';
import { PortalHeader } from '../PortalParts';
import { PushPrompt } from '@/components/PushPrompt';
import { armRinger, ringUntilSeen } from '@/lib/ringer';
import { backToMyAccount, returnSession } from '@/lib/clinicPartners';
import { partnerLinksApi } from '@/lib/doctorPartners';
import { WardOrderAlert } from '@/components/ipd/WardOrderAlert';

/** Orders already announced on this page, per signed-in account — each new one pops up once. */
const announced = new Map<number, Set<string>>();

/** A short two-note chime for a new order (silently skipped if the browser blocks sound). */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [[880, 0], [1320, 0.16]].forEach(([f, t]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.35);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.4);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch { /* no sound available */ }
}

/**
 * The pharmacy / lab app: navigation, the business details and orders shared
 * by every page, live order updates, and a pop-up (with a chime) whenever a
 * new order arrives — whichever page is open.
 */
export default function PartnerLayout() {
  const role = useAuthStore(s => s.user?.role);
  const navigate = useNavigate();
  const here = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [account, setAccount] = useState<PortalAccount | null>(null);
  const [partner, setPartner] = useState<PartnerInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [orders, setOrders] = useState<PartnerOrder[] | null>(null);
  const [ordersError, setOrdersError] = useState('');
  const [alerts, setAlerts] = useState<PartnerOrder[]>([]);
  const [actingAs, setActingAs] = useState<ActingAs | null>(null);

  useEffect(() => {
    let alive = true;
    portalApi.me().then(m => {
      if (!alive) return;
      setAccount(m.account); setPartner(m.partner ?? null); setActingAs(m.actingAs ?? null);
      useAuthStore.setState({ approvalStatus: m.account.approvalStatus as 'approved' | 'pending' });
    }).catch(e => { if (alive) setLoadError(e instanceof Error ? e.message : 'Could not load your account'); });
    return () => { alive = false; };
  }, []);

  // Waiting for the licence check still works — shown as Unverified. Rejected / blocked can't.
  const refreshAccount = useCallback(async () => {
    try { const m = await portalApi.me(); setAccount(m.account); setPartner(m.partner ?? null); } catch { /* keep what we have */ }
  }, []);
  const approved = account?.approvalStatus === 'approved' || account?.approvalStatus === 'pending';
  const verified = account?.approvalStatus === 'approved';
  const setupDone = account?.passwordSet !== false && !!partner?.address?.trim() && !!partner?.pincode;
  const lab = (partner?.kind ?? role) === 'lab';
  const staff = actingAs?.level === 'staff';
  // No phone, address or map location yet (e.g. a pharmacy / lab a doctor added): the shop details come first.
  const detailsMissing = shopDetailsMissing(partner);

  const reloadOrders = useCallback(async () => {
    try {
      const r = await ordersApi.incoming();
      const list = Array.isArray(r) ? r : [];
      setOrders(list); setOrdersError('');
      // Pop up orders that arrived since we last looked. On first load, one summary if any are waiting.
      const waiting = list.filter(o => o.status === 'sent');
      const who = useAuthStore.getState().user?.id ?? 0;
      const known = announced.get(who);
      if (!known) {
        announced.set(who, new Set(waiting.map(o => o.id)));
        if (waiting.length) setAlerts(waiting.slice(0, 3));
      } else {
        const fresh = waiting.filter(o => !known.has(o.id));
        fresh.forEach(o => known.add(o.id));
        if (fresh.length) { setAlerts(a => [...fresh, ...a].slice(0, 3)); chime(); }
      }
    } catch (e) { setOrdersError(e instanceof Error ? e.message : 'Could not load orders'); }
  }, []);

  useEffect(() => {
    if (!approved) return;
    let alive = true;
    const run = () => { if (alive) void reloadOrders(); };
    run();
    const t = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 30_000);
    armRinger();
    const off = onRealtime('partner_order', () => { ringUntilSeen('order', 'New order', 45); run(); });
    return () => { alive = false; clearInterval(t); off(); };
  }, [approved, reloadOrders]);

  const waiting = (orders ?? []).filter(o => o.status === 'sent').length;
  // Doctors asking to work with this pharmacy / lab: a count on the Doctors menu item.
  const [doctorAsks, setDoctorAsks] = useState(0);
  useEffect(() => {
    if (!approved) return;
    let alive = true;
    const run = () => { partnerLinksApi.list().then(l => { if (alive) setDoctorAsks(l.filter(x => x.status === 'requested').length); }).catch(() => {}); };
    run();
    const t = setInterval(() => { if (document.visibilityState === 'visible') run(); }, 60_000);
    const off = onRealtime('notification', run);
    return () => { alive = false; clearInterval(t); off(); };
  }, [approved, here.pathname]);
  // "(2) Vyasa" in the tab while orders wait for a reply.
  useEffect(() => {
    const base = 'Vyasa — Partner';
    document.title = waiting ? `(${waiting}) New order${waiting === 1 ? '' : 's'} · ${base}` : base;
  }, [waiting]);

  const ctx: PartnerCtx | null = useMemo(() => account && {
    account, partner, setPartner, lab, approved, verified, setupDone, orders, ordersError, reloadOrders, refreshAccount,
    replaceOrder: (o: PartnerOrder) => setOrders(xs => xs?.map(x => (x.id === o.id ? o : x)) ?? null),
    actingAs, staff,
  }, [account, partner, lab, approved, verified, setupDone, orders, ordersError, reloadOrders, refreshAccount, actingAs, staff]);

  // Clinic staff: no sales figures, password / licence or invite rewards — those are the owner's / manager's.
  const STAFF_HIDDEN = ['/partner/analytics', '/partner/setup', '/partner/invite'];
  const nav = [
    { to: '/partner', label: 'Dashboard', Icon: LayoutDashboard, end: true },
    { to: '/partner/orders', label: 'Orders', Icon: Inbox, badge: waiting },
    { to: '/partner/doctors', label: 'Doctors', Icon: Handshake, badge: doctorAsks },
    ...(lab ? [{ to: '/partner/tests', label: 'Tests & prices', Icon: FlaskConical }]
      : [{ to: '/partner/billing', label: 'Billing', Icon: ReceiptText, locked: !setupDone }, { to: '/partner/stock', label: 'Stock', Icon: Boxes, locked: !setupDone }, { to: '/partner/indents', label: 'Indent', Icon: ClipboardList, locked: !setupDone }]),
    { to: '/partner/analytics', label: 'Analytics', Icon: BarChart3, locked: !setupDone },
    { to: '/partner/setup', label: !setupDone ? 'Finish setup' : !verified ? 'Get verified' : 'Password & licence', Icon: ShieldCheck },
    { to: '/partner/profile', label: 'Profile', Icon: Store },
    { to: '/partner/invite', label: 'Invite', Icon: Gift },
  ].filter(n => !staff || !STAFF_HIDDEN.includes(n.to));

  // Opened from a doctor's / staff account as the clinic's own pharmacy or lab.
  const [cameFrom] = useState(returnSession);

  const phoneMain = nav.length > 5 ? nav.slice(0, 4) : nav;
  const phoneMore = nav.length > 5 ? nav.slice(4) : [];

  return (
    <div className="min-h-screen bg-slate-50">
      <PortalHeader wide subtitle={`${lab ? 'Lab' : 'Pharmacy'} account${account && !verified ? ' · Unverified' : account ? ' · Verified ✓' : ''}`} />
      {cameFrom && (
        <div className="bg-indigo-600 text-white">
          <div className="max-w-6xl mx-auto px-4 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="flex-1 min-w-0">
              You're working in your clinic's {lab ? 'lab' : 'pharmacy'}{(actingAs?.name || cameFrom.name) ? ` · signed in as ${actingAs?.name || cameFrom.name}` : ''}
              {actingAs && <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">{staff ? 'Staff access' : 'Manager'}</span>}
              {staff && <span className="block text-[12px] text-indigo-100">Orders, billing and stock work as usual. Shop details, licence, prices, deleting and stock corrections are done by the clinic owner or manager.</span>}
            </span>
            <button type="button" onClick={backToMyAccount} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1 font-semibold">
              <ArrowLeft className="w-4 h-4" /> Back to my account
            </button>
          </div>
        </div>
      )}
      {loadError && <p className="max-w-6xl mx-auto px-4 py-6 text-sm text-red-600">{loadError}</p>}
      {!ctx && !loadError && <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-teal-500" /></div>}
      {ctx && (
        <PartnerContext.Provider value={ctx}>
          <div className="max-w-6xl mx-auto px-4 py-5 md:flex md:gap-6">
            <nav className="hidden md:block w-52 flex-none" aria-label="Main">
              <div className="sticky top-20 space-y-1">
                {nav.map(({ to, label, Icon, end, badge, locked }) => (
                  <NavLink key={to} to={locked ? '/partner/setup' : to} end={end} title={locked ? 'Finish setup to unlock' : undefined}
                    className={({ isActive }) => cn('flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold',
                      isActive ? 'bg-teal-600 text-white shadow' : 'text-slate-700 hover:bg-white')}>
                    <Icon className="w-4 h-4" /> <span className="flex-1">{label}</span>
                    {locked && <Lock className="w-3.5 h-3.5 opacity-60" />}
                    {!!badge && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center">{badge}</span>}
                  </NavLink>
                ))}
              </div>
            </nav>
            <main className="flex-1 min-w-0 pb-24 md:pb-6">{!cameFrom && <PushPrompt audience="partner" className="mb-4" />}
              {/* A hospital's own pharmacy / lab: ward medicines and tests pop up here */}
              <WardOrderAlert />
              {/* Vyasa Pro (the shop's own plan; never for clinic staff working in it) and popups from Vyasa */}
              <AccountPopups />
              {/* Billing, stock, indent and analytics open once setup is done (password + shop address). */}
              {staff && STAFF_HIDDEN.some(p => here.pathname.startsWith(p)) ? <Navigate to="/partner" replace />
                : !staff && detailsMissing && !['/partner/profile', '/partner/setup'].some(p => here.pathname.startsWith(p))
                ? <Navigate to="/partner/profile" replace />
                : !setupDone && ['/partner/billing', '/partner/stock', '/partner/indents', '/partner/analytics'].some(p => here.pathname.startsWith(p))
                ? <Navigate to={staff ? '/partner' : '/partner/setup'} replace /> : <Outlet />}
            </main>
          </div>

          {/* Phone: bottom tabs — at most 5; the rest under "More" */}
          <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid" style={{ gridTemplateColumns: `repeat(${phoneMain.length + (phoneMore.length ? 1 : 0)}, 1fr)` }} aria-label="Main">
            {phoneMain.map(({ to, label, Icon, end, badge, locked }) => (
              <NavLink key={to} to={locked ? '/partner/setup' : to} end={end}
                className={({ isActive }) => cn('relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', isActive ? 'text-teal-700' : 'text-slate-500')}>
                <Icon className="w-5 h-5" /> {label}
                {!!badge && <span className="absolute top-1 left-1/2 ml-2 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">{badge}</span>}
              </NavLink>
            ))}
            {phoneMore.length > 0 && (
              <button type="button" onClick={() => setMoreOpen(o => !o)} aria-expanded={moreOpen}
                className={cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', moreOpen || phoneMore.some(n => here.pathname.startsWith(n.to)) ? 'text-teal-700' : 'text-slate-500')}>
                <MoreHorizontal className="w-5 h-5" /> More
              </button>
            )}
          </nav>
          {moreOpen && (
            <div className="md:hidden fixed inset-0 z-20" onClick={() => setMoreOpen(false)}>
              <div className="absolute right-2 bottom-16 w-48 rounded-2xl bg-white shadow-2xl border border-slate-200 py-1" onClick={e => e.stopPropagation()}>
                {phoneMore.map(({ to, label, Icon, locked }) => (
                  <NavLink key={to} to={locked ? '/partner/setup' : to} onClick={() => setMoreOpen(false)}
                    className={({ isActive }) => cn('flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold', isActive ? 'text-teal-700 bg-teal-50' : 'text-slate-700')}>
                    <Icon className="w-4 h-4" /> <span className="flex-1">{label}</span>{locked && <Lock className="w-3.5 h-3.5 opacity-60" />}
                  </NavLink>
                ))}
              </div>
            </div>
          )}

          {/* New order pop-ups */}
          {alerts.length > 0 && (
            <div className="fixed z-50 right-3 bottom-20 md:bottom-5 w-[min(92vw,360px)] space-y-2" role="status" aria-live="polite">
              {alerts.map(o => (
                <div key={o.id} className="rounded-2xl bg-white shadow-2xl border-2 border-amber-300 p-3">
                  <div className="flex items-start gap-2">
                    <div className="w-9 h-9 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center flex-none"><BellRing className="w-4 h-4" /></div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-slate-900">{o.source === 'doctor' ? `${o.kind === 'lab' ? 'Test order' : 'Prescription'} from ${o.doctorName || 'a doctor'}` : `New ${o.kind === 'lab' ? 'test booking' : 'order'}`} · {o.patient.name}</div>
                      <div className="text-xs text-slate-500">
                        {o.source === 'upload' ? 'Prescription photo' : `${o.items.length} ${o.kind === 'lab' ? `test${o.items.length === 1 ? '' : 's'}` : `medicine${o.items.length === 1 ? '' : 's'}`}`} · {FULFIL_LABEL[o.fulfilment]}
                      </div>
                    </div>
                    <button type="button" aria-label="Dismiss" className="p-1 rounded hover:bg-slate-100 text-slate-400" onClick={() => setAlerts(a => a.filter(x => x.id !== o.id))}><X className="w-4 h-4" /></button>
                  </div>
                  <button type="button" className="btn-primary btn-sm w-full justify-center mt-2"
                    onClick={() => { setAlerts(a => a.filter(x => x.id !== o.id)); navigate(`/partner/orders?focus=${encodeURIComponent(o.id)}`); }}>
                    {o.source === 'doctor' ? 'Open it' : 'Reply with a price'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </PartnerContext.Provider>
      )}
    </div>
  );
}
