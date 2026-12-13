// Streaming statistics: time-windowed latency samples and log-bucketed histograms.

export function percentileSorted(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const idx = Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1));
  return sorted[idx];
}

/** Ring buffer of (time, value) samples; answers percentile queries over a recent window. */
export class LatencyWindow {
  private times: Float64Array;
  private values: Float64Array;
  private head = 0;
  private size = 0;

  constructor(private capacity = 8192) {
    this.times = new Float64Array(capacity);
    this.values = new Float64Array(capacity);
  }

  add(t: number, v: number): void {
    this.times[this.head] = t;
    this.values[this.head] = v;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  /** Values recorded at or after `since`, unsorted. */
  collect(since: number): Float64Array {
    const out = new Float64Array(this.size);
    let n = 0;
    for (let i = 0; i < this.size; i++) {
      const idx = (this.head - 1 - i + this.capacity) % this.capacity;
      if (this.times[idx] < since) break;
      out[n++] = this.values[idx];
    }
    return out.subarray(0, n);
  }

  percentiles(since: number): { p50: number; p95: number; p99: number; count: number } {
    const vals = this.collect(since).slice().sort();
    return {
      p50: percentileSorted(vals, 0.5),
      p95: percentileSorted(vals, 0.95),
      p99: percentileSorted(vals, 0.99),
      count: vals.length,
    };
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
  }
}

/** Fixed-size ring of recent response times for one component (used for timeout estimates). */
export class SampleRing {
  private times: Float64Array;
  private values: Float64Array;
  private head = 0;
  private size = 0;

  constructor(private capacity = 256) {
    this.times = new Float64Array(capacity);
    this.values = new Float64Array(capacity);
  }

  add(t: number, v: number): void {
    this.times[this.head] = t;
    this.values[this.head] = v;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  /** Share of samples since `since` that are above `threshold`. */
  fractionAbove(threshold: number, since: number): { frac: number; n: number } {
    let n = 0;
    let above = 0;
    for (let i = 0; i < this.size; i++) {
      const idx = (this.head - 1 - i + this.capacity) % this.capacity;
      if (this.times[idx] < since) break;
      n++;
      if (this.values[idx] > threshold) above++;
    }
    return { frac: n > 0 ? above / n : 0, n };
  }
}

/** Log-bucketed histogram (≈2.5% relative error) for long evaluation windows. */
export class LogHistogram {
  private static readonly MIN = 0.01; // ms
  private static readonly FACTOR = 1.05;
  private static readonly BUCKETS = 520; // covers 0.01 ms … ~10 minutes
  private counts = new Float64Array(LogHistogram.BUCKETS);
  total = 0;

  add(v: number, weight = 1): void {
    const x = Math.max(v, LogHistogram.MIN);
    let b = Math.floor(Math.log(x / LogHistogram.MIN) / Math.log(LogHistogram.FACTOR));
    if (b >= LogHistogram.BUCKETS) b = LogHistogram.BUCKETS - 1;
    this.counts[b] += weight;
    this.total += weight;
  }

  quantile(q: number): number {
    if (this.total <= 0) return 0;
    const target = q * this.total;
    let acc = 0;
    for (let b = 0; b < LogHistogram.BUCKETS; b++) {
      acc += this.counts[b];
      if (acc >= target) return LogHistogram.MIN * Math.pow(LogHistogram.FACTOR, b + 0.5);
    }
    return LogHistogram.MIN * Math.pow(LogHistogram.FACTOR, LogHistogram.BUCKETS);
  }
}
