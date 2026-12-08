import { useEffect, useRef, useState } from 'react';

/** Rounded 4px top on a bar anchored to the baseline. */
function barPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
/** 0, a round middle, a round top that covers the max. */
function ticks(max: number, whole: boolean): number[] {
  if (max <= 0) return [0, 1];
  const raw = whole ? Math.max(1, Math.ceil(max / 2)) : max / 2;
  const p = 10 ** Math.floor(Math.log10(raw));
  // Small counts: the exact whole step (0 · 3 · 6), not a jump to 0 · 5 · 10.
  if (whole && raw <= 10) return [0, raw, raw * 2];
  const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= raw) ?? raw;
  return [0, step, step * 2];
}
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const weekday = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' });

/**
 * One measure per day as thin bars (one hue, no legend — the title names it).
 * Hover / tap a day for its exact value. Grid and axis stay quiet.
 */
export function DayBars({ data, format = String, axisFormat, unit, unitOne, height = 170 }: {
  data: { day: string; value: number }[]; format?: (n: number) => string; axisFormat?: (n: number) => string;
  /** e.g. "orders", and "order" for exactly one. */
  unit: string; unitOne?: string; height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const left = 44, bottom = 22, top = 8;
  const plotW = width - left - 4, plotH = height - top - bottom;
  const max = Math.max(...data.map(d => d.value), 0);
  const tk = ticks(max, data.every(d => Number.isInteger(d.value)));
  const yMax = tk[tk.length - 1] || 1;
  const step = plotW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(28, step - 2)); // ≥2px surface gap between bars
  // A date label needs ~46px; show every Nth so they never touch.
  const every = Math.max(1, Math.ceil((data.length <= 7 ? 30 : 46) / step));
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const h = hover != null ? data[hover] : null;

  return (
    <div ref={box} className="relative select-none w-full min-w-0 overflow-hidden">
      <svg width={width} height={height} className="block" role="img" aria-label={`${unit || 'Value'} per day`}>
        {tk.map(t => (
          <g key={t}>
            <line x1={left} x2={width - 4} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={left - 6} y={y(t) + 3.5} textAnchor="end" fontSize={11} fill="#94a3b8">{(axisFormat ?? format)(t)}</text>
          </g>
        ))}
        {data.map((d, k) => {
          const x = left + k * step + (step - barW) / 2;
          const bh = (d.value / yMax) * plotH;
          return (
            <g key={d.day}>
              <path d={barPath(x, top + plotH - bh, barW, bh)} fill={hover === k ? '#115e59' : '#0d9488'} />
              {(k === data.length - 1 || (k % every === 0 && data.length - 1 - k >= every)) && (
                <text x={k === data.length - 1 && every > 1 ? left + (k + 1) * step : left + k * step + step / 2} y={height - 6}
                  textAnchor={k === data.length - 1 && every > 1 ? 'end' : 'middle'} fontSize={11} fill="#94a3b8">
                  {data.length <= 7 ? weekday(d.day) : dayLabel(d.day)}
                </text>
              )}
              {/* Hit area: the whole column, wider than the bar */}
              <rect x={left + k * step} y={top} width={step} height={plotH} fill="transparent"
                onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(k)} />
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 text-white text-xs px-2.5 py-1.5 shadow-lg whitespace-nowrap"
          style={{ left: Math.min(width - 60, Math.max(60, left + hover * step + step / 2)), top: Math.max(14, y(h.value) - 6) }}>
          <div className="text-slate-300">{weekday(h.day)}, {dayLabel(h.day)}</div>
          <div className="font-bold">{format(h.value)}{unit ? ` ${h.value === 1 && unitOne ? unitOne : unit}` : ''}</div>
        </div>
      )}
    </div>
  );
}
