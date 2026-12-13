// A call between components: traffic particles, health colour and policy badges.
import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getBezierPath } from '@xyflow/react';
import { memo, useLayoutEffect, useRef } from 'react';
import { resolveEdgeParams } from '../engine/catalog';
import type { AppEdge } from '../lib/design';
import { fmtMs, fmtPct, fmtRate } from '../lib/format';
import { useDesign } from '../store/designStore';
import { useSim } from '../store/simStore';
import { cx } from './primitives';

export const FlowEdge = memo(function FlowEdge(props: EdgeProps<AppEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, data, source, target } = props;
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, curvature: 0.35 });
  const stats = useSim((s) => s.snapshot?.edges[id]);
  const live = useSim((s) => s.live);
  const running = useSim((s) => s.running);
  const srcKind = useDesign((s) => s.nodes.find((n) => n.id === source)?.data.kind);
  const tgtKind = useDesign((s) => s.nodes.find((n) => n.id === target)?.data.kind);
  const fromQueue = srcKind === 'queue';
  const groupRef = useRef<SVGGElement>(null);

  // SMIL particles live on the edge's own <svg>: freeze them while paused.
  useLayoutEffect(() => {
    const svg = groupRef.current?.ownerSVGElement;
    if (!svg) return;
    if (running) svg.unpauseAnimations();
    else svg.pauseAnimations();
  });

  const p = resolveEdgeParams(data?.params, srcKind, tgtKind);
  const rps = live && stats ? stats.rps : 0;
  const failRate = live && stats ? stats.failRate : 0;
  const partitioned = !!stats?.partitioned;
  const circuit = stats?.circuit ?? 'off';
  const unhealthy = live && stats && !stats.healthy;

  const failing = failRate > 0.05 || partitioned || circuit === 'open';
  const color = partitioned || unhealthy ? '#f43f5e' : failing ? '#fb7185' : fromQueue ? '#2dd4bf' : live && rps > 0 ? '#38bdf8' : '#64748b';
  const width = live && rps > 0 ? Math.min(5, 1.4 + Math.log10(rps + 1) * 0.7) : 1.4;

  const count = live && rps > 0.05 ? Math.max(1, Math.min(8, Math.round(Math.log10(rps + 1) * 1.9))) : 0;
  const red = failRate > 0.004 ? Math.max(1, Math.round(count * Math.min(1, failRate))) : 0;
  const dur = fromQueue ? 2.4 : 1.6;

  const badges: { text: string; tone: string; title: string }[] = [];
  if (p.filter !== 'all') badges.push({ text: p.filter === 'read' ? 'R' : 'W', tone: 'slate', title: `Carries ${p.filter}s only` });
  if (p.calls > 1) badges.push({ text: `×${p.calls}`, tone: p.calls >= 5 ? 'amber' : 'slate', title: `${p.calls} calls per request` });
  if (p.timeoutMs > 0 && srcKind !== 'client') badges.push({ text: `⏱ ${fmtMs(p.timeoutMs)}`, tone: 'slate', title: 'Timeout' });
  if (p.retries > 0) badges.push({ text: `↻${p.retries}`, tone: p.retries >= 2 && !p.circuitBreaker ? 'amber' : 'slate', title: `${p.retries} retries` });
  if (p.circuitBreaker)
    badges.push({
      text: circuit === 'open' ? 'CB OPEN' : circuit === 'half-open' ? 'CB ½' : 'CB',
      tone: circuit === 'open' ? 'rose' : circuit === 'half-open' ? 'amber' : 'emerald',
      title: `Circuit breaker: ${circuit}`,
    });
  if (p.optional) badges.push({ text: 'opt', tone: 'slate', title: 'Optional: failures degrade, not fail, the caller' });
  if (partitioned) badges.push({ text: '✂ partition', tone: 'rose', title: 'Network partition' });
  if (unhealthy) badges.push({ text: 'unhealthy', tone: 'rose', title: 'Removed from rotation by health checks' });

  const showRate = live && rps > 0;
  const showLabel = showRate || badges.length > 0 || selected;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={cx('stampede-edge', selected && 'is-selected')}
        style={{
          stroke: color,
          strokeWidth: selected ? width + 1 : width,
          strokeOpacity: live ? 0.75 : 0.55,
          strokeDasharray: partitioned ? '6 5' : fromQueue ? '2 5' : undefined,
          strokeLinecap: 'round',
        }}
        interactionWidth={22}
      />
      <g ref={groupRef} className="pointer-events-none">
        {Array.from({ length: count }, (_, i) => (
          <circle key={`${count}-${i}`} r={i < red ? 3 : 2.4} fill={i < red ? '#fb7185' : fromQueue ? '#5eead4' : '#bae6fd'} opacity={0.95}>
            <animateMotion dur={`${dur}s`} repeatCount="indefinite" begin={`${(-(i * dur) / count).toFixed(3)}s`} path={path} rotate="auto" />
          </circle>
        ))}
      </g>
      {showLabel && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan pointer-events-none absolute flex items-center gap-1"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {showRate && (
              <span
                className={cx(
                  'rounded-md border px-1.5 py-px font-mono text-[10px] tabular-nums shadow-sm backdrop-blur',
                  failRate > 0.01 ? 'border-rose-400/40 bg-rose-950/80 text-rose-200' : 'border-white/10 bg-[#0b1020]/85 text-slate-200',
                )}
              >
                {fmtRate(rps)}
                {failRate > 0.001 && <span className="ml-1 text-rose-300">{fmtPct(failRate, 0)} err</span>}
                {stats && stats.amplification > 1.15 && <span className="ml-1 text-amber-300">×{stats.amplification.toFixed(1)}</span>}
              </span>
            )}
            {badges.map((b) => (
              <span
                key={b.text}
                title={b.title}
                className={cx(
                  'rounded border px-1 py-px font-mono text-[9.5px] font-medium backdrop-blur',
                  b.tone === 'rose' && 'border-rose-400/40 bg-rose-950/80 text-rose-200',
                  b.tone === 'amber' && 'border-amber-400/40 bg-amber-950/80 text-amber-200',
                  b.tone === 'emerald' && 'border-emerald-400/30 bg-emerald-950/80 text-emerald-200',
                  b.tone === 'slate' && 'border-white/10 bg-[#0b1020]/85 text-slate-300',
                )}
              >
                {b.text}
              </span>
            ))}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
