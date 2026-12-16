import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CalendarX2, CheckCircle2, ChevronRight, Circle, Clock, History, IndianRupee, Inbox, PackageCheck, PackageX, Timer } from 'lucide-react';
import { daysLeft, isLow, stockApi, type StockItem } from '@/lib/stock';
import { usePartner } from '@/lib/partnerContext';
import { FULFIL_LABEL, ORDER_OPEN, portalApi, type PartnerActivity, type PartnerOrder } from '@/lib/portal';
import { cn, localDate } from '@/lib/utils';
import { partnerLinksApi } from '@/lib/doctorPartners';
import { api } from '@/lib/api';
import { WardSupplyQueue } from '@/components/ipd/WardSupplies';

const ago = (d: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** The pharmacy / lab home: what needs doing now, today's numbers, and setup left to finish. */
export default function PartnerDashboard() {
  const { account, partner, lab, approved, verified, orders, staff, actingAs, refreshAccount } = usePartner();
  const list = orders ?? [];
  const today = localDate();
  const doneToday = list.filter(o => o.status === 'completed' && o.completedAt && localDate(new Date(o.completedAt)) === today);
  const waiting = list.filter(o => o.status === 'sent');
  const inProgress = list.filter(o => ORDER_OPEN.includes(o.status) && o.status !== 'sent');
  const salesToday = doneToday.reduce((t, o) => t + (o.quoteTotal ?? 0), 0);

  // Pharmacies: stock that needs attention.
  const [stock, setStock] = useState<StockItem[] | null>(null);
  useEffect(() => {
    if (lab || !approved) return;
    let alive = true;
    stockApi.list().then(r => { if (alive) setStock(Array.isArray(r) ? r : []); }).catch(() => {});
    return () => { alive = false; };
  }, [lab, approved]);
  const shopPrices = useMemo(() => Object.fromEntries((stock ?? []).filter(i => i.mrp).map(i => [i.name.trim().toLowerCase(), Number(i.mrp)])), [stock]);
  const lowOrOut = (stock ?? []).filter(i => i.stock === 0 || isLow(i)).length;
  const expiring30 = (stock ?? []).filter(i => i.stock > 0 && (daysLeft(i.nearestExpiry) ?? 999) <= 90).length;

  const setup = [
    ...(account.passwordSet === false ? [{ done: false, label: 'Choose a password, so you can sign in next time', to: '/partner/setup' }] : []),
    { done: verified, label: account.approvalStatus === 'rejected' ? 'Verification was not successful — write to support@vyasaa.com' : 'Get the Verified badge — add your licence', to: verified ? null : '/partner/setup' },
    { done: !!partner?.address?.trim() && !!partner?.pincode, label: 'Add your shop address — unlocks billing, stock and analytics', to: '/partner/profile' },
    { done: partner?.lat != null, label: 'Pin your location, so nearby patients find you', to: '/partner/profile' },
    { done: !!partner?.hours?.trim(), label: 'Add opening hours', to: '/partner/profile' },
    ...(lab ? [{ done: (partner?.tests ?? []).some(t => t.price > 0), label: 'Add your tests and prices', to: '/partner/tests' }]
      : stock ? [{ done: stock.length > 0, label: 'Add your stock — scan the boxes of your next supplier bill', to: '/partner/stock' }] : []),
  ];
  const setupLeft = setup.filter(s => !s.done).length;

  const tiles = [
    { label: 'New — reply needed', value: String(waiting.length), Icon: Inbox, tone: waiting.length ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-white text-slate-800 border-slate-200', to: '/partner/orders?tab=new' },
    { label: 'In progress', value: String(inProgress.length), Icon: Timer, tone: 'bg-white text-slate-800 border-slate-200', to: '/partner/orders?tab=active' },
    { label: 'Completed today', value: String(doneToday.length), Icon: PackageCheck, tone: 'bg-white text-slate-800 border-slate-200', to: '/partner/orders?tab=done' },
    // Sales figures are for the clinic owner / manager, not staff.
    ...(staff ? [] : [{ label: 'Sales today', value: `₹${salesToday.toLocaleString('en-IN')}`, Icon: IndianRupee, tone: 'bg-white text-slate-800 border-slate-200', to: '/partner/orders?tab=done' }]),
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{partner?.name || account.name}</h1>
        <p className="text-sm text-slate-500">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </div>

      <DoctorAsks />

      {account.approvalStatus === 'pending' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex gap-3 text-sm text-amber-900">
          <Clock className="w-5 h-5 flex-none text-amber-600" />
          <div className="flex-1"><b>Unverified — you can already take orders.</b> Doctors and patients see an “Unverified” badge next to your name. {staff
            ? <>The clinic owner or manager adds the {lab ? 'lab licence / registration' : 'drug licence'} for the Verified badge.</>
            : <>Add your {lab ? 'lab licence / registration' : 'drug licence'} and we'll check it for the Verified badge.</>}</div>
          {!staff && <Link to="/partner/setup" className="btn-primary btn-sm self-center whitespace-nowrap">Get verified</Link>}
        </div>
      )}
      {account.approvalStatus === 'rejected' && <FixVerification reason={account.rejectionReason ?? ''} staff={staff} lab={lab} onSent={refreshAccount} />}

      {approved && (
        <div className={cn('grid grid-cols-2 gap-3', tiles.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
          {tiles.map(({ label, value, Icon, tone, to }) => (
            <Link key={label} to={to} className={cn('rounded-2xl border p-4 hover:shadow-sm transition-shadow', tone)}>
              <Icon className="w-5 h-5 opacity-70" />
              <div className="text-2xl font-black mt-1">{orders === null ? '…' : value}</div>
              <div className="text-xs font-semibold opacity-80">{label}</div>
            </Link>
          ))}
        </div>
      )}

      {/* A hospital's own pharmacy: the wards' requests for gloves, strips… (shows only when there are any). */}
      {approved && !lab && <WardSupplyQueue shop prices={shopPrices} />}

      {approved && !lab && stock && stock.length > 0 && (lowOrOut > 0 || expiring30 > 0) && (
        <div className="grid grid-cols-2 gap-3">
          <Link to="/partner/stock?filter=low" className={cn('rounded-2xl border p-4', lowOrOut ? 'bg-red-50 border-red-200 text-red-800' : 'bg-white border-slate-200 text-slate-800')}>
            <PackageX className="w-5 h-5 opacity-70" />
            <div className="text-2xl font-black mt-1">{lowOrOut}</div>
            <div className="text-xs font-semibold opacity-80">Low or out of stock</div>
          </Link>
          <Link to="/partner/stock?filter=expiring" className={cn('rounded-2xl border p-4', expiring30 ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-white border-slate-200 text-slate-800')}>
            <CalendarX2 className="w-5 h-5 opacity-70" />
            <div className="text-2xl font-black mt-1">{expiring30}</div>
            <div className="text-xs font-semibold opacity-80">Expiring within 90 days</div>
          </Link>
        </div>
      )}

      {approved && waiting.length > 0 && (
        <section className="card p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-bold text-slate-900">Waiting for your reply</h2>
            <Link to="/partner/orders" className="text-sm font-semibold text-teal-700 inline-flex items-center">All orders <ChevronRight className="w-4 h-4" /></Link>
          </div>
          <div className="divide-y divide-slate-100">
            {waiting.slice(0, 5).map((o: PartnerOrder) => (
              <Link key={o.id} to={`/partner/orders?focus=${encodeURIComponent(o.id)}`} className="flex items-center gap-3 py-2.5 hover:bg-slate-50 rounded-lg px-1">
                <span className="w-2 h-2 rounded-full bg-amber-500 flex-none" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{o.patient.name} <span className="text-xs font-normal text-slate-500">· {o.items.length} {lab ? 'tests' : 'medicines'} · {FULFIL_LABEL[o.fulfilment]}</span></div>
                  <div className="text-xs text-slate-500">{ago(o.createdAt)}</div>
                </div>
                <span className="btn-primary btn-sm">Reply</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {approved && orders && orders.length === 0 && (
        <section className="card p-5 text-sm text-slate-600">
          <b className="text-slate-900">No orders yet.</b> Patients near you see your {lab ? 'lab' : 'pharmacy'} when they order from a prescription. New orders pop up here with a sound, and you get an email.
        </section>
      )}

      {actingAs && !staff && <WhoDidWhat />}

      {setupLeft > 0 && !staff && (
        <section className="card p-4 sm:p-5">
          <h2 className="font-bold text-slate-900">Finish setting up <span className="text-sm font-normal text-slate-500">· {setup.length - setupLeft} of {setup.length} done</span></h2>
          <div className="h-1.5 rounded-full bg-slate-100 mt-2 mb-3 overflow-hidden">
            <div className="h-full bg-teal-500 rounded-full" style={{ width: `${((setup.length - setupLeft) / setup.length) * 100}%` }} />
          </div>
          <ul className="space-y-2">
            {setup.map(s => (
              <li key={s.label} className="flex items-center gap-2 text-sm">
                {s.done ? <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-none" /> : <Circle className="w-4 h-4 text-slate-300 flex-none" />}
                {s.to && !s.done
                  ? <Link to={s.to} className="text-teal-700 font-semibold hover:underline">{s.label}</Link>
                  : <span className={s.done ? 'text-slate-500 line-through' : 'text-slate-800'}>{s.label}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Doctors asking to work with this pharmacy / lab — a reminder; the full list lives under Doctors. */
function DoctorAsks() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    partnerLinksApi.list().then(l => { if (alive) setN(l.filter(x => x.status === 'requested').length); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!n) return null;
  return (
    <Link to="/partner/doctors" className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 flex items-center gap-3 text-sm text-indigo-900 hover:bg-indigo-100">
      <span className="flex-1"><b>{n} doctor{n === 1 ? '' : 's'}</b> want{n === 1 ? 's' : ''} to work with you</span>
      <span className="font-semibold inline-flex items-center gap-1">Review <ChevronRight className="w-4 h-4" /></span>
    </Link>
  );
}

/** In a clinic's pharmacy / lab: which person did what (owner / manager only). */
function WhoDidWhat() {
  const [rows, setRows] = useState<PartnerActivity[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let alive = true;
    portalApi.activity().then(r => { if (alive) setRows(Array.isArray(r) ? r : []); }).catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, []);
  if (!rows) return null;
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="font-bold text-slate-900 flex items-center gap-2"><History className="w-4 h-4 text-slate-500" /> Who did what</h2>
      <p className="text-xs text-slate-500 mb-2">Every change made here by your clinic's people — with their name. Only you and your managers see this.</p>
      {rows.length === 0 ? <p className="text-sm text-slate-500">Nothing yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {shown.map((a, i) => (
            <li key={i} className="py-2 flex items-center gap-3 text-sm">
              <span className="font-semibold text-slate-900 w-28 truncate">{a.who || 'Someone'}</span>
              <span className="flex-1 min-w-0 text-slate-700">{a.what}</span>
              <span className="text-xs text-slate-500 whitespace-nowrap">{ago(a.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 6 && <button type="button" className="text-sm font-semibold text-teal-700 mt-2" onClick={() => setAll(v => !v)}>{all ? 'Show less' : `Show all ${rows.length}`}</button>}
    </section>
  );
}

/** Verification failed: why, and how to send it again (a corrected licence goes back for review by itself). */
function FixVerification({ reason, staff, lab, onSent }: { reason: string; staff: boolean; lab: boolean; onSent: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function resend() {
    setBusy(true); setMsg(null);
    try { await api.post('/portal/partner/resubmit', {}); setMsg({ ok: true, text: 'Sent for review again. We will tell you here and by email.' }); onSent(); }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not send' }); }
    finally { setBusy(false); }
  }
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2 text-sm text-red-800">
      <div className="flex gap-2"><AlertCircle className="w-5 h-5 flex-none" /><div><b>Verification was not successful.</b>{reason ? <> Reason: {reason}</> : null}</div></div>
      {staff ? <p>The clinic owner or manager can correct the {lab ? 'lab licence' : 'drug licence'} and send it again.</p> : (
        <div className="flex flex-wrap gap-2">
          <Link to="/partner/setup" className="btn-primary btn-sm">Upload a corrected licence</Link>
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => { void resend(); }}>Details are fixed — send for review again</button>
        </div>
      )}
      {msg && <p className={msg.ok ? 'text-emerald-800 font-semibold' : 'font-semibold'}>{msg.text}</p>}
    </div>
  );
}
