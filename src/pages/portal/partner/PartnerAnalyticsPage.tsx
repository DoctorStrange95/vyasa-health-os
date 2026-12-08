import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePartner } from '@/lib/partnerContext';
import { DayBars } from '@/components/portal/DayBars';
import { duration, partnerAnalyticsApi, rupees, rupeesShort, type PartnerAnalytics } from '@/lib/partnerAnalytics';

type Range = 7 | 30 | 90;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'warn' }) {
  return (
    <div className={cn('rounded-2xl border p-4', tone === 'warn' ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200')}>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className="text-2xl font-black text-slate-900 mt-0.5 tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
}

/**
 * How the pharmacy / lab is doing: orders and sales by day, how fast they reply,
 * how often quotes win (also when compared with others), what sells, and —
 * pharmacies — what the stock is worth and what is about to expire.
 */
export default function PartnerAnalyticsPage() {
  const { lab } = usePartner();
  const [days, setDays] = useState<Range>(30);
  const [data, setData] = useState<PartnerAnalytics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    partnerAnalyticsApi.get(days)
      .then(r => { if (alive) { setData(r); setError(''); } })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : 'Could not load your numbers'); });
    return () => { alive = false; };
  }, [days]);

  const t = data?.totals;
  const what = lab ? 'bookings' : 'orders';
  const noOrders = !!data && data.byDay.every(d => !d.received && !d.completed && !d.counter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Analytics</h1>
          <p className="text-sm text-slate-500">{lab ? 'Bookings, tests done and report times.' : 'Orders, sales, replies and stock.'}</p>
        </div>
        <div className="flex gap-1 bg-slate-100 rounded-xl p-1" role="tablist" aria-label="Period">
          {([7, 30, 90] as Range[]).map(d => (
            <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => { setDays(d); setData(null); }}
              className={cn('px-3 py-1.5 rounded-lg text-sm font-semibold', days === d ? 'bg-white shadow text-slate-900' : 'text-slate-600')}>
              {d} days
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data && !error && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-teal-500" /></div>}

      {data && t && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tile label={lab ? 'Bookings received' : 'Orders received'} value={String(t.received)} sub={`${t.declined} declined · ${t.cancelled} cancelled by patient`} />
            <Tile label={lab ? 'Tests done (report sent)' : 'Orders completed'} value={String(t.completed)} />
            <Tile label={lab ? 'Revenue' : 'Sales'} value={rupees(t.sales + (t.counterSales ?? 0))}
              sub={t.counterBills ? `${rupees(t.sales)} from Vyasa orders · ${rupees(t.counterSales ?? 0)} at the counter (${t.counterBills} bills)`
                : t.completed ? `Average ${rupees(t.sales / t.completed)} per ${lab ? 'booking' : 'order'}` : 'From completed ' + what} />
            <Tile label="Quotes accepted" value={pct(t.accepted, t.quoted)} sub={t.quoted ? `${t.accepted} of ${t.quoted} quotes` : 'No quotes sent yet'} />
            <Tile label="Typical reply time" value={t.replyMinutes != null ? duration(t.replyMinutes) : '—'}
              sub={t.replyN ? `Order to price · ${t.replyN} replies` : 'Counted from today onwards'} tone={t.replyMinutes != null && t.replyMinutes > 60 ? 'warn' : undefined} />
            <Tile label="Won when compared" value={t.compared ? `${t.comparedWon} of ${t.compared}` : '—'}
              sub={t.compared ? `${t.comparedLost} went to another ${lab ? 'lab' : 'pharmacy'}` : 'When patients compare quotes'} />
            {lab && (
              <Tile label="Typical report time" value={t.turnaroundHours != null ? duration(Math.round(t.turnaroundHours * 60)) : '—'}
                sub={t.turnaroundN ? `Confirmed to report · ${t.turnaroundN} bookings` : 'Counted from today onwards'} />
            )}
          </div>

          {t.replyMinutes != null && t.replyMinutes > 60 && (
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 flex-none mt-px" /> Patients often compare 2–3 {lab ? 'labs' : 'pharmacies'}. Replying within 15–30 minutes wins far more orders.
            </p>
          )}

          {noOrders ? (
            <div className="card p-6 text-center text-sm text-slate-500">No {what} in the last {days} days yet. Your charts appear here as {what} come in.</div>
          ) : (
            <div className="grid lg:grid-cols-2 gap-4 min-w-0">
              <section className="card p-4 min-w-0">
                <h2 className="font-bold text-slate-900 text-sm">{lab ? 'Bookings' : 'Orders'} received per day</h2>
                <DayBars data={data.byDay.map(d => ({ day: d.day, value: d.received }))} unit={what} unitOne={lab ? 'booking' : 'order'} />
              </section>
              <section className="card p-4 min-w-0">
                <h2 className="font-bold text-slate-900 text-sm">{lab ? 'Revenue' : 'Sales'} per day <span className="font-normal text-slate-500">· {lab ? 'completed bookings' : 'Vyasa orders + counter bills'}</span></h2>
                <DayBars data={data.byDay.map(d => ({ day: d.day, value: d.sales + (d.counter ?? 0) }))} unit="" format={rupees} axisFormat={rupeesShort} />
              </section>
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-4 min-w-0">
            <section className="card p-4 min-w-0">
              <h2 className="font-bold text-slate-900 text-sm mb-2">Top {lab ? 'tests' : 'medicines'} <span className="font-normal text-slate-500">· on confirmed {what}</span></h2>
              {data.top.length === 0 ? <p className="text-sm text-slate-500">Nothing confirmed in this period yet.</p> : (
                <ol className="space-y-1.5">
                  {data.top.map((x, k) => (
                    <li key={x.name} className="text-sm">
                      <div className="flex justify-between gap-2"><span className="text-slate-800 truncate">{k + 1}. {x.name}</span><span className="font-semibold text-slate-900 tabular-nums">{x.count}</span></div>
                      <div className="h-1.5 rounded-full bg-slate-100 mt-0.5"><div className="h-full rounded-full bg-teal-600" style={{ width: `${(x.count / data.top[0].count) * 100}%` }} /></div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {data.stock && (
              <section className="card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900 text-sm">Stock right now</h2>
                  <Link to="/partner/stock" className="text-xs font-semibold text-teal-700">Open stock →</Link>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><div className="text-xs text-slate-500">Value at cost</div><div className="text-lg font-black text-slate-900 tabular-nums">{rupees(data.stock.costValue)}</div></div>
                  <div><div className="text-xs text-slate-500">Value at MRP</div><div className="text-lg font-black text-slate-900 tabular-nums">{rupees(data.stock.mrpValue)}</div></div>
                  <Link to="/partner/stock?filter=expiring" className={cn('rounded-xl p-2.5 -m-1', data.stock.expiringValue ? 'bg-amber-50' : '')}>
                    <div className="text-xs text-slate-500">Expiring in 90 days</div>
                    <div className="text-lg font-black text-amber-800 tabular-nums">{rupees(data.stock.expiringValue)}</div>
                    <div className="text-[11px] text-slate-500">{data.stock.expiringItems} medicine{data.stock.expiringItems === 1 ? '' : 's'} at MRP</div>
                  </Link>
                  <Link to="/partner/stock?filter=low" className={cn('rounded-xl p-2.5 -m-1', data.stock.lowOrOut ? 'bg-red-50' : '')}>
                    <div className="text-xs text-slate-500">Low or out of stock</div>
                    <div className="text-lg font-black text-red-700 tabular-nums">{data.stock.lowOrOut}</div>
                    <div className="text-[11px] text-slate-500">medicine{data.stock.lowOrOut === 1 ? '' : 's'} to re-order</div>
                  </Link>
                </div>
                {data.stock.expiredValue > 0 && (
                  <p className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {rupees(data.stock.expiredValue)} of expired stock ({data.stock.expiredItems} medicine{data.stock.expiredItems === 1 ? '' : 's'}) is still on the shelf — return or write it off from Stock.
                  </p>
                )}
                {data.stock.batchesWithoutCost > 0 && (
                  <p className="text-[11px] text-slate-500">{data.stock.batchesWithoutCost} batch{data.stock.batchesWithoutCost === 1 ? ' has' : 'es have'} no purchase price, so the value at cost is lower than it really is.</p>
                )}
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
