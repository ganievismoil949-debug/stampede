// Bottom panel: time-series charts, the incident log, request traces and design review.
import { ChevronDown, ChevronUp, CircleCheck, CircleX, Info, TriangleExclamationPoint } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { type Finding, reviewDesign } from '../engine/review';
import { fmtClock, fmtMoney, fmtMs, fmtPct, fmtRate } from '../lib/format';
import { controller } from '../sim/controller';
import { type DockTab, useApp } from '../store/appStore';
import { useDesign } from '../store/designStore';
import { useSim } from '../store/simStore';
import { TimeChart } from './Charts';
import { IconButton, Tabs, cx } from './primitives';
import { Traces } from './Traces';

const WINDOW = 180;

export function Dock() {
  const open = useApp((s) => s.dockOpen);
  const tab = useApp((s) => s.dockTab);
  const setDock = useApp((s) => s.setDock);
  const errorEvents = useSim((s) => s.events.filter((e) => e.level === 'error').length);
  const review = useReview();
  const findings = review.filter((f) => f.severity !== 'info').length;

  return (
    <section className={cx('flex shrink-0 flex-col border-t border-fg/[0.07] bg-panel/95', open ? 'h-[264px]' : 'h-10')}>
      <div className="flex h-10 shrink-0 items-center gap-2 px-3">
        <Tabs<DockTab>
          value={tab}
          onChange={(t) => setDock(true, t)}
          tabs={[
            { value: 'charts', label: 'Charts' },
            { value: 'events', label: 'Events', badge: errorEvents ? <span className="rounded bg-bad/20 px-1 font-mono text-[10px] text-bad">{errorEvents}</span> : undefined },
            { value: 'traces', label: 'Traces' },
            { value: 'review', label: 'Design review', badge: findings ? <span className="rounded bg-warn/20 px-1 font-mono text-[10px] text-warn">{findings}</span> : undefined },
          ]}
        />
        <div className="flex-1" />
        <IconButton label={open ? 'Collapse panel' : 'Expand panel'} onClick={() => setDock(!open)}>
          {open ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </IconButton>
      </div>
      {open && (
        <div className="min-h-0 flex-1 px-3 pb-3">
          {tab === 'charts' && <ChartsTab />}
          {tab === 'events' && <EventsTab />}
          {tab === 'traces' && <Traces />}
          {tab === 'review' && <ReviewTab findings={review} />}
        </div>
      )}
    </section>
  );
}

function ChartsTab() {
  const history = useSim((s) => s.history);
  const events = useSim((s) => s.events);
  const live = useSim((s) => s.live);
  const h = history.slice(-WINDOW);
  const t = h.map((p) => p.t);
  const markers = useMemo(
    () =>
      events
        .filter((e) => /^Chaos|spike|celebrity|viral|crash/i.test(e.message))
        .map((e) => ({ t: e.t, color: e.level === 'error' ? 'var(--bad)' : 'var(--warn)', label: e.message })),
    [events],
  );
  if (!live || h.length < 2) {
    return <div className="flex h-full items-center justify-center text-[12.5px] text-fg-subtle">Press Space to start the simulation — charts fill in as it runs.</div>;
  }
  return (
    <div className="grid h-full auto-rows-fr grid-cols-2 gap-2.5 xl:grid-cols-4">
      <TimeChart
        title="Throughput"
        t={t}
        stack
        format={fmtRate}
        markers={markers}
        series={[
          { key: 'ok', label: 'OK', color: 'var(--chart-1)', values: h.map((p) => p.okRps), area: true },
          { key: 'fail', label: 'Failed', color: 'var(--bad)', values: h.map((p) => p.failRps), area: true },
        ]}
      />
      <TimeChart
        title="Latency"
        t={t}
        format={fmtMs}
        markers={markers}
        series={[
          { key: 'p50', label: 'p50', color: 'var(--chart-3)', values: h.map((p) => p.p50) },
          { key: 'p95', label: 'p95', color: 'var(--chart-2)', values: h.map((p) => p.p95) },
          { key: 'p99', label: 'p99', color: 'var(--chart-1)', values: h.map((p) => p.p99) },
        ]}
      />
      <TimeChart
        title="Error rate"
        t={t}
        minMax={0.02}
        format={(v) => fmtPct(v)}
        markers={markers}
        series={[{ key: 'err', label: 'Errors', color: 'var(--bad)', values: h.map((p) => p.errorRate), area: true }]}
      />
      <TimeChart
        title="Cost run-rate"
        t={t}
        format={(v) => `${fmtMoney(v)}/mo`}
        markers={markers}
        series={[{ key: 'cost', label: 'Cost', color: 'var(--chart-3)', values: h.map((p) => p.cost), area: true }]}
      />
    </div>
  );
}

function EventsTab() {
  const events = useSim((s) => s.events);
  const select = useDesign((s) => s.select);
  const list = useMemo(() => [...events].reverse(), [events]);
  if (!list.length) return <div className="flex h-full items-center justify-center text-[12.5px] text-fg-subtle">Autoscaling, failovers, circuit breakers and failures will be logged here.</div>;
  return (
    <div className="h-full overflow-y-auto rounded-lg border border-fg/[0.06] bg-inset font-mono text-[11.5px]">
      {list.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => (e.nodeId ? select(e.nodeId) : e.edgeId ? select(e.edgeId, 'edge') : undefined)}
          className="flex w-full items-start gap-2.5 border-b border-fg/[0.04] px-3 py-1.5 text-left hover:bg-fg/[0.03]"
        >
          <span className="w-10 shrink-0 text-fg-subtle">{fmtClock(e.t)}</span>
          <span
            className={cx(
              'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
              e.level === 'error' && 'bg-bad',
              e.level === 'warn' && 'bg-warn',
              e.level === 'success' && 'bg-ok',
              e.level === 'info' && 'bg-accent-solid',
            )}
          />
          <span className={cx('font-sans', e.level === 'error' ? 'text-bad' : e.level === 'warn' ? 'text-warn' : 'text-fg-muted')}>{e.message}</span>
        </button>
      ))}
    </div>
  );
}

/** Re-runs the design review shortly after the design stops changing. */
function useReview(): Finding[] {
  const version = useDesign((s) => s.version);
  const mode = useApp((s) => s.mode);
  const [findings, setFindings] = useState<Finding[]>([]);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        setFindings(reviewDesign(controller.simDesign()));
      } catch {
        setFindings([]);
      }
    }, 350);
    return () => clearTimeout(id);
  }, [version, mode]);
  return findings;
}

function ReviewTab({ findings }: { findings: Finding[] }) {
  const select = useDesign((s) => s.select);
  if (!findings.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <CircleCheck className="text-ok" size={26} />
        <div className="text-[13px] font-medium text-fg">No problems found at today’s traffic.</div>
        <div className="text-[12px] text-fg-subtle">Now try the Breaking point finder, or start breaking things with chaos.</div>
      </div>
    );
  }
  return (
    <div className="grid h-full auto-rows-min grid-cols-1 gap-1.5 overflow-y-auto lg:grid-cols-2">
      {findings.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => (f.nodeId ? select(f.nodeId) : f.edgeId ? select(f.edgeId, 'edge') : undefined)}
          className={cx(
            'flex gap-2.5 rounded-lg border p-2.5 text-left transition-colors hover:bg-fg/[0.04]',
            f.severity === 'error' && 'border-bad/25 bg-bad/[0.06]',
            f.severity === 'warn' && 'border-warn/25 bg-warn/[0.05]',
            f.severity === 'info' && 'border-fg/[0.07] bg-fg/[0.02]',
          )}
        >
          {f.severity === 'error' ? (
            <CircleX size={16} className="mt-px shrink-0 text-bad" />
          ) : f.severity === 'warn' ? (
            <TriangleExclamationPoint size={16} className="mt-px shrink-0 text-warn" />
          ) : (
            <Info size={16} className="mt-px shrink-0 text-accent" />
          )}
          <span>
            <span className="block text-[12.5px] font-medium text-fg">{f.title}</span>
            <span className="mt-0.5 block text-[11.5px] leading-snug text-fg-subtle">{f.detail}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
