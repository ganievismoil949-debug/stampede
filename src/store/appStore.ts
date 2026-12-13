// UI state: mode, panels, modals, toasts and campaign progress.
import { create } from 'zustand';
import type { ChallengeResult } from '../content/challenges';
import { load, save } from '../lib/storage';
import { type Theme, applyTheme, initialTheme } from '../lib/theme';

export type Modal = 'welcome' | 'challenges' | 'templates' | 'stress' | 'result' | 'shortcuts' | 'share' | 'brief' | null;
export type DockTab = 'charts' | 'events' | 'traces' | 'review';
export type InspectorTab = 'configure' | 'live' | 'learn';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warn' | 'error';
  text: string;
}

export interface ChallengeRun {
  status: 'idle' | 'running' | 'done';
  result: ChallengeResult | null;
}

interface AppState {
  mode: 'sandbox' | 'challenge';
  challengeId: string | null;
  run: ChallengeRun;
  modal: Modal;
  dockOpen: boolean;
  dockTab: DockTab;
  inspectorTab: InspectorTab;
  toasts: Toast[];
  /** Best stars per challenge id. */
  progress: Record<string, number>;
  embed: boolean;
  /** Components panel shown as a narrow icon rail. */
  paletteCollapsed: boolean;
  theme: Theme;

  openModal: (m: Modal) => void;
  closeModal: () => void;
  setDock: (open: boolean, tab?: DockTab) => void;
  setInspectorTab: (t: InspectorTab) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;
  recordStars: (challengeId: string, stars: number) => void;
  togglePalette: () => void;
  toggleTheme: () => void;
}

let toastSeq = 0;

export const useApp = create<AppState>()((set, get) => ({
  mode: 'sandbox',
  challengeId: null,
  run: { status: 'idle', result: null },
  modal: null,
  dockOpen: true,
  dockTab: 'charts',
  inspectorTab: 'configure',
  toasts: [],
  progress: load<Record<string, number>>('progress', {}),
  embed: false,
  paletteCollapsed: load<boolean>('paletteCollapsed', typeof window !== 'undefined' && window.innerWidth < 1600),
  theme: initialTheme(),

  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setDock: (dockOpen, tab) => set((s) => ({ dockOpen, dockTab: tab ?? s.dockTab })),
  setInspectorTab: (inspectorTab) => set({ inspectorTab }),
  toast: (text, kind = 'info') => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 6000 : 3800);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  recordStars: (challengeId, stars) => {
    const progress = { ...get().progress };
    if ((progress[challengeId] ?? 0) >= stars) return;
    progress[challengeId] = stars;
    save('progress', progress);
    set({ progress });
  },
  togglePalette: () => {
    const paletteCollapsed = !get().paletteCollapsed;
    save('paletteCollapsed', paletteCollapsed);
    set({ paletteCollapsed });
  },
  toggleTheme: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark';
    save('theme', theme);
    applyTheme(theme);
    set({ theme });
  },
}));
