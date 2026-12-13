// Floating scorecard: the level's objectives with live values during a test run.
import { CircleCheck, CircleX, Target } from 'lucide-react';
import { type Metric, metricValue } from '../content/challenges';
import { fmtClock, fmtMoney, fmtMs, fmtNum, fmtPct, fmtSec } from '../lib/format';
import { controller } from '../sim/controller';
import { useApp } from '../store/appStore';
import { useSim } from '../store/simStore';
import { cx } from './primitives';

export function formatMetric(metric: Metric, v: number): string {
  switch (metric) {
    case 'p50':
    case 'p95':
    case 'p99':
      return fmtMs(v);
    case 'errorRate':
      return fmtPct(v, v < 0.001 && v > 0 ? 2 : 1);
    case 'avgCost':
      return `${fmtMoney(v)}/mo`;
    case 'maxLag':
      return fmtSec(v);
    case 'dlq':
      return fmtNum(v, 0);
  }
}

export function ChallengeHud() {
  const run = useApp((s) => s.run);
  const t = useSim((s) => s.t);
  const ch = controller.challenge();
  if (!ch) return null;
  const testing = run.status === 'running';
  const done = run.status === 'done' && run.result;
  const live = testing ? controller.liveEval() : null;
  const warming = testing && !live;

  const rows = ch.objectives.map((o) => {
    if (done) {
      const r = run.result!.results.find((x) => x.objective.id === o.id);
      return { o, value: r ? r.value : null, pass: r?.pass ?? false };
    }
    if (live) {
      const value = metricValue(live, o);
      const pass = value <= o.max && !(value === 0 && (o.metric === 'p50' || o.metric === 'p95' || o.metric === 'p99'));
      return { o, value, pass };
    }
    return { o, value: null, pass: false };
  });
  const main = rows.filter((r) => !r.o.bonus);
  const bonus = rows.filter((r) => r.o.bonus);

  return (
    <div className="pointer-events-auto absolute left-3 top-3 z-10 w-[268px] rounded-xl border border-fg/10 bg-panel/90 p-3 shadow-pop backdrop-blur">
      <div className="mb-2 flex items-center gap-1.5">
        <Target size={13} className="text-accent" />
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">Objectives</span>
        <span className="ml-auto font-mono text-[10.5px] text-fg-subtle">
          {warming ? `scoring at ${fmtClock(ch.warmup)}` : testing ? `${fmtClock(t)} / ${fmtClock(ch.duration)}` : done ? 'final' : 'not run yet'}
        </span>
      </div>
      <div className="space-y-1">
        {main.map((r) => (
          <Row key={r.o.id} label={r.o.label} value={r.value === null ? null : formatMetric(r.o.metric, r.value)} pass={r.pass} pending={r.value === null} />
        ))}
      </div>
      <div className="mb-1 mt-2.5 text-[10px] font-semibold uppercase tracking-wider text-warn/80">Bonus ★</div>
      <div className="space-y-1">
        {bonus.map((r) => (
          <Row key={r.o.id} label={r.o.label} value={r.value === null ? null : formatMetric(r.o.metric, r.value)} pass={r.pass} pending={r.value === null} />
        ))}
      </div>
      {!testing && !done && <p className="mt-2.5 text-[11px] leading-snug text-fg-subtle">Build your design, then press Run test. The clock runs {fmtClock(ch.duration)} of simulated time.</p>}
    </div>
  );
}

function Row({ label, value, pass, pending }: { label: string; value: string | null; pass: boolean; pending: boolean }) {
  return (
    <div className="flex items-center gap-2 text-[12px]">
      {pending ? (
        <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-fg/20" />
      ) : pass ? (
        <CircleCheck size={14} className="shrink-0 text-ok" />
      ) : (
        <CircleX size={14} className="shrink-0 text-bad" />
      )}
      <span className="min-w-0 flex-1 truncate text-fg-muted" title={label}>
        {label}
      </span>
      <span className={cx('font-mono text-[11px] tabular-nums', pending ? 'text-fg-faint' : pass ? 'text-ok' : 'text-bad')}>{value ?? '—'}</span>
    </div>
  );
}
