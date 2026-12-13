// Conversion between the editor's React Flow state and the engine's Design.
import type { Edge, Node } from '@xyflow/react';
import type { ComponentKind, Design, DesignEdge, DesignNode, EdgeParams, NodeParams } from '../engine/types';

export type NodeData = {
  kind: ComponentKind;
  label: string;
  params: Partial<NodeParams>;
  locked?: boolean;
};
export type AppNode = Node<NodeData, 'system'>;

export type EdgeData = { params: Partial<EdgeParams> };
export type AppEdge = Edge<EdgeData, 'flow'>;

export function toFlowNode(n: DesignNode): AppNode {
  return {
    id: n.id,
    type: 'system',
    position: { x: n.x, y: n.y },
    data: { kind: n.kind, label: n.label, params: { ...(n.params ?? {}) }, locked: n.locked || undefined },
    deletable: !n.locked,
  };
}

export function toFlowEdge(e: DesignEdge): AppEdge {
  return { id: e.id, source: e.source, target: e.target, type: 'flow', data: { params: { ...(e.params ?? {}) } } };
}

export function toDesign(name: string, nodes: AppNode[], edges: AppEdge[]): Design {
  const ids = new Set(nodes.map((n) => n.id));
  return {
    name,
    nodes: nodes.map((n) => ({
      id: n.id,
      kind: n.data.kind,
      label: n.data.label,
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
      params: { ...n.data.params },
      ...(n.data.locked ? { locked: true } : {}),
    })),
    edges: edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => ({ id: e.id, source: e.source, target: e.target, params: { ...(e.data?.params ?? {}) } })),
  };
}

export function edgeId(source: string, target: string): string {
  return `${source}__${target}`;
}
