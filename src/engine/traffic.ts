import type { TrafficPattern } from './types';

/** Deterministic hash → [0, 1). Keeps "random" bursts reproducible for a given seed. */
function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Multiplier applied to a source's baseline RPS at simulated time t (seconds). */
export function patternFactor(pattern: TrafficPattern, t: number, seed: number): number {
  switch (pattern) {
    case 'wave':
      // A compressed "day": one full cycle every 90 s.
      return 1 + 0.45 * Math.sin((2 * Math.PI * t) / 90);
    case 'ramp':
      return 0.25 + 1.75 * Math.min(1, t / 120);
    case 'spiky': {
      // One burst somewhere in every 30 s window, lasting 6 s at up to ×3.
      const win = Math.floor(t / 30);
      const start = win * 30 + 4 + hash01(seed, win) * 18;
      const dt = t - start;
      if (dt < 0 || dt > 6) return 1;
      const shape = dt < 1 ? dt : dt > 5 ? 6 - dt : 1;
      return 1 + 2 * shape;
    }
    case 'constant':
    default:
      return 1;
  }
}
