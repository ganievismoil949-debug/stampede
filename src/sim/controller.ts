// Owns the live Simulator: runs it in a requestAnimationFrame loop, keeps it in
// sync with the editor, applies chaos, and referees challenge runs.
import {
  CHALLENGE_SEED,
  type Challenge,
  type ChallengeResult,
  evaluateChallenge,
  getChallenge,
  physicsFor,
  prepareDesign,
  scoreChallenge,
} from '../content/challenges';
import { DEFAULT_TEMPLATE } from '../content/templates';
import { DT, Simulator } from '../engine/simulator';
import type { ChaosAction, ComponentKind, Design, EdgeChaosAction, EvalSummary } from '../engine/types';
import { load, save } from '../lib/storage';
import { useApp } from '../store/appStore';
import { useDesign } from '../store/designStore';
import { useSim } from '../store/simStore';

const MAX_STEPS_PER_FRAME = 150;
const PUBLISH_MS = 100;
const SANDBOX_SEED = 42;

class Controller {
  private sim: Simulator;
  private raf = 0;
  private lastFrame = 0;
  private acc = 0;
  private lastPublish = 0;
  private evalStarted = false;

  constructor() {
    this.sim = this.build();
    useDesign.subscribe((s, prev) => {
      if (s.version !== prev.version) this.onDesignChange();
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  challenge(): Challenge | null {
    const { mode, challengeId } = useApp.getState();
    return mode === 'challenge' ? (getChallenge(challengeId) ?? null) : null;
  }

  /** The design as the simulator should see it (challenge rules applied). */
  simDesign(): Design {
    const d = useDesign.getState().getDesign();
    const ch = this.challenge();
    return ch ? prepareDesign(ch, d) : d;
  }

  private build(): Simulator {
    const ch = this.challenge();
    const sim = new Simulator(this.simDesign(), { seed: ch ? CHALLENGE_SEED : SANDBOX_SEED, script: ch?.events });
    sim.loadMultiplier = ch ? 1 : useSim.getState().load;
    return sim;
  }

  private onDesignChange(): void {
    const ch = this.challenge();
    if (ch) save(`challenge:${ch.id}`, useDesign.getState().getDesign());
    if (ch && useApp.getState().run.status === 'running') {
      this.cancelRun('Design changed — the test was cancelled. Press Run test to start again.');
      return;
    }
    this.sim.setDesign(this.simDesign());
    if (!useSim.getState().running) this.publish();
  }

  // ---------------------------------------------------------------------------
  // Playback
  // ---------------------------------------------------------------------------

  play(): void {
    if (useSim.getState().running) return;
    const ch = this.challenge();
    if (ch && useApp.getState().run.status !== 'running') {
      this.runChallenge();
      return;
    }
    useSim.setState({ running: true });
    this.lastFrame = performance.now();
    this.acc = 0;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  pause(): void {
    if (!useSim.getState().running) return;
    useSim.setState({ running: false });
    cancelAnimationFrame(this.raf);
    this.publish();
  }

  toggle(): void {
    if (useSim.getState().running) this.pause();
    else this.play();
  }

  /** Start over from t = 0 with fresh state. */
  reset(): void {
    const wasRunning = useSim.getState().running;
    cancelAnimationFrame(this.raf);
    useSim.setState({ running: false });
    this.sim = this.build();
    this.evalStarted = false;
    if (this.challenge()) useApp.setState({ run: { status: 'idle', result: null } });
    this.publish();
    if (wasRunning && !this.challenge()) this.play();
  }

  setSpeed(speed: number): void {
    useSim.setState({ speed });
  }

  setLoad(load: number): void {
    useSim.setState({ load });
    if (!this.challenge()) this.sim.loadMultiplier = load;
  }

  spike(multiplier: number, seconds: number): void {
    this.sim.spike(multiplier, seconds);
    if (!useSim.getState().running) this.play();
    else this.publish();
  }

  chaos(nodeId: string, action: ChaosAction): void {
    this.sim.chaos(nodeId, action);
    if (!useSim.getState().running) this.publish();
  }

  edgeChaos(edgeId: string, action: EdgeChaosAction): void {
    this.sim.edgeChaos(edgeId, action);
    if (!useSim.getState().running) this.publish();
  }

  isEdgePartitioned(edgeId: string): boolean {
    return this.sim.isEdgePartitioned(edgeId);
  }

  nodeHistory(id: string) {
    return this.sim.getNodeHistory(id);
  }

  /** Running score of the current challenge test (null until scoring starts). */
  liveEval(): EvalSummary | null {
    return this.evalStarted ? this.sim.evalSummary() : null;
  }

  private frame = (now: number): void => {
    const dt = Math.min(0.25, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.acc += dt * useSim.getState().speed;
    let steps = Math.floor(this.acc / DT + 1e-9);
    if (steps > MAX_STEPS_PER_FRAME) {
      steps = MAX_STEPS_PER_FRAME;
      this.acc = 0;
    } else {
      this.acc -= steps * DT;
    }
    const ch = this.challenge();
    const refereeing = ch !== null && useApp.getState().run.status === 'running';
    for (let i = 0; i < steps; i++) {
      this.sim.step();
      if (refereeing) {
        if (!this.evalStarted && this.sim.t >= ch.warmup - 1e-9) {
          this.sim.startEval();
          this.evalStarted = true;
        }
        if (this.sim.t >= ch.duration - 1e-9) {
          this.publish();
          this.finish(ch, scoreChallenge(ch, this.sim.evalSummary()));
          return;
        }
      }
    }
    if (now - this.lastPublish >= PUBLISH_MS) this.publish();
    this.raf = requestAnimationFrame(this.frame);
  };

  publish(): void {
    this.lastPublish = performance.now();
    useSim.setState({
      t: this.sim.t,
      live: this.sim.t > 0,
      snapshot: this.sim.snapshot(),
      history: this.sim.getHistory().slice(),
      events: this.sim.getEvents().slice(),
      traces: this.sim.getTraces(),
    });
  }

  // ---------------------------------------------------------------------------
  // Modes
  // ---------------------------------------------------------------------------

  /** Load a design into the sandbox and start fresh. */
  openSandbox(design?: Design): void {
    this.pause();
    if (useApp.getState().mode === 'challenge') useApp.setState({ mode: 'sandbox', challengeId: null, run: { status: 'idle', result: null } });
    const d = design ?? load<Design | null>('sandbox', null) ?? DEFAULT_TEMPLATE.design;
    useDesign.getState().loadDesign(d, { resetHistory: true });
    this.reset();
  }

  enterChallenge(id: string, opts: { fresh?: boolean } = {}): void {
    const ch = getChallenge(id);
    if (!ch) return;
    this.pause();
    if (useApp.getState().mode === 'sandbox') save('sandbox', useDesign.getState().getDesign());
    useApp.setState({ mode: 'challenge', challengeId: id, run: { status: 'idle', result: null }, modal: 'brief' });
    const saved = opts.fresh ? null : load<Design | null>(`challenge:${id}`, null);
    useDesign.getState().loadDesign(saved ?? ch.start, { resetHistory: true });
    this.setSpeed(Math.max(useSim.getState().speed, 4));
    this.reset();
  }

  /** Begin a scored, scripted test run of the current design. */
  runChallenge(): void {
    const ch = this.challenge();
    if (!ch) return;
    cancelAnimationFrame(this.raf);
    useApp.setState({ run: { status: 'running', result: null }, modal: null });
    this.sim = this.build();
    this.evalStarted = false;
    this.publish();
    useSim.setState({ running: true });
    this.lastFrame = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Score the current design instantly without animating. */
  skipToResult(): void {
    const ch = this.challenge();
    if (!ch) return;
    this.pause();
    const result = evaluateChallenge(ch, useDesign.getState().getDesign());
    this.finish(ch, result);
  }

  private cancelRun(message: string): void {
    cancelAnimationFrame(this.raf);
    useSim.setState({ running: false });
    this.sim = this.build();
    this.evalStarted = false;
    useApp.setState({ run: { status: 'idle', result: null } });
    this.publish();
    useApp.getState().toast(message, 'warn');
  }

  private finish(ch: Challenge, result: ChallengeResult): void {
    cancelAnimationFrame(this.raf);
    useSim.setState({ running: false });
    useApp.setState({ run: { status: 'done', result }, modal: 'result' });
    if (result.passed) useApp.getState().recordStars(ch.id, result.stars);
  }
}

export const controller = new Controller();

/** Add a component, applying the current challenge's fixed physics. Returns null if not allowed. */
export function addComponent(kind: ComponentKind, position: { x: number; y: number }): string | null {
  const ch = controller.challenge();
  if (ch && kind === 'client') {
    useApp.getState().toast('Traffic is part of the challenge — you cannot add more users.', 'warn');
    return null;
  }
  return useDesign.getState().addNode(kind, position, ch ? physicsFor(ch, kind) : {});
}
