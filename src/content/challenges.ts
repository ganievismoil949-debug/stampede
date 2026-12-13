// The challenge campaign: each level teaches one big idea of system design.
// Every challenge ships with a reference solution that is verified in CI
// (see challenges.test.ts), so every level is guaranteed to be solvable.
import { design, edge, node } from '../engine/build';
import { defaultEdgeLatency, PHYSICS_KEYS } from '../engine/catalog';
import { Simulator } from '../engine/simulator';
import type { ComponentKind, Design, DesignNode, EvalSummary, NodeParams, ScriptEvent } from '../engine/types';

export type Metric = 'p50' | 'p95' | 'p99' | 'errorRate' | 'avgCost' | 'maxLag' | 'dlq';

export interface Objective {
  id: string;
  label: string;
  metric: Metric;
  max: number;
  /** Measure only this traffic source. */
  sourceId?: string;
  /** Bonus objectives earn extra stars. */
  bonus?: boolean;
}

export interface Constraint {
  kinds: ComponentKind[];
  params: Partial<NodeParams>;
}

export interface Challenge {
  id: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Expert';
  concepts: string[];
  /** One-line teaser for the level list. */
  teaser: string;
  /** The situation, shown when the level opens. */
  brief: string[];
  hints: string[];
  /** Shown after completing the level. */
  lesson: string[];
  /** Simulated seconds of the evaluation run. */
  duration: number;
  /** Metrics are recorded after this many seconds. */
  warmup: number;
  start: Design;
  solution: Design;
  events: ScriptEvent[];
  objectives: Objective[];
  /** Fixed "physics" for component kinds in this level. */
  constraints?: Constraint[];
  /** Round trip between users and your data center (CDN edges are close to users). */
  userRttMs?: number;
}

export interface ObjectiveResult {
  objective: Objective;
  value: number;
  pass: boolean;
}

export interface ChallengeResult {
  challengeId: string;
  summary: EvalSummary;
  results: ObjectiveResult[];
  passed: boolean;
  stars: number;
}

export const CHALLENGE_SEED = 20261213;

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** Physics a node of this kind has in this challenge (constraint overrides on top of catalog defaults). */
export function physicsFor(ch: Challenge, kind: ComponentKind): Partial<NodeParams> {
  const out: Partial<NodeParams> = {};
  for (const c of ch.constraints ?? []) if (c.kinds.includes(kind)) Object.assign(out, c.params);
  return out;
}

/**
 * Apply the rules of a challenge to a player's design: locked nodes keep their
 * original settings, physics are fixed, and the users' network is what it is.
 */
export function prepareDesign(ch: Challenge, d: Design): Design {
  const locked = new Map(ch.start.nodes.filter((n) => n.locked).map((n) => [n.id, n]));
  const nodes: DesignNode[] = d.nodes.map((n) => {
    const l = locked.get(n.id);
    if (l) return { ...n, kind: l.kind, params: { ...(l.params ?? {}) }, locked: true };
    const params: Partial<NodeParams> = { ...(n.params ?? {}) };
    for (const k of PHYSICS_KEYS) delete params[k];
    Object.assign(params, physicsFor(ch, n.kind));
    return { ...n, params };
  });
  for (const l of locked.values()) if (!nodes.some((n) => n.id === l.id)) nodes.push({ ...l });
  const kindOf = new Map(nodes.map((n) => [n.id, n.kind]));
  const edges = d.edges
    .filter((e) => kindOf.has(e.source) && kindOf.has(e.target))
    .map((e) => {
      const sk = kindOf.get(e.source)!;
      const tk = kindOf.get(e.target)!;
      if (sk === 'client') {
        const latencyMs = tk === 'cdn' ? 12 : ch.userRttMs ?? defaultEdgeLatency('client', tk);
        return { ...e, params: { ...e.params, latencyMs, timeoutMs: 10_000, retries: 0, circuitBreaker: false } };
      }
      if (sk === 'cdn') {
        return { ...e, params: { ...e.params, latencyMs: ch.userRttMs ?? defaultEdgeLatency('cdn', tk) } };
      }
      return e;
    });
  return { ...d, nodes, edges };
}

export function metricValue(summary: EvalSummary, o: Objective): number {
  const src = o.sourceId ? summary.sources.find((s) => s.id === o.sourceId) : undefined;
  switch (o.metric) {
    case 'p50':
      return src ? src.p50 : summary.p50;
    case 'p95':
      return src ? src.p95 : summary.p95;
    case 'p99':
      return src ? src.p99 : summary.p99;
    case 'errorRate':
      return src ? src.errorRate : summary.errorRate;
    case 'avgCost':
      return summary.avgCost;
    case 'maxLag':
      return summary.maxLagSec;
    case 'dlq':
      return summary.dlq;
  }
}

export function scoreChallenge(ch: Challenge, summary: EvalSummary): ChallengeResult {
  const results = ch.objectives.map((objective) => {
    const value = metricValue(summary, objective);
    // A latency objective cannot be met by failing every request (no successful samples).
    const noSamples = (objective.metric === 'p50' || objective.metric === 'p95' || objective.metric === 'p99') && value === 0;
    return { objective, value, pass: !noSamples && value <= objective.max };
  });
  const passed = results.filter((r) => !r.objective.bonus).every((r) => r.pass);
  const bonus = results.filter((r) => r.objective.bonus && r.pass).length;
  return { challengeId: ch.id, summary, results, passed, stars: passed ? Math.min(3, 1 + bonus) : 0 };
}

/** Run a challenge headless (used by tests and the "skip to results" button). */
export function evaluateChallenge(ch: Challenge, d: Design): ChallengeResult {
  const sim = new Simulator(prepareDesign(ch, d), { seed: CHALLENGE_SEED, keepTraces: false, script: ch.events });
  sim.runFor(ch.warmup);
  sim.startEval();
  sim.runFor(ch.duration - ch.warmup);
  return scoreChallenge(ch, sim.evalSummary());
}

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

const users = (rps: number, readRatio: number, extra: Partial<NodeParams> = {}, label = 'Users', id = 'users', y = 160) =>
  node(id, 'client', label, 0, y, { rps, readRatio, pattern: 'constant', ...extra }, true);

export const CHALLENGES: Challenge[] = [
  // 1 ────────────────────────────────────────────────────────────────────────
  {
    id: 'front-page',
    title: 'Front Page of the Internet',
    difficulty: 'Easy',
    concepts: ['Horizontal scaling', 'Utilization', 'Headroom'],
    teaser: 'Your side project just went viral. One server is not enough.',
    brief: [
      'Your side project hit the front page of Hacker News. 900 requests per second are pouring in, and your single App Server can handle 300.',
      'Keep the site fast and up. Press Run to watch it melt first, then fix it.',
    ],
    hints: [
      'Click the App Server: utilization above 100% means requests arrive faster than they can be served, so the queue grows until requests are rejected.',
      'One instance handles 300 req/s. How many do you need for 900 req/s — with some headroom?',
      'Latency climbs steeply as utilization approaches 100%. Aim for 70–80%.',
    ],
    lesson: [
      'Stateless servers scale horizontally: twice the instances, twice the capacity.',
      'Capacity alone is not the goal. Queueing theory says waiting time explodes as utilization approaches 100% — that is why production fleets keep 20–40% headroom.',
    ],
    duration: 60,
    warmup: 15,
    start: design('Front page', [users(900, 0.9), node('app', 'service', 'App Server', 330, 160, { instances: 1 })], [edge('users', 'app')]),
    solution: design(
      'Front page — solution',
      [users(900, 0.9), node('lb', 'loadBalancer', 'Load Balancer', 300, 160), node('app', 'service', 'App Server', 600, 160, { instances: 4 })],
      [edge('users', 'lb'), edge('lb', 'app')],
    ),
    events: [],
    objectives: [
      { id: 'p99', label: 'p99 latency ≤ 250 ms', metric: 'p99', max: 250 },
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'cost', label: 'Cost ≤ $350 / month', metric: 'avgCost', max: 350, bonus: true },
      { id: 'fast', label: 'p99 latency ≤ 120 ms', metric: 'p99', max: 120, bonus: true },
    ],
  },

  // 2 ────────────────────────────────────────────────────────────────────────
  {
    id: 'read-heavy',
    title: 'Read All About It',
    difficulty: 'Easy',
    concepts: ['Caching', 'Hit rate', 'Read-heavy workloads'],
    teaser: 'A news site where the database cannot keep up with readers.',
    brief: [
      'A breaking story: 4,000 readers per second, 95% of them only reading. The App Servers are fine, but the database tops out at 2,000 reads per second.',
      'Take the read load off the database without blowing the budget.',
    ],
    hints: [
      'Select the database: reads are the problem, writes are fine.',
      'A cache answers repeated reads from memory. With an 85% hit rate, only 15% of reads reach the database.',
      'Put the cache between the App Server and the database: App Server → Cache → Database.',
      'Read replicas also add read capacity — but each one costs as much as the primary.',
    ],
    lesson: [
      'Caches are the cheapest way to scale reads: an 85% hit rate removes 85% of read load from the database for the price of one small node.',
      'Replicas also scale reads, but cost a full database each. Caches add a failure mode, though — try flushing the cache in the sandbox to see a cache stampede.',
    ],
    duration: 60,
    warmup: 15,
    constraints: [
      { kinds: ['service'], params: { capacity: 500 } },
      { kinds: ['sqlDb'], params: { capacity: 2000, writeCapacity: 800 } },
      { kinds: ['cache'], params: { hitRate: 0.85 } },
    ],
    start: design(
      'Read all about it',
      [
        users(4000, 0.95),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, { instances: 12, capacity: 500 }),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160, { capacity: 2000, writeCapacity: 800 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'db')],
    ),
    solution: design(
      'Read all about it — solution',
      [
        users(4000, 0.95),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, { instances: 12 }),
        node('cache', 'cache', 'Redis', 900, 160),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    events: [],
    objectives: [
      { id: 'p99', label: 'p99 latency ≤ 200 ms', metric: 'p99', max: 200 },
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'cost', label: 'Cost ≤ $1,400 / month', metric: 'avgCost', max: 1400, bonus: true },
      { id: 'fast', label: 'p99 latency ≤ 140 ms', metric: 'p99', max: 140, bonus: true },
    ],
  },

  // 3 ────────────────────────────────────────────────────────────────────────
  {
    id: 'going-viral',
    title: 'Going Viral',
    difficulty: 'Medium',
    concepts: ['Autoscaling', 'Warm-up lag', 'Self-healing'],
    teaser: 'A celebrity shares your app. Traffic quadruples — for one minute.',
    brief: [
      'Your app idles along at 400 requests per second. At 1:00 a celebrity shares it: traffic quadruples within 30 seconds, stays there for a while, then fades. In the middle of it all, a server crashes.',
      'Paying for peak capacity around the clock is wasteful. New containers take 10 seconds to start. The cache and database are managed by another team (locked).',
    ],
    hints: [
      'Turn on Autoscaling on the App Servers. It adds instances when average utilization stays above the target.',
      'New instances need 10 s to start. If traffic grows faster than that, you need headroom: lower the target utilization.',
      'Min instances decide your floor; max instances cap your bill.',
    ],
    lesson: [
      'Autoscaling turns fixed costs into costs that follow demand — but it always lags. The warm-up time is the window in which your headroom must absorb growth.',
      'With autoscaling, crashed instances are replaced automatically (self-healing). For known events — a launch, a sale — pre-scale instead of waiting for the autoscaler.',
    ],
    duration: 240,
    warmup: 10,
    constraints: [{ kinds: ['service', 'worker'], params: { warmupSec: 10 } }],
    start: design(
      'Going viral',
      [
        users(400, 0.85),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, { instances: 4 }),
        node('cache', 'cache', 'Redis', 900, 160, {}, true),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160, {}, true),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    solution: design(
      'Going viral — solution',
      [
        users(400, 0.85),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, {
          instances: 3,
          autoscale: true,
          minInstances: 3,
          maxInstances: 20,
          targetUtilization: 0.5,
        }),
        node('cache', 'cache', 'Redis', 900, 160, {}, true),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160, {}, true),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    events: [
      { at: 60, type: 'spike', multiplier: 4, duration: 70, ramp: 30, label: 'A celebrity shared your app: traffic quadruples over 30 s!' },
      { at: 110, type: 'chaosBusiest', action: 'killInstance', kinds: ['service'], label: 'Chaos monkey: an App Server instance crashed' },
    ],
    objectives: [
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'p99', label: 'p99 latency ≤ 500 ms', metric: 'p99', max: 500 },
      { id: 'cost', label: 'Average cost ≤ $850 / month', metric: 'avgCost', max: 850, bonus: true },
      { id: 'fast', label: 'p99 latency ≤ 250 ms', metric: 'p99', max: 250, bonus: true },
    ],
  },

  // 4 ────────────────────────────────────────────────────────────────────────
  {
    id: 'thundering-herd',
    title: 'Thundering Herd',
    difficulty: 'Medium',
    concepts: ['Cache stampede', 'Read replicas', 'Designing for failure'],
    teaser: 'A bad deploy flushes the cache. Can your database survive the herd?',
    brief: [
      'Everything is calm: the cache absorbs 90% of reads and the database is bored.',
      'At 0:40 a bad deploy flushes the whole cache. For the next ~30 seconds every read goes straight to the database. Survive it.',
    ],
    hints: [
      'Press Run and watch the database the moment the cache is flushed.',
      'The cache needs time to warm up again. During that window the database must absorb almost all reads.',
      'Read replicas add read capacity to the database. How many reads per second does it need to survive a cold cache?',
    ],
    lesson: [
      'A cache that hides a database’s true load is a loaded gun: the day it empties, the full load arrives at once (a "thundering herd" or "cache stampede").',
      'Defenses: enough database headroom to survive a cold cache, request coalescing, staggered expiries, and warming caches before they take traffic.',
    ],
    duration: 120,
    warmup: 10,
    constraints: [
      { kinds: ['service'], params: { capacity: 400 } },
      { kinds: ['cache'], params: { hitRate: 0.9, cacheWarmupSec: 30 } },
      { kinds: ['sqlDb'], params: { capacity: 3000, writeCapacity: 1000 } },
    ],
    start: design(
      'Thundering herd',
      [
        users(5000, 0.95),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, { instances: 20, capacity: 400 }),
        node('cache', 'cache', 'Redis', 900, 160, { hitRate: 0.9, cacheWarmupSec: 30 }),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160, { capacity: 3000, writeCapacity: 1000 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    solution: design(
      'Thundering herd — solution',
      [
        users(5000, 0.95),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, { instances: 20 }),
        node('cache', 'cache', 'Redis', 900, 160),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160, { replicas: 1 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    events: [{ at: 40, type: 'chaos', nodeId: 'cache', action: 'flush' }],
    objectives: [
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'p99', label: 'p99 latency ≤ 1 s', metric: 'p99', max: 1000 },
      { id: 'cost', label: 'Cost ≤ $2,250 / month', metric: 'avgCost', max: 2250, bonus: true },
      { id: 'fast', label: 'p99 latency ≤ 300 ms', metric: 'p99', max: 300, bonus: true },
    ],
  },

  // 5 ────────────────────────────────────────────────────────────────────────
  {
    id: 'order-overflow',
    title: 'Order Overflow',
    difficulty: 'Medium',
    concepts: ['Message queues', 'Load leveling', 'Async processing'],
    teaser: 'Bursty checkouts crush a legacy database that cannot be sharded.',
    brief: [
      'Customers place orders in bursts: 500 per second on average, but up to 1,500 per second for a few seconds at a time.',
      'The legacy order database accepts at most 800 writes per second and cannot be sharded. Customers must never see an error.',
    ],
    hints: [
      'The database only needs to keep up with the AVERAGE rate if something absorbs the bursts.',
      'Publish orders to a Message Queue and let Workers write them to the database at a steady pace.',
      'Workers pull only what they can handle. Make sure they are faster than the average rate, but slower than the database limit.',
    ],
    lesson: [
      'Queues turn bursty load into steady load ("load leveling"). Users get an instant acknowledgement while workers drain the backlog at a pace the database can sustain.',
      'The price is lag: work happens a little later. If producers are permanently faster than consumers, the backlog grows forever — a queue buys time, not capacity.',
    ],
    duration: 120,
    warmup: 10,
    constraints: [
      { kinds: ['sqlDb'], params: { writeCapacity: 800, capacity: 3000 } },
      { kinds: ['worker'], params: { capacity: 150 } },
    ],
    start: design(
      'Order overflow',
      [
        users(500, 0, { pattern: 'spiky' }, 'Shoppers'),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'Orders API', 600, 160, { instances: 6 }),
        node('db', 'sqlDb', 'Orders DB', 1200, 160, { writeCapacity: 800, shards: 1 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'db')],
    ),
    solution: design(
      'Order overflow — solution',
      [
        users(500, 0, { pattern: 'spiky' }, 'Shoppers'),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'Orders API', 600, 160, { instances: 6 }),
        node('q', 'queue', 'Order Queue', 900, 160),
        node('w', 'worker', 'Order Workers', 1200, 160, { instances: 5 }),
        node('db', 'sqlDb', 'Orders DB', 1500, 160, { shards: 1 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'q'), edge('q', 'w'), edge('w', 'db')],
    ),
    events: [],
    objectives: [
      { id: 'err', label: 'Error rate ≤ 0.5%', metric: 'errorRate', max: 0.005 },
      { id: 'p99', label: 'p99 latency ≤ 250 ms', metric: 'p99', max: 250 },
      { id: 'lag', label: 'Queue lag never above 30 s', metric: 'maxLag', max: 30, bonus: true },
      { id: 'dlq', label: 'No orders dead-lettered', metric: 'dlq', max: 0.5, bonus: true },
    ],
  },

  // 6 ────────────────────────────────────────────────────────────────────────
  {
    id: 'speed-of-light',
    title: 'The Speed of Light',
    difficulty: 'Medium',
    concepts: ['CDN', 'Edge caching', 'Network latency'],
    teaser: 'Your users are 160 ms away. No amount of servers fixes physics.',
    brief: [
      'Your servers are in Virginia; your users are in Singapore. Every round trip costs 160 ms before your code even runs.',
      'Make the typical (median) request feel instant — and do not pay for servers you no longer need.',
    ],
    hints: [
      'Adding servers does not help: the time is spent on the wire.',
      'A CDN keeps copies of responses in edge locations next to your users. Put it between the Users and your Load Balancer.',
      'Once the CDN absorbs most requests, your origin is mostly idle. Do you still need that many App Servers?',
    ],
    lesson: [
      'Latency is bounded by physics: light in fiber needs ~100 ms to cross the Pacific and back. The only fix is to move data closer to users.',
      'CDNs serve cacheable responses from the edge and shrink origin load as a bonus. Misses and personalised requests still pay the full trip.',
    ],
    duration: 60,
    warmup: 15,
    userRttMs: 160,
    constraints: [
      { kinds: ['service'], params: { capacity: 500 } },
      { kinds: ['cdn'], params: { hitRate: 0.95 } },
    ],
    start: design(
      'Speed of light',
      [
        users(3000, 0.95, {}, 'Users in Asia'),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'App Servers', 600, 160, { instances: 8, capacity: 500 }),
        node('cache', 'cache', 'Redis', 900, 160),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 160),
      ],
      [edge('users', 'lb', { latencyMs: 160 }), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    solution: design(
      'Speed of light — solution',
      [
        users(3000, 0.95, {}, 'Users in Asia'),
        node('cdn', 'cdn', 'CDN', 250, 160),
        node('lb', 'loadBalancer', 'Load Balancer', 520, 160),
        node('app', 'service', 'App Servers', 800, 160, { instances: 2 }),
        node('cache', 'cache', 'Redis', 1080, 160),
        node('db', 'sqlDb', 'PostgreSQL', 1360, 160),
      ],
      [edge('users', 'cdn'), edge('cdn', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    events: [{ at: 35, type: 'chaosBusiest', action: 'killInstance', kinds: ['service'], label: 'An origin server crashed' }],
    objectives: [
      { id: 'p50', label: 'Median (p50) latency ≤ 50 ms', metric: 'p50', max: 50 },
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'cost', label: 'Cost ≤ $1,400 / month', metric: 'avgCost', max: 1400, bonus: true },
      { id: 'p99', label: 'p99 latency ≤ 300 ms', metric: 'p99', max: 300, bonus: true },
    ],
  },

  // 7 ────────────────────────────────────────────────────────────────────────
  {
    id: 'slow-dependency',
    title: 'The Slow Dependency',
    difficulty: 'Hard',
    concepts: ['Timeouts', 'Retries', 'Circuit breakers', 'Bulkheads'],
    teaser: 'The payment provider has an incident. Why is browsing broken too?',
    brief: [
      'Browsers (reads) and checkouts (payments) share the same API servers. At 0:40 the payment provider has an incident: every call now takes 3 seconds instead of 200 ms.',
      'You cannot fix the provider. But a payments problem must never break browsing.',
    ],
    hints: [
      'Run it and watch the API Servers: what are their threads doing once Payments slows down?',
      'Each request holds a thread while it waits. With no timeout and 2 retries, checkout requests hold threads for seconds — until no thread is left for browsing.',
      'Select the API → Payments connection: add a timeout, fewer retries, and/or a circuit breaker.',
      'For three stars, take payments out of the request path entirely: put them on a queue and let workers retry later.',
    ],
    lesson: [
      'A slow dependency is worse than a dead one: requests pile up holding threads, connections and memory, and the failure spreads to unrelated features (cascading failure).',
      'Timeouts cap the damage, limited retries avoid retry storms, circuit breakers fail fast, bulkheads (separate pools) isolate features, and queues take non-urgent work off the critical path.',
    ],
    duration: 120,
    warmup: 10,
    constraints: [
      { kinds: ['service'], params: { capacity: 400, maxConcurrency: 50 } },
      { kinds: ['externalApi'], params: { latencyMs: 200, capacity: 2000, errorRate: 0.005 } },
      { kinds: ['worker'], params: { capacity: 100, maxConcurrency: 100 } },
    ],
    start: design(
      'Slow dependency',
      [
        users(800, 1, {}, 'Browsing', 'browse', 80),
        users(200, 0, {}, 'Checkout', 'checkout', 260),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 170),
        node('api', 'service', 'API Servers', 600, 170, { instances: 4, capacity: 400, maxConcurrency: 50 }),
        node('cache', 'cache', 'Redis', 900, 60),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 120),
        node('pay', 'externalApi', 'Payments', 900, 320, { latencyMs: 200, capacity: 2000, errorRate: 0.005 }, true),
      ],
      [
        edge('browse', 'lb'),
        edge('checkout', 'lb'),
        edge('lb', 'api'),
        edge('api', 'cache', { filter: 'read' }),
        edge('cache', 'db'),
        edge('api', 'pay', { filter: 'write', retries: 2 }),
        edge('api', 'db', { filter: 'write' }),
      ],
    ),
    solution: design(
      'Slow dependency — solution',
      [
        users(800, 1, {}, 'Browsing', 'browse', 80),
        users(200, 0, {}, 'Checkout', 'checkout', 260),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 170),
        node('api', 'service', 'API Servers', 600, 170, { instances: 4 }),
        node('cache', 'cache', 'Redis', 900, 60),
        node('db', 'sqlDb', 'PostgreSQL', 1200, 120),
        node('q', 'queue', 'Payment Queue', 900, 320),
        node('w', 'worker', 'Payment Workers', 1200, 320, { instances: 4 }),
        node('pay', 'externalApi', 'Payments', 1500, 320, {}, true),
      ],
      [
        edge('browse', 'lb'),
        edge('checkout', 'lb'),
        edge('lb', 'api'),
        edge('api', 'cache', { filter: 'read' }),
        edge('cache', 'db'),
        edge('api', 'db', { filter: 'write' }),
        edge('api', 'q', { filter: 'write' }),
        edge('q', 'w'),
        edge('w', 'pay', { timeoutMs: 5000, retries: 1 }),
      ],
    ),
    events: [
      { at: 40, type: 'message', level: 'warn', message: 'Payments provider status page: "Investigating elevated latency"' },
      { at: 40, type: 'chaos', nodeId: 'pay', action: 'slow', factor: 15 },
      { at: 100, type: 'message', level: 'success', message: 'Payments provider status page: "Resolved"' },
      { at: 100, type: 'chaos', nodeId: 'pay', action: 'restore' },
    ],
    objectives: [
      { id: 'browse-err', label: 'Browsing error rate ≤ 1%', metric: 'errorRate', max: 0.01, sourceId: 'browse' },
      { id: 'browse-p99', label: 'Browsing p99 ≤ 300 ms', metric: 'p99', max: 300, sourceId: 'browse' },
      { id: 'cost', label: 'Cost ≤ $1,200 / month', metric: 'avgCost', max: 1200, bonus: true },
      { id: 'checkout', label: 'Checkout error rate ≤ 5%', metric: 'errorRate', max: 0.05, sourceId: 'checkout', bonus: true },
    ],
  },

  // 8 ────────────────────────────────────────────────────────────────────────
  {
    id: 'hot-partition',
    title: 'Hot Partition',
    difficulty: 'Hard',
    concepts: ['Sharding', 'Partitioning', 'Hot keys', 'NoSQL'],
    teaser: '5,400 writes per second. Replicas will not save you.',
    brief: [
      'A fleet of IoT devices reports in: 6,000 requests per second, 90% of them writes. Your PostgreSQL primary handles 1,000 writes per second.',
      'Some devices are much chattier than others, so data is never spread perfectly evenly (5% hot-key skew).',
    ],
    hints: [
      'Replicas only add READ capacity. Every write still goes to the primary.',
      'Sharding splits data across independent databases, multiplying write capacity — but skew means the hottest shard saturates first.',
      'A partitioned NoSQL database is built for exactly this kind of write-heavy, key-value workload.',
    ],
    lesson: [
      'Writes are the hardest thing to scale. Caches and replicas do nothing for them; only partitioning (sharding) does.',
      'Partitioning is never perfectly even: hot keys make the busiest partition the bottleneck, so N shards give you less than N× capacity. Pick partition keys with high cardinality and even access.',
    ],
    duration: 60,
    warmup: 15,
    constraints: [
      { kinds: ['service'], params: { capacity: 600 } },
      { kinds: ['sqlDb'], params: { capacity: 4000, writeCapacity: 1000, skew: 0.05 } },
      { kinds: ['nosqlDb'], params: { capacity: 10_000, writeCapacity: 5000, skew: 0.05 } },
    ],
    start: design(
      'Hot partition',
      [
        users(6000, 0.1, {}, 'IoT Devices'),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'Ingest API', 600, 160, { instances: 14, capacity: 600 }),
        node('db', 'sqlDb', 'PostgreSQL', 900, 160, { capacity: 4000, writeCapacity: 1000, skew: 0.05 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'db')],
    ),
    solution: design(
      'Hot partition — solution',
      [
        users(6000, 0.1, {}, 'IoT Devices'),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'Ingest API', 600, 160, { instances: 14 }),
        node('db', 'nosqlDb', 'Cassandra', 900, 160, { instances: 3 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'db')],
    ),
    events: [],
    objectives: [
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'p99', label: 'p99 latency ≤ 250 ms', metric: 'p99', max: 250 },
      { id: 'cost', label: 'Cost ≤ $2,000 / month', metric: 'avgCost', max: 2000, bonus: true },
      { id: 'fast', label: 'p99 latency ≤ 150 ms', metric: 'p99', max: 150, bonus: true },
    ],
  },

  // 9 ────────────────────────────────────────────────────────────────────────
  {
    id: 'url-shortener',
    title: 'Capstone: URL Shortener',
    difficulty: 'Expert',
    concepts: ['End-to-end design', 'Capacity planning', 'Resilience', 'Cost'],
    teaser: 'Design bit.ly from a blank canvas: 20,000 redirects per second.',
    brief: [
      'Design a URL shortener from scratch. 20,000 requests per second; 99% are redirects (reads), 1% create new links (writes).',
      'One redirect server handles 1,000 req/s. At 1:00 the chaos monkey kills one instance of your busiest service, and at 1:20 a link goes viral (+25% traffic). Fast, reliable, affordable — pick all three.',
    ],
    hints: [
      'Start with the request path: Users → Load Balancer → App Servers → … → a database.',
      'Redirects are perfect for caching: the same short links are clicked again and again.',
      'Leave headroom so a lost instance does not push the rest over 100%.',
      'Check the Design Review tab for single points of failure.',
    ],
    lesson: [
      'Real designs combine everything: horizontal scaling for the stateless tier, caching for hot reads, a database sized for the misses and writes, and headroom for failures.',
      'Then iterate on cost: every component must earn its place. Use the Breaking Point finder to see how far your design really scales.',
    ],
    duration: 120,
    warmup: 15,
    constraints: [
      { kinds: ['service'], params: { capacity: 1000, latencyMs: 8 } },
      { kinds: ['cache'], params: { hitRate: 0.95 } },
    ],
    start: design('URL shortener', [users(20_000, 0.99)], []),
    solution: design(
      'URL shortener — solution',
      [
        users(20_000, 0.99),
        node('lb', 'loadBalancer', 'Load Balancer', 300, 160),
        node('app', 'service', 'Redirect Service', 600, 160, { instances: 28 }),
        node('cache', 'cache', 'Redis', 900, 160, { instances: 1 }),
        node('db', 'nosqlDb', 'DynamoDB', 1200, 160, { instances: 1 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
    events: [
      { at: 60, type: 'chaosBusiest', action: 'killInstance', kinds: ['service'], label: 'Chaos monkey strikes: one instance of your busiest service is gone' },
      { at: 80, type: 'spike', multiplier: 1.25, duration: 20, ramp: 3, label: 'A short link went viral: +25% traffic' },
    ],
    objectives: [
      { id: 'p99', label: 'p99 latency ≤ 150 ms', metric: 'p99', max: 150 },
      { id: 'err', label: 'Error rate ≤ 1%', metric: 'errorRate', max: 0.01 },
      { id: 'cost', label: 'Cost ≤ $3,000 / month', metric: 'avgCost', max: 3000, bonus: true },
      { id: 'clean', label: 'Error rate ≤ 0.1% (survive the spike)', metric: 'errorRate', max: 0.001, bonus: true },
    ],
  },
];

export function getChallenge(id: string | null | undefined): Challenge | undefined {
  return CHALLENGES.find((c) => c.id === id);
}
