// Runs the breaking-point sweep off the main thread so the UI stays smooth.
import { runSweep, type SweepOptions, type SweepPoint, type SweepResult } from './stress';
import type { Design } from './types';

export type SweepRequest = { design: Design; opts: SweepOptions };
export type SweepMessage =
  | { type: 'progress'; point: SweepPoint; index: number; total: number }
  | { type: 'done'; result: SweepResult }
  | { type: 'error'; message: string };

const ctx = self as unknown as {
  postMessage(msg: SweepMessage): void;
  onmessage: ((e: MessageEvent<SweepRequest>) => void) | null;
};

ctx.onmessage = (e) => {
  try {
    const result = runSweep(e.data.design, e.data.opts, (point, index, total) =>
      ctx.postMessage({ type: 'progress', point, index, total }),
    );
    ctx.postMessage({ type: 'done', result });
  } catch (err) {
    ctx.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
