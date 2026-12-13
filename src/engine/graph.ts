import { KINDS } from './catalog';
import type { ComponentKind } from './types';

/** Kahn's algorithm. Nodes in cycles (which the editor prevents) are appended at the end. */
export function topoOrder(ids: string[], edges: [string, string][]): string[] {
  const indeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const id of ids) {
    indeg.set(id, 0);
    adj.set(id, []);
  }
  for (const [s, t] of edges) {
    if (!indeg.has(s) || !indeg.has(t)) continue;
    adj.get(s)!.push(t);
    indeg.set(t, indeg.get(t)! + 1);
  }
  const queue = ids.filter((id) => indeg.get(id) === 0);
  const out: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    out.push(id);
    for (const t of adj.get(id)!) {
      const d = indeg.get(t)! - 1;
      indeg.set(t, d);
      if (d === 0) queue.push(t);
    }
  }
  if (out.length < ids.length) {
    const seen = new Set(out);
    for (const id of ids) if (!seen.has(id)) out.push(id);
  }
  return out;
}

/** Would adding source→target create a cycle? (Is source reachable from target?) */
export function createsCycle(edges: { source: string; target: string }[], source: string, target: string): boolean {
  if (source === target) return true;
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    adj.get(e.source)!.push(e.target);
  }
  const stack = [target];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === source) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const n of adj.get(id) ?? []) stack.push(n);
  }
  return false;
}

const CONSUMERS: ComponentKind[] = ['worker', 'service', 'serverless'];
const PRODUCERS: ComponentKind[] = ['service', 'serverless', 'worker', 'gateway'];

/** Returns null if the connection is allowed, otherwise a human-readable reason. */
export function connectionError(
  source: ComponentKind,
  target: ComponentKind,
): string | null {
  if (!KINDS[source].hasOutput) return `${KINDS[source].name} cannot call other components.`;
  if (!KINDS[target].hasInput) return `${KINDS[target].name} only sends traffic; it cannot receive it.`;
  if (source === 'queue' && !CONSUMERS.includes(target))
    return 'Queues deliver messages to consumers: connect them to a Worker, App Server or Serverless Function.';
  if (target === 'queue' && !PRODUCERS.includes(source))
    return 'Messages are published by your code: connect a Worker, App Server, Serverless Function or API Gateway to the queue.';
  return null;
}
