// Design review: static checks plus a quick headless simulation, like a senior
// engineer glancing at your diagram.
import { fmtPct, fmtRate } from '../lib/format';
import { KINDS, resolveEdgeParams, resolveNodeParams } from './catalog';
import { Simulator } from './simulator';
import type { Design } from './types';

export type Severity = 'error' | 'warn' | 'info';

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  nodeId?: string;
  edgeId?: string;
}

export function reviewDesign(d: Design): Finding[] {
  const out: Finding[] = [];
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const outEdges = new Map<string, typeof d.edges>();
  const inEdges = new Map<string, typeof d.edges>();
  for (const n of d.nodes) {
    outEdges.set(n.id, []);
    inEdges.set(n.id, []);
  }
  for (const e of d.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    outEdges.get(e.source)!.push(e);
    inEdges.get(e.target)!.push(e);
  }

  const clients = d.nodes.filter((n) => n.kind === 'client');
  if (!clients.length) {
    out.push({
      id: 'no-client',
      severity: 'error',
      title: 'No traffic source',
      detail: 'Add a "Users" component and connect it to your system — nothing happens without traffic.',
    });
  }

  // Reachability from traffic sources (through queues too).
  const reach = new Set<string>();
  const stack = clients.map((c) => c.id);
  while (stack.length) {
    const id = stack.pop()!;
    if (reach.has(id)) continue;
    reach.add(id);
    for (const e of outEdges.get(id) ?? []) stack.push(e.target);
  }

  for (const n of d.nodes) {
    const def = KINDS[n.kind];
    const p = resolveNodeParams(n.kind, n.params);
    const outs = outEdges.get(n.id)!;
    const ins = inEdges.get(n.id)!;
    const name = n.label;

    if (n.kind === 'client' && !outs.length) {
      out.push({ id: `client-${n.id}`, severity: 'error', title: `${name} are not connected`, detail: 'Drag from the dot on the right of the Users box to the first component of your system.', nodeId: n.id });
      continue;
    }
    if (n.kind !== 'client' && !reach.has(n.id)) {
      out.push({ id: `orphan-${n.id}`, severity: 'info', title: `${name} receives no traffic`, detail: 'It is not reachable from any traffic source.', nodeId: n.id });
      continue;
    }
    if (def.routing === 'split' && !outs.length) {
      out.push({ id: `dead-end-${n.id}`, severity: 'error', title: `${name} has nowhere to send requests`, detail: `A ${def.name.toLowerCase()} forwards every request. Connect it to the servers behind it.`, nodeId: n.id });
    }
    if (n.kind === 'queue' && !outs.length) {
      out.push({ id: `no-consumer-${n.id}`, severity: 'error', title: `${name} has no consumers`, detail: 'Messages will pile up forever. Connect a Worker to process them.', nodeId: n.id });
    }
    if (n.kind === 'loadBalancer' && outs.length === 1) {
      out.push({ id: `lb-single-${n.id}`, severity: 'info', title: `${name} has a single target`, detail: 'That works (instances inside the target are balanced), but if the target dies there is nothing to fail over to.', nodeId: n.id });
    }
    if (def.scalable && n.kind !== 'cache' && n.kind !== 'nosqlDb' && n.kind !== 'search' && !p.autoscale && p.instances <= 1 && ins.length) {
      out.push({ id: `spof-${n.id}`, severity: 'warn', title: `${name} is a single point of failure`, detail: 'One instance, no autoscaling. A single crash takes it down. Run at least 2 instances.', nodeId: n.id });
    }
    if (n.kind === 'sqlDb' && p.replicas === 0 && ins.length) {
      out.push({ id: `db-replica-${n.id}`, severity: 'warn', title: `${name} has no replicas`, detail: 'If the primary crashes there is nothing to fail over to: all queries fail until it is repaired.', nodeId: n.id });
    }
    if (p.autoscale && p.maxInstances < p.minInstances) {
      out.push({ id: `autoscale-${n.id}`, severity: 'error', title: `${name}: max instances below min`, detail: 'The autoscaler cannot satisfy both limits.', nodeId: n.id });
    }
    if (def.routing === 'cache' && p.hitRate < 0.3 && ins.length) {
      out.push({ id: `cache-hit-${n.id}`, severity: 'info', title: `${name} has a low hit rate`, detail: `Only ${fmtPct(p.hitRate, 0)} of reads are served from the cache, so it adds a hop but saves little load.`, nodeId: n.id });
    }
    if (n.kind === 'queue' && p.partitions > 0) {
      for (const e of outs) {
        const consumer = byId.get(e.target);
        if (!consumer) continue;
        const cp = resolveNodeParams(consumer.kind, consumer.params);
        const inst = cp.autoscale ? cp.maxInstances : cp.instances;
        if (KINDS[consumer.kind].scalable && inst > p.partitions) {
          out.push({ id: `partitions-${n.id}-${consumer.id}`, severity: 'info', title: `${consumer.label}: more consumers than partitions`, detail: `${name} has ${p.partitions} partitions, so at most ${p.partitions} consumer instances do work. Add partitions to scale consumers further.`, nodeId: n.id });
        }
      }
    }
  }

  for (const e of d.edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) continue;
    const c = resolveEdgeParams(e.params, s.kind, t.kind);
    const label = `${s.label} → ${t.label}`;
    if (s.kind === 'queue') continue;
    if (t.kind === 'externalApi' && c.timeoutMs <= 0) {
      out.push({ id: `timeout-${e.id}`, severity: 'warn', title: `No timeout on ${label}`, detail: 'Third parties hang sometimes. Without a timeout, a slow provider ties up your threads until your own service stops responding.', edgeId: e.id });
    }
    if (c.retries >= 2 && !c.circuitBreaker) {
      out.push({ id: `retry-${e.id}`, severity: 'warn', title: `Retry storm risk on ${label}`, detail: `${c.retries} retries multiply load up to ${c.retries + 1}× exactly when ${t.label} is struggling. Add a circuit breaker or reduce retries.`, edgeId: e.id });
    }
    if (c.calls >= 5) {
      out.push({ id: `nplus1-${e.id}`, severity: 'warn', title: `${c.calls} calls per request on ${label}`, detail: 'Looks like an N+1 query pattern. Batch the calls or cache the result.', edgeId: e.id });
    }
    if (c.timeoutMs > 0 && c.timeoutMs < c.latencyMs) {
      out.push({ id: `timeout-short-${e.id}`, severity: 'error', title: `Timeout shorter than the network on ${label}`, detail: 'Every call will time out before it can even arrive.', edgeId: e.id });
    }
  }

  // Quick headless run at current traffic to catch obvious capacity problems.
  if (clients.length && d.nodes.length > 1) {
    try {
      const sim = new Simulator(d, { seed: 7, keepTraces: false, traceRate: 60 });
      sim.runFor(12);
      const snap = sim.snapshot();
      for (const n of d.nodes) {
        const st = snap.nodes[n.id];
        if (!st || n.kind === 'client' || n.kind === 'queue') continue;
        if (st.util >= 1 || st.status === 'hot') {
          out.push({
            id: `overload-${n.id}`,
            severity: 'error',
            title: `${n.label} is overloaded at today's traffic`,
            detail: `It receives ${fmtRate(st.rpsIn)} but can handle about ${fmtRate(st.capacity)}. Add capacity, a cache in front of it, or shed load.`,
            nodeId: n.id,
          });
        } else if (st.util >= 0.75) {
          out.push({
            id: `hot-${n.id}`,
            severity: 'warn',
            title: `${n.label} has little headroom`,
            detail: `${fmtPct(st.util, 0)} utilized at baseline. A modest spike will push latency up sharply.`,
            nodeId: n.id,
          });
        }
      }
    } catch {
      // A broken design should never crash the reviewer.
    }
  }

  const rank = { error: 0, warn: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
