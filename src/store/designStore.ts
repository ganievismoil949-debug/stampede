// The design being edited: React Flow nodes/edges plus undo/redo history.
import type { Connection, EdgeChangeset, NodeChangeset, XYPosition } from '@xyflow/react';
import { create } from 'zustand';
import { KINDS } from '../engine/catalog';
import { connectionError, createsCycle } from '../engine/graph';
import type { ComponentKind, Design, EdgeParams, NodeParams } from '../engine/types';
import { type AppEdge, type AppNode, edgeId, toDesign, toFlowEdge, toFlowNode } from '../lib/design';

interface Snap {
  name: string;
  nodes: AppNode[];
  edges: AppEdge[];
}

const HISTORY_LIMIT = 100;

interface DesignState {
  name: string;
  nodes: AppNode[];
  edges: AppEdge[];
  /** Bumped on every change that matters to the simulation (not on drag or selection). */
  version: number;
  /** Bumped on every change worth autosaving (including layout). */
  saveVersion: number;
  /** Bumped when a whole design is loaded (the canvas re-fits the view). */
  loadSeq: number;
  past: Snap[];
  future: Snap[];

  onNodesChange: (changes: NodeChangeset<AppNode>) => void;
  onEdgesChange: (changes: EdgeChangeset<AppEdge>) => void;
  /** Returns an error message if the connection is not allowed. */
  connect: (c: Connection) => string | null;
  addNode: (kind: ComponentKind, position: XYPosition, params?: Partial<NodeParams>) => string;
  updateNodeParams: (id: string, patch: Partial<NodeParams>) => void;
  renameNode: (id: string, label: string) => void;
  updateEdgeParams: (id: string, patch: Partial<EdgeParams>) => void;
  removeNode: (id: string) => void;
  removeEdge: (id: string) => void;
  duplicateSelection: () => void;
  select: (id: string | null, kind?: 'node' | 'edge') => void;
  loadDesign: (d: Design, opts?: { resetHistory?: boolean }) => void;
  setName: (name: string) => void;
  checkpoint: (tag?: string) => void;
  undo: () => void;
  redo: () => void;
  getDesign: () => Design;
}

let lastTag: string | null = null;
let lastTagAt = 0;

const uid = () => Math.random().toString(36).slice(2, 8);
const strip = <T extends { selected?: boolean }>(xs: T[]): T[] => xs.map((x) => (x.selected ? { ...x, selected: false } : x));

function uniqueLabel(nodes: AppNode[], base: string): string {
  const taken = new Set(nodes.map((n) => n.data.label));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
}

export const useDesign = create<DesignState>()((set, get) => {
  /** Remember the current state for undo. Calls with the same tag within 1 s are merged. */
  const checkpoint = (tag?: string) => {
    const now = Date.now();
    if (tag && tag === lastTag && now - lastTagAt < 1000) {
      lastTagAt = now;
      return;
    }
    lastTag = tag ?? null;
    lastTagAt = now;
    const { name, nodes, edges, past } = get();
    set({ past: [...past.slice(-HISTORY_LIMIT + 1), { name, nodes, edges }], future: [] });
  };

  const commit = (partial: Partial<DesignState>, semantic = true) =>
    set((s) => ({ ...partial, version: semantic ? s.version + 1 : s.version, saveVersion: s.saveVersion + 1 }));

  return {
    name: 'Untitled design',
    nodes: [],
    edges: [],
    version: 0,
    saveVersion: 0,
    loadSeq: 0,
    past: [],
    future: [],

    onNodesChange: (changes) => {
      const list = changes.toArray();
      const removing = list.filter((c) => c.type === 'remove');
      if (removing.length) {
        const locked = new Set(get().nodes.filter((n) => n.data.locked).map((n) => n.id));
        if (removing.some((c) => c.type === 'remove' && locked.has(c.id))) return;
        checkpoint('delete');
      }
      const next = changes.applyTo(get().nodes);
      const moved = list.some((c) => c.type === 'position' && c.dragging === false);
      if (removing.length) commit({ nodes: next });
      else if (moved) commit({ nodes: next }, false);
      else set({ nodes: next });
    },

    onEdgesChange: (changes) => {
      const list = changes.toArray();
      const removing = list.some((c) => c.type === 'remove');
      if (removing) checkpoint('delete');
      const next = changes.applyTo(get().edges);
      if (removing) commit({ edges: next });
      else set({ edges: next });
    },

    connect: (c) => {
      const { nodes, edges } = get();
      if (!c.source || !c.target) return null;
      const s = nodes.find((n) => n.id === c.source);
      const t = nodes.find((n) => n.id === c.target);
      if (!s || !t) return null;
      if (s.id === t.id) return 'A component cannot call itself.';
      const err = connectionError(s.data.kind, t.data.kind);
      if (err) return err;
      if (edges.some((e) => e.source === s.id && e.target === t.id)) return 'These components are already connected.';
      if (createsCycle(edges, s.id, t.id)) return 'That would create a loop. Requests must flow in one direction.';
      checkpoint();
      const edge = toFlowEdge({ id: edgeId(s.id, t.id), source: s.id, target: t.id, params: {} });
      commit({ edges: [...strip(edges), { ...edge, selected: true }], nodes: strip(nodes) });
      return null;
    },

    addNode: (kind, position, params = {}) => {
      checkpoint();
      const { nodes } = get();
      const id = `${kind}-${uid()}`;
      const node = toFlowNode({ id, kind, label: uniqueLabel(nodes, KINDS[kind].name), x: position.x, y: position.y, params });
      commit({ nodes: [...strip(nodes), { ...node, selected: true }], edges: strip(get().edges) });
      return id;
    },

    updateNodeParams: (id, patch) => {
      const node = get().nodes.find((n) => n.id === id);
      if (!node || node.data.locked) return;
      checkpoint(`param:${id}:${Object.keys(patch).join(',')}`);
      commit({
        nodes: get().nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, ...patch } } } : n)),
      });
    },

    renameNode: (id, label) => {
      const node = get().nodes.find((n) => n.id === id);
      if (!node || node.data.locked) return;
      checkpoint(`rename:${id}`);
      commit({ nodes: get().nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, label: label.slice(0, 40) } } : n)) });
    },

    updateEdgeParams: (id, patch) => {
      checkpoint(`edge:${id}:${Object.keys(patch).join(',')}`);
      commit({
        edges: get().edges.map((e) => (e.id === id ? { ...e, data: { params: { ...(e.data?.params ?? {}), ...patch } } } : e)),
      });
    },

    removeNode: (id) => {
      const node = get().nodes.find((n) => n.id === id);
      if (!node || node.data.locked) return;
      checkpoint();
      commit({
        nodes: get().nodes.filter((n) => n.id !== id),
        edges: get().edges.filter((e) => e.source !== id && e.target !== id),
      });
    },

    removeEdge: (id) => {
      checkpoint();
      commit({ edges: get().edges.filter((e) => e.id !== id) });
    },

    duplicateSelection: () => {
      const { nodes, edges } = get();
      const picked = nodes.filter((n) => n.selected && !n.data.locked);
      if (!picked.length) return;
      checkpoint();
      const map = new Map<string, string>();
      let all = strip(nodes);
      const copies: AppNode[] = [];
      for (const n of picked) {
        const id = `${n.data.kind}-${uid()}`;
        map.set(n.id, id);
        const label = uniqueLabel([...all, ...copies], n.data.label.replace(/ \d+$/, ''));
        copies.push({
          ...n,
          id,
          selected: true,
          position: { x: n.position.x + 40, y: n.position.y + 40 },
          data: { ...n.data, label, params: { ...n.data.params } },
        });
      }
      all = [...all, ...copies];
      const newEdges = edges
        .filter((e) => map.has(e.source) && map.has(e.target))
        .map((e) => toFlowEdge({ id: edgeId(map.get(e.source)!, map.get(e.target)!), source: map.get(e.source)!, target: map.get(e.target)!, params: e.data?.params }));
      commit({ nodes: all, edges: [...strip(edges), ...newEdges] });
    },

    select: (id, kind = 'node') =>
      set((s) => ({
        nodes: s.nodes.map((n) => {
          const on = kind === 'node' && n.id === id;
          return n.selected === on ? n : { ...n, selected: on };
        }),
        edges: s.edges.map((e) => {
          const on = kind === 'edge' && e.id === id;
          return e.selected === on ? e : { ...e, selected: on };
        }),
      })),

    loadDesign: (d, opts = {}) => {
      if (opts.resetHistory) set({ past: [], future: [] });
      else checkpoint();
      commit({ name: d.name ?? 'Untitled design', nodes: d.nodes.map(toFlowNode), edges: d.edges.map(toFlowEdge), loadSeq: get().loadSeq + 1 });
    },

    setName: (name) => commit({ name: name.slice(0, 80) }, false),

    checkpoint,

    undo: () => {
      const { past, future, name, nodes, edges } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      lastTag = null;
      commit({ past: past.slice(0, -1), future: [...future, { name, nodes, edges }], name: prev.name, nodes: strip(prev.nodes), edges: strip(prev.edges) });
    },

    redo: () => {
      const { past, future, name, nodes, edges } = get();
      const next = future[future.length - 1];
      if (!next) return;
      lastTag = null;
      commit({ future: future.slice(0, -1), past: [...past, { name, nodes, edges }], name: next.name, nodes: strip(next.nodes), edges: strip(next.edges) });
    },

    getDesign: () => {
      const { name, nodes, edges } = get();
      return toDesign(name, nodes, edges);
    },
  };
});

/** Selected node or edge (single selection drives the inspector). */
export function useSelection(): { node: AppNode | null; edge: AppEdge | null } {
  const node = useDesign((s) => s.nodes.find((n) => n.selected) ?? null);
  const edge = useDesign((s) => (node ? null : s.edges.find((e) => e.selected) ?? null));
  return { node, edge };
}
