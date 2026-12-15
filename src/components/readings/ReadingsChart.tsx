import { useEffect, useRef, useState } from 'react';

/** One reading on the chart: its time, a value per series (same order as `series`), and the words for the tooltip. */
export interface ChartPoint { t: number; values: number[]; label: string; sub?: string }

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
 * Readings over time as thin lines with point markers (one shared axis). Two series
 * (BP top and bottom numbers) are named at the line ends; one series needs no legend —
 * the card title names it. Tap or hover anywhere for the nearest reading.
 */
export function ReadingsChart({ points, series, from, to, unit, guides = [], height = 180 }: {
  points: ChartPoint[]; series: { name: string; color: string }[]; from: number; to: number; unit: string;
  /** Dashed reference lines, e.g. 140 for BP. */
  guides?: { v: number; label: string }[]; height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pts = [...points].sort((a, b) => a.t - b.t);
  const named = series.length > 1;
  const left = 40, right = named ? 58 : 12, top = 10, bottom = 22;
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

  // Date labels: start, middle, end — never touching.
  const dateTicks = [from, from + (to - from) / 2, to];

  return (
    <div ref={box} className="relative select-none w-full min-w-0"
      onMouseMove={e => nearest(e.clientX)} onMouseLeave={() => setHover(null)}
      onTouchStart={e => nearest(e.touches[0].clientX)} onTouchMove={e => nearest(e.touches[0].clientX)}>
      <svg width={width} height={height} className="block" role="img"
        aria-label={`${series.map(s => s.name).join(' and ')} over time, ${pts.length} readings`}>
        {tk.map(t => (
          <g key={t}>
            <line x1={left} x2={left + plotW} y1={y(t)} y2={y(t)} stroke="#e7e7e7" strokeWidth={1} />
            <text x={left - 6} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="#666666">{t}</text>
          </g>
        ))}
        {guides.map(g => (
          <g key={g.label}>
            <line x1={left} x2={left + plotW} y1={y(g.v)} y2={y(g.v)} stroke="#a3a3a3" strokeWidth={1} strokeDasharray="4 4" />
            <text x={left + 4} y={y(g.v) - 4} textAnchor="start" fontSize={10} fill="#666666">{g.label}</text>
          </g>
        ))}
        {dateTicks.map((t, i) => (
          <text key={i} x={x(t)} y={height - 6} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} fontSize={11} fill="#666666">{day(t)}</text>
        ))}
        {h && <line x1={x(h.t)} x2={x(h.t)} y1={top} y2={top + plotH} stroke="#c2c2c2" strokeWidth={1} />}
        {series.map((s, si) => {
          const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.values[si]).toFixed(1)}`).join('');
          const last = pts[pts.length - 1];
          return (
            <g key={s.name}>
              {pts.length > 1 && <path d={line} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
              {pts.map((p, i) => (
                <circle key={i} cx={x(p.t)} cy={y(p.values[si])} r={hover === i ? 5 : 4} fill={s.color} stroke="#ffffff" strokeWidth={2} />
              ))}
              {named && last && (
                <text x={x(last.t) + 8} y={y(last.values[si]) + 4} fontSize={11} fontWeight={600} fill="#191919">{s.name}</text>
              )}
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 text-white text-xs px-2.5 py-1.5 shadow-lg whitespace-nowrap"
          style={{ left: Math.min(width - 70, Math.max(70, x(h.t))), top: Math.max(16, Math.min(...h.values.map(y)) - 8) }}>
          <div className="text-slate-300">{new Date(h.t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
          <div className="font-bold">{h.label} {unit}</div>
          {h.sub && <div className="text-slate-300">{h.sub}</div>}
        </div>
      )}
    </div>
  );
}
