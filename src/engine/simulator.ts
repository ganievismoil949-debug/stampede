/**
 * Stampede simulation engine.
 *
 * Hybrid model, re-evaluated every 100 ms of simulated time:
 *  1. A FLUID model moves request *rates* through the graph. Each component is a
 *     queue with a capacity (M/M/c). It tracks backlogs, rejections, throttling,
 *     thread-pool exhaustion (Little's law), retries, timeouts, circuit breakers,
 *     autoscaling, failover and async queues. This scales to millions of req/s.
 *  2. Sampled TRACER requests walk the same graph using the current state of every
 *     component (queueing delay drawn from Erlang C, log-normal service times,
 *     cache hits, routing, failures). They produce realistic latency percentiles
 *     and the per-request traces shown in the UI.
 */
import { fmtMs, fmtNum, fmtPct, fmtRate, fmtSec } from '../lib/format';
import { KINDS, resolveEdgeParams, resolveNodeParams, type KindDef } from './catalog';
import { topoOrder } from './graph';
import {
  clamp,
  effectiveShards,
  erlangC,
  expSample,
  gaussian,
  lognormalTail,
  mulberry32,
  pickWeighted,
  type Rng,
} from './math';
import { LatencyWindow, LogHistogram, SampleRing } from './stats';
import { patternFactor } from './traffic';
import type {
  ChaosAction,
  ComponentKind,
  Design,
  EdgeChaosAction,
  EdgeFilter,
  EdgeParams,
  EdgeStats,
  EvalSummary,
  EventLevel,
  HistoryPoint,
  NodeHistoryPoint,
  NodeParams,
  NodeStats,
  NodeStatus,
  ScriptEvent,
  SimEvent,
  SimSnapshot,
  Span,
  Trace,
  TraceBundle,
} from './types';

/** Simulation tick, in seconds of simulated time. */
export const DT = 0.1;

const MONTH_SECONDS = 2_592_000;
const HEALTH_CHECK_SEC = 3;
const CB_WINDOW_SEC = 5;
const CB_OPEN_SEC = 5;
const CB_HALF_OPEN_SEC = 2;
const CB_PROBE = 0.1;
const CB_MIN_VOLUME = 20;
const PARTITION_HANG_MS = 30_000;
const NODE_HISTORY = 180;
const HISTORY = 600;
const MAX_EVENTS = 300;

type Cls = 'read' | 'write';

interface CircuitRt {
  state: 'closed' | 'open' | 'half-open';
  until: number;
  buckets: { ok: number; fail: number }[];
  cur: { ok: number; fail: number };
  curStart: number;
  probe: { ok: number; fail: number };
}

interface EdgeRt {
  id: string;
  s: NodeRt;
  t: NodeRt;
  c: EdgeParams;
  async: boolean;
  baseR: number;
  baseW: number;
  attR: number;
  attW: number;
  failFinal: number;
  pAttempt: number;
  timeoutFrac: number;
  cb: CircuitRt;
  healthy: boolean;
  mismatchSince: number;
  partitioned: boolean;
}

interface NodeRt {
  id: string;
  kind: ComponentKind;
  label: string;
  def: KindDef;
  p: NodeParams;
  outs: EdgeRt[];
  asyncOuts: EdgeRt[];
  ins: EdgeRt[];
  // instances & chaos
  up: number;
  starting: number[];
  lastScaleOut: number;
  lastScaleIn: number;
  utilEma: number;
  down: boolean;
  downAt: number;
  replicaLoss: number;
  replicasUp: number;
  slow: number;
  injErr: number;
  // dynamic state
  hitRate: number;
  warm: number;
  coldFrac: number;
  coldMs: number;
  qR: number;
  qW: number;
  backlogR: number;
  backlogW: number;
  bcast: Map<string, { r: number; w: number }>;
  dlq: number;
  published: number;
  consumed: number;
  redelivered: number;
  // per-tick results (rates in req/s)
  arrR: number;
  arrW: number;
  okR: number;
  okW: number;
  unavailable: number;
  rejected: number;
  throttled: number;
  errored: number;
  noRoute: number;
  noRouteR: number;
  noRouteW: number;
  muR: number;
  muW: number;
  util: number;
  utilR: number;
  utilW: number;
  limitedBy: 'cpu' | 'concurrency' | 'none';
  serverSec: number;
  holdMs: number;
  fwR: number;
  fwW: number;
  pwR: number;
  pwW: number;
  rateR: number;
  rateW: number;
  waitR: number;
  waitW: number;
  svcMedian: number;
  svcMean: number;
  ownFailR: number;
  ownFailW: number;
  // response as seen by callers (backward pass)
  respR: number;
  respW: number;
  failR: number;
  failW: number;
  estFailR: number;
  estFailW: number;
  downMs: number;
  downMsSmooth: number;
  splitR: [EdgeRt, number][];
  splitW: [EdgeRt, number][];
  samples: SampleRing;
  // traffic sources
  traceAcc: number;
  lat: LatencyWindow | null;
  offeredNow: number;
  okNow: number;
  // status tracking
  status: NodeStatus;
  statusSince: number;
  reportedStatus: NodeStatus;
  hist: NodeHistoryPoint[];
  secAcc: { rps: number; util: number; resp: number; err: number; n: number };
}

interface EvalSource {
  label: string;
  offered: number;
  ok: number;
  hist: LogHistogram;
}

interface EvalState {
  from: number;
  offered: number;
  ok: number;
  hist: LogHistogram;
  src: Map<string, EvalSource>;
  costSum: number;
  costPeak: number;
  ticks: number;
  maxLag: number;
  dlq0: number;
}

interface WalkResult {
  dur: number;
  ok: boolean;
  err?: string;
}

export interface SimOptions {
  seed?: number;
  /** Max sampled (traced) requests per second, per traffic source. */
  traceRate?: number;
  script?: ScriptEvent[];
  /** Keep traces for the UI (headless runs can switch this off). */
  keepTraces?: boolean;
}

// ---------------------------------------------------------------------------
// Queue helpers
// ---------------------------------------------------------------------------

function poolStep(q: number, inRate: number, mu: number, maxQ: number): { q: number; served: number; rejected: number } {
  let avail = q + inRate * DT;
  const served = Math.min(avail, Math.max(0, mu) * DT);
  avail -= served;
  let rejected = 0;
  if (avail > maxQ) {
    rejected = avail - maxQ;
    avail = maxQ;
  }
  return { q: avail, served: served / DT, rejected: rejected / DT };
}

/** Mean queueing delay: a deterministic backlog term plus an M/M/c (Erlang C) term. */
function waitStats(q: number, inRate: number, mu: number, serverSec: number) {
  if (mu <= 0) return { fluidMs: q > 0 ? 1e7 : 0, pWait: 0, rate: 1, meanMs: q > 0 ? 1e7 : 0 };
  const fluidMs = (q / mu) * 1000;
  const rho = Math.min(inRate / mu, 0.995);
  if (rho <= 0) return { fluidMs, pWait: 0, rate: 1, meanMs: fluidMs };
  const c = Math.max(1, Math.round(mu * serverSec));
  const C = c > 200 && rho < 0.85 ? 0 : erlangC(c, rho * c);
  const rate = (mu * (1 - rho)) / 1000; // per ms
  return { fluidMs, pWait: C, rate, meanMs: fluidMs + C / rate };
}

function matches(filter: EdgeFilter, cls: Cls): boolean {
  return filter === 'all' || filter === cls;
}

function emptyCircuit(): CircuitRt {
  return { state: 'closed', until: 0, buckets: [], cur: { ok: 0, fail: 0 }, curStart: 0, probe: { ok: 0, fail: 0 } };
}

// ---------------------------------------------------------------------------
// Simulator
// ---------------------------------------------------------------------------

export class Simulator {
  t = 0;
  /** Global traffic multiplier (the load slider). */
  loadMultiplier = 1;

  private seed: number;
  private rng: Rng;
  private traceRate: number;
  private keepTraces: boolean;
  private nodes = new Map<string, NodeRt>();
  private edges = new Map<string, EdgeRt>();
  private order: NodeRt[] = [];
  private clients: NodeRt[] = [];
  private queues: NodeRt[] = [];
  private script: ScriptEvent[] = [];
  private scriptIdx = 0;
  private spikes: { from: number; until: number; mult: number; ramp: number }[] = [];
  private events: SimEvent[] = [];
  private eventSeq = 0;
  private latAll = new LatencyWindow(16384);
  private traceSeq = 0;
  private recent: Trace[] = [];
  private errorTraces: Trace[] = [];
  private slowTraces: Trace[] = [];
  private budget = 0;
  private history: HistoryPoint[] = [];
  private sec = { ticks: 0, offered: 0, ok: 0, cost: 0 };
  private evalState: EvalState | null = null;
  private tickOffered = 0;
  private tickOk = 0;
  private tickCost = 0;

  constructor(design: Design, opts: SimOptions = {}) {
    this.seed = opts.seed ?? 42;
    this.rng = mulberry32(this.seed);
    this.traceRate = opts.traceRate ?? 250;
    this.keepTraces = opts.keepTraces ?? true;
    if (opts.script) this.setScript(opts.script);
    this.setDesign(design);
  }

  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------

  setScript(events: ScriptEvent[]): void {
    this.script = [...events].sort((a, b) => a.at - b.at);
    this.scriptIdx = 0;
  }

  /** Apply a (possibly edited) design without losing runtime state of unchanged parts. */
  setDesign(design: Design): void {
    const prevNodes = this.nodes;
    const prevEdges = this.edges;
    const nodes = new Map<string, NodeRt>();
    for (const dn of design.nodes) {
      const def = KINDS[dn.kind];
      if (!def) continue;
      const p = resolveNodeParams(dn.kind, dn.params);
      const old = prevNodes.get(dn.id);
      if (old && old.kind === dn.kind) {
        const instancesChanged = old.p.instances !== p.instances;
        old.p = p;
        old.label = dn.label;
        old.outs = [];
        old.asyncOuts = [];
        old.ins = [];
        if (instancesChanged && def.scalable) {
          old.up = Math.max(0, Math.round(p.instances));
          old.starting = [];
        }
        if (def.routing === 'cache' && old.hitRate > p.hitRate) old.hitRate = p.hitRate;
        nodes.set(dn.id, old);
      } else {
        nodes.set(dn.id, this.createNode(dn.id, dn.kind, dn.label, def, p));
      }
    }
    const edges = new Map<string, EdgeRt>();
    for (const de of design.edges) {
      const s = nodes.get(de.source);
      const t = nodes.get(de.target);
      if (!s || !t || s === t) continue;
      const c = resolveEdgeParams(de.params, s.kind, t.kind);
      const old = prevEdges.get(de.id);
      let e: EdgeRt;
      if (old && old.s.id === s.id && old.t.id === t.id) {
        old.s = s;
        old.t = t;
        old.c = c;
        e = old;
      } else {
        e = {
          id: de.id,
          s,
          t,
          c,
          async: false,
          baseR: 0,
          baseW: 0,
          attR: 0,
          attW: 0,
          failFinal: 0,
          pAttempt: 0,
          timeoutFrac: 0,
          cb: emptyCircuit(),
          healthy: true,
          mismatchSince: -1,
          partitioned: false,
        };
      }
      e.async = s.kind === 'queue';
      if (!c.circuitBreaker) e.cb = emptyCircuit();
      if (e.async) s.asyncOuts.push(e);
      else s.outs.push(e);
      t.ins.push(e);
      edges.set(de.id, e);
    }
    this.nodes = nodes;
    this.edges = edges;
    const ids = [...nodes.keys()];
    const syncPairs: [string, string][] = [];
    for (const e of edges.values()) if (!e.async) syncPairs.push([e.s.id, e.t.id]);
    this.order = topoOrder(ids, syncPairs).map((id) => nodes.get(id)!);
    this.clients = this.order.filter((n) => n.kind === 'client');
    this.queues = this.order.filter((n) => n.kind === 'queue');
    for (const q of this.queues) {
      for (const e of q.asyncOuts) if (!q.bcast.has(e.id)) q.bcast.set(e.id, { r: 0, w: 0 });
    }
    for (const c of this.clients) if (!c.lat) c.lat = new LatencyWindow(4096);
  }

  private createNode(id: string, kind: ComponentKind, label: string, def: KindDef, p: NodeParams): NodeRt {
    return {
      id,
      kind,
      label,
      def,
      p,
      outs: [],
      asyncOuts: [],
      ins: [],
      up: def.scalable ? Math.max(0, Math.round(p.instances)) : 1,
      starting: [],
      lastScaleOut: -1e9,
      lastScaleIn: -1e9,
      utilEma: 0,
      down: false,
      downAt: 0,
      replicaLoss: 0,
      replicasUp: p.replicas,
      slow: 1,
      injErr: 0,
      hitRate: p.hitRate,
      warm: 0,
      coldFrac: 0,
      coldMs: 0,
      qR: 0,
      qW: 0,
      backlogR: 0,
      backlogW: 0,
      bcast: new Map(),
      dlq: 0,
      published: 0,
      consumed: 0,
      redelivered: 0,
      arrR: 0,
      arrW: 0,
      okR: 0,
      okW: 0,
      unavailable: 0,
      rejected: 0,
      throttled: 0,
      errored: 0,
      noRoute: 0,
      noRouteR: 0,
      noRouteW: 0,
      muR: 0,
      muW: 0,
      util: 0,
      utilR: 0,
      utilW: 0,
      limitedBy: 'none',
      serverSec: 0.001,
      holdMs: p.latencyMs,
      fwR: 0,
      fwW: 0,
      pwR: 0,
      pwW: 0,
      rateR: 1,
      rateW: 1,
      waitR: 0,
      waitW: 0,
      svcMedian: p.latencyMs,
      svcMean: p.latencyMs,
      ownFailR: 0,
      ownFailW: 0,
      respR: 0,
      respW: 0,
      failR: 0,
      failW: 0,
      estFailR: 0,
      estFailW: 0,
      downMs: 0,
      downMsSmooth: 0,
      splitR: [],
      splitW: [],
      samples: new SampleRing(256),
      traceAcc: 0,
      lat: null,
      offeredNow: 0,
      okNow: 0,
      status: 'idle',
      statusSince: 0,
      reportedStatus: 'idle',
      hist: [],
      secAcc: { rps: 0, util: 0, resp: 0, err: 0, n: 0 },
    };
  }

  // -------------------------------------------------------------------------
  // Main loop
  // -------------------------------------------------------------------------

  /** Advance the simulation by one tick (100 ms). */
  step(): void {
    this.t = Math.round((this.t + DT) * 1e6) / 1e6;
    const t = this.t;
    this.runScript(t);
    this.lifecycle(t);

    for (const n of this.nodes.values()) {
      n.arrR = n.arrW = n.okR = n.okW = 0;
      n.unavailable = n.rejected = n.throttled = n.errored = n.noRoute = n.noRouteR = n.noRouteW = 0;
      n.published = n.consumed = n.redelivered = 0;
    }
    for (const e of this.edges.values()) {
      e.baseR = e.baseW = e.attR = e.attW = e.failFinal = 0;
      e.timeoutFrac = this.timeoutFraction(e);
    }

    const mult = this.trafficMultiplier(t);
    for (const c of this.clients) {
      const rate = Math.max(0, c.p.rps * patternFactor(c.p.pattern, t, this.seed) * mult);
      c.arrR = rate * clamp(c.p.readRatio, 0, 1);
      c.arrW = rate - c.arrR;
    }

    this.pullQueues();
    for (const n of this.order) this.forward(n);
    for (let i = this.order.length - 1; i >= 0; i--) this.backward(this.order[i]);
    this.settleQueues();
    this.updateBreakers(t);
    this.updateStatuses(t);
    this.traceAll(t);
    this.accumulate(t);
  }

  runFor(seconds: number): void {
    const steps = Math.round(seconds / DT);
    for (let i = 0; i < steps; i++) this.step();
  }

  private trafficMultiplier(t: number): number {
    let m = this.loadMultiplier;
    if (this.spikes.length) {
      this.spikes = this.spikes.filter((s) => s.until > t);
      for (const s of this.spikes) {
        const ramp = clamp((t - s.from) / s.ramp, 0, 1);
        m *= 1 + (s.mult - 1) * ramp;
      }
    }
    return m;
  }

  private runScript(t: number): void {
    while (this.scriptIdx < this.script.length && this.script[this.scriptIdx].at <= t + 1e-9) {
      const ev = this.script[this.scriptIdx++];
      switch (ev.type) {
        case 'spike':
          this.spike(ev.multiplier, ev.duration, ev.label, ev.ramp);
          break;
        case 'chaos':
          this.chaos(ev.nodeId, ev.action, ev.factor);
          break;
        case 'chaosBusiest': {
          let target: NodeRt | null = null;
          for (const n of this.nodes.values()) {
            if (!ev.kinds.includes(n.kind) || this.isDown(n)) continue;
            if (!target || n.arrR + n.arrW > target.arrR + target.arrW) target = n;
          }
          if (ev.label) this.emit('warn', ev.label);
          if (target) this.chaos(target.id, ev.action);
          break;
        }
        case 'edge':
          this.edgeChaos(ev.edgeId, ev.action);
          break;
        case 'message':
          this.emit(ev.level, ev.message);
          break;
      }
    }
  }

  /** Instance warm-up, DB failover, cache warm-up, LB health checks and the autoscaler. */
  private lifecycle(t: number): void {
    const wholeSecond = Math.abs(t - Math.round(t)) < 1e-6;
    for (const n of this.nodes.values()) {
      if (n.starting.length) {
        const ready = n.starting.filter((x) => x <= t + 1e-9).length;
        if (ready > 0) {
          // Same load over more servers: per-instance utilization drops right away.
          if (n.up > 0) n.utilEma *= n.up / (n.up + ready);
          n.up += ready;
          n.starting = n.starting.filter((x) => x > t + 1e-9);
          this.emit('success', `${n.label}: ${ready} new instance${ready > 1 ? 's' : ''} ready (${n.up} running)`, n.id);
        }
      }
      if (n.kind === 'sqlDb' && n.down && n.p.replicas - n.replicaLoss > 0 && t - n.downAt >= n.p.failoverSec) {
        n.down = false;
        n.replicaLoss += 1;
        this.emit('success', `${n.label}: failover complete — a replica was promoted to primary`, n.id);
      }
      if (n.def.routing === 'cache' && !this.isDown(n)) {
        const target = n.p.hitRate;
        if (n.hitRate < target) n.hitRate += (target - n.hitRate) * (1 - Math.exp(-DT / Math.max(1, n.p.cacheWarmupSec)));
        else n.hitRate = target;
      }
      if (n.kind === 'loadBalancer') {
        for (const e of n.outs) {
          const actual = !this.isDown(e.t);
          if (actual === e.healthy) {
            e.mismatchSince = -1;
            continue;
          }
          if (e.mismatchSince < 0) e.mismatchSince = t;
          else if (t - e.mismatchSince >= HEALTH_CHECK_SEC) {
            e.healthy = actual;
            e.mismatchSince = -1;
            this.emit(
              actual ? 'success' : 'warn',
              actual
                ? `${n.label}: ${e.t.label} passes health checks again — back in rotation`
                : `${n.label}: ${e.t.label} failed health checks — removed from rotation`,
              n.id,
              e.id,
            );
          }
        }
      }
      if (wholeSecond && n.def.scalable && n.p.autoscale) this.autoscale(n, t);
    }
  }

  private autoscale(n: NodeRt, t: number): void {
    const p = n.p;
    const current = n.up + n.starting.length;
    const target = Math.max(0.05, p.targetUtilization);
    // Like Kubernetes' HPA: size from the instances that are actually serving, so
    // instances that are still booting are not counted twice (which overshoots).
    let desired = n.up <= 0 ? Math.max(p.minInstances, current) : Math.ceil((n.up * n.utilEma) / target);
    desired = clamp(desired, Math.max(1, p.minInstances), Math.max(p.minInstances, p.maxInstances));
    if (desired > current) {
      if (t - n.lastScaleOut >= 5) {
        const add = desired - current;
        for (let i = 0; i < add; i++) n.starting.push(t + p.warmupSec);
        n.lastScaleOut = t;
        this.emit('info', `${n.label}: autoscaling ${current} → ${desired} instances (ready in ${p.warmupSec}s)`, n.id);
      }
    } else if (
      desired < n.up &&
      n.starting.length === 0 &&
      n.utilEma < target * 0.75 &&
      t - n.lastScaleOut >= Math.max(10, p.warmupSec) &&
      t - n.lastScaleIn >= 10
    ) {
      const remove = Math.max(1, Math.floor((n.up - desired) / 2));
      const next = Math.max(Math.max(1, p.minInstances), n.up - remove);
      if (next < n.up) {
        this.emit('info', `${n.label}: scaling in ${n.up} → ${next} instances`, n.id);
        n.up = next;
        n.lastScaleIn = t;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Forward pass: move request rates through the graph
  // -------------------------------------------------------------------------

  private isDown(n: NodeRt): boolean {
    if (n.kind === 'sqlDb') return false; // primary failure is handled per request class
    return n.down || (n.def.scalable && n.up <= 0);
  }

  /** A dead cache is bypassed: cache-aside clients fall back to the source of truth. */
  private passThrough(n: NodeRt): boolean {
    return n.kind === 'cache' && this.isDown(n);
  }

  private clearWait(n: NodeRt): void {
    n.fwR = n.fwW = n.pwR = n.pwW = n.waitR = n.waitW = 0;
    n.rateR = n.rateW = 1;
  }

  private forward(n: NodeRt): void {
    const def = n.def;
    const p = n.p;
    const aR = n.arrR;
    const aW = n.arrW;
    const total = aR + aW;

    if (def.routing === 'source') {
      n.okR = aR;
      n.okW = aW;
      n.util = 0;
      this.routeSplit(n, aR, aW, false);
      n.ownFailR = aR > 0 ? n.noRouteR / aR : 0;
      n.ownFailW = aW > 0 ? n.noRouteW / aW : 0;
      return;
    }
    if (n.kind === 'queue') {
      this.forwardQueue(n);
      return;
    }
    if (this.passThrough(n)) {
      n.okR = aR;
      n.okW = aW;
      n.util = 0;
      n.muR = n.muW = 0;
      n.qR = n.qW = 0;
      n.svcMedian = n.svcMean = 0.5;
      n.coldMs = 0;
      this.clearWait(n);
      this.routeSplit(n, aR, aW, true);
      n.ownFailR = n.ownFailW = 0;
      return;
    }
    if (this.isDown(n)) {
      n.unavailable = total;
      n.ownFailR = n.ownFailW = 1;
      n.util = n.utilR = n.utilW = 0;
      n.muR = n.muW = 0;
      n.qR = n.qW = 0;
      n.coldMs = 0;
      this.clearWait(n);
      n.splitR = [];
      n.splitW = [];
      return;
    }

    let inR = aR;
    let inW = aW;
    let failR = 0;
    let failW = 0;

    // 1. Rate limiting at the edge (fast 429s)
    if (def.rateLimited && p.rateLimit > 0 && total > p.rateLimit) {
      const f = (total - p.rateLimit) / total;
      const tR = aR * f;
      const tW = aW * f;
      inR -= tR;
      inW -= tW;
      failR += tR;
      failW += tW;
      n.throttled += tR + tW;
    }

    // 2. Processing time and capacity
    n.svcMedian = p.latencyMs * n.slow;
    n.svcMean = n.svcMedian * Math.exp((def.sigma * def.sigma) / 2);
    n.coldMs = n.kind === 'serverless' ? this.updateColdStarts(n, inR + inW) * p.coldStartMs : 0;
    n.holdMs = n.svcMean + n.coldMs + n.downMsSmooth;
    this.computeCapacity(n, n.holdMs);

    // 3. Queueing
    const nodesCount = def.scalable ? Math.max(1, n.up) : 1;
    const maxQ = def.noQueue ? 0 : p.queueSize * nodesCount;
    let servedR: number;
    let servedW: number;
    let rejR: number;
    let rejW: number;
    if (def.dualPool) {
      if (n.muR <= 0 && inR > 0) {
        n.unavailable += inR;
        failR += inR;
        inR = 0;
        n.qR = 0;
      }
      if (n.muW <= 0 && inW > 0) {
        n.unavailable += inW;
        failW += inW;
        inW = 0;
        n.qW = 0;
      }
      const r = poolStep(n.qR, inR, n.muR, maxQ);
      const w = poolStep(n.qW, inW, n.muW, maxQ);
      n.qR = r.q;
      n.qW = w.q;
      servedR = r.served;
      servedW = w.served;
      rejR = r.rejected;
      rejW = w.rejected;
      n.utilR = n.muR > 0 ? inR / n.muR : 0;
      n.utilW = n.muW > 0 ? inW / n.muW : 0;
      n.util = Math.max(n.utilR, n.utilW);
      const ws = waitStats(n.qR, inR, n.muR, n.serverSec);
      const ww = waitStats(n.qW, inW, n.muW, n.serverSec);
      n.fwR = ws.fluidMs;
      n.pwR = ws.pWait;
      n.rateR = ws.rate;
      n.waitR = ws.meanMs;
      n.fwW = ww.fluidMs;
      n.pwW = ww.pWait;
      n.rateW = ww.rate;
      n.waitW = ww.meanMs;
    } else {
      const qT = n.qR + n.qW;
      const inT = inR + inW;
      const mu = n.muR;
      const r = poolStep(qT, inT, mu, maxQ);
      const denom = qT + inT * DT;
      const sR = denom > 0 ? (n.qR + inR * DT) / denom : 0;
      servedR = r.served * sR;
      servedW = r.served * (1 - sR);
      rejR = r.rejected * sR;
      rejW = r.rejected * (1 - sR);
      n.qR = r.q * sR;
      n.qW = r.q * (1 - sR);
      n.util = n.utilR = n.utilW = mu > 0 ? inT / mu : inT > 0 ? 9.99 : 0;
      if (def.noQueue) {
        this.clearWait(n);
      } else {
        const ws = waitStats(r.q, inT, mu, n.serverSec);
        n.fwR = n.fwW = ws.fluidMs;
        n.pwR = n.pwW = ws.pWait;
        n.rateR = n.rateW = ws.rate;
        n.waitR = n.waitW = ws.meanMs;
      }
    }
    if (def.noQueue) n.throttled += rejR + rejW;
    else n.rejected += rejR + rejW;
    failR += rejR;
    failW += rejW;

    // 4. Errors (baseline + injected)
    const errFrac = 1 - (1 - p.errorRate) * (1 - n.injErr);
    const eR = servedR * errFrac;
    const eW = servedW * errFrac;
    n.errored += eR + eW;
    failR += eR;
    failW += eW;
    n.okR = servedR - eR;
    n.okW = servedW - eW;

    // 5. Forward the successful work downstream
    switch (def.routing) {
      case 'split':
        this.routeSplit(n, n.okR, n.okW, false);
        break;
      case 'cache':
        this.routeSplit(n, n.okR * (1 - n.hitRate), n.okW, true);
        break;
      case 'fanout':
        this.routeFanout(n, n.okR, n.okW);
        break;
      default:
        break;
    }
    failR += n.noRouteR;
    failW += n.noRouteW;

    n.ownFailR = aR > 1e-9 ? clamp(failR / aR, 0, 1) : errFrac;
    n.ownFailW = aW > 1e-9 ? clamp(failW / aW, 0, 1) : errFrac;
  }

  private computeCapacity(n: NodeRt, holdMs: number): void {
    const p = n.p;
    const slow = n.slow;
    const holdSec = Math.max(1e-4, holdMs / 1000);
    n.limitedBy = 'cpu';
    n.serverSec = Math.max(1e-5, n.svcMean / 1000);
    switch (n.kind) {
      case 'sqlDb': {
        const shardsEff = effectiveShards(p.shards, p.skew);
        const replicasUp = Math.max(0, p.replicas - n.replicaLoss);
        const readers = (n.down ? 0 : 1) + replicasUp;
        n.replicasUp = replicasUp;
        n.muR = (shardsEff * readers * p.capacity) / slow;
        n.muW = n.down ? 0 : (shardsEff * p.writeCapacity) / slow;
        return;
      }
      case 'nosqlDb':
      case 'search': {
        const eff = effectiveShards(n.up, p.skew);
        n.muR = (eff * p.capacity) / slow;
        n.muW = (eff * p.writeCapacity) / slow;
        return;
      }
      case 'objectStore':
        n.muR = p.capacity / slow;
        n.muW = p.writeCapacity / slow;
        return;
      case 'serverless':
        n.muR = p.concurrencyLimit / holdSec;
        n.muW = 0;
        n.limitedBy = 'concurrency';
        n.serverSec = holdSec;
        return;
      default: {
        const inst = n.def.scalable ? n.up : 1;
        let mu = (inst * p.capacity) / slow;
        if (p.maxConcurrency > 0) {
          const muC = (inst * p.maxConcurrency) / holdSec;
          if (muC < mu) {
            mu = muC;
            n.limitedBy = 'concurrency';
            n.serverSec = holdSec;
          }
        }
        n.muR = mu;
        n.muW = 0;
      }
    }
  }

  private updateColdStarts(n: NodeRt, rate: number): number {
    const holdSec = (n.svcMean + n.downMsSmooth) / 1000;
    const demand = Math.min(rate * holdSec, n.p.concurrencyLimit);
    let frac = 0;
    if (demand > n.warm + 1e-9) {
      const fresh = demand - n.warm;
      const reqs = rate * DT;
      frac = reqs > 0 ? Math.min(1, fresh / reqs) : 0;
      n.warm = demand;
    } else {
      // Idle execution environments are reclaimed over a couple of minutes.
      n.warm = Math.max(demand, n.warm * (1 - DT / 120));
    }
    n.coldFrac = frac;
    return frac;
  }

  private forwardQueue(n: NodeRt): void {
    const p = n.p;
    const aR = n.arrR;
    const aW = n.arrW;
    const total = aR + aW;
    n.svcMedian = p.latencyMs * n.slow;
    n.svcMean = n.svcMedian * Math.exp((n.def.sigma * n.def.sigma) / 2);
    n.coldMs = 0;
    this.clearWait(n);
    n.muR = p.capacity / n.slow;
    n.muW = 0;
    if (n.down) {
      n.unavailable = total;
      n.ownFailR = n.ownFailW = 1;
      n.util = 0;
      return;
    }
    const accepted = Math.min(total, n.muR);
    const throttled = total - accepted;
    const room = Math.max(0, p.maxBacklog - this.queueDepth(n));
    const acceptedCount = Math.min(accepted * DT, room);
    const overflow = (accepted * DT - acceptedCount) / DT;
    const sR = total > 0 ? aR / total : 0;
    const addR = acceptedCount * sR;
    const addW = acceptedCount * (1 - sR);
    if (p.delivery === 'broadcast' && n.asyncOuts.length) {
      for (const e of n.asyncOuts) {
        const b = n.bcast.get(e.id)!;
        b.r += addR;
        b.w += addW;
      }
    } else {
      n.backlogR += addR;
      n.backlogW += addW;
    }
    n.published = acceptedCount / DT;
    n.throttled = throttled;
    n.rejected = overflow;
    n.util = n.muR > 0 ? total / n.muR : 0;
    const fail = total > 0 ? clamp((throttled + overflow) / total, 0, 1) : 0;
    n.ownFailR = n.ownFailW = fail;
    n.okR = aR * (1 - fail);
    n.okW = aW * (1 - fail);
  }

  private queueDepth(q: NodeRt): number {
    if (q.p.delivery === 'broadcast' && q.asyncOuts.length) {
      let max = 0;
      for (const e of q.asyncOuts) {
        const b = q.bcast.get(e.id);
        if (b) max = Math.max(max, b.r + b.w);
      }
      return max;
    }
    return q.backlogR + q.backlogW;
  }

  private lagSec(q: NodeRt): number {
    const depth = this.queueDepth(q);
    if (depth < 1) return 0;
    if (q.consumed <= 1e-9) return Infinity;
    return depth / q.consumed;
  }

  private consumerCapacity(w: NodeRt, q: NodeRt): number {
    if (this.isDown(w)) return 0;
    const p = w.p;
    const holdSec = Math.max(1e-4, (w.svcMean + w.downMsSmooth) / 1000);
    if (w.kind === 'serverless') return p.concurrencyLimit / holdSec;
    let inst = w.def.scalable ? w.up : 1;
    if (q.p.partitions > 0) inst = Math.min(inst, q.p.partitions);
    let perInst = p.capacity / w.slow;
    if (p.maxConcurrency > 0) perInst = Math.min(perInst, p.maxConcurrency / holdSec);
    return inst * perInst;
  }

  /** Consumers pull messages they can handle this tick (pull-based = never overloaded). */
  private pullQueues(): void {
    for (const q of this.queues) {
      const outs = q.asyncOuts;
      if (!outs.length || q.down) continue;
      const caps = outs.map((e) => this.consumerCapacity(e.t, q) * DT);
      if (q.p.delivery === 'broadcast') {
        outs.forEach((e, i) => {
          const b = q.bcast.get(e.id)!;
          const avail = b.r + b.w;
          const pull = Math.min(avail, caps[i]);
          const sR = avail > 0 ? b.r / avail : 0;
          b.r -= pull * sR;
          b.w -= pull * (1 - sR);
          this.deliver(e, (pull * sR) / DT, (pull * (1 - sR)) / DT);
          q.consumed = Math.max(q.consumed, pull / DT);
        });
      } else {
        const avail = q.backlogR + q.backlogW;
        let totalCap = 0;
        for (const c of caps) totalCap += c;
        const pull = Math.min(avail, totalCap);
        const sR = avail > 0 ? q.backlogR / avail : 0;
        q.backlogR = Math.max(0, q.backlogR - pull * sR);
        q.backlogW = Math.max(0, q.backlogW - pull * (1 - sR));
        outs.forEach((e, i) => {
          const share = totalCap > 0 ? caps[i] / totalCap : 0;
          this.deliver(e, (pull * share * sR) / DT, (pull * share * (1 - sR)) / DT);
        });
        q.consumed = pull / DT;
      }
    }
  }

  private deliver(e: EdgeRt, r: number, w: number): void {
    e.baseR += r;
    e.baseW += w;
    e.attR += r;
    e.attW += w;
    e.t.arrR += r;
    e.t.arrW += w;
  }

  /** Failed deliveries go back to the queue (retry) or, eventually, to the dead-letter queue. */
  private settleQueues(): void {
    for (const q of this.queues) {
      for (const e of q.asyncOuts) {
        const w = e.t;
        const del = e.attR + e.attW;
        if (del <= 0) continue;
        const fR = e.attR * w.failR;
        const fW = e.attW * w.failW;
        const failedRate = fR + fW;
        e.failFinal = failedRate;
        if (failedRate <= 0) continue;
        const failed = failedRate * DT;
        const pf = failedRate / del;
        const dead = failed * Math.pow(pf, Math.max(0, q.p.maxDeliveries - 1));
        const requeue = failed - dead;
        const sR = fR / failedRate;
        if (q.p.delivery === 'broadcast') {
          const b = q.bcast.get(e.id);
          if (b) {
            b.r += requeue * sR;
            b.w += requeue * (1 - sR);
          }
        } else {
          q.backlogR += requeue * sR;
          q.backlogW += requeue * (1 - sR);
        }
        q.dlq += dead;
        q.redelivered += requeue / DT;
      }
    }
  }

  private splitFractions(n: NodeRt, cls: Cls): [EdgeRt, number][] {
    const cands = n.outs.filter((e) => matches(e.c.filter, cls) && (n.kind !== 'loadBalancer' || e.healthy));
    if (!cands.length) return [];
    let ws: number[];
    if (n.kind === 'loadBalancer' && n.p.algorithm === 'round-robin') ws = cands.map(() => 1);
    else if (n.kind === 'loadBalancer' && n.p.algorithm === 'least-loaded')
      ws = cands.map((e) => Math.max(1e-6, e.t.muR + (e.t.def.dualPool ? e.t.muW : 0)));
    else ws = cands.map((e) => Math.max(0, e.c.weight));
    let sum = 0;
    for (const w of ws) sum += w;
    if (sum <= 0) return cands.map((e) => [e, 1 / cands.length]);
    return cands.map((e, i) => [e, ws[i] / sum]);
  }

  private routeSplit(n: NodeRt, R: number, W: number, terminal: boolean): void {
    n.splitR = this.splitFractions(n, 'read');
    n.splitW = this.splitFractions(n, 'write');
    n.noRouteR = 0;
    n.noRouteW = 0;
    if (R > 0) {
      if (n.splitR.length) for (const [e, f] of n.splitR) this.send(e, R * f, 0);
      else if (!terminal) n.noRouteR = R;
    }
    if (W > 0) {
      if (n.splitW.length) for (const [e, f] of n.splitW) this.send(e, 0, W * f);
      else if (!terminal) n.noRouteW = W;
    }
    n.noRoute = n.noRouteR + n.noRouteW;
  }

  private routeFanout(n: NodeRt, R: number, W: number): void {
    for (const e of n.outs) {
      const calls = Math.max(1, Math.round(e.c.calls));
      const bR = matches(e.c.filter, 'read') ? R * calls : 0;
      const bW = matches(e.c.filter, 'write') ? W * calls : 0;
      if (bR + bW > 0) this.send(e, bR, bW);
    }
  }

  /** Send logical calls over an edge, applying circuit breaker and retry amplification. */
  private send(e: EdgeRt, bR: number, bW: number): void {
    e.baseR += bR;
    e.baseW += bW;
    const base = bR + bW;
    if (base <= 0) return;
    if (e.partitioned) {
      e.failFinal += base;
      e.pAttempt = 1;
      return;
    }
    let pass = 1;
    if (e.cb.state === 'open') pass = 0;
    else if (e.cb.state === 'half-open') pass = CB_PROBE;
    const tg = e.t;
    const fail = (bR * tg.estFailR + bW * tg.estFailW) / base;
    const p = clamp(fail + (1 - fail) * e.timeoutFrac, 0, 1);
    let amp = 0;
    let pk = 1;
    for (let k = 0; k <= e.c.retries; k++) {
      amp += pk;
      pk *= p;
    }
    e.pAttempt = p;
    const sentR = bR * pass * amp;
    const sentW = bW * pass * amp;
    e.attR += sentR;
    e.attW += sentW;
    tg.arrR += sentR;
    tg.arrW += sentW;
    e.failFinal += base * (1 - pass) + base * pass * pk;
  }

  /** Share of calls that exceed the edge timeout, from recent samples or a log-normal fit. */
  private timeoutFraction(e: EdgeRt): number {
    const T = e.c.timeoutMs;
    if (T <= 0 || e.async) return 0;
    const budget = T - e.c.latencyMs;
    if (budget <= 0) return 1;
    const tg = e.t;
    const emp = tg.samples.fractionAbove(budget, this.t - 3);
    if (emp.n >= 25) return emp.frac;
    const wR = tg.arrR + 1e-9;
    const wW = tg.arrW + 1e-9;
    const mean = (tg.respR * wR + tg.respW * wW) / (wR + wW);
    if (mean <= 0) return 0;
    return lognormalTail(mean, 0.6, budget);
  }

  // -------------------------------------------------------------------------
  // Backward pass: response time and failure probability seen by callers
  // -------------------------------------------------------------------------

  private backward(n: NodeRt): void {
    const def = n.def;
    if (def.routing === 'source') {
      const [tR, fR] = this.composeSplit(n, 'read');
      const [tW, fW] = this.composeSplit(n, 'write');
      n.respR = tR;
      n.respW = tW;
      n.failR = 1 - (1 - n.ownFailR) * (1 - fR);
      n.failW = 1 - (1 - n.ownFailW) * (1 - fW);
      n.downMs = 0;
      this.smooth(n);
      return;
    }
    if (n.kind === 'queue') {
      n.respR = n.respW = n.svcMean;
      n.failR = n.ownFailR;
      n.failW = n.ownFailW;
      n.downMs = 0;
      this.smooth(n);
      return;
    }
    const pass = this.passThrough(n);
    if (!pass && this.isDown(n)) {
      n.respR = n.respW = 0.5;
      n.failR = n.failW = 1;
      n.downMs = 0;
      this.smooth(n);
      return;
    }
    const ownR = pass ? 0.5 : n.waitR + n.svcMean + n.coldMs;
    const ownW = pass ? 0.5 : n.waitW + n.svcMean + n.coldMs;
    let dR = 0;
    let dW = 0;
    let pR = 0;
    let pW = 0;
    switch (def.routing) {
      case 'split':
        [dR, pR] = this.composeSplit(n, 'read');
        [dW, pW] = this.composeSplit(n, 'write');
        break;
      case 'cache': {
        const h = pass ? 0 : n.hitRate;
        const [t1, f1] = this.composeSplit(n, 'read');
        dR = (1 - h) * t1;
        pR = (1 - h) * f1;
        [dW, pW] = this.composeSplit(n, 'write');
        break;
      }
      case 'fanout':
        [dR, pR] = this.composeFanout(n, 'read');
        [dW, pW] = this.composeFanout(n, 'write');
        break;
      default:
        break;
    }
    n.respR = ownR + dR;
    n.respW = ownW + dW;
    n.failR = 1 - (1 - n.ownFailR) * (1 - pR);
    n.failW = 1 - (1 - n.ownFailW) * (1 - pW);
    const tot = n.arrR + n.arrW;
    n.downMs = tot > 0 ? (n.arrR * dR + n.arrW * dW) / tot : Math.max(dR, dW);
    this.smooth(n);
  }

  private smooth(n: NodeRt): void {
    n.downMsSmooth += (n.downMs - n.downMsSmooth) * 0.35;
    n.estFailR += (n.failR - n.estFailR) * 0.5;
    n.estFailW += (n.failW - n.estFailW) * 0.5;
  }

  private composeSplit(n: NodeRt, cls: Cls): [number, number] {
    const list = cls === 'read' ? n.splitR : n.splitW;
    let t = 0;
    let f = 0;
    for (const [e, w] of list) {
      const [ct, pf] = this.composeCall(e, cls);
      t += w * ct;
      f += w * pf;
    }
    return [t, f];
  }

  private composeFanout(n: NodeRt, cls: Cls): [number, number] {
    let seq = 0;
    let par = 0;
    let pOk = 1;
    for (const e of n.outs) {
      if (!matches(e.c.filter, cls)) continue;
      const [ct, pf] = this.composeCall(e, cls);
      const calls = Math.max(1, Math.round(e.c.calls));
      const time = ct * calls;
      const pFailEdge = 1 - Math.pow(1 - pf, calls);
      if (n.p.parallelCalls) par = Math.max(par, time);
      else seq += time;
      if (!e.c.optional) pOk *= 1 - pFailEdge;
    }
    return [n.p.parallelCalls ? par : seq, 1 - pOk];
  }

  /** Expected duration and final failure probability of ONE logical call over an edge. */
  private composeCall(e: EdgeRt, cls: Cls): [number, number] {
    const T = e.c.timeoutMs;
    const L = e.c.latencyMs;
    const r = Math.max(0, Math.round(e.c.retries));
    if (e.partitioned) {
      const hang = T > 0 ? T : PARTITION_HANG_MS;
      return [hang * (r + 1), 1];
    }
    if (e.cb.state === 'open') return [0.05, 1];
    const tg = e.t;
    const resp = cls === 'read' ? tg.respR : tg.respW;
    const fail = cls === 'read' ? tg.failR : tg.failW;
    const p = clamp(fail + (1 - fail) * e.timeoutFrac, 0, 1);
    const attempt = L + (T > 0 ? Math.min(resp, Math.max(0, T - L)) : resp);
    let amp = 0;
    let pk = 1;
    for (let k = 0; k <= r; k++) {
      amp += pk;
      pk *= p;
    }
    let time = attempt * amp;
    let pf = pk;
    if (e.cb.state === 'half-open') {
      time = (1 - CB_PROBE) * 0.05 + CB_PROBE * time;
      pf = 1 - CB_PROBE + CB_PROBE * pf;
    }
    return [time, pf];
  }

  // -------------------------------------------------------------------------
  // Circuit breakers & status
  // -------------------------------------------------------------------------

  private updateBreakers(t: number): void {
    for (const e of this.edges.values()) {
      if (!e.c.circuitBreaker || e.async) continue;
      const cb = e.cb;
      let failN: number;
      let okN: number;
      if (e.partitioned) {
        const base = (e.baseR + e.baseW) * DT;
        failN = cb.state === 'open' ? 0 : cb.state === 'half-open' ? base * CB_PROBE : base;
        okN = 0;
      } else {
        const att = (e.attR + e.attW) * DT;
        failN = att * e.pAttempt;
        okN = att - failN;
      }
      if (t - cb.curStart >= 1) {
        cb.buckets.push(cb.cur);
        if (cb.buckets.length > CB_WINDOW_SEC) cb.buckets.shift();
        cb.cur = { ok: 0, fail: 0 };
        cb.curStart = t;
      }
      cb.cur.ok += okN;
      cb.cur.fail += failN;
      if (cb.state === 'closed') {
        let ok = cb.cur.ok;
        let fail = cb.cur.fail;
        for (const b of cb.buckets) {
          ok += b.ok;
          fail += b.fail;
        }
        if (ok + fail >= CB_MIN_VOLUME && fail / (ok + fail) >= 0.5) {
          cb.state = 'open';
          cb.until = t + CB_OPEN_SEC;
          this.emit('warn', `Circuit OPEN on ${e.s.label} → ${e.t.label}: failing fast for ${CB_OPEN_SEC}s`, e.s.id, e.id);
        }
      } else if (cb.state === 'open') {
        if (t >= cb.until) {
          cb.state = 'half-open';
          cb.until = t + CB_HALF_OPEN_SEC;
          cb.probe = { ok: 0, fail: 0 };
        }
      } else {
        cb.probe.ok += okN;
        cb.probe.fail += failN;
        if (t >= cb.until) {
          const tot = cb.probe.ok + cb.probe.fail;
          if (tot === 0 || cb.probe.fail / tot < 0.2) {
            cb.state = 'closed';
            cb.buckets = [];
            cb.cur = { ok: 0, fail: 0 };
            this.emit('success', `Circuit CLOSED on ${e.s.label} → ${e.t.label}: dependency recovered`, e.s.id, e.id);
          } else {
            cb.state = 'open';
            cb.until = t + CB_OPEN_SEC;
          }
        }
      }
    }
  }

  private ownFailures(n: NodeRt): number {
    return n.unavailable + n.rejected + n.throttled + n.errored + n.noRoute;
  }

  private computeStatus(n: NodeRt): NodeStatus {
    if (n.kind === 'sqlDb' && n.down) return 'down';
    if (this.isDown(n)) return 'down';
    if (n.kind === 'client') {
      if (n.offeredNow <= 0) return 'idle';
      const err = 1 - n.okNow / n.offeredNow;
      return err > 0.05 ? 'hot' : err > 0.01 ? 'warn' : 'ok';
    }
    if (n.kind === 'queue') {
      if (n.throttled + n.rejected > 0) return 'hot';
      const lag = this.lagSec(n);
      if (lag > 60) return 'hot';
      if (lag > 10) return 'warn';
      return n.arrR + n.arrW > 0 || this.queueDepth(n) > 0 ? 'ok' : 'idle';
    }
    const arr = n.arrR + n.arrW;
    if (arr < 1e-6) return 'idle';
    const own = this.ownFailures(n) / arr;
    if (n.util >= 1 || own > 0.05) return 'hot';
    if (n.util >= 0.8 || own > 0.01) return 'warn';
    return 'ok';
  }

  private updateStatuses(t: number): void {
    for (const n of this.nodes.values()) {
      const s = this.computeStatus(n);
      if (s !== n.status) {
        n.status = s;
        n.statusSince = t;
      }
      if (n.status !== n.reportedStatus && t - n.statusSince >= 1.5) {
        const prev = n.reportedStatus;
        n.reportedStatus = n.status;
        if (n.kind === 'client') {
          if (n.status === 'hot') this.emit('error', `${n.label}: ${fmtPct(1 - n.okNow / Math.max(1e-9, n.offeredNow))} of requests are failing`, n.id);
          else if (prev === 'hot' && (n.status === 'ok' || n.status === 'warn')) this.emit('success', `${n.label}: requests are succeeding again`, n.id);
          continue;
        }
        if (n.status === 'hot') this.emit('error', `${n.label} is overloaded`, n.id);
        else if (n.status === 'down') this.emit('error', `${n.label} is down`, n.id);
        else if ((prev === 'hot' || prev === 'down') && (n.status === 'ok' || n.status === 'warn'))
          this.emit('success', `${n.label} recovered`, n.id);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Tracers: sampled requests that walk the graph
  // -------------------------------------------------------------------------

  private traceAll(t: number): void {
    for (const c of this.clients) {
      const G = c.arrR + c.arrW;
      const rate = Math.min(G, this.traceRate);
      if (rate <= 0) continue;
      c.traceAcc += rate * DT;
      const weight = G / rate;
      let guard = 0;
      while (c.traceAcc >= 1 && guard++ < 2000) {
        c.traceAcc -= 1;
        this.traceOne(c, t, weight);
      }
    }
  }

  private traceOne(c: NodeRt, t: number, weight: number): void {
    const G = c.arrR + c.arrW;
    const cls: Cls = this.rng() < (G > 0 ? c.arrR / G : 1) ? 'read' : 'write';
    const spans: Span[] = [];
    this.budget = 200;
    const res = this.walk(c, cls, 0, 0, spans);
    if (res.ok) {
      c.lat!.add(t, res.dur);
      this.latAll.add(t, res.dur);
      if (this.evalState) {
        this.evalState.hist.add(res.dur, weight);
        this.evalState.src.get(c.id)?.hist.add(res.dur, weight);
      }
    }
    if (!this.keepTraces) return;
    const trace: Trace = {
      id: ++this.traceSeq,
      t,
      sourceId: c.id,
      sourceLabel: c.label,
      cls,
      duration: res.dur,
      ok: res.ok,
      error: res.err,
      spans,
    };
    this.recent.push(trace);
    if (this.recent.length > 40) this.recent.shift();
    if (!res.ok) {
      this.errorTraces.push(trace);
      if (this.errorTraces.length > 30) this.errorTraces.shift();
    } else {
      const cutoff = t - 15;
      if (this.slowTraces.length && this.slowTraces.some((x) => x.t < cutoff))
        this.slowTraces = this.slowTraces.filter((x) => x.t >= cutoff);
      if (this.slowTraces.length < 10) this.slowTraces.push(trace);
      else {
        let minIdx = 0;
        for (let i = 1; i < this.slowTraces.length; i++)
          if (this.slowTraces[i].duration < this.slowTraces[minIdx].duration) minIdx = i;
        if (trace.duration > this.slowTraces[minIdx].duration) this.slowTraces[minIdx] = trace;
      }
    }
  }

  private pickFailKind(n: NodeRt): string {
    const kinds = ['unavailable', '503 overloaded', '429 throttled', '500 error', 'no route'];
    const i = pickWeighted(this.rng, [n.unavailable, n.rejected, n.throttled, n.errored, n.noRoute]);
    return i < 0 ? '500 error' : kinds[i];
  }

  private pickEdge(list: [EdgeRt, number][]): EdgeRt | null {
    if (!list.length) return null;
    if (list.length === 1) return list[0][0];
    const i = pickWeighted(
      this.rng,
      list.map((x) => x[1]),
    );
    return i < 0 ? null : list[i][0];
  }

  private walk(n: NodeRt, cls: Cls, start: number, depth: number, spans: Span[]): WalkResult {
    const span: Span = { nodeId: n.id, label: n.label, kind: n.kind, start, duration: 0, ok: true, depth };
    spans.push(span);
    this.budget--;
    const fin = (dur: number, ok: boolean, err?: string, note?: string): WalkResult => {
      span.duration = dur;
      span.ok = ok;
      if (err) span.error = err;
      if (note) span.note = note;
      if (ok) n.samples.add(this.t, dur);
      return { dur, ok, err };
    };
    if (depth > 24) return fin(0, false, 'loop');
    const pass = this.passThrough(n);
    if (!pass && this.isDown(n)) return fin(0.5, false, 'unavailable', 'connection refused');

    const ownFail = cls === 'read' ? n.ownFailR : n.ownFailW;
    if (ownFail > 0 && this.rng() < ownFail) {
      const kind = this.pickFailKind(n);
      return fin(kind === '500 error' ? n.svcMedian : 0.5, false, kind);
    }

    let note: string | undefined;
    let own = 0;
    if (n.def.routing !== 'source') {
      if (pass) {
        own = 0.5;
      } else {
        const fw = cls === 'read' ? n.fwR : n.fwW;
        const pw = cls === 'read' ? n.pwR : n.pwW;
        const rate = cls === 'read' ? n.rateR : n.rateW;
        let wait = fw > 0 ? fw * (0.85 + 0.3 * this.rng()) : 0;
        if (pw > 0 && this.rng() < pw) wait += expSample(this.rng, rate);
        let svc = n.svcMedian * Math.exp(n.def.sigma * gaussian(this.rng));
        if (n.kind === 'serverless' && n.coldFrac > 0 && this.rng() < n.coldFrac) {
          svc += n.p.coldStartMs;
          note = 'cold start';
        }
        own = wait + svc;
        if (!note && wait > 5 && wait > svc) note = `queued ${fmtMs(wait)}`;
      }
    }

    let elapsed = own;
    let ok = true;
    let err: string | undefined;

    if (this.budget <= 0) {
      // Out of tracing budget (huge fan-out): approximate the rest with means.
      const resp = cls === 'read' ? n.respR : n.respW;
      elapsed = Math.max(elapsed, resp);
      ok = this.rng() >= (cls === 'read' ? n.failR : n.failW);
      return fin(elapsed, ok, ok ? undefined : '500 error', note);
    }

    const routing = n.def.routing;
    if (routing === 'source' || routing === 'split' || routing === 'cache') {
      let go = true;
      if (routing === 'cache' && cls === 'read') {
        const h = pass ? 0 : n.hitRate;
        if (this.rng() < h) {
          go = false;
          note = 'cache hit';
        } else {
          note = pass ? 'cache down → fallback' : 'cache miss';
        }
      }
      if (go) {
        const e = this.pickEdge(cls === 'read' ? n.splitR : n.splitW);
        if (e) {
          const r = this.callEdge(e, cls, start + elapsed, depth, spans);
          elapsed += r.dur;
          ok = r.ok;
          err = r.err;
        } else if (routing !== 'cache') {
          ok = false;
          err = 'no route';
        }
      }
    } else if (routing === 'fanout') {
      const callStart = start + elapsed;
      let par = 0;
      for (const e of n.outs) {
        if (!matches(e.c.filter, cls)) continue;
        const calls = Math.max(1, Math.round(e.c.calls));
        let edgeTime = 0;
        let edgeOk = true;
        let edgeErr: string | undefined;
        for (let k = 0; k < calls; k++) {
          const s0 = n.p.parallelCalls ? callStart + edgeTime : start + elapsed + edgeTime;
          const r = this.callEdge(e, cls, s0, depth, spans);
          edgeTime += r.dur;
          if (!r.ok) {
            edgeOk = false;
            edgeErr = r.err;
            break;
          }
        }
        if (n.p.parallelCalls) par = Math.max(par, edgeTime);
        else elapsed += edgeTime;
        if (!edgeOk) {
          if (e.c.optional) note = 'degraded: optional dependency failed';
          else {
            ok = false;
            err = edgeErr;
            if (!n.p.parallelCalls) break;
          }
        }
      }
      if (n.p.parallelCalls) elapsed += par;
    } else if (routing === 'queue') {
      note = 'queued for async processing';
    }
    return fin(elapsed, ok, err, note);
  }

  private callEdge(e: EdgeRt, cls: Cls, start: number, depth: number, spans: Span[]): WalkResult {
    const cbState = e.cb.state;
    if (cbState === 'open' || (cbState === 'half-open' && this.rng() > CB_PROBE)) {
      spans.push({
        nodeId: e.t.id,
        label: e.t.label,
        kind: e.t.kind,
        start,
        duration: 0.05,
        ok: false,
        depth: depth + 1,
        error: 'circuit open',
        note: 'failed fast, not called',
      });
      return { dur: 0.05, ok: false, err: 'circuit open' };
    }
    const T = e.c.timeoutMs;
    const L = e.c.latencyMs;
    let elapsed = 0;
    let lastErr: string | undefined;
    const attempts = Math.max(0, Math.round(e.c.retries)) + 1;
    for (let a = 0; a < attempts; a++) {
      if (e.partitioned) {
        const hang = T > 0 ? T : PARTITION_HANG_MS;
        lastErr = T > 0 ? 'timeout' : 'connection hung';
        spans.push({
          nodeId: e.t.id,
          label: e.t.label,
          kind: e.t.kind,
          start: start + elapsed,
          duration: hang,
          ok: false,
          depth: depth + 1,
          error: lastErr,
          note: a > 0 ? `retry ${a} · network partition` : 'network partition',
        });
        elapsed += hang;
        continue;
      }
      const idx = spans.length;
      const r = this.walk(e.t, cls, start + elapsed + L / 2, depth + 1, spans);
      let d = L + r.dur;
      let ok = r.ok;
      let errMsg = r.err;
      const sp = spans[idx];
      if (T > 0 && d > T) {
        d = T;
        ok = false;
        errMsg = 'timeout';
        sp.cutAt = start + elapsed + T;
        sp.note = `caller timed out after ${fmtMs(T)}` + (sp.note ? ` · ${sp.note}` : '');
        if (sp.ok) {
          sp.ok = false;
          sp.error = 'timeout';
        }
      }
      if (a > 0) sp.note = `retry ${a}` + (sp.note ? ` · ${sp.note}` : '');
      elapsed += d;
      if (ok) return { dur: elapsed, ok: true };
      lastErr = errMsg;
      if (this.budget <= 0) break;
    }
    return { dur: elapsed, ok: false, err: lastErr };
  }

  // -------------------------------------------------------------------------
  // Metrics
  // -------------------------------------------------------------------------

  private nodeCost(n: NodeRt): number {
    const p = n.p;
    const perReq = ((n.arrR + n.arrW) * MONTH_SECONDS * p.costPerMillion) / 1e6;
    let fixed: number;
    switch (n.kind) {
      case 'client':
        return 0;
      case 'serverless':
        fixed = 0;
        break;
      case 'sqlDb':
        fixed = Math.max(1, p.shards) * (1 + Math.max(0, p.replicas)) * p.costPerMonth;
        break;
      default:
        fixed = n.def.scalable ? (n.up + n.starting.length) * p.costPerMonth : p.costPerMonth;
    }
    return fixed + perReq;
  }

  private totalCost(): number {
    let sum = 0;
    for (const n of this.nodes.values()) sum += this.nodeCost(n);
    return sum;
  }

  private accumulate(t: number): void {
    let offered = 0;
    let ok = 0;
    for (const c of this.clients) {
      const G = c.arrR + c.arrW;
      const f = G > 0 ? (c.arrR * c.failR + c.arrW * c.failW) / G : 0;
      c.offeredNow = G;
      c.okNow = G * (1 - f);
      offered += G;
      ok += c.okNow;
    }
    const cost = this.totalCost();
    this.tickOffered = offered;
    this.tickOk = ok;
    this.tickCost = cost;

    for (const n of this.nodes.values()) {
      const arr = n.arrR + n.arrW;
      const a = n.secAcc;
      a.rps += arr;
      a.util += n.util;
      a.resp += arr > 0 ? (n.arrR * n.respR + n.arrW * n.respW) / arr : 0;
      a.err += arr > 0 ? this.ownFailures(n) / arr : 0;
      a.n++;
      n.utilEma += (n.util - n.utilEma) * (DT / 3);
    }

    const ev = this.evalState;
    if (ev) {
      ev.offered += offered * DT;
      ev.ok += ok * DT;
      ev.costSum += cost;
      ev.costPeak = Math.max(ev.costPeak, cost);
      ev.ticks++;
      for (const c of this.clients) {
        const s = ev.src.get(c.id);
        if (s) {
          s.offered += c.offeredNow * DT;
          s.ok += c.okNow * DT;
        }
      }
      for (const q of this.queues) ev.maxLag = Math.max(ev.maxLag, Math.min(1e6, this.lagSec(q)));
    }

    const s = this.sec;
    s.ticks++;
    s.offered += offered;
    s.ok += ok;
    s.cost += cost;
    if (s.ticks >= 10) {
      const pc = this.latAll.percentiles(t - 2);
      const okR = s.ok / s.ticks;
      const off = s.offered / s.ticks;
      this.history.push({
        t: Math.round(t),
        okRps: okR,
        failRps: Math.max(0, off - okR),
        errorRate: off > 0 ? Math.max(0, 1 - okR / off) : 0,
        p50: pc.p50,
        p95: pc.p95,
        p99: pc.p99,
        cost: s.cost / s.ticks,
      });
      if (this.history.length > HISTORY) this.history.shift();
      s.ticks = 0;
      s.offered = 0;
      s.ok = 0;
      s.cost = 0;
      for (const n of this.nodes.values()) {
        const a = n.secAcc;
        if (a.n > 0) {
          n.hist.push({ t: Math.round(t), rps: a.rps / a.n, util: a.util / a.n, respMs: a.resp / a.n, errRate: a.err / a.n });
          if (n.hist.length > NODE_HISTORY) n.hist.shift();
        }
        a.rps = a.util = a.resp = a.err = 0;
        a.n = 0;
      }
    }
  }

  private emit(level: EventLevel, message: string, nodeId?: string, edgeId?: string): void {
    this.events.push({ id: ++this.eventSeq, t: this.t, level, message, nodeId, edgeId });
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  private insight(n: NodeRt): string {
    const p = n.p;
    const arr = n.arrR + n.arrW;
    const cap = n.def.dualPool ? n.muR + n.muW : n.muR;
    if (n.kind === 'client') {
      if (!n.outs.length) return 'Connect these users to the first component of your system: drag from the dot on the right.';
      const G = n.offeredNow;
      if (G <= 0) return 'Not sending traffic.';
      const err = 1 - n.okNow / G;
      if (err > 0.01) return `${fmtPct(err)} of requests fail. Follow the red connections to find the root cause.`;
      return `Sending ${fmtRate(G)} — ${fmtPct(1 - err, 2)} succeed.`;
    }
    if (n.kind === 'sqlDb' && n.down) {
      const reps = p.replicas - n.replicaLoss;
      return reps > 0
        ? `Primary is down — writes fail, replicas still serve reads. Failover in ~${Math.max(0, Math.ceil(p.failoverSec - (this.t - n.downAt)))}s.`
        : 'Primary is down and there are no replicas, so there is no failover. Every query fails until it is restored.';
    }
    if (this.passThrough(n)) return 'Cache is down. Every read falls through to the next tier (cache-aside fallback) — watch the database.';
    if (this.isDown(n))
      return n.def.scalable && n.up <= 0 && !n.down
        ? 'All instances are dead. Requests fail immediately.'
        : 'Down. Requests fail immediately (connection refused).';
    if (n.kind === 'queue') {
      const depth = this.queueDepth(n);
      if (!n.asyncOuts.length)
        return depth > 1 ? `No consumers! ${fmtNum(depth)} messages are piling up. Connect a Worker.` : 'Connect a consumer (e.g. a Worker) to process messages.';
      if (n.throttled + n.rejected > 0) return `Publish failures: rejecting ${fmtRate(n.throttled + n.rejected)} (ingest limit or backlog full).`;
      if (depth > 1) {
        const lag = this.lagSec(n);
        return n.published > n.consumed * 1.02
          ? `Backlog growing: publishing ${fmtRate(n.published)} but consuming ${fmtRate(n.consumed)}. Lag ${fmtSec(lag)}.`
          : `Draining ${fmtNum(depth)} messages at ${fmtRate(n.consumed)}. Lag ${fmtSec(lag)}.`;
      }
      if (n.redelivered > 0) return `Consumers are failing: redelivering ${fmtRate(n.redelivered)}.`;
      return arr > 0 ? `Healthy — consumers keep up with ${fmtRate(n.published)}.` : 'Idle.';
    }
    if (arr < 1e-6) return n.ins.length ? 'No traffic is reaching this component right now.' : 'Not connected to any traffic yet.';
    const parts: string[] = [];
    if (n.rejected > 0 || n.util >= 1) {
      if (n.limitedBy === 'concurrency' && n.kind !== 'serverless')
        parts.push(
          `Thread pool exhausted: each request holds a worker for ${fmtMs(n.holdMs)} (mostly waiting on dependencies), capping throughput at ${fmtRate(cap)}.`,
        );
      else parts.push(`Overloaded: ${fmtRate(arr)} arriving vs ${fmtRate(cap)} capacity.`);
      if (n.rejected > 0) parts.push(`Queue full — rejecting ${fmtRate(n.rejected)} (503).`);
      else if (!n.def.noQueue) parts.push(`Queue growing; requests wait ~${fmtMs(Math.max(n.waitR, n.waitW))}.`);
    }
    if (n.throttled > 0) {
      if (n.kind === 'serverless') parts.push(`Concurrency limit reached: throttling ${fmtRate(n.throttled)} (429).`);
      else if (n.kind === 'externalApi') parts.push(`Quota exceeded: the provider throttles ${fmtRate(n.throttled)} (429).`);
      else parts.push(`Rate limit: rejecting ${fmtRate(n.throttled)} (429).`);
    }
    if (n.kind === 'sqlDb' && n.muW > 0 && n.arrW / n.muW >= 0.95)
      parts.push('Writes saturate the primary. Replicas do not help with writes — shard, batch or queue them.');
    if (n.def.routing === 'cache') {
      const miss = n.arrR * (1 - n.hitRate);
      const warming = n.hitRate < p.hitRate - 0.02;
      parts.push(`Hit rate ${fmtPct(n.hitRate, 0)}${warming ? ' (warming up)' : ''} → ${fmtRate(miss)} of reads go to the next tier.`);
    }
    if (n.kind === 'serverless' && n.coldFrac > 0.005) parts.push(`${fmtPct(n.coldFrac)} of requests hit a cold start (+${fmtMs(p.coldStartMs)}).`);
    if (n.starting.length) {
      const eta = Math.max(0, Math.ceil(Math.min(...n.starting) - this.t));
      parts.push(`Autoscaler is adding ${n.starting.length} instance(s); ready in ~${eta}s.`);
    }
    for (const e of n.ins) {
      if (e.async && e.s.p.partitions > 0 && e.s.p.partitions < n.up) {
        parts.push(`Only ${e.s.p.partitions} partitions: ${n.up - e.s.p.partitions} instance(s) sit idle.`);
        break;
      }
    }
    if (n.slow > 1) parts.push(`Chaos: running ${+n.slow.toFixed(1)}× slower.`);
    if (n.injErr > 0) parts.push('Chaos: injecting 30% errors.');
    if (!parts.length) {
      if (n.util > 0.8) return `Running hot at ${fmtPct(n.util, 0)} — from here, latency climbs steeply (queueing).`;
      const own = (n.arrR * n.waitR + n.arrW * n.waitW) / arr + n.svcMean + n.coldMs;
      const errNote = n.errored > 0 ? ` ${fmtPct(n.errored / arr)} errors.` : '';
      return `Healthy — ${fmtPct(n.util, 0)} utilized, ${fmtRate(arr)}, ~${fmtMs(own)} each.${errNote}`;
    }
    return parts.join(' ');
  }

  // -------------------------------------------------------------------------
  // Public API: chaos, evaluation, snapshots
  // -------------------------------------------------------------------------

  /** Inject a failure. `factor` sets how much slower `slow` makes a component (default 5×). */
  chaos(nodeId: string, action: ChaosAction, factor = 5): void {
    const n = this.nodes.get(nodeId);
    if (!n) return;
    switch (action) {
      case 'crash':
        if (n.down) return;
        n.down = true;
        n.downAt = this.t;
        n.qR = n.qW = 0;
        if (n.kind === 'sqlDb') {
          const reps = n.p.replicas - n.replicaLoss;
          this.emit(
            'error',
            `Chaos: ${n.label} primary crashed — writes fail${reps > 0 ? `; failover in ${n.p.failoverSec}s` : ' and there is no replica to fail over to'}`,
            n.id,
          );
        } else if (n.kind === 'cache') {
          this.emit('error', `Chaos: ${n.label} crashed — reads fall through to the database`, n.id);
        } else {
          this.emit('error', `Chaos: ${n.label} crashed`, n.id);
        }
        return;
      case 'killInstance':
        if (n.def.scalable && n.up > 0) {
          n.up -= 1;
          if (n.kind === 'cache') n.hitRate *= n.up > 0 ? n.up / (n.up + 1) : 0;
          this.emit('warn', `Chaos: killed one ${n.label} instance (${n.up} left)`, n.id);
        } else {
          this.chaos(nodeId, 'crash');
        }
        return;
      case 'slow':
        n.slow = n.slow > 1 ? 1 : Math.max(1.1, factor);
        this.emit(n.slow > 1 ? 'warn' : 'info', n.slow > 1 ? `Chaos: ${n.label} is now ${+n.slow.toFixed(1)}× slower` : `${n.label} speed restored`, n.id);
        return;
      case 'errors':
        n.injErr = n.injErr > 0 ? 0 : 0.3;
        this.emit(n.injErr > 0 ? 'warn' : 'info', n.injErr > 0 ? `Chaos: ${n.label} fails 30% of requests` : `${n.label} stopped injecting errors`, n.id);
        return;
      case 'flush':
        if (n.def.routing === 'cache') {
          n.hitRate = 0;
          this.emit('warn', `Chaos: ${n.label} flushed — every read misses until it warms up`, n.id);
        }
        return;
      case 'restore': {
        const wasBroken = n.down || n.slow > 1 || n.injErr > 0 || (n.def.scalable && n.up < n.p.instances);
        n.down = false;
        n.slow = 1;
        n.injErr = 0;
        n.replicaLoss = 0;
        if (n.def.scalable) {
          const floor = n.p.autoscale ? Math.max(1, n.p.minInstances) : Math.max(1, n.p.instances);
          if (n.up < floor) n.up = floor;
        }
        if (wasBroken) this.emit('success', `${n.label} restored`, n.id);
        return;
      }
    }
  }

  edgeChaos(edgeId: string, action: EdgeChaosAction): void {
    const e = this.edges.get(edgeId);
    if (!e) return;
    const on = action === 'partition';
    if (e.partitioned === on) return;
    e.partitioned = on;
    this.emit(on ? 'error' : 'success', on ? `Chaos: network partition between ${e.s.label} and ${e.t.label}` : `Network between ${e.s.label} and ${e.t.label} healed`, e.s.id, e.id);
  }

  spike(multiplier: number, seconds: number, label?: string, rampSec = 2): void {
    this.spikes.push({ from: this.t, until: this.t + seconds, mult: multiplier, ramp: Math.max(0.1, rampSec) });
    this.emit('warn', label ?? `Traffic spike: ×${multiplier} for ${seconds}s`);
  }

  isEdgePartitioned(edgeId: string): boolean {
    return this.edges.get(edgeId)?.partitioned ?? false;
  }

  startEval(): void {
    let dlq = 0;
    for (const q of this.queues) dlq += q.dlq;
    this.evalState = {
      from: this.t,
      offered: 0,
      ok: 0,
      hist: new LogHistogram(),
      src: new Map(this.clients.map((c) => [c.id, { label: c.label, offered: 0, ok: 0, hist: new LogHistogram() }])),
      costSum: 0,
      costPeak: 0,
      ticks: 0,
      maxLag: 0,
      dlq0: dlq,
    };
  }

  evalSummary(): EvalSummary {
    const ev = this.evalState;
    if (!ev) throw new Error('startEval() was not called');
    let dlq = 0;
    for (const q of this.queues) dlq += q.dlq;
    return {
      seconds: this.t - ev.from,
      offered: ev.offered,
      ok: ev.ok,
      errorRate: ev.offered > 0 ? Math.max(0, 1 - ev.ok / ev.offered) : 0,
      p50: ev.hist.quantile(0.5),
      p95: ev.hist.quantile(0.95),
      p99: ev.hist.quantile(0.99),
      avgCost: ev.ticks > 0 ? ev.costSum / ev.ticks : 0,
      peakCost: ev.costPeak,
      maxLagSec: ev.maxLag,
      dlq: dlq - ev.dlq0,
      sources: [...ev.src.entries()].map(([id, s]) => ({
        id,
        label: s.label,
        offered: s.offered,
        ok: s.ok,
        errorRate: s.offered > 0 ? Math.max(0, 1 - s.ok / s.offered) : 0,
        p50: s.hist.quantile(0.5),
        p95: s.hist.quantile(0.95),
        p99: s.hist.quantile(0.99),
      })),
    };
  }

  getHistory(): HistoryPoint[] {
    return this.history;
  }

  getNodeHistory(id: string): NodeHistoryPoint[] {
    return this.nodes.get(id)?.hist ?? [];
  }

  getEvents(): SimEvent[] {
    return this.events;
  }

  getTraces(): TraceBundle {
    return {
      recent: [...this.recent].reverse(),
      slowest: [...this.slowTraces].sort((a, b) => b.duration - a.duration),
      errors: [...this.errorTraces].reverse(),
    };
  }

  snapshot(): SimSnapshot {
    const nodes: Record<string, NodeStats> = {};
    let bottleneck: NodeRt | null = null;
    for (const n of this.nodes.values()) {
      nodes[n.id] = this.nodeStats(n);
      if (n.kind !== 'client' && n.kind !== 'queue' && n.arrR + n.arrW > 0 && (!bottleneck || n.util > bottleneck.util)) bottleneck = n;
    }
    const edges: Record<string, EdgeStats> = {};
    for (const e of this.edges.values()) {
      const base = e.baseR + e.baseW;
      const rps = e.attR + e.attW;
      edges[e.id] = {
        id: e.id,
        rps,
        baseRps: base,
        failRate: base > 0 ? clamp(e.failFinal / base, 0, 1) : 0,
        amplification: base > 0 ? rps / base : 1,
        timeoutRate: e.timeoutFrac,
        circuit: e.c.circuitBreaker && !e.async ? e.cb.state : 'off',
        healthy: e.healthy,
        partitioned: e.partitioned,
        async: e.async,
      };
    }
    const pc = this.latAll.percentiles(this.t - 3);
    const sources = this.clients.map((c) => {
      const q = c.lat ? c.lat.percentiles(this.t - 3) : { p50: 0, p95: 0, p99: 0 };
      return {
        id: c.id,
        label: c.label,
        offeredRps: c.offeredNow,
        okRps: c.okNow,
        errorRate: c.offeredNow > 0 ? Math.max(0, 1 - c.okNow / c.offeredNow) : 0,
        p50: q.p50,
        p95: q.p95,
        p99: q.p99,
      };
    });
    return {
      t: this.t,
      nodes,
      edges,
      global: {
        t: this.t,
        offeredRps: this.tickOffered,
        okRps: this.tickOk,
        errorRate: this.tickOffered > 0 ? Math.max(0, 1 - this.tickOk / this.tickOffered) : 0,
        p50: pc.p50,
        p95: pc.p95,
        p99: pc.p99,
        costPerMonth: this.tickCost,
        bottleneckId: bottleneck && bottleneck.util >= 0.7 ? bottleneck.id : null,
        sources,
      },
    };
  }

  private nodeStats(n: NodeRt): NodeStats {
    const arr = n.arrR + n.arrW;
    const isClient = n.kind === 'client';
    const st: NodeStats = {
      id: n.id,
      status: n.status,
      rpsIn: isClient ? n.offeredNow : arr,
      readRps: n.arrR,
      writeRps: n.arrW,
      rpsOk: isClient ? n.okNow : n.okR + n.okW,
      rpsFailed: isClient ? Math.max(0, n.offeredNow - n.okNow) : this.ownFailures(n),
      util: n.util,
      capacity: n.def.dualPool ? n.muR + n.muW : n.muR,
      ownMs: isClient ? 0 : (arr > 0 ? (n.arrR * n.waitR + n.arrW * n.waitW) / arr : 0) + n.svcMean + n.coldMs,
      respMs: arr > 0 ? (n.arrR * n.respR + n.arrW * n.respW) / arr : Math.max(n.respR, n.respW),
      failProb: arr > 0 ? (n.arrR * n.failR + n.arrW * n.failW) / arr : 0,
      queue: n.qR + n.qW,
      instances: n.def.scalable ? n.up : this.isDown(n) ? 0 : 1,
      starting: n.starting.length,
      limitedBy: n.limitedBy,
      slowed: n.slow > 1,
      injectedErrors: n.injErr > 0,
      costPerMonth: this.nodeCost(n),
      insight: this.insight(n),
    };
    if (n.def.routing === 'cache') st.hitRate = this.passThrough(n) ? 0 : n.hitRate;
    if (n.kind === 'queue') {
      st.backlog = this.queueDepth(n);
      st.lagSec = this.lagSec(n);
      st.publishRps = n.published;
      st.consumeRps = n.consumed;
      st.dlq = n.dlq;
    }
    if (n.kind === 'serverless') st.coldStartPct = n.coldFrac;
    if (n.kind === 'sqlDb') st.replicasUp = Math.max(0, n.p.replicas - n.replicaLoss);
    return st;
  }
}
