// A component on the canvas: identity, live health and the numbers that matter.
import { Handle, type NodeProps, Position } from '@xyflow/react';
import { Bug, Flame, Lock, Skull, Snail } from 'lucide-react';
import { memo, useMemo } from 'react';
import { KINDS, resolveNodeParams } from '../engine/catalog';
import type { ComponentKind, NodeParams, NodeStats } from '../engine/types';
import type { AppNode } from '../lib/design';
import { fmtMs, fmtNum, fmtPct, fmtRate } from '../lib/format';
import { useSim } from '../store/simStore';
import { KIND_ICONS } from './icons';
import { cx } from './primitives';

/** Static, design-time facts shown before the simulation runs. */
function summary(kind: ComponentKind, p: NodeParams): string[] {
  const inst = p.autoscale ? `${p.minInstances}–${p.maxInstances} inst (auto)` : `${p.instances} × ${fmtNum(p.capacity)}/s`;
  switch (kind) {
    case 'client':
      return [`${fmtRate(p.rps)}`, `${Math.round(p.readRatio * 100)}% reads`, p.pattern];
    case 'cdn':
      return [`hit ${fmtPct(p.hitRate, 0)}`, `${fmtMs(p.latencyMs)}`];
    case 'gateway':
      return [p.rateLimit > 0 ? `limit ${fmtRate(p.rateLimit)}` : 'no rate limit', fmtMs(p.latencyMs)];
    case 'loadBalancer':
      return [p.algorithm];
    case 'service':
    case 'worker':
      return [inst, fmtMs(p.latencyMs)];
    case 'serverless':
      return [`≤ ${fmtNum(p.concurrencyLimit)} concurrent`, `cold ${fmtMs(p.coldStartMs)}`];
    case 'cache':
      return [`hit ${fmtPct(p.hitRate, 0)}`, `${p.instances} × ${fmtNum(p.capacity)}/s`];
    case 'sqlDb':
      return [
        `${fmtNum(p.capacity)} r · ${fmtNum(p.writeCapacity)} w /s`,
        p.shards > 1 ? `${p.shards} shards` : p.replicas > 0 ? `${p.replicas} replica${p.replicas > 1 ? 's' : ''}` : 'no replica',
      ];
    case 'nosqlDb':
      return [`${p.instances} nodes`, `${fmtNum(p.capacity)} r · ${fmtNum(p.writeCapacity)} w /s each`];
    case 'objectStore':
      return [`${fmtNum(p.capacity)} GET · ${fmtNum(p.writeCapacity)} PUT /s`];
    case 'search':
      return [`${p.instances} nodes`, `${fmtNum(p.capacity)} q/s each`];
    case 'queue':
      return [p.delivery === 'broadcast' ? 'pub/sub' : 'work queue', p.partitions > 0 ? `${p.partitions} partitions` : `DLQ after ${p.maxDeliveries}`];
    case 'externalApi':
      return [`quota ${fmtRate(p.capacity)}`, fmtMs(p.latencyMs)];
  }
}

function liveChips(kind: ComponentKind, s: NodeStats, scalable: boolean): string[] {
  const chips: string[] = [];
  if (scalable && kind !== 'client') {
    chips.push(`${s.instances} inst${s.starting ? ` +${s.starting}` : ''}`);
  }
  if (s.hitRate !== undefined) chips.push(`hit ${fmtPct(s.hitRate, 0)}`);
  if (s.backlog !== undefined && s.backlog >= 1) chips.push(`backlog ${fmtNum(s.backlog)}`);
  if (s.lagSec !== undefined && s.lagSec >= 1) chips.push(`lag ${s.lagSec.toFixed(0)}s`);
  if (s.dlq) chips.push(`DLQ ${fmtNum(s.dlq)}`);
  if (s.coldStartPct) chips.push(`cold ${fmtPct(s.coldStartPct, 0)}`);
  if (s.replicasUp !== undefined) chips.push(`${s.replicasUp} replica${s.replicasUp === 1 ? '' : 's'}`);
  if (s.limitedBy === 'concurrency' && s.util > 0.9) chips.push('threads full');
  return chips.slice(0, 3);
}

const STATUS_LABEL = { idle: 'Idle', ok: 'Healthy', warn: 'Busy', hot: 'Overloaded', down: 'Down' } as const;

export const SystemNode = memo(function SystemNode({ id, data, selected }: NodeProps<AppNode>) {
  const def = KINDS[data.kind];
  const Icon = KIND_ICONS[data.kind];
  const live = useSim((s) => s.live);
  const stats = useSim((s) => s.snapshot?.nodes[id]);
  const isBottleneck = useSim((s) => s.live && s.snapshot?.global.bottleneckId === id && (s.snapshot?.nodes[id]?.util ?? 0) > 0.75);
  const source = useSim((s) => (data.kind === 'client' ? s.snapshot?.global.sources.find((x) => x.id === id) : undefined));
  const p = useMemo(() => resolveNodeParams(data.kind, data.params), [data.kind, data.params]);
  const status = live && stats ? stats.status : 'idle';
  const showLive = live && stats;
  const util = stats?.util ?? 0;

  return (
    <div
      className={cx('stampede-node group', `status-${status}`, selected && 'is-selected')}
      style={{ ['--accent' as string]: def.accent }}
      title={showLive ? stats.insight : def.tagline}
    >
      {def.hasInput && <Handle type="target" position={Position.Left} className="stampede-handle" />}
      {isBottleneck && (
        <div className="absolute -top-2.5 right-3 z-10 inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white shadow-lg shadow-rose-900/50">
          <Flame size={11} /> Bottleneck
        </div>
      )}
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
          style={{ background: `color-mix(in oklab, ${def.accent} 16%, transparent)`, borderColor: `color-mix(in oklab, ${def.accent} 35%, transparent)`, color: def.accent }}
        >
          <Icon size={18} strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-[14px] font-semibold leading-tight text-white">{data.label}</span>
            {data.locked && <Lock size={11} className="shrink-0 text-slate-500" aria-label="Locked" />}
          </div>
          <div className="truncate text-[11.5px] leading-tight text-slate-400">{def.name}</div>
        </div>
        <div className="flex items-center gap-1">
          {stats?.slowed && <Snail size={13} className="text-amber-300" aria-label="Slowed" />}
          {stats?.injectedErrors && <Bug size={13} className="text-rose-300" aria-label="Injecting errors" />}
          {status === 'down' ? (
            <Skull size={14} className="text-rose-400" aria-label="Down" />
          ) : (
            <span className={cx('status-dot', `dot-${status}`)} title={STATUS_LABEL[status]} />
          )}
        </div>
      </div>

      {showLive ? (
        <div className="mt-2.5 space-y-2">
          {data.kind !== 'client' && data.kind !== 'queue' && (
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div className={cx('h-full rounded-full transition-[width] duration-300', `bar-${status}`)} style={{ width: `${Math.min(100, util * 100)}%` }} />
              </div>
              <span className={cx('w-10 text-right font-mono text-[11px] tabular-nums', util > 1 ? 'text-rose-300' : 'text-slate-300')}>
                {util >= 10 ? '>999%' : `${Math.round(util * 100)}%`}
              </span>
            </div>
          )}
          <div className="grid grid-cols-3 gap-1 font-mono text-[11.5px] tabular-nums">
            <Metric label={data.kind === 'client' ? 'sent' : 'in'} value={fmtRate(stats.rpsIn)} />
            <Metric label={data.kind === 'client' ? 'p99' : 'resp'} value={data.kind === 'client' ? fmtMs(source?.p99 ?? stats.respMs) : fmtMs(stats.respMs)} />
            <Metric
              label="errors"
              value={fmtPct(data.kind === 'client' ? (source?.errorRate ?? stats.failProb) : stats.failProb, 1)}
              bad={(data.kind === 'client' ? (source?.errorRate ?? stats.failProb) : stats.failProb) > 0.01}
            />
          </div>
          {liveChips(data.kind, stats, def.scalable).length > 0 && (
            <div className="flex flex-wrap gap-1">
              {liveChips(data.kind, stats, def.scalable).map((c) => (
                <span key={c} className="rounded bg-white/[0.06] px-1.5 py-px font-mono text-[10.5px] text-slate-300">
                  {c}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1">
          {summary(data.kind, p).map((c) => (
            <span key={c} className="rounded bg-white/[0.05] px-1.5 py-px font-mono text-[10.5px] text-slate-400">
              {c}
            </span>
          ))}
        </div>
      )}
      {def.hasOutput && <Handle type="source" position={Position.Right} className="stampede-handle" />}
    </div>
  );
});

function Metric({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-md bg-black/25 px-1.5 py-1">
      <div className="text-[9.5px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={cx('truncate', bad ? 'text-rose-300' : 'text-slate-100')}>{value}</div>
    </div>
  );
}
