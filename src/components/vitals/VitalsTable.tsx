import { useEffect, useMemo, useState } from 'react';
import { Home, Loader2, Trash2 } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useAuthStore } from '@/store/useAuthStore';
import { readingsApi, SUGAR_LABEL, type Reading } from '@/lib/readings';
import { cn, formatDateTime } from '@/lib/utils';
import type { Vitals } from '@/types';
import { bmiOf } from '@/lib/vitals';

/** One line of the table: a clinic entry or a reading the patient took at home. */
interface Line {
  key: string; time: string; home: boolean; by: string;
  bp?: string; pulse?: number; temp?: number; spo2?: number; rr?: number; sugar?: number; sugarWhen?: string;
  weight?: number; height?: number; bmi?: number | null;
  intake?: number; output?: number; balance?: number; notes?: string;
  /** A clinic reading on the server: its id, when it was entered and by whom (to delete a mistake within 24 hours). */
  vid?: string; createdAt?: string; recordedById?: number;
}

type Flag = 'high' | 'low' | null;
const sysDia = (bp?: string) => { const m = String(bp ?? '').match(/^(\d+)\/(\d+)$/); return m ? [Number(m[1]), Number(m[2])] : null; };
const FLAGS: Record<string, (l: Line) => Flag> = {
  bp: l => { const v = sysDia(l.bp); if (!v) return null; return v[0] >= 140 || v[1] >= 90 ? 'high' : v[0] < 90 || v[1] < 60 ? 'low' : null; },
  pulse: l => (l.pulse == null ? null : l.pulse > 100 ? 'high' : l.pulse < 50 ? 'low' : null),
  temp: l => (l.temp == null ? null : l.temp >= 100.4 ? 'high' : l.temp < 95 ? 'low' : null),
  spo2: l => (l.spo2 == null ? null : l.spo2 < 94 ? 'low' : null),
  rr: l => (l.rr == null ? null : l.rr > 24 ? 'high' : l.rr < 10 ? 'low' : null),
  sugar: l => (l.sugar == null ? null : l.sugar < 70 ? 'low' : (l.sugarWhen === 'Fasting' ? l.sugar > 125 : l.sugar > 200) ? 'high' : null),
  bmi: l => (l.bmi == null ? null : l.bmi >= 30 ? 'high' : l.bmi < 18.5 ? 'low' : null),
};

// The columns a consultation shows (the full chart is on the Vitals tab).
const COMPACT = ['bp', 'pulse', 'temp', 'spo2', 'rr', 'sugar', 'weight'];

const COLS: { key: keyof Line; label: string; unit?: string; show: (l: Line) => string }[] = [
  { key: 'bp', label: 'BP', unit: 'mmHg', show: l => l.bp ?? '' },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', show: l => (l.pulse != null ? String(l.pulse) : '') },
  { key: 'temp', label: 'Temp', unit: '°F', show: l => (l.temp != null ? String(l.temp) : '') },
  { key: 'spo2', label: 'SpO₂', unit: '%', show: l => (l.spo2 != null ? String(l.spo2) : '') },
  { key: 'rr', label: 'RR', unit: '/min', show: l => (l.rr != null ? String(l.rr) : '') },
  { key: 'sugar', label: 'Sugar', unit: 'mg/dL', show: l => (l.sugar != null ? `${l.sugar}${l.sugarWhen ? ` ${l.sugarWhen}` : ''}` : '') },
  { key: 'weight', label: 'Weight', unit: 'kg', show: l => (l.weight != null ? String(l.weight) : '') },
  { key: 'bmi', label: 'BMI', show: l => (l.bmi != null ? String(l.bmi) : '') },
  { key: 'intake', label: 'In', unit: 'ml', show: l => (l.intake != null ? String(l.intake) : '') },
  { key: 'output', label: 'Out', unit: 'ml', show: l => (l.output != null ? String(l.output) : '') },
  { key: 'balance', label: 'Balance', unit: 'ml', show: l => (l.balance != null ? `${l.balance > 0 ? '+' : ''}${l.balance}` : '') },
];

const SUGAR_SHORT: Record<string, string> = { fasting: 'Fasting', pp: 'PP', random: 'Random' };

function fromClinic(v: Vitals, lastHeight: number | undefined): Line {
  const n = (x: unknown) => (x == null || x === '' ? undefined : Number(x));
  const intake = (n(v.intakeOral) ?? 0) + (n(v.intakeIv) ?? 0);
  const output = (n(v.urineOutput) ?? 0) + (n(v.drainOutput) ?? 0);
  const hasIn = v.intakeOral != null || v.intakeIv != null, hasOut = v.urineOutput != null || v.drainOutput != null;
  return {
    key: `c-${v.id}`, time: v.time, home: false, by: v.recordedBy || 'Clinic',
    vid: v.id.startsWith('snap-') ? undefined : v.id, createdAt: v.createdAt, recordedById: v.recordedById,
    bp: v.bp || undefined, pulse: n(v.pulse), temp: n(v.temp), spo2: n(v.spo2), rr: n(v.rr), sugar: n(v.sugar), sugarWhen: v.sugarWhen ? SUGAR_SHORT[v.sugarWhen] : undefined,
    weight: n(v.weight), height: n(v.height), bmi: bmiOf(n(v.weight), n(v.height) ?? lastHeight),
    intake: hasIn ? intake : undefined, output: hasOut ? output : undefined,
    balance: hasIn && hasOut ? intake - output : undefined, notes: v.notes,
  };
}

function fromHome(r: Reading, lastHeight: number | undefined): Line {
  const base: Line = { key: `h-${r.id}`, time: r.takenAt, home: true, by: 'Patient at home', notes: r.note || undefined };
  if (r.kind === 'bp') return { ...base, bp: r.systolic != null && r.diastolic != null ? `${r.systolic}/${r.diastolic}` : undefined, pulse: r.pulse ?? undefined };
  if (r.kind === 'sugar') return { ...base, sugar: r.value, sugarWhen: r.sugarWhen ? SUGAR_SHORT[r.sugarWhen] ?? SUGAR_LABEL[r.sugarWhen] : undefined };
  if (r.kind === 'weight') return { ...base, weight: r.value, bmi: bmiOf(r.value, lastHeight) };
  return { ...base, spo2: r.value };
}

/**
 * Every vitals entry in one table, newest first — the clinic's own and the readings the
 * patient shares from home (marked 🏠). Columns with nothing in them are left out.
 */
export function VitalsTable({ vitals, patientId, initialLimit = 25, compact = false }: {
  vitals: Vitals[]; patientId: string;
  /** Rows shown before "Show older" (fewer in a consultation). */
  initialLimit?: number;
  /** In a consultation: no help notes, and "nothing yet" in one line. */
  compact?: boolean;
}) {
  const bookingOnly = patientId.startsWith('apt-') || patientId.startsWith('BR-');
  const [home, setHome] = useState<{ shared: boolean; onVyasa: boolean; readings: Reading[] } | null>(null);
  const [limit, setLimit] = useState(initialLimit);
  const user = useAuthStore(s => s.user);
  const removeVitals = useAppStore(s => s.removeVitals);
  const showToast = useAppStore(s => s.showToast);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  // A reading entered by mistake: doctors, or whoever entered it, within 24 hours of entering it.
  // Readings entered before this existed have no createdAt: the time they were taken stands in.
  const canDelete = (l: Line) => !!l.vid && now - new Date(l.createdAt ?? l.time).getTime() < 24 * 3_600_000
    && (['doctor', 'clinic_admin', 'clinic_manager'].includes(user?.role ?? '') || (l.recordedById != null && l.recordedById === user?.id));
  async function remove(l: Line) {
    if (!l.vid || !window.confirm(`Delete the reading of ${formatDateTime(l.time)}${l.bp ? ` (BP ${l.bp})` : ''}? Use this only for a reading entered by mistake.`)) return;
    setDeleting(l.vid);
    const err = await removeVitals(patientId, l.vid);
    setDeleting(null);
    showToast(err ?? 'Reading deleted', err ? 'error' : 'success');
  }
  useEffect(() => {
    if (bookingOnly) return;
    let alive = true;
    readingsApi.forPatient(patientId).then(r => { if (alive) setHome({ ...r, onVyasa: r.onVyasa ?? false }); }).catch(() => {});
    return () => { alive = false; };
  }, [patientId, bookingOnly]);

  const lines = useMemo(() => {
    const lastHeight = vitals.map(v => Number(v.height)).find(h => h > 0);
    const seen = new Set<string>();
    const clinic = vitals.filter(v => (seen.has(v.id) ? false : (seen.add(v.id), true))).map(v => fromClinic(v, lastHeight));
    const fromApp = (home?.shared ? home.readings : []).map(r => fromHome(r, lastHeight));
    return [...clinic, ...fromApp].sort((a, b) => String(b.time).localeCompare(String(a.time)));
  }, [vitals, home]);

  const cols = COLS.filter(c => lines.some(l => c.show(l) !== ''));
  const shown = lines.slice(0, limit);
  const homeCount = lines.filter(l => l.home).length;

  return (
    <div className="space-y-3">
      {compact ? (homeCount > 0 ? <p className="text-xs text-teal-700"><Home className="inline w-3.5 h-3.5 -mt-0.5 mr-1" />{homeCount} from home</p> : null) : bookingOnly ? (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2">
          This visit doesn't have a patient record yet — it is made when you start the consult. After that, vitals stay on the record and the patient's home readings can link to it.
        </p>
      ) : home && !home.shared ? (
        <p className="text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-600 px-3 py-2">
          <Home className="inline w-3.5 h-3.5 -mt-0.5 mr-1" />
          {home.onVyasa
            ? <>Home readings: the patient uses Vyasa but hasn't shared their BP / sugar readings with this clinic. Ask them to open <b>My readings → Share with clinic</b>.</>
            : <>Home readings: this patient isn't on the Vyasa app yet. Once they are, they can share their BP and sugar readings with you from <b>My readings</b>.</>}
        </p>
      ) : homeCount > 0 ? (
        <p className="text-xs text-teal-700"><Home className="inline w-3.5 h-3.5 -mt-0.5 mr-1" />Includes {homeCount} reading{homeCount === 1 ? '' : 's'} the patient shared from home (last 90 days).</p>
      ) : null}

      {lines.length === 0 ? (
        compact ? <p className="text-sm text-slate-400">No readings yet.</p>
          : <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 py-14 text-center text-sm text-slate-400">No vitals recorded yet</div>
      ) : compact ? (
        // In a consultation: one short line per reading on every screen — date, time and the values.
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-1.5 py-1 text-left font-bold sticky left-0 bg-slate-50">When</th>
                {cols.filter(c => COMPACT.includes(String(c.key))).map(c => <th key={c.key} className="px-1.5 py-1 text-left font-bold whitespace-nowrap">{c.key === 'weight' ? 'Wt' : c.label}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map(l => (
                <tr key={l.key} className={l.home ? 'bg-teal-50/40' : undefined}>
                  <td className="px-1.5 py-1 whitespace-nowrap sticky left-0 bg-inherit text-slate-600">
                    <div className="font-semibold text-slate-700">{new Date(l.time).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}{l.home ? ' 🏠' : ''}</div><div className="text-[10px] text-slate-400">{new Date(l.time).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</div>
                  </td>
                  {cols.filter(c => COMPACT.includes(String(c.key))).map(c => {
                    const f = FLAGS[c.key as string]?.(l) ?? null;
                    // Short sugar type so the row fits a phone: F (fasting), PP (after food), R (random).
                    const text = c.key === 'sugar' ? c.show(l).replace(/ Fasting$/, ' F').replace(/ Random$/, ' R') : c.show(l);
                    return <td key={c.key} className={cn('px-1.5 py-1 whitespace-nowrap font-semibold', f ? 'text-red-700 bg-red-50' : 'text-slate-800')}>{text || <span className="text-slate-300 font-normal">—</span>}{text && f ? (f === 'high' ? ' ↑' : ' ↓') : ''}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {lines.length > limit && (
            <button type="button" onClick={() => setLimit(n => n + 20)} className="w-full py-1.5 text-xs font-semibold text-teal-700 border-t border-slate-100">Show older ({lines.length - limit} more)</button>
          )}
        </div>
      ) : (
        <>
        {/* Phones: one card per reading, every value wrapped onto the screen. */}
        <ul className="sm:hidden space-y-2">
          {shown.map(l => (
            <li key={l.key} className={cn('rounded-2xl border border-slate-200 p-3', l.home ? 'bg-teal-50/40' : 'bg-white')}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-800">{formatDateTime(l.time)}</div>
                  <div className="text-xs text-slate-500">{l.home ? <span className="text-teal-700">🏠 Home</span> : `by ${l.by}`}</div>
                </div>
                {canDelete(l) && (
                  <button type="button" onClick={() => remove(l)} disabled={deleting === l.vid} aria-label={`Delete the reading of ${formatDateTime(l.time)}`}
                    className="p-1.5 -m-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50">
                    {deleting === l.vid ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {cols.map(c => {
                  const text = c.show(l);
                  if (!text) return null;
                  const f = FLAGS[c.key as string]?.(l) ?? null;
                  return (
                    <span key={c.key} className={cn('rounded-lg border px-2 py-1 text-xs', f ? 'border-red-200 bg-red-50 text-red-700' : 'border-slate-200 bg-slate-50 text-slate-700')}>
                      <span className="text-slate-500">{c.label}</span> <b>{text}</b>{c.unit ? <span className="text-slate-400"> {c.unit}</span> : null}
                      {f ? <b className="ml-1">{f === 'high' ? '↑' : '↓'}</b> : null}
                    </span>
                  );
                })}
              </div>
              {l.notes && <p className="mt-1.5 text-xs text-slate-500">{l.notes}</p>}
            </li>
          ))}
          {lines.length > limit && (
            <li><button type="button" onClick={() => setLimit(n => n + 50)} className="w-full py-2 text-xs font-semibold text-teal-700">Show older ({lines.length - limit} more)</button></li>
          )}
        </ul>
        <div className="hidden sm:block overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left font-bold sticky left-0 bg-slate-50">When</th>
                {cols.map(c => (
                  <th key={c.key} className="px-3 py-2 text-left font-bold whitespace-nowrap">{c.label}{c.unit ? <span className="normal-case font-normal text-slate-400"> {c.unit}</span> : null}</th>
                ))}
                <th className="px-3 py-2 text-left font-bold">Notes</th>
                <th className="px-2 py-2"><span className="sr-only">Delete</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map(l => (
                <tr key={l.key} className={l.home ? 'bg-teal-50/40' : undefined}>
                  <td className="px-3 py-2 whitespace-nowrap sticky left-0 bg-inherit">
                    <div className="text-xs font-semibold text-slate-700">{formatDateTime(l.time)}</div>
                    <div className="text-[11px] text-slate-400">{l.home ? <span className="text-teal-700">🏠 Home</span> : `by ${l.by}`}</div>
                  </td>
                  {cols.map(c => {
                    const f = FLAGS[c.key as string]?.(l) ?? null;
                    const text = c.show(l);
                    return (
                      <td key={c.key} className={cn('px-3 py-2 whitespace-nowrap', f && 'bg-red-50')}>
                        {text ? (
                          <span className={cn('font-semibold', f ? 'text-red-700' : 'text-slate-800')}>
                            {text}{f ? <span className="ml-1 text-[10px] font-bold">{f === 'high' ? '↑ High' : '↓ Low'}</span> : null}
                          </span>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-xs text-slate-500 min-w-[8rem]">{l.notes ?? ''}</td>
                  <td className="px-2 py-2 text-right">
                    {canDelete(l) && (
                      <button type="button" onClick={() => remove(l)} disabled={deleting === l.vid} title="Delete — entered by mistake (within 24 hours)"
                        aria-label={`Delete the reading of ${formatDateTime(l.time)}`} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50">
                        {deleting === l.vid ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {lines.length > limit && (
            <button type="button" onClick={() => setLimit(n => n + 50)} className="w-full py-2 text-xs font-semibold text-teal-700 border-t border-slate-100">
              Show older ({lines.length - limit} more)
            </button>
          )}
        </div>
        </>
      )}
    </div>
  );
}
