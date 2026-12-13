import type { Category, ComponentKind, EdgeParams, NodeParams, Routing } from './types';

export type ParamGroup = 'Traffic' | 'Capacity' | 'Scaling' | 'Behavior' | 'Reliability' | 'Cost';

export interface ParamSpec<K extends string = keyof NodeParams> {
  key: K;
  label: string;
  help?: string;
  group: ParamGroup;
  type: 'number' | 'percent' | 'toggle' | 'select';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Use a logarithmic slider (for values spanning orders of magnitude). */
  log?: boolean;
  integer?: boolean;
  options?: { value: string; label: string }[];
  when?: (p: NodeParams) => boolean;
}

export interface KindDocs {
  what: string;
  why: string;
  numbers: string[];
  pitfalls: string[];
}

export interface KindDef {
  kind: ComponentKind;
  name: string;
  tagline: string;
  examples: string;
  category: Category;
  routing: Routing;
  accent: string;
  hasInput: boolean;
  hasOutput: boolean;
  /** Separate capacity pools for reads and writes (databases). */
  dualPool: boolean;
  /** Has `instances` that can be added, killed and autoscaled. */
  scalable: boolean;
  /** Log-normal shape of the processing time distribution. */
  sigma: number;
  /** No waiting room: excess load is throttled immediately (429). */
  noQueue: boolean;
  rateLimited: boolean;
  defaults: Partial<NodeParams>;
  params: ParamSpec[];
  docs: KindDocs;
}

export const BASE_PARAMS: NodeParams = {
  rps: 200,
  readRatio: 0.9,
  pattern: 'constant',
  instances: 1,
  capacity: 1000,
  writeCapacity: 1000,
  latencyMs: 5,
  maxConcurrency: 0,
  queueSize: 1000,
  autoscale: false,
  minInstances: 1,
  maxInstances: 20,
  targetUtilization: 0.6,
  warmupSec: 30,
  parallelCalls: false,
  hitRate: 0.8,
  cacheWarmupSec: 20,
  algorithm: 'round-robin',
  rateLimit: 0,
  replicas: 0,
  shards: 1,
  skew: 0,
  failoverSec: 20,
  partitions: 0,
  maxBacklog: 1_000_000,
  delivery: 'competing',
  maxDeliveries: 5,
  concurrencyLimit: 1000,
  coldStartMs: 400,
  errorRate: 0,
  costPerMonth: 0,
  costPerMillion: 0,
};

// ---------------------------------------------------------------------------
// Reusable parameter specs
// ---------------------------------------------------------------------------

const P = {
  rps: {
    key: 'rps',
    label: 'Requests per second',
    help: 'Baseline traffic this group of users sends. The global load slider multiplies it.',
    group: 'Traffic',
    type: 'number',
    min: 1,
    max: 2_000_000,
    log: true,
    unit: 'req/s',
  },
  readRatio: {
    key: 'readRatio',
    label: 'Read share',
    help: 'Share of requests that only read data. Most products are read-heavy (90%+). Writes cannot be served from a cache.',
    group: 'Traffic',
    type: 'percent',
    min: 0,
    max: 1,
    step: 0.01,
  },
  pattern: {
    key: 'pattern',
    label: 'Traffic pattern',
    group: 'Traffic',
    type: 'select',
    options: [
      { value: 'constant', label: 'Constant' },
      { value: 'wave', label: 'Daily wave (±45%)' },
      { value: 'spiky', label: 'Random bursts (×3)' },
      { value: 'ramp', label: 'Ramp up (to ×2 over 2 min)' },
    ],
  },
  instances: {
    key: 'instances',
    label: 'Instances',
    help: 'Identical copies of this component. Twice the instances = twice the capacity (horizontal scaling).',
    group: 'Capacity',
    type: 'number',
    min: 1,
    max: 200,
    integer: true,
  },
  capacity: {
    key: 'capacity',
    label: 'Capacity per instance',
    help: 'Requests per second one instance can process before it saturates (CPU bound).',
    group: 'Capacity',
    type: 'number',
    min: 1,
    max: 1_000_000,
    log: true,
    unit: 'req/s',
  },
  latencyMs: {
    key: 'latencyMs',
    label: 'Processing time',
    help: 'Median time to handle one request when the component is not busy. Queueing adds to this under load.',
    group: 'Capacity',
    type: 'number',
    min: 0.1,
    max: 10_000,
    log: true,
    unit: 'ms',
  },
  maxConcurrency: {
    key: 'maxConcurrency',
    label: 'Max concurrent requests / instance',
    help: 'Thread pool or connection limit. A request holds a slot while it waits for downstream calls, so a slow dependency can exhaust this pool and take the whole service down.',
    group: 'Capacity',
    type: 'number',
    min: 1,
    max: 20_000,
    log: true,
    integer: true,
  },
  queueSize: {
    key: 'queueSize',
    label: 'Waiting queue / instance',
    help: 'How many requests can wait for a free worker. When it is full, new requests are rejected (HTTP 503). Bigger queues trade errors for latency.',
    group: 'Capacity',
    type: 'number',
    min: 0,
    max: 1_000_000,
    log: true,
    integer: true,
  },
  parallelCalls: {
    key: 'parallelCalls',
    label: 'Call dependencies in parallel',
    help: 'Off: dependencies are called one after another (latencies add up). On: they are called concurrently (you wait for the slowest).',
    group: 'Behavior',
    type: 'toggle',
  },
  autoscale: {
    key: 'autoscale',
    label: 'Autoscaling',
    help: 'Adds instances when average utilization stays above the target, removes them when idle. New instances need warm-up time before they take traffic.',
    group: 'Scaling',
    type: 'toggle',
  },
  minInstances: {
    key: 'minInstances',
    label: 'Min instances',
    group: 'Scaling',
    type: 'number',
    min: 1,
    max: 200,
    integer: true,
    when: (p) => p.autoscale,
  },
  maxInstances: {
    key: 'maxInstances',
    label: 'Max instances',
    group: 'Scaling',
    type: 'number',
    min: 1,
    max: 500,
    integer: true,
    when: (p) => p.autoscale,
  },
  targetUtilization: {
    key: 'targetUtilization',
    label: 'Target utilization',
    help: 'The autoscaler keeps average load near this level. Lower = more headroom for spikes, higher = cheaper.',
    group: 'Scaling',
    type: 'percent',
    min: 0.1,
    max: 0.95,
    step: 0.05,
    when: (p) => p.autoscale,
  },
  warmupSec: {
    key: 'warmupSec',
    label: 'Instance warm-up',
    help: 'Time from "scale out" to an instance actually serving traffic (boot, pull image, JIT warm-up).',
    group: 'Scaling',
    type: 'number',
    min: 0,
    max: 300,
    integer: true,
    unit: 's',
    when: (p) => p.autoscale,
  },
  errorRate: {
    key: 'errorRate',
    label: 'Baseline error rate',
    help: 'Share of requests that fail even when healthy (bugs, flaky upstreams).',
    group: 'Reliability',
    type: 'percent',
    min: 0,
    max: 1,
    step: 0.001,
  },
  costPerMonth: {
    key: 'costPerMonth',
    label: 'Cost per instance / month',
    group: 'Cost',
    type: 'number',
    min: 0,
    max: 100_000,
    unit: '$',
  },
  costPerMillion: {
    key: 'costPerMillion',
    label: 'Cost per million requests',
    group: 'Cost',
    type: 'number',
    min: 0,
    max: 10_000,
    unit: '$',
  },
} satisfies Record<string, ParamSpec>;

// ---------------------------------------------------------------------------
// The component catalog
// ---------------------------------------------------------------------------

export const KINDS: Record<ComponentKind, KindDef> = {
  client: {
    kind: 'client',
    name: 'Users',
    tagline: 'Sends requests into your system',
    examples: 'Browsers, mobile apps, partner integrations',
    category: 'traffic',
    routing: 'source',
    accent: '#34d399',
    hasInput: false,
    hasOutput: true,
    dualPool: false,
    scalable: false,
    sigma: 0,
    noQueue: false,
    rateLimited: false,
    defaults: { rps: 300, readRatio: 0.9, pattern: 'constant' },
    params: [P.rps, P.readRatio, P.pattern],
    docs: {
      what: 'A population of users sending requests. Each request starts here, travels through your architecture and comes back with a success or an error.',
      why: 'Every design is judged from the user’s point of view: how fast is it (p99 latency) and how often does it fail (error rate)?',
      numbers: [
        'Users notice delays above ~100 ms and abandon pages after a few seconds.',
        'Read/write ratios of 10:1 to 100:1 are typical for consumer apps.',
        'Peak traffic is often 2–3× the daily average; launches and sales can be 10×.',
      ],
      pitfalls: [
        'Designing for the average instead of the peak.',
        'Forgetting that users retry (refresh) when things are slow, adding even more load.',
      ],
    },
  },
  cdn: {
    kind: 'cdn',
    name: 'CDN',
    tagline: 'Serves cached content near users',
    examples: 'Cloudflare, CloudFront, Fastly, Akamai',
    category: 'edge',
    routing: 'cache',
    accent: '#22d3ee',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: false,
    sigma: 0.3,
    noQueue: false,
    rateLimited: false,
    defaults: { hitRate: 0.9, latencyMs: 3, capacity: 2_000_000, queueSize: 100_000, cacheWarmupSec: 60, costPerMillion: 0.1 },
    params: [
      {
        key: 'hitRate',
        label: 'Cache hit rate',
        help: 'Share of read requests answered at the edge. Misses (and all writes) travel to your origin.',
        group: 'Behavior',
        type: 'percent',
        min: 0,
        max: 0.99,
        step: 0.01,
      },
      { ...P.latencyMs, label: 'Edge processing time' },
      P.costPerMillion,
    ],
    docs: {
      what: 'A global network of servers that caches responses close to your users. Edge locations answer cache hits in a few milliseconds; misses go back to your origin.',
      why: 'It cuts latency for far-away users (no ocean round trip) and absorbs most read traffic before it reaches your servers.',
      numbers: [
        'Intercontinental round trip: 100–200 ms. Edge round trip: 5–20 ms.',
        'Static assets typically see 90–99% hit rates; personalised API responses close to 0%.',
      ],
      pitfalls: [
        'Caching personalised responses (data leaks between users).',
        'A purge or a cold edge sends the full load to the origin at once.',
      ],
    },
  },
  gateway: {
    kind: 'gateway',
    name: 'API Gateway',
    tagline: 'Auth, routing and rate limiting',
    examples: 'Kong, Envoy, AWS API Gateway, Apigee',
    category: 'edge',
    routing: 'split',
    accent: '#38bdf8',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: false,
    sigma: 0.25,
    noQueue: false,
    rateLimited: true,
    defaults: { latencyMs: 4, capacity: 30_000, rateLimit: 0, queueSize: 5000, costPerMillion: 1 },
    params: [
      {
        key: 'rateLimit',
        label: 'Rate limit',
        help: 'Requests per second allowed through. Excess is rejected immediately with HTTP 429 — a cheap way to protect everything behind it. 0 = no limit.',
        group: 'Behavior',
        type: 'number',
        min: 0,
        max: 1_000_000,
        log: true,
        unit: 'req/s',
      },
      { ...P.capacity, label: 'Capacity' },
      P.latencyMs,
      P.costPerMillion,
    ],
    docs: {
      what: 'A single front door for your APIs. It authenticates requests, routes them to the right service and enforces quotas.',
      why: 'Rate limiting at the edge sheds excess load cheaply (a fast 429) instead of letting it melt your databases (a slow 503).',
      numbers: ['Adds 1–10 ms per request.', 'Managed gateways charge ~$1–3.50 per million requests.'],
      pitfalls: [
        'Rate limits set above what the backend can actually handle protect nothing.',
        'Per-request pricing becomes very expensive at high traffic.',
      ],
    },
  },
  loadBalancer: {
    kind: 'loadBalancer',
    name: 'Load Balancer',
    tagline: 'Spreads traffic, removes dead targets',
    examples: 'NGINX, HAProxy, AWS ALB, Envoy',
    category: 'edge',
    routing: 'split',
    accent: '#60a5fa',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: false,
    sigma: 0.2,
    noQueue: false,
    rateLimited: false,
    defaults: { latencyMs: 1, capacity: 100_000, queueSize: 10_000, algorithm: 'round-robin', costPerMonth: 25, costPerMillion: 0.01 },
    params: [
      {
        key: 'algorithm',
        label: 'Algorithm',
        help: 'Round robin sends equal shares (even to weaker targets). Least loaded sends traffic in proportion to each target’s capacity. Weighted uses the weight you set on each connection.',
        group: 'Behavior',
        type: 'select',
        options: [
          { value: 'round-robin', label: 'Round robin' },
          { value: 'least-loaded', label: 'Least loaded' },
          { value: 'weighted', label: 'Weighted (per connection)' },
        ],
      },
      { ...P.capacity, label: 'Capacity' },
      P.latencyMs,
      { ...P.costPerMonth, label: 'Cost per month' },
      P.costPerMillion,
    ],
    docs: {
      what: 'Distributes incoming requests across several targets and runs health checks so that dead targets stop receiving traffic.',
      why: 'It turns many small servers into one big, fault-tolerant one. Health checks take a few seconds to notice a failure — requests sent in that window fail.',
      numbers: ['Adds well under 1 ms.', 'A single modern L7 load balancer handles 100k+ requests per second.'],
      pitfalls: [
        'Round robin across unequal servers overloads the smallest one.',
        'The load balancer itself can become a single point of failure.',
      ],
    },
  },
  service: {
    kind: 'service',
    name: 'App Server',
    tagline: 'Your API and business logic',
    examples: 'Node.js, Go, Spring Boot, Django, Rails',
    category: 'compute',
    routing: 'fanout',
    accent: '#a78bfa',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: true,
    sigma: 0.35,
    noQueue: false,
    rateLimited: false,
    defaults: {
      instances: 2,
      capacity: 300,
      latencyMs: 20,
      maxConcurrency: 200,
      queueSize: 300,
      minInstances: 2,
      maxInstances: 30,
      targetUtilization: 0.6,
      warmupSec: 30,
      costPerMonth: 70,
    },
    params: [
      P.instances,
      P.capacity,
      P.latencyMs,
      P.maxConcurrency,
      P.queueSize,
      P.parallelCalls,
      P.autoscale,
      P.minInstances,
      P.maxInstances,
      P.targetUtilization,
      P.warmupSec,
      P.errorRate,
      P.costPerMonth,
    ],
    docs: {
      what: 'A stateless server running your application code. For each request it does some work and calls its dependencies (caches, databases, other services).',
      why: 'Stateless servers are the easiest thing to scale: add instances behind a load balancer. Their real limits are CPU and the number of requests they can hold open at once.',
      numbers: [
        'A typical instance handles 100–2,000 simple requests per second.',
        'Latency rises sharply as utilization passes ~80% — the "hockey stick" of queueing theory.',
        'Thread pools (e.g. 200 threads) cap concurrency: 200 threads ÷ 2 s per request = only 100 req/s.',
      ],
      pitfalls: [
        'Calling a slow dependency without a timeout ties up threads until the whole server stops responding.',
        'Autoscaling reacts in tens of seconds; sudden spikes need headroom or a queue.',
      ],
    },
  },
  serverless: {
    kind: 'serverless',
    name: 'Serverless Function',
    tagline: 'Scales per request, pays per call',
    examples: 'AWS Lambda, Google Cloud Functions, Cloudflare Workers',
    category: 'compute',
    routing: 'fanout',
    accent: '#e879f9',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: false,
    sigma: 0.35,
    noQueue: true,
    rateLimited: false,
    defaults: { latencyMs: 35, concurrencyLimit: 1000, coldStartMs: 450, costPerMillion: 0.6 },
    params: [
      P.latencyMs,
      {
        key: 'concurrencyLimit',
        label: 'Concurrency limit',
        help: 'Maximum executions running at once. Beyond it, requests are throttled (429). Throughput = limit ÷ duration.',
        group: 'Capacity',
        type: 'number',
        min: 1,
        max: 100_000,
        log: true,
        integer: true,
      },
      {
        key: 'coldStartMs',
        label: 'Cold start',
        help: 'Extra delay when a new execution environment has to boot. Happens whenever traffic grows faster than the warm pool.',
        group: 'Capacity',
        type: 'number',
        min: 0,
        max: 10_000,
        unit: 'ms',
      },
      P.parallelCalls,
      P.errorRate,
      { ...P.costPerMillion, help: 'Includes request and compute-duration charges.' },
    ],
    docs: {
      what: 'Code that runs on demand. The platform starts as many copies as needed, up to a concurrency limit, and bills per invocation.',
      why: 'No servers to manage and near-instant scaling — but cold starts add latency to bursts, and per-request pricing gets expensive at sustained high load.',
      numbers: ['Cold starts: 100 ms to several seconds.', 'Default account concurrency limits are often around 1,000.'],
      pitfalls: [
        'Thousands of functions opening database connections at once can exhaust the database.',
        'Constant high traffic is often cheaper on regular servers.',
      ],
    },
  },
  worker: {
    kind: 'worker',
    name: 'Worker',
    tagline: 'Processes background jobs',
    examples: 'Sidekiq, Celery, Kafka consumers, Temporal workers',
    category: 'compute',
    routing: 'fanout',
    accent: '#c084fc',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: true,
    sigma: 0.4,
    noQueue: false,
    rateLimited: false,
    defaults: {
      instances: 2,
      capacity: 100,
      latencyMs: 40,
      maxConcurrency: 20,
      queueSize: 200,
      minInstances: 1,
      maxInstances: 50,
      targetUtilization: 0.7,
      warmupSec: 30,
      costPerMonth: 70,
    },
    params: [
      P.instances,
      { ...P.capacity, label: 'Jobs per second / instance' },
      P.latencyMs,
      P.maxConcurrency,
      P.parallelCalls,
      P.autoscale,
      P.minInstances,
      P.maxInstances,
      P.targetUtilization,
      P.warmupSec,
      P.errorRate,
      P.costPerMonth,
    ],
    docs: {
      what: 'A process that pulls jobs from a queue and does the slow work (sending email, resizing images, writing to the database) outside the user’s request.',
      why: 'Users get a fast "accepted" response while the heavy lifting happens in the background at a pace your system can sustain.',
      numbers: ['Workers pull only what they can handle, so they never get overloaded — the queue grows instead.'],
      pitfalls: [
        'If producers are permanently faster than consumers, the backlog (and lag) grows forever.',
        'In Kafka, consumers beyond the number of partitions sit idle.',
      ],
    },
  },
  cache: {
    kind: 'cache',
    name: 'Cache',
    tagline: 'In-memory key-value store',
    examples: 'Redis, Memcached, Valkey, Dragonfly',
    category: 'data',
    routing: 'cache',
    accent: '#fb7185',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: true,
    sigma: 0.3,
    noQueue: false,
    rateLimited: false,
    defaults: { instances: 1, capacity: 60_000, latencyMs: 0.8, queueSize: 20_000, hitRate: 0.8, cacheWarmupSec: 20, costPerMonth: 120 },
    params: [
      {
        key: 'hitRate',
        label: 'Hit rate',
        help: 'Share of reads found in the cache. Misses (and all writes) are passed to the next component — usually your database.',
        group: 'Behavior',
        type: 'percent',
        min: 0,
        max: 0.99,
        step: 0.01,
      },
      {
        key: 'cacheWarmupSec',
        label: 'Warm-up time',
        help: 'After a flush or restart the cache is empty. This is how long it takes to fill back up.',
        group: 'Behavior',
        type: 'number',
        min: 1,
        max: 600,
        unit: 's',
      },
      { ...P.instances, label: 'Nodes', help: 'Cache nodes (shards). Losing one loses its share of the keys.' },
      { ...P.capacity, label: 'Ops per second / node' },
      P.latencyMs,
      { ...P.costPerMonth, label: 'Cost per node / month' },
    ],
    docs: {
      what: 'Keeps hot data in memory. Reads that hit the cache return in about a millisecond and never touch the database.',
      why: 'An 80% hit rate removes 80% of read load from your database. It is the single most effective scaling tool for read-heavy systems.',
      numbers: ['Memory read: ~1 ms over the network. Database query: 5–50 ms.', 'One Redis node handles ~50–100k ops/s.'],
      pitfalls: [
        'Cache stampede: when the cache is flushed, every request misses at once and the database collapses.',
        'If the cache goes down, all reads fall through to the database (this simulator models that fallback).',
      ],
    },
  },
  sqlDb: {
    kind: 'sqlDb',
    name: 'SQL Database',
    tagline: 'Relational, primary + read replicas',
    examples: 'PostgreSQL, MySQL, Aurora, SQL Server',
    category: 'data',
    routing: 'sink',
    accent: '#fbbf24',
    hasInput: true,
    hasOutput: false,
    dualPool: true,
    scalable: false,
    sigma: 0.45,
    noQueue: false,
    rateLimited: false,
    defaults: {
      capacity: 3000,
      writeCapacity: 800,
      latencyMs: 6,
      replicas: 0,
      shards: 1,
      skew: 0,
      queueSize: 1000,
      failoverSec: 20,
      costPerMonth: 260,
    },
    params: [
      { ...P.capacity, label: 'Reads per second / node', help: 'Queries per second one database node can serve. Replicas add read capacity.' },
      {
        key: 'writeCapacity',
        label: 'Writes per second / primary',
        help: 'All writes go to the primary. Replicas do not help with writes — sharding does.',
        group: 'Capacity',
        type: 'number',
        min: 1,
        max: 1_000_000,
        log: true,
        unit: 'req/s',
      },
      P.latencyMs,
      {
        key: 'replicas',
        label: 'Read replicas',
        help: 'Copies that serve reads and can take over if the primary dies (failover).',
        group: 'Scaling',
        type: 'number',
        min: 0,
        max: 15,
        integer: true,
      },
      {
        key: 'shards',
        label: 'Shards',
        help: 'Split the data across independent databases. Multiplies both read and write capacity.',
        group: 'Scaling',
        type: 'number',
        min: 1,
        max: 128,
        integer: true,
      },
      {
        key: 'skew',
        label: 'Hot-key skew',
        help: 'How unevenly traffic hits the shards. With skew, the hottest shard saturates first and extra shards help less.',
        group: 'Scaling',
        type: 'percent',
        min: 0,
        max: 1,
        step: 0.01,
        when: (p) => p.shards > 1,
      },
      {
        key: 'failoverSec',
        label: 'Failover time',
        help: 'How long it takes to promote a replica when the primary dies. Without replicas there is no failover.',
        group: 'Reliability',
        type: 'number',
        min: 1,
        max: 600,
        integer: true,
        unit: 's',
      },
      { ...P.queueSize, label: 'Waiting queue', help: 'Queries waiting for a connection or a disk. When full, queries are rejected.' },
      { ...P.costPerMonth, label: 'Cost per node / month' },
    ],
    docs: {
      what: 'The source of truth. One primary accepts writes; read replicas copy its data and serve reads.',
      why: 'Databases are the hardest part of a system to scale. Caches and replicas scale reads; only sharding scales writes.',
      numbers: [
        'Indexed lookup: 1–10 ms. Complex query: 50 ms+.',
        'A large Postgres primary handles thousands of writes per second; reads scale with replicas.',
      ],
      pitfalls: [
        'A single primary with no replicas is a single point of failure.',
        'N+1 query patterns multiply load (see "calls per request" on a connection).',
      ],
    },
  },
  nosqlDb: {
    kind: 'nosqlDb',
    name: 'NoSQL Database',
    tagline: 'Partitioned, scales out linearly',
    examples: 'DynamoDB, Cassandra, MongoDB, ScyllaDB',
    category: 'data',
    routing: 'sink',
    accent: '#f59e0b',
    hasInput: true,
    hasOutput: false,
    dualPool: true,
    scalable: true,
    sigma: 0.35,
    noQueue: false,
    rateLimited: false,
    defaults: { instances: 3, capacity: 10_000, writeCapacity: 6000, latencyMs: 4, skew: 0.1, queueSize: 5000, costPerMonth: 200 },
    params: [
      { ...P.instances, label: 'Nodes' },
      { ...P.capacity, label: 'Reads per second / node' },
      {
        key: 'writeCapacity',
        label: 'Writes per second / node',
        group: 'Capacity',
        type: 'number',
        min: 1,
        max: 1_000_000,
        log: true,
        unit: 'req/s',
      },
      P.latencyMs,
      {
        key: 'skew',
        label: 'Hot-partition skew',
        help: 'Share of traffic concentrated on the hottest partition. A celebrity user or a popular product can make one node the bottleneck.',
        group: 'Scaling',
        type: 'percent',
        min: 0,
        max: 1,
        step: 0.01,
      },
      { ...P.queueSize, label: 'Waiting queue / node' },
      { ...P.costPerMonth, label: 'Cost per node / month' },
    ],
    docs: {
      what: 'A database that partitions data by key across many nodes. Adding nodes adds both read and write capacity.',
      why: 'When writes outgrow a single primary, partitioned stores keep scaling — as long as keys are spread evenly.',
      numbers: ['Single-digit millisecond reads and writes.', 'Throughput scales roughly linearly with nodes.'],
      pitfalls: ['Hot partitions: one popular key overloads one node while the others sit idle.', 'Limited joins and transactions.'],
    },
  },
  objectStore: {
    kind: 'objectStore',
    name: 'Object Storage',
    tagline: 'Files, images and video',
    examples: 'Amazon S3, Google Cloud Storage, Azure Blob, R2',
    category: 'data',
    routing: 'sink',
    accent: '#fdba74',
    hasInput: true,
    hasOutput: false,
    dualPool: true,
    scalable: false,
    sigma: 0.5,
    noQueue: false,
    rateLimited: false,
    defaults: { capacity: 5500, writeCapacity: 3500, latencyMs: 40, queueSize: 20_000, costPerMonth: 25, costPerMillion: 0.6 },
    params: [
      P.latencyMs,
      { ...P.capacity, label: 'GET requests per second' },
      {
        key: 'writeCapacity',
        label: 'PUT requests per second',
        group: 'Capacity',
        type: 'number',
        min: 1,
        max: 1_000_000,
        log: true,
        unit: 'req/s',
      },
      { ...P.costPerMonth, label: 'Storage cost / month' },
      P.costPerMillion,
    ],
    docs: {
      what: 'Practically infinite storage for blobs, addressed by key. Slower than a database per request, but cheap and extremely durable.',
      why: 'Never store images or videos in your database. Put them in object storage and serve them through a CDN.',
      numbers: ['First byte in 20–100 ms.', 'S3 supports ~5,500 GET and ~3,500 PUT per second per key prefix.'],
      pitfalls: ['Serving large files directly from storage to global users without a CDN is slow and expensive.'],
    },
  },
  search: {
    kind: 'search',
    name: 'Search Index',
    tagline: 'Full-text and faceted search',
    examples: 'Elasticsearch, OpenSearch, Meilisearch, Typesense',
    category: 'data',
    routing: 'sink',
    accent: '#facc15',
    hasInput: true,
    hasOutput: false,
    dualPool: true,
    scalable: true,
    sigma: 0.45,
    noQueue: false,
    rateLimited: false,
    defaults: { instances: 2, capacity: 600, writeCapacity: 1500, latencyMs: 20, queueSize: 2000, costPerMonth: 160 },
    params: [
      { ...P.instances, label: 'Nodes' },
      { ...P.capacity, label: 'Queries per second / node' },
      {
        key: 'writeCapacity',
        label: 'Index updates per second / node',
        group: 'Capacity',
        type: 'number',
        min: 1,
        max: 1_000_000,
        log: true,
        unit: 'req/s',
      },
      P.latencyMs,
      { ...P.queueSize, label: 'Waiting queue / node' },
      { ...P.costPerMonth, label: 'Cost per node / month' },
    ],
    docs: {
      what: 'An inverted index optimised for text queries, filters and ranking.',
      why: "Running LIKE '%term%' against your main database does not scale. A search index answers these queries in milliseconds.",
      numbers: ['10–50 ms per query.', 'Indexing is usually asynchronous: data appears seconds after it is written.'],
      pitfalls: ['Treating the search index as the source of truth.', 'Heavy aggregations can saturate a cluster quickly.'],
    },
  },
  queue: {
    kind: 'queue',
    name: 'Message Queue',
    tagline: 'Buffers work for async processing',
    examples: 'Kafka, Amazon SQS, RabbitMQ, Pub/Sub',
    category: 'messaging',
    routing: 'queue',
    accent: '#2dd4bf',
    hasInput: true,
    hasOutput: true,
    dualPool: false,
    scalable: false,
    sigma: 0.3,
    noQueue: false,
    rateLimited: false,
    defaults: {
      capacity: 50_000,
      latencyMs: 3,
      maxBacklog: 5_000_000,
      partitions: 0,
      delivery: 'competing',
      maxDeliveries: 5,
      costPerMonth: 150,
      costPerMillion: 0,
    },
    params: [
      {
        key: 'delivery',
        label: 'Delivery',
        help: 'Competing consumers: each message is handled by one consumer (work queue). Broadcast: every connected consumer group gets every message (pub/sub).',
        group: 'Behavior',
        type: 'select',
        options: [
          { value: 'competing', label: 'Competing consumers (queue)' },
          { value: 'broadcast', label: 'Broadcast (pub/sub)' },
        ],
      },
      {
        key: 'partitions',
        label: 'Partitions',
        help: 'Kafka-style partitions cap consumer parallelism: at most one consumer instance per partition. 0 = unlimited (SQS-style).',
        group: 'Capacity',
        type: 'number',
        min: 0,
        max: 1024,
        integer: true,
      },
      { ...P.capacity, label: 'Ingest capacity', help: 'Messages per second the queue can accept.', unit: 'msg/s' },
      {
        key: 'maxBacklog',
        label: 'Max backlog',
        help: 'Messages the queue can hold. When full, publishing fails.',
        group: 'Capacity',
        type: 'number',
        min: 100,
        max: 1_000_000_000,
        log: true,
        integer: true,
      },
      {
        key: 'maxDeliveries',
        label: 'Max delivery attempts',
        help: 'Failed messages are retried this many times, then moved to a dead-letter queue (DLQ).',
        group: 'Reliability',
        type: 'number',
        min: 1,
        max: 50,
        integer: true,
      },
      { ...P.latencyMs, label: 'Publish latency' },
      { ...P.costPerMonth, label: 'Cost per month' },
      P.costPerMillion,
    ],
    docs: {
      what: 'A durable buffer between producers and consumers. Producers get an instant acknowledgement; consumers process messages at their own pace.',
      why: 'Queues absorb bursts (load leveling), decouple services and keep work safe while downstream systems are down. The price is lag: work happens later.',
      numbers: ['Publishing takes a few milliseconds.', 'Kafka handles millions of messages per second across a cluster.'],
      pitfalls: [
        'A queue only buffers bursts — if producers are always faster than consumers, lag grows without bound.',
        'Poison messages that always fail are retried forever without a dead-letter queue.',
      ],
    },
  },
  externalApi: {
    kind: 'externalApi',
    name: 'Third-party API',
    tagline: 'Payments, email, maps, LLMs…',
    examples: 'Stripe, Twilio, SendGrid, Google Maps',
    category: 'external',
    routing: 'sink',
    accent: '#94a3b8',
    hasInput: true,
    hasOutput: false,
    dualPool: false,
    scalable: false,
    sigma: 0.6,
    noQueue: true,
    rateLimited: false,
    defaults: { capacity: 300, latencyMs: 150, errorRate: 0.002, costPerMillion: 0 },
    params: [
      P.latencyMs,
      { ...P.capacity, label: 'Rate limit quota', help: 'Requests per second the provider allows you. Excess gets HTTP 429.' },
      P.errorRate,
      P.costPerMillion,
    ],
    docs: {
      what: 'A service you do not control. Its latency, error rate and rate limits are facts of life you must design around.',
      why: 'Third parties fail and slow down. Timeouts, retries with limits, circuit breakers and queues keep their problems from becoming your outage.',
      numbers: ['Latency 50–500 ms with a long tail.', 'Typical rate limits: tens to thousands of requests per second.'],
      pitfalls: [
        'No timeout: when the provider hangs, your threads hang with it.',
        'Aggressive retries turn a provider hiccup into a retry storm.',
      ],
    },
  },
};

export const KIND_ORDER: ComponentKind[] = [
  'client',
  'cdn',
  'gateway',
  'loadBalancer',
  'service',
  'serverless',
  'worker',
  'cache',
  'sqlDb',
  'nosqlDb',
  'objectStore',
  'search',
  'queue',
  'externalApi',
];

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'traffic', label: 'Traffic' },
  { id: 'edge', label: 'Edge & routing' },
  { id: 'compute', label: 'Compute' },
  { id: 'data', label: 'Data' },
  { id: 'messaging', label: 'Messaging' },
  { id: 'external', label: 'External' },
];

/**
 * "Physics" of a component: hardware and code characteristics that a design
 * cannot simply wish away. In challenges these are fixed, so the only way to win
 * is through architecture (instances, caches, queues, timeouts…).
 */
export const PHYSICS_KEYS: (keyof NodeParams)[] = [
  'capacity',
  'writeCapacity',
  'latencyMs',
  'maxConcurrency',
  'concurrencyLimit',
  'coldStartMs',
  'hitRate',
  'cacheWarmupSec',
  'warmupSec',
  'failoverSec',
  'skew',
  'errorRate',
  'costPerMonth',
  'costPerMillion',
  'rps',
  'readRatio',
  'pattern',
];

export function resolveNodeParams(kind: ComponentKind, params?: Partial<NodeParams>): NodeParams {
  return { ...BASE_PARAMS, ...KINDS[kind].defaults, ...(params ?? {}) };
}

export function defaultNodeParams(kind: ComponentKind): NodeParams {
  return resolveNodeParams(kind);
}

// ---------------------------------------------------------------------------
// Edges
// ---------------------------------------------------------------------------

export const BASE_EDGE: EdgeParams = {
  latencyMs: 1,
  timeoutMs: 0,
  retries: 0,
  circuitBreaker: false,
  optional: false,
  filter: 'all',
  weight: 1,
  calls: 1,
};

/** Realistic network round trips depending on what is being connected. */
export function defaultEdgeLatency(source: ComponentKind, target: ComponentKind): number {
  if (source === 'client') return target === 'cdn' ? 12 : 60;
  if (source === 'cdn') return 45;
  if (target === 'externalApi') return 35;
  if (target === 'objectStore') return 2;
  return 1;
}

/** Users give up after 10 s; internal calls have no timeout until you add one. */
export function defaultEdgeTimeout(source: ComponentKind): number {
  return source === 'client' ? 10_000 : 0;
}

export function edgeDefaults(source?: ComponentKind, target?: ComponentKind): EdgeParams {
  return {
    ...BASE_EDGE,
    latencyMs: source && target ? defaultEdgeLatency(source, target) : BASE_EDGE.latencyMs,
    timeoutMs: source ? defaultEdgeTimeout(source) : 0,
  };
}

export function resolveEdgeParams(
  params: Partial<EdgeParams> | undefined,
  source?: ComponentKind,
  target?: ComponentKind,
): EdgeParams {
  return { ...edgeDefaults(source, target), ...(params ?? {}) };
}

export const EDGE_PARAMS: ParamSpec<keyof EdgeParams>[] = [
  {
    key: 'latencyMs',
    label: 'Network latency',
    help: 'Round trip added to every call. Same data center ≈ 1 ms, across the internet 40–200 ms.',
    group: 'Behavior',
    type: 'number',
    min: 0,
    max: 5000,
    unit: 'ms',
  },
  {
    key: 'timeoutMs',
    label: 'Timeout',
    help: 'The caller gives up after this long. Without a timeout a hung dependency holds the caller’s threads forever. 0 = no timeout.',
    group: 'Reliability',
    type: 'number',
    min: 0,
    max: 60_000,
    unit: 'ms',
  },
  {
    key: 'retries',
    label: 'Retries',
    help: 'Extra attempts after a failure or timeout. Retries hide blips but multiply load when the dependency is struggling (retry storm).',
    group: 'Reliability',
    type: 'number',
    min: 0,
    max: 5,
    integer: true,
  },
  {
    key: 'circuitBreaker',
    label: 'Circuit breaker',
    help: 'When ≥50% of recent calls fail, stop calling for 5 s and fail fast. Gives the dependency room to recover and frees the caller’s threads.',
    group: 'Reliability',
    type: 'toggle',
  },
  {
    key: 'optional',
    label: 'Optional dependency',
    help: 'If this call fails, the caller still succeeds with a degraded response (e.g. a page without recommendations).',
    group: 'Reliability',
    type: 'toggle',
  },
  {
    key: 'filter',
    label: 'Carries',
    help: 'Route only reads or only writes over this connection — e.g. reads to a cache, writes to a queue.',
    group: 'Behavior',
    type: 'select',
    options: [
      { value: 'all', label: 'All requests' },
      { value: 'read', label: 'Reads only' },
      { value: 'write', label: 'Writes only' },
    ],
  },
  {
    key: 'weight',
    label: 'Weight',
    help: 'Relative share of traffic when the caller picks one of several connections (weighted load balancing, client/gateway routing).',
    group: 'Behavior',
    type: 'number',
    min: 0,
    max: 100,
  },
  {
    key: 'calls',
    label: 'Calls per request',
    help: 'How many times the caller hits this dependency for one request. 10+ usually means an N+1 query bug.',
    group: 'Behavior',
    type: 'number',
    min: 1,
    max: 50,
    integer: true,
  },
];
