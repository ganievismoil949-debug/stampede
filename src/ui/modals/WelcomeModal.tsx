// First-visit welcome: what this is and where to start.
import { ArrowRight, Flame, Shapes, Trophy } from 'lucide-react';
import { CHALLENGES } from '../../content/challenges';
import { controller } from '../../sim/controller';
import { useApp } from '../../store/appStore';
import { Logo } from '../Logo';
import { Button, Modal } from '../primitives';

const POINTS = [
  { icon: Shapes, title: 'Build', text: 'Drag in load balancers, caches, queues, databases and 10 more real components. Connect them like a whiteboard.' },
  { icon: Flame, title: 'Stampede it', text: 'Run real traffic through it. Spike the load, crash a server, slow the database — and watch the failure spread.' },
  { icon: Trophy, title: 'Learn by fixing', text: '9 challenges based on real incidents teach caching, autoscaling, backpressure, CDNs and more. Earn up to 3 stars each.' },
];

export function WelcomeModal() {
  const close = useApp((s) => s.closeModal);
  const progress = useApp((s) => s.progress);
  const first = CHALLENGES.find((c) => !progress[c.id]) ?? CHALLENGES[0];
  return (
    <Modal open onClose={close} width="max-w-2xl">
      <div className="relative overflow-hidden px-8 pb-8 pt-10">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-cyan-500/25 via-violet-500/25 to-rose-500/25 blur-3xl" />
        <div className="relative text-center">
          <div className="mx-auto mb-4 w-fit">
            <Logo size={56} />
          </div>
          <h1 className="bg-gradient-to-r from-cyan-200 via-violet-200 to-rose-200 bg-clip-text text-4xl font-bold tracking-tight text-transparent">Stampede</h1>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-slate-300">
            Design distributed systems in your browser, then unleash a stampede of traffic and watch what breaks.
          </p>
        </div>
        <div className="relative mt-7 grid gap-3 sm:grid-cols-3">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
              <Icon size={18} className="text-cyan-300" />
              <div className="mt-2 text-[13.5px] font-semibold text-white">{title}</div>
              <p className="mt-1 text-[12px] leading-snug text-slate-400">{text}</p>
            </div>
          ))}
        </div>
        <div className="relative mt-7 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
          <Button variant="primary" size="lg" onClick={() => controller.enterChallenge(first.id)}>
            <Trophy size={16} /> Start the challenges
          </Button>
          <Button variant="secondary" size="lg" onClick={close}>
            Explore the sandbox <ArrowRight size={16} />
          </Button>
        </div>
        <p className="relative mt-4 text-center text-[11.5px] text-slate-500">Runs entirely in your browser. Nothing to install, nothing uploaded.</p>
      </div>
    </Modal>
  );
}
