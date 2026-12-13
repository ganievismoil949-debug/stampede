// Shareable links: the whole design is compressed into the URL fragment, so
// sharing needs no server and the design never leaves the browser until shared.
import LZString from 'lz-string';
import { BASE_EDGE, EDGE_PARAMS, KINDS, type ParamSpec, resolveNodeParams } from '../engine/catalog';
import { connectionError, createsCycle } from '../engine/graph';
import type { ComponentKind, Design, DesignEdge, DesignNode, EdgeParams, NodeParams } from '../engine/types';
import { edgeId } from './design';

type PackedNode = [string, ComponentKind, string, number, number, Partial<NodeParams>?, 1?];
type PackedEdge = [string, string, Partial<EdgeParams>?];
interface Packed {
  v: 1;
  n?: string;
  N: PackedNode[];
  E: PackedEdge[];
}

const empty = (o?: object) => !o || Object.keys(o).length === 0;

export function encodeDesign(d: Design): string {
  const packed: Packed = {
    v: 1,
    n: d.name,
    N: d.nodes.map((n) => {
      const row: PackedNode = [n.id, n.kind, n.label, Math.round(n.x), Math.round(n.y)];
      if (!empty(n.params) || n.locked) row.push(n.params ?? {});
      if (n.locked) row.push(1);
      return row;
    }),
    E: d.edges.map((e) => (empty(e.params) ? [e.source, e.target] : [e.source, e.target, e.params])),
  };
  return LZString.compressToEncodedURIComponent(JSON.stringify(packed));
}

export function decodeDesign(s: string): Design | null {
  try {
    const json = LZString.decompressFromEncodedURIComponent(s);
    if (!json) return null;
    const p = JSON.parse(json) as Packed;
    if (!p || p.v !== 1 || !Array.isArray(p.N) || !Array.isArray(p.E)) return null;
    return normalizeDesign({
      name: p.n,
      nodes: p.N.filter(Array.isArray).map((r) => ({ id: r[0], kind: r[1], label: r[2], x: r[3], y: r[4], params: r[5], locked: r[6] === 1 })),
      edges: p.E.filter(Array.isArray).map((r) => ({ source: r[0], target: r[1], params: r[2] })),
    });
  } catch {
    return null;
  }
}

/** Parse a design exported as JSON (or hand-written). Returns null if it is not a design. */
export function parseDesignJson(text: string): Design | null {
  try {
    const raw = JSON.parse(text) as { name?: unknown; nodes?: unknown; edges?: unknown };
    if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return null;
    return normalizeDesign(raw as RawDesign);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Validation: anything loaded from a link or a file is untrusted. Keep only
// known parameters, clamp numbers to the ranges the editor allows, drop edges
// the editor would refuse, and cap the size so a crafted link cannot hang the tab.
// ---------------------------------------------------------------------------

const MAX_NODES = 150;
const MAX_EDGES = 400;

interface RawDesign {
  name?: unknown;
  nodes: { id?: unknown; kind?: unknown; label?: unknown; x?: unknown; y?: unknown; params?: unknown; locked?: unknown }[];
  edges: { source?: unknown; target?: unknown; params?: unknown }[];
}

type AnySpec = ParamSpec<string>;
const ALL_SPECS = new Map<string, AnySpec>();
for (const def of Object.values(KINDS)) for (const s of def.params as AnySpec[]) if (!ALL_SPECS.has(s.key)) ALL_SPECS.set(s.key, s);

function cleanParams(raw: unknown, defaults: object, specs: AnySpec[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Object.prototype.hasOwnProperty.call(defaults, k)) continue;
    const d = (defaults as Record<string, unknown>)[k];
    const spec = specs.find((s) => s.key === k) ?? ALL_SPECS.get(k);
    if (typeof d === 'number') {
      const n = typeof v === 'number' ? v : Number.NaN;
      if (!Number.isFinite(n)) continue;
      const lo = spec?.min ?? 0;
      const hi = spec?.max ?? 1e6;
      out[k] = Math.min(hi, Math.max(lo, spec?.integer ? Math.round(n) : n));
    } else if (typeof d === 'boolean') {
      if (typeof v === 'boolean') out[k] = v;
    } else if (typeof d === 'string') {
      if (typeof v === 'string' && (!spec?.options || spec.options.some((o) => o.value === v))) out[k] = v;
    }
  }
  return out;
}

function normalizeDesign(raw: RawDesign): Design | null {
  const nodes: DesignNode[] = [];
  const kindOf = new Map<string, ComponentKind>();
  for (const r of raw.nodes.slice(0, MAX_NODES)) {
    if (!r || typeof r !== 'object') continue;
    const kind = r.kind as ComponentKind;
    if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(KINDS, kind)) continue;
    const id = String(r.id ?? '').slice(0, 64);
    if (!id || kindOf.has(id)) continue;
    const def = KINDS[kind];
    const x = Number(r.x);
    const y = Number(r.y);
    kindOf.set(id, kind);
    nodes.push({
      id,
      kind,
      label: (typeof r.label === 'string' && r.label.trim() ? r.label : def.name).slice(0, 60),
      x: Number.isFinite(x) ? Math.max(-1e5, Math.min(1e5, x)) : 0,
      y: Number.isFinite(y) ? Math.max(-1e5, Math.min(1e5, y)) : 0,
      params: cleanParams(r.params, resolveNodeParams(kind), def.params as AnySpec[]) as Partial<NodeParams>,
      ...(r.locked === true ? { locked: true } : {}),
    });
  }
  if (!nodes.length && raw.nodes.length) return null;
  const edges: DesignEdge[] = [];
  const seen = new Set<string>();
  for (const r of raw.edges.slice(0, MAX_EDGES)) {
    if (!r || typeof r !== 'object') continue;
    const source = String(r.source ?? '');
    const target = String(r.target ?? '');
    const sk = kindOf.get(source);
    const tk = kindOf.get(target);
    if (!sk || !tk || source === target) continue;
    const id = edgeId(source, target);
    if (seen.has(id) || connectionError(sk, tk) || createsCycle(edges, source, target)) continue;
    seen.add(id);
    edges.push({ id, source, target, params: cleanParams(r.params, BASE_EDGE, EDGE_PARAMS as AnySpec[]) as Partial<EdgeParams> });
  }
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : 'Shared design';
  return { name, nodes, edges };
}

export function shareUrl(d: Design, opts: { embed?: boolean } = {}): string {
  const base = `${location.origin}${location.pathname}`;
  return `${base}${opts.embed ? '?embed=1' : ''}#d=${encodeDesign(d)}`;
}

export function readHashDesign(): Design | null {
  const m = location.hash.match(/[#&]d=([^&]+)/);
  return m ? decodeDesign(m[1]) : null;
}

export function isEmbed(): boolean {
  return new URLSearchParams(location.search).get('embed') === '1';
}
