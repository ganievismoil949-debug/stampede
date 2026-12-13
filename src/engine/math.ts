// Small, dependency-free numeric helpers used by the simulator.

export type Rng = () => number;

/** Fast, seedable PRNG (mulberry32). Same seed → same simulation. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

/** Standard normal sample (Box–Muller). */
export function gaussian(rng: Rng): number {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Exponential sample with the given rate (events per unit). */
export function expSample(rng: Rng, rate: number): number {
  if (rate <= 0) return 0;
  return -Math.log(1 - rng()) / rate;
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/**
 * P(X > x) for a log-normal variable with the given MEAN and shape sigma.
 * Used to estimate how often a dependency is slower than a timeout.
 */
export function lognormalTail(mean: number, sigma: number, x: number): number {
  if (mean <= 0) return 0;
  if (x <= 0) return 1;
  const mu = Math.log(mean) - (sigma * sigma) / 2;
  return 1 - normalCdf((Math.log(x) - mu) / sigma);
}

/**
 * Erlang C: probability that an arriving request has to wait in an M/M/c queue
 * with `c` parallel servers and offered load `a` Erlangs (a = λ · service time).
 */
export function erlangC(c: number, a: number): number {
  if (a <= 0) return 0;
  let n = Math.max(1, Math.floor(c));
  if (a >= n) return 1;
  // Very large pools practically never queue below ~99% load; cap the loop for speed.
  if (n > 20000) {
    const rho = a / n;
    n = 20000;
    a = rho * n;
  }
  let b = 1; // Erlang B, computed with the stable recurrence
  for (let k = 1; k <= n; k++) b = (a * b) / (k + a * b);
  const rho = a / n;
  return b / (1 - rho * (1 - b));
}

/**
 * Effective number of shards when `skew` (0..1) of the traffic is concentrated on
 * the hottest shard. 0 = perfectly uniform (n shards), 1 = everything on one shard.
 */
export function effectiveShards(n: number, skew: number): number {
  const shards = Math.max(1, n);
  const hottest = 1 / shards + clamp(skew, 0, 1) * (1 - 1 / shards);
  return 1 / hottest;
}

/** Pick an index from weights (which need not sum to 1). */
export function pickWeighted(rng: Rng, weights: number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return -1;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}
