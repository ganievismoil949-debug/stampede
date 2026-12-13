import { describe, expect, it } from 'vitest';
import { CHALLENGES } from '../content/challenges';
import { TEMPLATES } from '../content/templates';
import { design, node } from '../engine/build';
import { EDGE_PARAMS, KINDS } from '../engine/catalog';
import { decodeDesign, encodeDesign, parseDesignJson } from './share';

describe('share links', () => {
  it('round-trips every template and challenge design', () => {
    for (const d of [...TEMPLATES.map((t) => t.design), ...CHALLENGES.map((c) => c.start)]) {
      const back = decodeDesign(encodeDesign(d));
      expect(back).not.toBeNull();
      expect(back!.nodes.map((n) => [n.id, n.kind, n.label, n.params ?? {}, !!n.locked])).toEqual(
        d.nodes.map((n) => [n.id, n.kind, n.label, n.params ?? {}, !!n.locked]),
      );
      expect(back!.edges.map((e) => [e.source, e.target, e.params ?? {}])).toEqual(d.edges.map((e) => [e.source, e.target, e.params ?? {}]));
    }
  });

  it('keeps links short', () => {
    const big = TEMPLATES.find((t) => t.id === 'microservices')!.design;
    expect(encodeDesign(big).length).toBeLessThan(1200);
  });

  it('rejects garbage', () => {
    expect(decodeDesign('not-a-design')).toBeNull();
    expect(decodeDesign('')).toBeNull();
    expect(parseDesignJson('{"hello": 1}')).toBeNull();
    expect(parseDesignJson('nope')).toBeNull();
  });

  it('sanitizes untrusted designs', () => {
    const evil = {
      name: 'x'.repeat(500),
      nodes: [
        { id: 'u', kind: 'client', label: 'Users', x: 0, y: 0, params: { rps: 1e12, pattern: 'nonsense', bogus: 1 } },
        { id: 's', kind: 'service', label: 'S', x: 'NaN', y: 9e99, params: { instances: 1e9, capacity: -5, autoscale: 'yes' } },
        { id: 'd', kind: 'sqlDb', label: '', x: 10, y: 10 },
        { id: 'z', kind: '__proto__', label: 'bad', x: 0, y: 0 },
        { id: 's', kind: 'cache', label: 'duplicate id', x: 0, y: 0 },
      ],
      edges: [
        { source: 'u', target: 's', params: { retries: 1e6, timeoutMs: 'soon' } },
        { source: 's', target: 'd' },
        { source: 'd', target: 's' },
        { source: 's', target: 's' },
        { source: 'u', target: 's' },
        { source: 'u', target: 'missing' },
      ],
    };
    const d = parseDesignJson(JSON.stringify(evil))!;
    expect(d).not.toBeNull();
    expect(d.name!.length).toBeLessThanOrEqual(80);
    expect(d.nodes.map((n) => n.id)).toEqual(['u', 's', 'd']);
    const [u, s, db] = d.nodes;
    const max = (kind: 'client' | 'service', key: string) => KINDS[kind].params.find((p) => p.key === key)!.max!;
    expect(u.params!.rps).toBe(max('client', 'rps'));
    expect(u.params).not.toHaveProperty('pattern');
    expect(u.params).not.toHaveProperty('bogus');
    expect(s.params!.instances).toBe(max('service', 'instances'));
    expect(s.params!.capacity).toBeGreaterThan(0);
    expect(s.params).not.toHaveProperty('autoscale');
    expect(s.x).toBe(0);
    expect(Math.abs(s.y)).toBeLessThanOrEqual(1e5);
    expect(db.label).toBe(KINDS.sqlDb.name);
    expect(d.edges.map((e) => e.id)).toEqual(['u__s', 's__d']);
    expect(d.edges[0].params!.retries).toBe(EDGE_PARAMS.find((p) => p.key === 'retries')!.max);
    expect(d.edges[0].params).not.toHaveProperty('timeoutMs');
  });

  it('caps the size of a crafted link', () => {
    const nodes = Array.from({ length: 5000 }, (_, i) => node(`n${i}`, 'service', `S${i}`, i, 0));
    const d = decodeDesign(encodeDesign(design('huge', nodes, [])))!;
    expect(d.nodes.length).toBeLessThanOrEqual(150);
  });

  it('imports exported JSON', () => {
    const t = TEMPLATES[0].design;
    const back = parseDesignJson(JSON.stringify(t))!;
    expect(back.nodes.length).toBe(t.nodes.length);
    expect(back.edges.length).toBe(t.edges.length);
  });
});
