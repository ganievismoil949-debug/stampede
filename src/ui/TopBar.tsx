// Header: mode, playback, traffic controls, live KPIs and actions.
import {
  BookOpen,
  CircleQuestionMark,
  FastForward,
  Flame,
  Gauge,
  LayoutTemplate,
  Moon,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Share2,
  Square,
  Sun,
  Trophy,
  Undo2,
} from 'lucide-react';
import { CHALLENGES } from '../content/challenges';
import { fmtClock, fmtMoney, fmtMs, fmtPct, fmtRate } from '../lib/format';
import { controller } from '../sim/controller';
import { useApp } from '../store/appStore';
import { useDesign } from '../store/designStore';
import { useSim } from '../store/simStore';
import { Logo } from './Logo';
import { Button, IconButton, Slider, Stars, cx } from './primitives';

const SPEEDS = [0.5, 1, 2, 4, 8, 16];

export function TopBar() {
  const mode = useApp((s) => s.mode);
  const openModal = useApp((s) => s.openModal);
  const canUndo = useDesign((s) => s.past.length > 0);
  const canRedo = useDesign((s) => s.future.length > 0);
  const { undo, redo } = useDesign.getState();

  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center gap-2.5 overflow-hidden border-b border-fg/[0.07] bg-panel/95 px-3 backdrop-blur">
      <div className="flex shrink-0 items-center gap-2.5 pr-1">
        <Logo />
        <div className="hidden leading-none xl:block">
          <div className="text-[15px] font-bold tracking-tight text-fg">Stampede</div>
          <div className="mt-0.5 hidden whitespace-nowrap text-[10px] text-fg-subtle 2xl:block">system design simulator</div>
        </div>
      </div>

      <div className="flex shrink-0 rounded-lg border border-fg/10 bg-inset p-0.5">
        <button
          type="button"
          onClick={() => mode !== 'sandbox' && controller.openSandbox()}
          className={cx('h-7 rounded-md px-3 text-xs font-medium transition-colors', mode === 'sandbox' ? 'bg-fg/[0.12] text-fg' : 'text-fg-subtle hover:text-fg')}
        >
          Sandbox
        </button>
        <button
          type="button"
          onClick={() => openModal('challenges')}
          className={cx(
            'inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
            mode === 'challenge' ? 'bg-fg/[0.12] text-fg' : 'text-fg-subtle hover:text-fg',
          )}
        >
          <Trophy size={13} /> Challenges
        </button>
      </div>

      <div className="h-6 w-px shrink-0 bg-fg/10" />
      <div className="shrink-0">{mode === 'sandbox' ? <SandboxControls /> : <ChallengeControls />}</div>

      <div className="min-w-0 flex-1">
        <Kpis />
      </div>
      <div className="h-6 w-px shrink-0 bg-fg/10" />

      <div className="flex shrink-0 items-center">
        <IconButton label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}>
          <Redo2 size={16} />
        </IconButton>
        {mode === 'sandbox' && (
          <>
            <IconButton label="Templates" onClick={() => openModal('templates')}>
              <LayoutTemplate size={16} />
            </IconButton>
            <IconButton label="Find the breaking point" onClick={() => openModal('stress')}>
              <Gauge size={16} />
            </IconButton>
          </>
        )}
        <IconButton label="Share, export & import" onClick={() => openModal('share')}>
          <Share2 size={16} />
        </IconButton>
        <ThemeToggle />
        <IconButton label="Keyboard shortcuts & help (?)" onClick={() => openModal('shortcuts')}>
          <CircleQuestionMark size={16} />
        </IconButton>
      </div>
    </header>
  );
}

function PlayButton() {
  const running = useSim((s) => s.running);
  return (
    <Button variant={running ? 'secondary' : 'primary'} onClick={() => controller.toggle()} className="w-[92px]" title="Start / pause (Space)">
      {running ? <Pause size={14} /> : <Play size={14} />}
      {running ? 'Pause' : 'Run'}
    </Button>
  );
}

function ThemeToggle() {
  const theme = useApp((s) => s.theme);
  const toggle = useApp((s) => s.toggleTheme);
  return (
    <IconButton label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggle}>
      {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
    </IconButton>
  );
}

function SpeedPicker() {
  const speed = useSim((s) => s.speed);
  return (
    <select
      aria-label="Simulation speed"
      title="Simulation speed"
      value={speed}
      onChange={(e) => controller.setSpeed(Number(e.target.value))}
      className="h-8 rounded-lg border border-fg/10 bg-inset px-1.5 font-mono text-xs text-fg outline-none hover:border-fg/20"
    >
      {SPEEDS.map((s) => (
        <option key={s} value={s} className="bg-raised">
          {s}×
        </option>
      ))}
    </select>
  );
}

function SandboxControls() {
  const load = useSim((s) => s.load);
  const t = useSim((s) => s.t);
  return (
    <div className="flex items-center gap-2">
      <PlayButton />
      <IconButton label="Reset simulation (R)" onClick={() => controller.reset()}>
        <RotateCcw size={15} />
      </IconButton>
      <SpeedPicker />
      <span className="w-10 font-mono text-[11px] tabular-nums text-fg-subtle" title="Simulated time">
        {fmtClock(t)}
      </span>
      <div className="ml-1 flex items-center gap-2 rounded-lg border border-fg/10 bg-inset px-2.5 py-1" title="Global traffic multiplier">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-fg-subtle">Load</span>
        <div className="w-24">
          <Slider value={load} min={0.1} max={50} log onChange={(v) => controller.setLoad(v)} label="Traffic multiplier" />
        </div>
        <button
          type="button"
          onClick={() => controller.setLoad(1)}
          className={cx('w-12 text-right font-mono text-xs tabular-nums', load > 1.01 ? 'text-warn' : load < 0.99 ? 'text-accent' : 'text-fg')}
          title="Reset to ×1"
        >
          ×{load < 10 ? +load.toFixed(2) : Math.round(load)}
        </button>
      </div>
      <Button variant="secondary" size="md" onClick={() => controller.spike(3, 20)} title="Triple the traffic for 20 seconds">
        <Flame size={14} /> Spike
      </Button>
    </div>
  );
}

function ChallengeControls() {
  const id = useApp((s) => s.challengeId);
  const run = useApp((s) => s.run);
  const stars = useApp((s) => (id ? (s.progress[id] ?? 0) : 0));
  const openModal = useApp((s) => s.openModal);
  const t = useSim((s) => s.t);
  const running = useSim((s) => s.running);
  const idx = CHALLENGES.findIndex((c) => c.id === id);
  const ch = CHALLENGES[idx];
  if (!ch) return null;
  const testing = run.status === 'running';
  const progress = testing || run.status === 'done' ? Math.min(1, t / ch.duration) : 0;

  return (
    <div className="flex items-center gap-2.5">
      <button type="button" onClick={() => openModal('brief')} className="group flex items-center gap-2 text-left" title="Show the brief">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent/20 font-mono text-xs font-semibold text-accent">{idx + 1}</span>
        <span className="leading-tight">
          <span className="block max-w-[180px] truncate text-[13px] font-semibold text-fg group-hover:text-accent">{ch.title}</span>
          <Stars count={stars} size={11} />
        </span>
        <BookOpen size={13} className="text-fg-subtle group-hover:text-fg-muted" />
      </button>
      {testing ? (
        <Button variant="secondary" onClick={() => controller.toggle()} className="w-[104px]">
          {running ? <Pause size={14} /> : <Play size={14} />}
          {running ? 'Pause' : 'Resume'}
        </Button>
      ) : (
        <Button variant="primary" onClick={() => controller.runChallenge()} className="w-[104px]" title="Run the scored test (Space)">
          <Play size={14} /> Run test
        </Button>
      )}
      {testing && (
        <IconButton label="Stop test" onClick={() => controller.reset()}>
          <Square size={14} />
        </IconButton>
      )}
      <SpeedPicker />
      <div className="w-36">
        <div className="mb-0.5 flex justify-between font-mono text-[10px] text-fg-subtle">
          <span>{fmtClock(testing || run.status === 'done' ? t : 0)}</span>
          <span>{fmtClock(ch.duration)}</span>
        </div>
        <div className="relative h-1.5 overflow-hidden rounded-full bg-fg/[0.08]">
          <div className="absolute inset-y-0 left-0 bg-accent-solid" style={{ width: `${progress * 100}%` }} />
          <div className="absolute inset-y-0 w-px bg-fg/40" style={{ left: `${(ch.warmup / ch.duration) * 100}%` }} title="Scoring starts" />
          {ch.events
            .filter((e) => e.type !== 'message')
            .map((e, i) => (
              <div key={i} className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-bad" style={{ left: `${(e.at / ch.duration) * 100}%` }} />
            ))}
        </div>
      </div>
      <IconButton label="Skip to the result (scores instantly)" onClick={() => controller.skipToResult()}>
        <FastForward size={15} />
      </IconButton>
    </div>
  );
}

function Kpis() {
  const live = useSim((s) => s.live);
  const g = useSim((s) => s.snapshot?.global);
  const v = live && g;
  return (
    // Right-to-left, wrapping, one visible line: whatever does not fit wraps onto the hidden
    // second line, so on narrow screens the leftmost KPIs drop out whole instead of being cut.
    <div className="flex h-10 flex-row-reverse flex-wrap content-start items-center gap-x-1 gap-y-4 overflow-hidden">
      <Kpi label="Cost" value={v ? `${fmtMoney(g.costPerMonth)}/mo` : '—'} />
      <Kpi label="Errors" value={v ? fmtPct(g.errorRate) : '—'} tone={v && g.errorRate > 0.01 ? 'bad' : undefined} />
      <Kpi label="p99" value={v ? fmtMs(g.p99) : '—'} tone={v && g.p99 > 1000 ? 'warn' : undefined} />
      <Kpi label="p50" value={v ? fmtMs(g.p50) : '—'} />
      <Kpi label="Served" hint="Successful requests per second (throughput)" value={v ? fmtRate(g.okRps) : '—'} />
    </div>
  );
}

function Kpi({ label, value, tone, hint }: { label: string; value: string; tone?: 'good' | 'bad' | 'warn'; hint?: string }) {
  return (
    <div className="min-w-[64px] shrink-0 rounded-lg px-1.5 py-1" title={hint}>
      <div className="text-[9.5px] font-semibold uppercase tracking-wider text-fg-subtle">{label}</div>
      <div
        className={cx(
          'font-mono text-[13px] tabular-nums leading-tight',
          tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : tone === 'good' ? 'text-ok' : 'text-fg',
        )}
      >
        {value}
      </div>
    </div>
  );
}
