// Core data model for Stampede. Everything in /engine is framework-free TypeScript,
// so it runs the same in the browser, in a Web Worker and in unit tests.

export type ComponentKind =
  | 'client'
  | 'cdn'
  | 'gateway'
  | 'loadBalancer'
  | 'service'
  | 'serverless'
  | 'worker'
  | 'cache'
  | 'sqlDb'
  | 'nosqlDb'
  | 'objectStore'
  | 'search'
  | 'queue'
  | 'externalApi';

export type Category = 'traffic' | 'edge' | 'compute' | 'data' | 'messaging' | 'external';

/**
 * How a component forwards a request it has processed:
 * - source: generates traffic and sends each request down ONE outgoing edge
 * - split:  sends each request down ONE outgoing edge (load balancer, gateway)
 * - fanout: calls EVERY matching dependency for each request (services)
 * - cache:  serves hits itself, forwards misses (and writes) down ONE edge
 * - queue:  accepts messages; consumers pull them asynchronously
 * - sink:   terminal (databases, storage, third-party APIs)
 */
export type Routing = 'source' | 'split' | 'fanout' | 'cache' | 'queue' | 'sink';

export type RequestClass = 'read' | 'write';
export type TrafficPattern = 'constant' | 'wave' | 'spiky' | 'ramp';
export type LbAlgorithm = 'round-robin' | 'least-loaded' | 'weighted';
export type DeliveryMode = 'competing' | 'broadcast';
export type EdgeFilter = 'all' | 'read' | 'write';

/** Every tunable knob of a component. Each kind uses a subset (see catalog.ts). */
export interface NodeParams {
  // Traffic source
  rps: number;
  readRatio: number;
  pattern: TrafficPattern;
  // Capacity
  instances: number;
  capacity: number;
  writeCapacity: number;
  latencyMs: number;
  maxConcurrency: number;
  queueSize: number;
  // Autoscaling
  autoscale: boolean;
  minInstances: number;
  maxInstances: number;
  targetUtilization: number;
  warmupSec: number;
  // Fan-out behaviour
  parallelCalls: boolean;
  // Caching
  hitRate: number;
  cacheWarmupSec: number;
  // Load balancing / gateway
  algorithm: LbAlgorithm;
  rateLimit: number;
  // Data stores
  replicas: number;
  shards: number;
  skew: number;
  failoverSec: number;
  // Messaging
  partitions: number;
  maxBacklog: number;
  delivery: DeliveryMode;
  maxDeliveries: number;
  // Serverless
  concurrencyLimit: number;
  coldStartMs: number;
  // Reliability
  errorRate: number;
  // Cost
  costPerMonth: number;
  costPerMillion: number;
}

/** A call from one component to another. Resilience policies live on the caller side. */
export interface EdgeParams {
  /** Network round trip added to every call, in ms. */
  latencyMs: number;
  /** Caller gives up after this many ms (0 = wait forever). */
  timeoutMs: number;
  /** Extra attempts after a failure or timeout. */
  retries: number;
  /** Fail fast when the dependency keeps failing. */
  circuitBreaker: boolean;
  /** If true, a failure of this call does not fail the caller's request. */
  optional: boolean;
  /** Which requests use this edge. */
  filter: EdgeFilter;
  /** Share of traffic for split routing (weighted). */
  weight: number;
  /** Calls per request for fan-out callers (e.g. N+1 queries). */
  calls: number;
}

export interface DesignNode {
  id: string;
  kind: ComponentKind;
  label: string;
  x: number;
  y: number;
  params?: Partial<NodeParams>;
  /** Locked nodes cannot be edited or deleted (used by challenges). */
  locked?: boolean;
}

export interface DesignEdge {
  id: string;
  source: string;
  target: string;
  params?: Partial<EdgeParams>;
}

export interface Design {
  name?: string;
  nodes: DesignNode[];
  edges: DesignEdge[];
}

// ---------------------------------------------------------------------------
// Simulation output
// ---------------------------------------------------------------------------

export type NodeStatus = 'idle' | 'ok' | 'warn' | 'hot' | 'down';

export interface NodeStats {
  id: string;
  status: NodeStatus;
  /** Requests arriving per second (including retries). */
  rpsIn: number;
  readRps: number;
  writeRps: number;
  /** Requests completed successfully by this component per second. */
  rpsOk: number;
  /** Failures that originate here per second (overload, throttling, errors, down). */
  rpsFailed: number;
  /** Offered load / capacity. Above 1 means overloaded. */
  util: number;
  /** Effective capacity in requests per second. */
  capacity: number;
  /** Mean time spent in this component (queueing + processing), ms. */
  ownMs: number;
  /** Mean response time as seen by callers (includes downstream calls), ms. */
  respMs: number;
  /** Probability that a response from this component is an error (incl. downstream). */
  failProb: number;
  queue: number;
  instances: number;
  starting: number;
  limitedBy: 'cpu' | 'concurrency' | 'none';
  hitRate?: number;
  backlog?: number;
  lagSec?: number;
  publishRps?: number;
  consumeRps?: number;
  dlq?: number;
  coldStartPct?: number;
  replicasUp?: number;
  slowed: boolean;
  injectedErrors: boolean;
  costPerMonth: number;
  insight: string;
}

export interface EdgeStats {
  id: string;
  /** Attempts per second, including retries. */
  rps: number;
  /** Logical calls per second (before retries). */
  baseRps: number;
  /** Share of logical calls that failed after all retries. */
  failRate: number;
  /** rps / baseRps — how much retries multiply the load. */
  amplification: number;
  timeoutRate: number;
  circuit: 'off' | 'closed' | 'open' | 'half-open';
  healthy: boolean;
  partitioned: boolean;
  async: boolean;
}

export interface SourceStats {
  id: string;
  label: string;
  offeredRps: number;
  okRps: number;
  errorRate: number;
  p50: number;
  p95: number;
  p99: number;
}

export interface GlobalStats {
  t: number;
  offeredRps: number;
  okRps: number;
  errorRate: number;
  p50: number;
  p95: number;
  p99: number;
  costPerMonth: number;
  bottleneckId: string | null;
  sources: SourceStats[];
}

export interface SimSnapshot {
  t: number;
  nodes: Record<string, NodeStats>;
  edges: Record<string, EdgeStats>;
  global: GlobalStats;
}

export interface HistoryPoint {
  t: number;
  okRps: number;
  failRps: number;
  errorRate: number;
  p50: number;
  p95: number;
  p99: number;
  cost: number;
}

export interface NodeHistoryPoint {
  t: number;
  rps: number;
  util: number;
  respMs: number;
  errRate: number;
}

export type EventLevel = 'info' | 'warn' | 'error' | 'success';

export interface SimEvent {
  id: number;
  t: number;
  level: EventLevel;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface Span {
  nodeId: string;
  label: string;
  kind: ComponentKind;
  /** ms since the request started */
  start: number;
  duration: number;
  ok: boolean;
  depth: number;
  error?: string;
  note?: string;
  /** The caller gave up at this time (ms since request start). */
  cutAt?: number;
}

export interface Trace {
  id: number;
  t: number;
  sourceId: string;
  sourceLabel: string;
  cls: RequestClass;
  duration: number;
  ok: boolean;
  error?: string;
  spans: Span[];
}

export interface TraceBundle {
  recent: Trace[];
  slowest: Trace[];
  errors: Trace[];
}

export type ChaosAction = 'crash' | 'killInstance' | 'slow' | 'errors' | 'flush' | 'restore';
export type EdgeChaosAction = 'partition' | 'heal';

export type ScriptEvent =
  | { at: number; type: 'spike'; multiplier: number; duration: number; ramp?: number; label?: string }
  | { at: number; type: 'chaos'; nodeId: string; action: ChaosAction; factor?: number }
  /** Chaos monkey: hits the busiest component of the given kinds (works on any design). */
  | { at: number; type: 'chaosBusiest'; action: ChaosAction; kinds: ComponentKind[]; label?: string }
  | { at: number; type: 'edge'; edgeId: string; action: EdgeChaosAction }
  | { at: number; type: 'message'; level: EventLevel; message: string };

export interface SourceSummary {
  id: string;
  label: string;
  offered: number;
  ok: number;
  errorRate: number;
  p50: number;
  p95: number;
  p99: number;
}

export interface EvalSummary {
  seconds: number;
  offered: number;
  ok: number;
  errorRate: number;
  p50: number;
  p95: number;
  p99: number;
  avgCost: number;
  peakCost: number;
  maxLagSec: number;
  dlq: number;
  sources: SourceSummary[];
}
