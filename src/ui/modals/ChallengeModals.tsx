// The campaign: level select, level brief and the scored result.
import { ArrowRight, CircleCheck, CircleX, GraduationCap, Lightbulb, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { CHALLENGES, type Challenge, getChallenge } from '../../content/challenges';
import { fmtClock, fmtMoney, fmtMs, fmtNum, fmtPct } from '../../lib/format';
import { load } from '../../lib/storage';
import { controller } from '../../sim/controller';
import { useApp } from '../../store/appStore';
import { useDesign } from '../../store/designStore';
import { formatMetric } from '../ChallengeHud';
import { DesignThumb } from '../DesignThumb';
import { Badge, Button, Modal, Stars, cx } from '../primitives';

const DIFFICULTY_TONE: Record<Challenge['difficulty'], string> = {
  Easy: 'emerald',
  Medium: 'cyan',
  Hard: 'amber',
  Expert: 'rose',
};

export function ChallengesModal() {
  const close = useApp((s) => s.closeModal);
  const progress = useApp((s) => s.progress);
  const current = useApp((s) => (s.mode === 'challenge' ? s.challengeId : null));
  const total = CHALLENGES.reduce((a, c) => a + (progress[c.id] ?? 0), 0);
  const nextUp = CHALLENGES.find((c) => !progress[c.id])?.id;

  return (
    <Modal
      open
      onClose={close}
      width="max-w-6xl"
      title={
        <span className="flex items-center gap-2">
          <Trophy size={18} className="text-amber-300" /> Challenges
        </span>
      }
      subtitle="Nine incidents from real life, from your first load balancer to designing a URL shortener. Hardware is fixed — you win with architecture."
    >
      <div className="px-6 pb-6 pt-4">
        <div className="mb-4 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
            <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-rose-400" style={{ width: `${(total / (CHALLENGES.length * 3)) * 100}%` }} />
          </div>
          <span className="font-mono text-sm text-amber-200">
            {total} / {CHALLENGES.length * 3} ★
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {CHALLENGES.map((ch, i) => {
            const stars = progress[ch.id] ?? 0;
            const hasWip = !!load(`challenge:${ch.id}`, null);
            return (
              <div
                key={ch.id}
                className={cx(
                  'group flex flex-col rounded-xl border bg-white/[0.02] p-3.5 transition-colors hover:border-white/20 hover:bg-white/[0.04]',
                  ch.id === nextUp ? 'border-cyan-400/40' : 'border-white/[0.08]',
                  ch.id === current && 'ring-1 ring-violet-400/50',
                )}
              >
                <div className="relative mb-3 overflow-hidden rounded-lg border border-white/[0.06] bg-black/30">
                  <DesignThumb design={ch.start} className="h-24 w-full opacity-80 transition-opacity group-hover:opacity-100" />
                  <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-md bg-black/60 font-mono text-xs font-semibold text-white">{i + 1}</span>
                  {ch.id === nextUp && (
                    <span className="absolute right-2 top-2 rounded-md bg-cyan-400/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-950">Next up</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-white">{ch.title}</h3>
                  <Stars count={stars} size={13} />
                </div>
                <p className="mt-1 text-[12.5px] leading-snug text-slate-400">{ch.teaser}</p>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  <Badge tone={DIFFICULTY_TONE[ch.difficulty]}>{ch.difficulty}</Badge>
                  {ch.concepts.slice(0, 3).map((c) => (
                    <Badge key={c}>{c}</Badge>
                  ))}
                </div>
                <div className="mt-auto flex items-center gap-2 pt-3">
                  <Button
                    variant={ch.id === nextUp || ch.id === current ? 'primary' : 'secondary'}
                    size="sm"
                    className="flex-1"
                    onClick={() => controller.enterChallenge(ch.id)}
                  >
                    {ch.id === current ? 'Back to it' : hasWip ? 'Continue' : stars ? 'Play again' : 'Play'} <ArrowRight size={13} />
                  </Button>
                  {hasWip && (
                    <Button variant="ghost" size="sm" title="Start from the original design" onClick={() => controller.enterChallenge(ch.id, { fresh: true })}>
                      <RotateCcw size={13} /> Restart
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

export function BriefModal() {
  const close = useApp((s) => s.closeModal);
  const openModal = useApp((s) => s.openModal);
  const id = useApp((s) => s.challengeId);
  const ch = getChallenge(id);
  if (!ch) return null;
  const idx = CHALLENGES.indexOf(ch);
  const incidents = ch.events.filter((e) => e.type !== 'message').length;
  return (
    <Modal
      open
      onClose={close}
      width="max-w-xl"
      title={
        <span>
          <span className="mr-2 font-mono text-slate-500">#{idx + 1}</span>
          {ch.title}
        </span>
      }
      subtitle={
        <span className="flex flex-wrap items-center gap-1">
          <Badge tone={DIFFICULTY_TONE[ch.difficulty]}>{ch.difficulty}</Badge>
          {ch.concepts.map((c) => (
            <Badge key={c}>{c}</Badge>
          ))}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => openModal('challenges')}>
            All levels
          </Button>
          <Button variant="primary" onClick={close}>
            Start building <ArrowRight size={14} />
          </Button>
        </>
      }
    >
      <div className="space-y-4 px-6 py-5">
        <div className="space-y-2.5 text-[14px] leading-relaxed text-slate-300">
          {ch.brief.map((b) => (
            <p key={b}>{b}</p>
          ))}
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-black/20 p-3.5">
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">To pass</div>
          <ul className="space-y-1.5">
            {ch.objectives
              .filter((o) => !o.bonus)
              .map((o) => (
                <li key={o.id} className="flex items-center gap-2 text-[13px] text-slate-200">
                  <CircleCheck size={14} className="text-cyan-300" /> {o.label}
                </li>
              ))}
          </ul>
          <div className="mb-2 mt-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-amber-300/80">For extra stars</div>
          <ul className="space-y-1.5">
            {ch.objectives
              .filter((o) => o.bonus)
              .map((o) => (
                <li key={o.id} className="flex items-center gap-2 text-[13px] text-slate-300">
                  <span className="text-amber-300">★</span> {o.label}
                </li>
              ))}
          </ul>
        </div>
        <p className="text-[12px] leading-snug text-slate-500">
          The test runs {fmtClock(ch.duration)} of simulated time; scoring starts after {fmtClock(ch.warmup)} of warm-up.
          {incidents > 0 && ` ${incidents === 1 ? 'One incident is' : `${incidents} incidents are`} scheduled during the test — see the red marks on the timeline.`}
        </p>
      </div>
    </Modal>
  );
}

export function ResultModal() {
  const close = useApp((s) => s.closeModal);
  const run = useApp((s) => s.run);
  const best = useApp((s) => (s.challengeId ? (s.progress[s.challengeId] ?? 0) : 0));
  const ch = getChallenge(run.result?.challengeId);
  if (!ch || !run.result) return null;
  const r = run.result;
  const idx = CHALLENGES.indexOf(ch);
  const next = CHALLENGES[idx + 1];
  const s = r.summary;

  const loadSolution = () => {
    useDesign.getState().loadDesign(ch.solution);
    controller.reset();
    close();
    useApp.getState().toast('Reference solution loaded. Study it, then press Run test. Ctrl+Z brings your design back.', 'info');
  };

  return (
    <Modal
      open
      onClose={close}
      width="max-w-xl"
      footer={
        r.passed ? (
          <>
            {r.stars < 3 && (
              <Button variant="ghost" onClick={close}>
                <RotateCcw size={14} /> Go for {r.stars + 1}★
              </Button>
            )}
            <Button variant="secondary" onClick={() => useApp.getState().openModal('challenges')}>
              All levels
            </Button>
            {next ? (
              <Button variant="primary" onClick={() => controller.enterChallenge(next.id)}>
                Next: {next.title} <ArrowRight size={14} />
              </Button>
            ) : (
              <Button variant="primary" onClick={() => controller.openSandbox()}>
                <Sparkles size={14} /> Open the sandbox
              </Button>
            )}
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={loadSolution}>
              Show a reference solution
            </Button>
            <Button variant="primary" onClick={close}>
              Keep building
            </Button>
          </>
        )
      }
    >
      <div className="px-6 pb-5 pt-7 text-center">
        <div
          className={cx(
            'mx-auto flex h-14 w-14 items-center justify-center rounded-2xl',
            r.passed ? 'bg-gradient-to-br from-amber-300/25 to-rose-400/20 text-amber-200' : 'bg-rose-500/15 text-rose-300',
          )}
        >
          {r.passed ? <Trophy size={28} /> : <CircleX size={28} />}
        </div>
        <h2 className="mt-3 text-xl font-semibold text-white">{r.passed ? (r.stars === 3 ? 'Flawless.' : 'Level passed!') : 'Not quite.'}</h2>
        <p className="mt-1 text-sm text-slate-400">
          {r.passed
            ? r.stars === 3
              ? 'Every objective met, including both bonuses.'
              : 'You met the requirements. Can you also hit the bonus objectives?'
            : 'Your system did not meet the requirements under test. Check the charts and events to see what broke.'}
        </p>
        {r.passed && (
          <div className="mt-4 flex justify-center gap-2">
            {[0, 1, 2].map((i) => (
              <span key={i} className={cx('text-4xl', i < r.stars ? 'anim-star text-amber-300 drop-shadow-[0_0_12px_rgba(252,211,77,0.6)]' : 'text-white/10')} style={{ animationDelay: `${i * 160}ms` }}>
                ★
              </span>
            ))}
          </div>
        )}
        {best > r.stars && <p className="mt-2 text-xs text-slate-500">Your best on this level is still {best}★.</p>}
      </div>

      <div className="px-6 pb-5">
        <div className="overflow-hidden rounded-xl border border-white/[0.08]">
          {r.results.map((x) => (
            <div key={x.objective.id} className="flex items-center gap-2.5 border-b border-white/[0.05] px-3.5 py-2 text-[13px] last:border-b-0">
              {x.pass ? <CircleCheck size={15} className="shrink-0 text-emerald-400" /> : <CircleX size={15} className="shrink-0 text-rose-400" />}
              <span className="min-w-0 flex-1 text-slate-300">
                {x.objective.label}
                {x.objective.bonus && <span className="ml-1.5 text-amber-300/80">★</span>}
              </span>
              <span className={cx('font-mono text-[12px]', x.pass ? 'text-emerald-300' : 'text-rose-300')}>{formatMetric(x.objective.metric, x.value)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <Stat label="Requests" value={fmtNum(s.offered, 1)} />
          <Stat label="Served" value={fmtPct(s.offered ? s.ok / s.offered : 0)} />
          <Stat label="p99 latency" value={fmtMs(s.p99)} />
          <Stat label="Avg cost" value={`${fmtMoney(s.avgCost)}/mo`} />
        </div>
      </div>

      {r.passed ? (
        <div className="mx-6 mb-6 rounded-xl border border-violet-400/20 bg-violet-500/[0.07] p-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-300">
            <GraduationCap size={14} /> What you just learned
          </div>
          <div className="space-y-2 text-[13px] leading-relaxed text-slate-300">
            {ch.lesson.map((l) => (
              <p key={l}>{l}</p>
            ))}
          </div>
        </div>
      ) : (
        <div className="mx-6 mb-6 flex gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3.5 text-[13px] leading-snug text-amber-50/90">
          <Lightbulb size={16} className="mt-0.5 shrink-0 text-amber-300" />
          <span>
            Look for red boxes and the <b>Bottleneck</b> ribbon, read the tip in the inspector&apos;s Live tab, and open the hints panel on the right
            (click empty canvas). {ch.hints[0]}
          </span>
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-black/20 px-2 py-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[12px] text-slate-100">{value}</div>
    </div>
  );
}
