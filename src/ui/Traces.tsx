// Distributed tracing for simulated requests: pick a request, see where its time went.
import { useMemo, useState } from 'react';

import type { Trace } from '../engine/types';
import { fmtClock, fmtMs } from '../lib/format';
import { useDesign } from '../store/designStore';
import { useSim } from '../store/simStore';
import { KIND_ICONS } from './icons';
import { Tabs, cx } from './primitives';

type Bucket = 'slowest' | 'errors' | 'recent';

export function Traces() {
  const traces = useSim((s) => s.traces);
  const live = useSim((s) => s.live);
  const [bucket, setBucket] = useState<Bucket>('slowest');
  const [pinned, setPinned] = useState<Trace | null>(null);

  const list = useMemo(() => {
    const l = traces[bucket];
    return bucket === 'recent' ? [...l].reverse() : l;
  }, [traces, bucket]);
  const selected = pinned ?? list[0] ?? null;

  if (!live) return <Empty text="Run the simulation to collect request traces." />;

  return (
    <div className="flex h-full min-h-0 gap-3">
      <div className="flex w-[290px] shrink-0 flex-col">
        <Tabs
          value={bucket}
          onChange={(b) => {
            setBucket(b);
            setPinned(null);
          }}
          tabs={[
            { value: 'slowest', label: 'Slowest' },
            { value: 'errors', label: 'Errors', badge: traces.errors.length ? <span className="font-mono text-[10px] text-bad">{traces.errors.length}</span> : undefined },
            { value: 'recent', label: 'Recent' },
          ]}
        />
        <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto rounded-lg border border-fg/[0.06] bg-inset">
          {list.length === 0 && <div className="p-3 text-[12px] text-fg-subtle">{bucket === 'errors' ? 'No failed requests. Nice.' : 'Nothing yet.'}</div>}
          {list.map((tr) => (
            <button
              key={tr.id}
              type="button"
              onClick={() => setPinned(tr)}
              className={cx(
                'flex w-full items-center gap-2 border-b border-fg/[0.04] px-2.5 py-1.5 text-left text-[11.5px] hover:bg-fg/[0.04]',
                selected?.id === tr.id && 'bg-fg/[0.07]',
              )}
            >
              <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', tr.ok ? 'bg-ok' : 'bg-bad')} />
              <span className="min-w-0 flex-1 truncate text-fg-muted">{tr.sourceLabel}</span>
              <span className="rounded bg-fg/[0.06] px-1 font-mono text-[9.5px] text-fg-subtle">{tr.cls === 'read' ? 'READ' : 'WRITE'}</span>
              <span className={cx('w-14 text-right font-mono tabular-nums', tr.ok ? 'text-fg' : 'text-bad')}>{fmtMs(tr.duration)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto">{selected ? <Waterfall trace={selected} /> : <Empty text="Select a request." />}</div>
    </div>
  );
}

/** Where a span's duration label fits: after the bar, before it, or inside a long bar. */
function labelAt(left: number, width: number): 'after' | 'before' | 'inside' {
  if (left + width <= 70) return 'after';
  if (left >= 30) return 'before';
  return 'inside';
}

function Waterfall({ trace }: { trace: Trace }) {
  const total = Math.max(trace.duration, ...trace.spans.map((s) => s.start + s.duration), 0.001);
  const select = useDesign((s) => s.select);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[13px] font-semibold text-fg">
          {trace.cls === 'read' ? 'Read' : 'Write'} from {trace.sourceLabel}
        </span>
        <span className={cx('font-mono text-[12px]', trace.ok ? 'text-ok' : 'text-bad')}>
          {trace.ok ? 'OK' : `FAILED — ${trace.error ?? 'error'}`} · {fmtMs(trace.duration)}
        </span>
        <span className="font-mono text-[11px] text-fg-subtle">at {fmtClock(trace.t)}</span>
      </div>
      <div className="relative">
        <div className="mb-1 ml-[200px] flex justify-between font-mono text-[9.5px] text-fg-subtle">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f}>{fmtMs(total * f)}</span>
          ))}
        </div>
        {trace.spans.map((s, i) => {
          const Icon = KIND_ICONS[s.kind];
          const left = (s.start / total) * 100;
          const width = Math.max(0.4, (s.duration / total) * 100);
          return (
            <div key={i} className="group flex h-6 items-center text-[11.5px]">
              <button
                type="button"
                onClick={() => select(s.nodeId)}
                className="flex w-[200px] shrink-0 items-center gap-1.5 truncate pr-2 text-left text-fg-muted hover:text-fg"
                style={{ paddingLeft: s.depth * 12 }}
                title="Select on canvas"
              >
                {Icon && <Icon size={12} className="shrink-0 text-fg-subtle" />}
                <span className="truncate">{s.label}</span>
              </button>
              <div className="relative h-full flex-1 border-l border-fg/[0.06]">
                <div className="absolute inset-y-0 left-0 right-0 opacity-0 group-hover:opacity-100 bg-fg/[0.02]" />
                <div
                  className={cx('absolute top-1/2 h-3 -translate-y-1/2 rounded-sm', !s.ok && 'ring-1 ring-bad/70')}
                  style={{
                    left: `${left}%`,
                    width: `${width}%`,
                    background: s.ok ? 'color-mix(in oklab, var(--accent-solid) 80%, transparent)' : 'var(--bad-solid)',
                  }}
                />
                {s.cutAt !== undefined && (
                  <div className="absolute inset-y-0.5 w-px bg-warn" style={{ left: `${(s.cutAt / total) * 100}%` }} title="Caller gave up here (timeout)" />
                )}
                <span
                  className={cx(
                    'absolute top-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-[10px]',
                    labelAt(left, width) === 'inside' ? 'pr-1.5 text-white/90' : 'text-fg-subtle',
                    labelAt(left, width) === 'after' ? 'pl-1.5' : labelAt(left, width) === 'before' && 'pr-1.5',
                  )}
                  style={
                    labelAt(left, width) === 'after'
                      ? { left: `${left + width}%` }
                      : labelAt(left, width) === 'before'
                        ? { right: `${100 - left}%` }
                        : { right: `${100 - left - width}%` }
                  }
                >
                  {fmtMs(s.duration)}
                  {s.note && <span className="ml-1.5 text-fg-subtle">{s.note}</span>}
                  {s.error && <span className="ml-1.5 text-bad">{s.error}</span>}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="flex h-full items-center justify-center text-[12.5px] text-fg-subtle">{text}</div>;
}
