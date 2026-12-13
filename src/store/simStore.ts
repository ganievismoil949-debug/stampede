// What the UI shows of the running simulation. Written only by the controller.
import { create } from 'zustand';
import type { HistoryPoint, SimEvent, SimSnapshot, TraceBundle } from '../engine/types';

export interface SimView {
  running: boolean;
  /** Simulated seconds per real second. */
  speed: number;
  /** Global traffic multiplier (sandbox only). */
  load: number;
  t: number;
  /** True once the current run has produced data. */
  live: boolean;
  snapshot: SimSnapshot | null;
  history: HistoryPoint[];
  events: SimEvent[];
  traces: TraceBundle;
}

export const useSim = create<SimView>()(() => ({
  running: false,
  speed: 1,
  load: 1,
  t: 0,
  live: false,
  snapshot: null,
  history: [],
  events: [],
  traces: { recent: [], slowest: [], errors: [] },
}));
