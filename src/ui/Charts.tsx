// Lightweight SVG charts (no chart library: fast, crisp, themeable).
import { type MouseEvent, useMemo, useRef, useState } from 'react';
import { fmtClock } from '../lib/format';
import { cx } from './primitives';

export function Sparkline({
  label,
  values,
  color,
  format,
  danger,
}: {
  label: string;
  values: number[];
  color: string;
  format: (v: number) => string;
  danger?: number;
}) {
  const W = 300;
  const H = 34;
  const max = Math.max(1e-9, ...values, danger ?? 0);
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * W, H - (v / max) * (H - 3) - 1.5] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const last = values[values.length - 1] ?? 0;
  return (
    <div>
      <div className="mb-0.5 flex items-baseline justify-between text-[11px]">
        <span className="text-fg-subtle">{label}</span>
        <span className="font-mono tabular-nums text-fg">{format(last)}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[34px] w-full overflow-visible">
        {danger !== undefined && danger <= max && (
          <line x1={0} x2={W} y1={H - (danger / max) * (H - 3) - 1.5} y2={H - (danger / max) * (H - 3) - 1.5} style={{ stroke: 'var(--bad)' }} strokeOpacity={0.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        )}
        <path d={`${line}L${W},${H}L0,${H}Z`} style={{ fill: color }} fillOpacity={0.12} />
        <path d={line} fill="none" style={{ stroke: color }} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
  area?: boolean;
}

/** Multi-series time chart with hover readout; fills its container's height. `stack` stacks area series. */
export function TimeChart({
  title,
  t,
  series,
  format,
  stack,
  minMax = 0,
  markers = [],
  className,
}: {
  title: string;
  t: number[];
  series: Series[];
  format: (v: number) => string;
  stack?: boolean;
  minMax?: number;
  markers?: { t: number; color: string; label: string }[];
  className?: string;
}) {
  const W = 600;
  const H = 100;
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = t.length;

  const { paths, max, t0, t1 } = useMemo(() => {
    const t0 = n ? t[0] : 0;
    const t1 = n ? Math.max(t[n - 1], t0 + 1) : 1;
    const xs = (tt: number) => ((tt - t0) / (t1 - t0)) * W;
    const cum = new Array(n).fill(0);
    const stacked = series.map((s) => {
      const lo = [...cum];
      const hi = s.values.map((v, i) => (stack && s.area ? (cum[i] += v) : v));
      return { s, lo: stack && s.area ? lo : null, hi };
    });
    let max = minMax;
    for (const st of stacked) for (const v of st.hi) if (Number.isFinite(v)) max = Math.max(max, v);
    max = niceMax(max);
    const ys = (v: number) => H - 2 - (Math.min(v, max) / max) * (H - 6);
    const paths = stacked.map(({ s, lo, hi }) => {
      const line = hi.map((v, i) => `${i ? 'L' : 'M'}${xs(t[i]).toFixed(1)},${ys(v).toFixed(1)}`).join('');
      let area = '';
      if (s.area && n) {
        const base = lo
          ? lo.map((_, i) => `L${xs(t[n - 1 - i]).toFixed(1)},${ys(lo[n - 1 - i]).toFixed(1)}`).join('')
          : `L${xs(t[n - 1])},${H - 2}L${xs(t[0])},${H - 2}`;
        area = `${line}${base}Z`;
      }
      // A stacked layer that is empty everywhere draws no line (it would sit on top of the layer below).
      const empty = !!lo && s.values.every((v) => !(v > 0));
      return { s, line, area, empty };
    });
    return { paths, max, t0, t1 };
  }, [t, series, stack, n, minMax]);

  const xOf = (tt: number) => ((tt - t0) / (t1 - t0)) * W;
  const onMove = (e: MouseEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !n) return;
    const frac = (e.clientX - r.left) / r.width;
    const target = t0 + frac * (t1 - t0);
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(t[i] - target) < Math.abs(t[best] - target)) best = i;
    setHover(best);
  };

  const cur = hover ?? n - 1;
  // Lines are drawn top layer first so the layer below wins where they touch.
  const lines = stack ? [...paths].reverse() : paths;
  return (
    <div className={cx('flex min-h-0 min-w-0 flex-col rounded-xl border border-fg/[0.06] bg-inset px-2.5 pb-2 pt-2', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[11px] font-semibold text-fg-muted">{title}</span>
        <span className="font-mono text-[9.5px] text-fg-subtle">{n ? fmtClock(t[cur]) : ''}</span>
      </div>
      <div className="mt-0.5 flex flex-wrap gap-x-2.5">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] text-fg-subtle">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
            {s.label}
            <span className="font-mono tabular-nums text-fg">{n ? format(s.values[cur] ?? 0) : '—'}</span>
          </span>
        ))}
      </div>
      <div className="relative mt-1.5 min-h-[56px] flex-1">
        <svg
          ref={ref}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 block h-full w-full"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        >
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1={0} x2={W} y1={H - 2 - f * (H - 6)} y2={H - 2 - f * (H - 6)} style={{ stroke: 'var(--fg)' }} strokeOpacity={0.07} vectorEffect="non-scaling-stroke" />
          ))}
          {markers
            .filter((m) => m.t >= t0 && m.t <= t1)
            .map((m) => (
              <line key={`${m.t}-${m.label}`} x1={xOf(m.t)} x2={xOf(m.t)} y1={0} y2={H} style={{ stroke: m.color }} strokeOpacity={0.6} strokeDasharray="3 3" vectorEffect="non-scaling-stroke">
                <title>{m.label}</title>
              </line>
            ))}
          {paths.map(({ s, area }) => area && <path key={`a-${s.key}`} d={area} style={{ fill: s.color }} fillOpacity={0.14} />)}
          {lines.map(
            ({ s, line, empty }) =>
              !empty && <path key={`l-${s.key}`} d={line} fill="none" style={{ stroke: s.color }} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />,
          )}
          {hover !== null && n > 0 && (
            <line x1={xOf(t[hover])} x2={xOf(t[hover])} y1={0} y2={H} style={{ stroke: 'var(--fg)' }} strokeOpacity={0.3} vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <div className="pointer-events-none absolute left-1 top-0 font-mono text-[9.5px] text-fg-subtle">{format(max)}</div>
      </div>
    </div>
  );
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}
