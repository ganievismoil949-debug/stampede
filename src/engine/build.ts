// Tiny builders for designs in tests, templates and challenges.
import type { ComponentKind, Design, DesignEdge, DesignNode, EdgeParams, NodeParams } from './types';

export function node(
  id: string,
  kind: ComponentKind,
  label: string,
  x: number,
  y: number,
  params: Partial<NodeParams> = {},
  locked = false,
): DesignNode {
  return { id, kind, label, x, y, params, ...(locked ? { locked: true } : {}) };
}

export function edge(source: string, target: string, params: Partial<EdgeParams> = {}): DesignEdge {
  return { id: `${source}__${target}`, source, target, params };
}

export function design(name: string, nodes: DesignNode[], edges: DesignEdge[]): Design {
  return { name, nodes, edges };
}
