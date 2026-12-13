import { describe, expect, it } from 'vitest';
import { Simulator } from './simulator';
import { design, edge, node } from './build';
import { erlangC, effectiveShards } from './math';

function run(d: ReturnType<typeof design>, seconds: number, opts: { seed?: number } = {}) {
  const sim = new Simulator(d, { seed: opts.seed ?? 1, keepTraces: false });
  sim.runFor(seconds);
  return sim;
}

function measure(sim: Simulator, warm: number, seconds: number) {
  sim.runFor(warm);
  sim.startEval();
  sim.runFor(seconds);
  return sim.evalSummary();
}

describe('queueing math', () => {
  it('erlang C matches known values', () => {
    // M/M/1: P(wait) = rho
    expect(erlangC(1, 0.5)).toBeCloseTo(0.5, 6);
    // M/M/2 with a = 1 (rho = 0.5): C = 1/3
    expect(erlangC(2, 1)).toBeCloseTo(1 / 3, 6);
    expect(erlangC(10, 10)).toBe(1);
  });

  it('skew reduces effective shards', () => {
    expect(effectiveShards(4, 0)).toBeCloseTo(4);
    expect(effectiveShards(4, 1)).toBeCloseTo(1);
    expect(effectiveShards(4, 0.2)).toBeLessThan(4);
  });
});

describe('simulator', () => {
  const basic = (rps: number, instances = 2) =>
    design(
      'basic',
      [node('u', 'client', 'Users', 0, 0, { rps }), node('api', 'service', 'API', 0, 0, { instances, capacity: 300 })],
      [edge('u', 'api')],
    );

  it('serves light load without errors and with sane latency', () => {
    const sim = new Simulator(basic(200), { seed: 3, keepTraces: false });
    const s = measure(sim, 10, 20);
    expect(s.errorRate).toBeLessThan(0.001);
    // 60 ms internet RTT + ~20 ms processing
    expect(s.p50).toBeGreaterThan(70);
    expect(s.p50).toBeLessThan(110);
    expect(s.p99).toBeLessThan(250);
  });

  it('latency rises sharply near saturation (hockey stick)', () => {
    const light = measure(new Simulator(basic(300), { seed: 3, keepTraces: false }), 10, 20);
    const heavy = measure(new Simulator(basic(570), { seed: 3, keepTraces: false }), 10, 20);
    expect(heavy.p99).toBeGreaterThan(light.p99 * 1.5);
    expect(heavy.errorRate).toBeLessThan(0.01);
  });

  it('overload fills the queue, then rejects requests', () => {
    const sim = run(basic(1200), 30);
    const snap = sim.snapshot();
    expect(snap.nodes.api.util).toBeGreaterThan(1.5);
    expect(snap.nodes.api.rpsFailed).toBeGreaterThan(400);
    expect(snap.global.errorRate).toBeGreaterThan(0.3);
  });

  it('a cache absorbs reads before the database', () => {
    const d = design(
      'cache',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 2000, readRatio: 0.9 }),
        node('api', 'service', 'API', 0, 0, { instances: 10 }),
        node('cache', 'cache', 'Cache', 0, 0, { hitRate: 0.8 }),
        node('db', 'sqlDb', 'DB', 0, 0),
      ],
      [edge('u', 'api'), edge('api', 'cache'), edge('cache', 'db')],
    );
    const snap = run(d, 20).snapshot();
    // reads: 1800 * 0.2 = 360, writes: 200
    expect(snap.nodes.db.readRps).toBeGreaterThan(300);
    expect(snap.nodes.db.readRps).toBeLessThan(420);
    expect(snap.nodes.db.writeRps).toBeGreaterThan(180);
    expect(snap.global.errorRate).toBeLessThan(0.001);
  });

  it('retries amplify load on a failing dependency', () => {
    const d = design(
      'retry',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 100 }),
        node('api', 'service', 'API', 0, 0, { instances: 2 }),
        node('ext', 'externalApi', 'Payments', 0, 0, { errorRate: 0.5, capacity: 10000 }),
      ],
      [edge('u', 'api'), edge('api', 'ext', { retries: 3 })],
    );
    const snap = run(d, 20).snapshot();
    const e = snap.edges['api__ext'];
    // 1 + 0.5 + 0.25 + 0.125 = 1.875
    expect(e.amplification).toBeGreaterThan(1.7);
    expect(e.amplification).toBeLessThan(2.0);
    // final failure 0.5^4 ≈ 6%
    expect(e.failRate).toBeGreaterThan(0.04);
    expect(e.failRate).toBeLessThan(0.09);
  });

  it('a circuit breaker opens when the dependency is down', () => {
    const d = design(
      'cb',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 200 }),
        node('api', 'service', 'API', 0, 0, { instances: 2 }),
        node('dep', 'service', 'Dep', 0, 0, { instances: 2 }),
      ],
      [edge('u', 'api'), edge('api', 'dep', { circuitBreaker: true, timeoutMs: 200 })],
    );
    const sim = run(d, 5);
    sim.chaos('dep', 'crash');
    sim.runFor(3);
    expect(sim.snapshot().edges['api__dep'].circuit).toBe('open');
    sim.chaos('dep', 'restore');
    sim.runFor(15);
    expect(sim.snapshot().edges['api__dep'].circuit).toBe('closed');
    expect(sim.snapshot().global.errorRate).toBeLessThan(0.01);
  });

  it('a slow dependency without a timeout exhausts the thread pool; a timeout contains it', () => {
    const mk = (timeoutMs: number) =>
      design(
        'pool',
        [
          node('u', 'client', 'Users', 0, 0, { rps: 400 }),
          // 4 × 50 threads. A 900 ms dependency caps throughput at ~220 req/s (Little's law).
          node('api', 'service', 'API', 0, 0, { instances: 4, capacity: 300, maxConcurrency: 50 }),
          node('ext', 'externalApi', 'Slow API', 0, 0, { latencyMs: 150, capacity: 100000, errorRate: 0 }),
        ],
        [edge('u', 'api'), edge('api', 'ext', { timeoutMs, optional: true })],
      );
    const noTimeout = new Simulator(mk(0), { seed: 5, keepTraces: false });
    noTimeout.runFor(5);
    noTimeout.chaos('ext', 'slow'); // 150 ms → 750 ms
    const bad = measure(noTimeout, 15, 20);

    const withTimeout = new Simulator(mk(250), { seed: 5, keepTraces: false });
    withTimeout.runFor(5);
    withTimeout.chaos('ext', 'slow');
    const good = measure(withTimeout, 15, 20);

    expect(bad.errorRate).toBeGreaterThan(0.2);
    expect(good.errorRate).toBeLessThan(0.02);
  });

  it('a queue absorbs a burst and consumers drain it', () => {
    const d = design(
      'queue',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 400, readRatio: 0 }),
        node('api', 'service', 'API', 0, 0, { instances: 4 }),
        node('q', 'queue', 'Queue', 0, 0),
        node('w', 'worker', 'Workers', 0, 0, { instances: 2, capacity: 100 }),
        node('db', 'sqlDb', 'DB', 0, 0),
      ],
      [edge('u', 'api'), edge('api', 'q'), edge('q', 'w'), edge('w', 'db')],
    );
    const sim = run(d, 30);
    const s1 = sim.snapshot();
    // producers: 400/s, consumers: 200/s → backlog grows ~200/s
    expect(s1.nodes.q.backlog!).toBeGreaterThan(4000);
    expect(s1.global.errorRate).toBeLessThan(0.001);
    expect(s1.nodes.w.rpsIn).toBeGreaterThan(190);
    expect(s1.nodes.w.rpsIn).toBeLessThan(210);
  });

  it('kafka partitions cap consumer parallelism', () => {
    const d = (partitions: number) =>
      design(
        'kafka',
        [
          node('u', 'client', 'Users', 0, 0, { rps: 1000, readRatio: 0 }),
          node('api', 'service', 'API', 0, 0, { instances: 6 }),
          node('q', 'queue', 'Kafka', 0, 0, { partitions }),
          node('w', 'worker', 'Workers', 0, 0, { instances: 12, capacity: 100 }),
        ],
        [edge('u', 'api'), edge('api', 'q'), edge('q', 'w')],
      );
    expect(run(d(4), 10).snapshot().nodes.w.rpsIn).toBeLessThan(420);
    expect(run(d(0), 10).snapshot().nodes.w.rpsIn).toBeGreaterThan(990);
  });

  it('load balancer health checks remove a dead target', () => {
    const d = design(
      'lb',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 300 }),
        node('lb', 'loadBalancer', 'LB', 0, 0),
        node('a', 'service', 'A', 0, 0, { instances: 2 }),
        node('b', 'service', 'B', 0, 0, { instances: 2 }),
      ],
      [edge('u', 'lb'), edge('lb', 'a'), edge('lb', 'b')],
    );
    const sim = run(d, 5);
    sim.chaos('a', 'crash');
    sim.runFor(1);
    expect(sim.snapshot().global.errorRate).toBeGreaterThan(0.3);
    sim.runFor(5);
    expect(sim.snapshot().edges['lb__a'].healthy).toBe(false);
    expect(sim.snapshot().global.errorRate).toBeLessThan(0.01);
  });

  it('database failover promotes a replica', () => {
    const mk = (replicas: number) =>
      design(
        'db',
        [
          node('u', 'client', 'Users', 0, 0, { rps: 300, readRatio: 0.5 }),
          node('api', 'service', 'API', 0, 0, { instances: 3 }),
          node('db', 'sqlDb', 'DB', 0, 0, { replicas, failoverSec: 10 }),
        ],
        [edge('u', 'api'), edge('api', 'db')],
      );
    const withReplica = run(mk(1), 5);
    withReplica.chaos('db', 'crash');
    withReplica.runFor(3);
    const during = withReplica.snapshot().global.errorRate;
    expect(during).toBeGreaterThan(0.4);
    expect(during).toBeLessThan(0.6); // reads still work
    withReplica.runFor(10);
    expect(withReplica.snapshot().global.errorRate).toBeLessThan(0.01);

    const noReplica = run(mk(0), 5);
    noReplica.chaos('db', 'crash');
    noReplica.runFor(15);
    expect(noReplica.snapshot().global.errorRate).toBeGreaterThan(0.99);
  });

  it('autoscaling adds instances after warm-up', () => {
    const d = design(
      'auto',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 1000 }),
        node('api', 'service', 'API', 0, 0, { instances: 2, autoscale: true, minInstances: 2, maxInstances: 20, warmupSec: 10 }),
      ],
      [edge('u', 'api')],
    );
    const sim = run(d, 60);
    const snap = sim.snapshot();
    expect(snap.nodes.api.instances).toBeGreaterThanOrEqual(5);
    expect(snap.global.errorRate).toBeLessThan(0.01);
  });

  it('is deterministic for a given seed', () => {
    const a = measure(new Simulator(basic(550), { seed: 9, keepTraces: false }), 5, 10);
    const b = measure(new Simulator(basic(550), { seed: 9, keepTraces: false }), 5, 10);
    expect(a.p99).toBe(b.p99);
    expect(a.errorRate).toBe(b.errorRate);
  });

  it('produces traces with spans for every hop', () => {
    const d = design(
      'trace',
      [
        node('u', 'client', 'Users', 0, 0, { rps: 50 }),
        node('lb', 'loadBalancer', 'LB', 0, 0),
        node('api', 'service', 'API', 0, 0),
        node('db', 'sqlDb', 'DB', 0, 0),
      ],
      [edge('u', 'lb'), edge('lb', 'api'), edge('api', 'db')],
    );
    const sim = new Simulator(d, { seed: 2 });
    sim.runFor(5);
    const tr = sim.getTraces().recent[0];
    expect(tr.ok).toBe(true);
    expect(tr.spans.map((s) => s.nodeId)).toEqual(['u', 'lb', 'api', 'db']);
  });
});
