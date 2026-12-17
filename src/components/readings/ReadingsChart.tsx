import { useEffect, useRef, useState } from 'react';

/**
 * One reading on the chart: its time, a value per series (same order as `series`),
 * the words for the tooltip, and where it was taken (home: filled dot, clinic: square).
 */
export interface ChartPoint { t: number; values: number[]; label: string; sub?: string; src?: 'home' | 'clinic' }

/** Round ticks covering lo..hi (3–5 of them). */
function niceTicks(lo: number, hi: number): number[] {
  const span = Math.max(1, hi - lo);
  const raw = span / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) ?? raw;
  const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step / 2 && out.length < 8; v += step) out.push(Math.round(v * 10) / 10);
  return out;
}
const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/**
 * Readings over time: one solid line per series (BP: systolic and diastolic) with
 * a marker at each reading. The time axis runs from `from` to `to`, which may lie
 * ahead of today so the coming days are visible. Limits are faint dashed lines
 * labelled at the right. Tap or hover anywhere for the nearest reading.
 */
export function ReadingsChart({ points, series, from, to, unit, guides = [], height = 180 }: {
  points: ChartPoint[]; series: { name: string; color: string }[]; from: number; to: number; unit: string;
  /** Dashed reference lines, e.g. 140 for BP. */
  guides?: { v: number; label: string }[]; height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = [...points].sort((a, b) => a.t - b.t);
  const left = 40, right = 14, top = 10, bottom = 22;
  const plotW = width - left - right, plotH = height - top - bottom;
  const all = [...pts.flatMap(p => p.values), ...guides.map(g => g.v)];
  const tk = niceTicks(Math.min(...all) - 2, Math.max(...all) + 2);
  const lo = tk[0], hi = tk[tk.length - 1];
  const x = (t: number) => left + ((t - from) / Math.max(1, to - from)) * plotW;
  const y = (v: number) => top + plotH - ((v - lo) / Math.max(1, hi - lo)) * plotH;
  const h = hover != null ? pts[hover] : null;

  function nearest(clientX: number) {
    const rect = box.current?.getBoundingClientRect(); if (!rect || !pts.length) return;
    const px = clientX - rect.left;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(x(p.t) - px) < Math.abs(x(pts[best].t) - px)) best = i; });
    setHover(best);
  }

  // Date labels: start, middle, end — never touching. "Today" is marked when it lies well inside.
  const dateTicks = [from, from + (to - from) / 2, to];
  const todayInside = now > from + (to - from) * 0.08 && now < to - (to - from) * 0.08;

  return (
    <div ref={box} className="relative select-none w-full min-w-0"
      onMouseMove={e => nearest(e.clientX)} onMouseLeave={() => setHover(null)}
      onTouchStart={e => nearest(e.touches[0].clientX)} onTouchMove={e => nearest(e.touches[0].clientX)}>
      <svg width={width} height={height} className="block" role="img"
        aria-label={`${series.map(s => s.name).join(' and ')} over time, ${pts.length} readings`}>
        {tk.map(t => (
          <g key={t}>
            <line x1={left} x2={left + plotW} y1={y(t)} y2={y(t)} stroke="#eeeeee" strokeWidth={1} />
            <text x={left - 6} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="#666666">{t}</text>
          </g>
        ))}
        {guides.map(g => (
          <g key={g.label}>
            <line x1={left} x2={left + plotW} y1={y(g.v)} y2={y(g.v)} stroke="#d4d4d4" strokeWidth={1} strokeDasharray="3 5" />
            <text x={left + plotW - 2} y={y(g.v) - 4} textAnchor="end" fontSize={10} fill="#8a8a8a">{g.label}</text>
          </g>
        ))}
        {todayInside && (
          <g>
            <line x1={x(now)} x2={x(now)} y1={top} y2={top + plotH} stroke="#cbd5e1" strokeWidth={1} />
            <text x={x(now)} y={height - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="#0f766e">Today</text>
          </g>
        )}
        {dateTicks.map((t, i) => (todayInside && i === 1 && Math.abs(x(t) - x(now)) < 60 ? null : (
          <text key={i} x={x(t)} y={height - 6} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} fontSize={11} fill="#666666">{day(t)}</text>
        )))}
        {h && <line x1={x(h.t)} x2={x(h.t)} y1={top} y2={top + plotH} stroke="#c2c2c2" strokeWidth={1} />}
        {series.map((s, si) => {
          const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.values[si]).toFixed(1)}`).join('');
          return (
            <g key={s.name}>
              {pts.length > 1 && <path d={line} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />}
              {pts.map((p, i) => {
                const cx = x(p.t), cy = y(p.values[si]), r = hover === i ? 5.5 : 4.5;
                return p.src === 'clinic'
                  ? <rect key={i} x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={1.5} fill="#ffffff" stroke={s.color} strokeWidth={2.25} />
                  : <circle key={i} cx={cx} cy={cy} r={r} fill={s.color} stroke="#ffffff" strokeWidth={2} />;
              })}
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 text-white text-xs px-2.5 py-1.5 shadow-lg whitespace-nowrap"
          style={{ left: Math.min(width - 70, Math.max(70, x(h.t))), top: Math.max(16, Math.min(...h.values.map(y)) - 8) }}>
          <div className="text-slate-300">{new Date(h.t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{h.src ? ` · ${h.src === 'clinic' ? 'Clinic' : 'Home'}` : ''}</div>
          <div className="font-bold">{h.label} {unit}</div>
          {h.sub && <div className="text-slate-300">{h.sub}</div>}
        </div>
      )}
    </div>
  );
}
