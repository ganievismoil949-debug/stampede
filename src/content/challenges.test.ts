import { describe, expect, it } from 'vitest';
import { connectionError } from '../engine/graph';
import { Simulator } from '../engine/simulator';
import { CHALLENGES, evaluateChallenge, prepareDesign } from './challenges';
import { TEMPLATES } from './templates';

describe('challenge campaign', () => {
  it('has unique ids', () => {
    const ids = CHALLENGES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const ch of CHALLENGES) {
    describe(ch.title, () => {
      it('is well formed', () => {
        const startIds = new Set(ch.start.nodes.map((n) => n.id));
        const solIds = new Set(ch.solution.nodes.map((n) => n.id));
        // Locked nodes survive into the reference solution unchanged.
        for (const n of ch.start.nodes.filter((x) => x.locked)) {
          expect(solIds.has(n.id), `${n.id} missing from solution`).toBe(true);
        }
        for (const ev of ch.events) {
          if (ev.type === 'chaos') expect(startIds.has(ev.nodeId), `event targets ${ev.nodeId}`).toBe(true);
        }
        for (const o of ch.objectives) {
          if (o.sourceId) expect(startIds.has(o.sourceId), `objective source ${o.sourceId}`).toBe(true);
        }
        expect(ch.objectives.some((o) => !o.bonus)).toBe(true);
        expect(ch.objectives.filter((o) => o.bonus).length).toBe(2);
        expect(ch.warmup).toBeLessThan(ch.duration);
        // Every connection in the solution is legal.
        const kind = new Map(ch.solution.nodes.map((n) => [n.id, n.kind]));
        for (const e of ch.solution.edges) {
          expect(connectionError(kind.get(e.source)!, kind.get(e.target)!), `${e.source} → ${e.target}`).toBeNull();
        }
        // Applying the rules is idempotent.
        const once = prepareDesign(ch, ch.solution);
        expect(prepareDesign(ch, once)).toEqual(once);
      });

      it('starting design fails', () => {
        expect(evaluateChallenge(ch, ch.start).passed).toBe(false);
      });

      it('reference solution earns three stars', () => {
        const r = evaluateChallenge(ch, ch.solution);
        const failed = r.results.filter((x) => !x.pass).map((x) => `${x.objective.label}: ${x.value.toFixed(3)}`);
        expect(failed).toEqual([]);
        expect(r.stars).toBe(3);
      });
    });
  }
});

describe('templates', () => {
  it('have unique ids and legal connections', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) {
      const kind = new Map(t.design.nodes.map((n) => [n.id, n.kind]));
      for (const e of t.design.edges) {
        expect(kind.has(e.source) && kind.has(e.target), `${t.id}: ${e.id}`).toBe(true);
        expect(connectionError(kind.get(e.source)!, kind.get(e.target)!), `${t.id}: ${e.id}`).toBeNull();
      }
    }
  });

  for (const t of TEMPLATES) {
    it(`${t.name} is healthy at its normal traffic`, () => {
      const sim = new Simulator(t.design, { seed: 3, keepTraces: false });
      sim.runFor(30);
      sim.startEval();
      sim.runFor(90);
      const s = sim.evalSummary();
      expect(s.errorRate, 'error rate').toBeLessThan(0.01);
      expect(s.p99, 'p99').toBeLessThan(800);
      expect(s.maxLagSec, 'queue lag').toBeLessThan(30);
    });
  }
});
