import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { ExternalLink, Flame, Monitor, Pause, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fmtMs, fmtPct, fmtRate } from './lib/format';
import { controller } from './sim/controller';
import { useApp } from './store/appStore';
import { useDesign } from './store/designStore';
import { useSim } from './store/simStore';
import { Canvas } from './ui/Canvas';
import { FIT_OPTIONS } from './ui/canvasConfig';
import { ChallengeHud } from './ui/ChallengeHud';
import { Dock } from './ui/Dock';
import { Inspector } from './ui/Inspector';
import { Logo } from './ui/Logo';
import { ModalHost } from './ui/modals/ModalHost';
import { Palette } from './ui/Palette';
import { Button } from './ui/primitives';
import { Toasts } from './ui/Toasts';
import { TopBar } from './ui/TopBar';

export function App() {
  return (
    <ReactFlowProvider>
      <Shell />
    </ReactFlowProvider>
  );
}

function Shell() {
  const embed = useApp((s) => s.embed);
  const mode = useApp((s) => s.mode);
  useShortcuts(!embed);
  if (embed) return <EmbedShell />;
  return (
    <div className="flex h-dvh flex-col overflow-clip bg-canvas text-slate-200">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Palette />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="stampede-canvas relative min-h-0 flex-1">
            <Canvas />
            {mode === 'challenge' && <ChallengeHud />}
          </div>
          <Dock />
        </main>
        <Inspector />
      </div>
      <ModalHost />
      <Toasts />
      <SmallScreenNotice />
    </div>
  );
}

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

function useShortcuts(enabled: boolean) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey) return;
      if (useApp.getState().modal) return;
      const design = useDesign.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod) {
        if (k === 'z') {
          e.preventDefault();
          if (e.shiftKey) design.redo();
          else design.undo();
        } else if (k === 'y') {
          e.preventDefault();
          design.redo();
        } else if (k === 'd') {
          e.preventDefault();
          design.duplicateSelection();
        }
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        // A focused button would also "click" on Space; drop focus so it doesn't.
        if (e.target instanceof HTMLElement && e.target !== document.body) e.target.blur();
        if (!e.repeat) controller.toggle();
      } else if (k === 'r') {
        controller.reset();
      } else if (k === 'f') {
        void fitView({ ...FIT_OPTIONS, duration: 400 });
      } else if (e.key === '?') {
        useApp.getState().openModal('shortcuts');
      } else if (e.key === 'Escape') {
        design.select(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, fitView]);
}

function SmallScreenNotice() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="fixed inset-x-3 bottom-3 z-[70] flex items-start gap-3 rounded-xl border border-white/10 bg-panel/95 p-3.5 text-[13px] text-slate-300 shadow-2xl backdrop-blur md:hidden">
      <Monitor size={18} className="mt-0.5 shrink-0 text-cyan-300" />
      <span className="flex-1">Stampede is a design tool and works best on a laptop or desktop screen. You can still look around here.</span>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss" className="text-slate-500 hover:text-white">
        <X size={16} />
      </button>
    </div>
  );
}

function EmbedShell() {
  const running = useSim((s) => s.running);
  const live = useSim((s) => s.live);
  const g = useSim((s) => s.snapshot?.global);
  const name = useDesign((s) => s.name);
  const full = new URL(location.href);
  full.searchParams.delete('embed');
  return (
    <div className="stampede-canvas relative h-dvh w-full overflow-hidden bg-canvas text-slate-200">
      <Canvas readOnly />
      <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-xl border border-white/10 bg-panel/90 p-1.5 pr-3 shadow-xl backdrop-blur">
        <Logo size={24} />
        <span className="max-w-[200px] truncate text-[13px] font-semibold text-white">{name}</span>
        <Button size="sm" variant={running ? 'secondary' : 'primary'} onClick={() => controller.toggle()}>
          {running ? <Pause size={13} /> : <Play size={13} />} {running ? 'Pause' : 'Run'}
        </Button>
        <Button size="sm" variant="danger" onClick={() => controller.spike(3, 20)}>
          <Flame size={13} /> Spike
        </Button>
        {live && g && (
          <span className="ml-1 font-mono text-[11px] text-slate-400">
            {fmtRate(g.okRps)} · p99 {fmtMs(g.p99)} · <span className={g.errorRate > 0.01 ? 'text-rose-300' : ''}>{fmtPct(g.errorRate)} err</span>
          </span>
        )}
      </div>
      <a
        href={full.toString()}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-panel/90 px-2.5 py-1.5 text-[12px] font-medium text-slate-200 shadow-xl backdrop-blur hover:text-white"
      >
        Open in Stampede <ExternalLink size={12} />
      </a>
      <Toasts />
    </div>
  );
}
