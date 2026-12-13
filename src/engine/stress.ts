// "Find my breaking point": run the design headless at increasing load multipliers
// and report the highest load that still meets the SLO, plus the bottleneck.
import { resolveNodeParams } from './catalog';
import { Simulator } from './simulator';
import type { Design } from './types';

export interface SweepOptions {
  sloP99Ms: number;
  sloErrorRate: number;
  seed?: number;
}

export interface SweepPoint {
  multiplier: number;
  offeredRps: number;
  okRps: number;
  errorRate: number;
  p50: number;
  p99: number;
  cost: number;
  pass: boolean;
  bottleneckId: string | null;
  bottleneckLabel: string | null;
  bottleneckUtil: number;
}

export interface SweepResult {
  points: SweepPoint[];
  /** Highest passing multiplier (null if even the lowest level fails). */
  maxPassing: SweepPoint | null;
  firstFailing: SweepPoint | null;
  slo: SweepOptions;
}

export const SWEEP_LEVELS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 32, 40, 50, 64, 80, 100];

export function runSweep(design: Design, opts: SweepOptions, onProgress?: (p: SweepPoint, i: number, total: number) => void): SweepResult {
  const points: SweepPoint[] = [];
  let maxWarmup = 0;
  for (const n of design.nodes) {
    const p = resolveNodeParams(n.kind, n.params);
    if (p.autoscale) maxWarmup = Math.max(maxWarmup, p.warmupSec);
  }
  const warm = Math.max(20, maxWarmup + 30);
  const measure = 20;
  const labels = new Map(design.nodes.map((n) => [n.id, n.label]));
  let failsInRow = 0;

  for (let i = 0; i < SWEEP_LEVELS.length; i++) {
    const m = SWEEP_LEVELS[i];
    const sim = new Simulator(design, { seed: opts.seed ?? 11, keepTraces: false, traceRate: 120 });
    sim.loadMultiplier = m;
    sim.runFor(warm);
    sim.startEval();
    // Track each component's peak utilization over the window: with wavy or
    // spiky traffic the last instant can miss the moment things broke.
    const peak = new Map<string, number>();
    for (let sec = 0; sec < measure; sec++) {
      sim.runFor(1);
      const snap = sim.snapshot();
      for (const n of design.nodes) {
        if (n.kind === 'client' || n.kind === 'queue') continue;
        const u = snap.nodes[n.id]?.util ?? 0;
        if (u > (peak.get(n.id) ?? 0)) peak.set(n.id, u);
      }
    }
    const s = sim.evalSummary();
    let bId: string | null = null;
    let bUtil = 0;
    for (const [id, u] of peak) {
      if (u > bUtil) {
        bUtil = u;
        bId = id;
      }
    }
    const offered = s.seconds > 0 ? s.offered / s.seconds : 0;
    const ok = s.seconds > 0 ? s.ok / s.seconds : 0;
    const pass = s.p99 <= opts.sloP99Ms && s.errorRate <= opts.sloErrorRate && offered > 0;
    const point: SweepPoint = {
      multiplier: m,
      offeredRps: offered,
      okRps: ok,
      errorRate: s.errorRate,
      p50: s.p50,
      p99: s.p99,
      cost: s.avgCost,
      pass,
      bottleneckId: bId,
      bottleneckLabel: bId ? labels.get(bId) ?? null : null,
      bottleneckUtil: bUtil,
    };
    points.push(point);
    onProgress?.(point, i, SWEEP_LEVELS.length);
    failsInRow = pass ? 0 : failsInRow + 1;
    if (failsInRow >= 2) break;
  }

  let maxPassing: SweepPoint | null = null;
  let firstFailing: SweepPoint | null = null;
  for (const p of points) {
    if (p.pass && !firstFailing) maxPassing = p;
    if (!p.pass && !firstFailing) firstFailing = p;
  }
  return { points, maxPassing, firstFailing, slo: opts };
}
