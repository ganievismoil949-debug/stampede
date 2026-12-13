// Keyboard shortcuts and a short explanation of the model behind the simulation.
import { BookOpen, GitBranch, Keyboard } from 'lucide-react';
import { REPO_URL } from '../../config';
import { useApp } from '../../store/appStore';
import { Kbd, Modal } from '../primitives';

const SHORTCUTS: [string[], string][] = [
  [['Space'], 'Run / pause the simulation'],
  [['R'], 'Reset the simulation clock'],
  [['F'], 'Fit the design to the screen'],
  [['Del'], 'Delete the selection'],
  [['Ctrl', 'D'], 'Duplicate the selected component'],
  [['Ctrl', 'Z'], 'Undo'],
  [['Ctrl', 'Shift', 'Z'], 'Redo'],
  [['Esc'], 'Deselect / close a dialog'],
  [['?'], 'This help'],
];

const MODEL: [string, string][] = [
  ['Queues, not guesses', 'Each component is an M/M/c queue: capacity per instance, service time and instance count give utilization, and waiting time comes from Erlang C. Past ~70% utilization latency curves up sharply — the “hockey stick”.'],
  ['Thread pools', 'A service holds a worker while it waits on its own calls. A slow dependency fills the pool and the service stops accepting work even though its CPU is idle.'],
  ['Retries and timeouts', 'Every retry is another request. Timeouts cap how long a caller waits; retries multiply load exactly when a dependency is struggling. Circuit breakers stop the bleeding.'],
  ['Caches and replicas', 'Hit rates warm up after a restart. Read replicas take reads; a primary failure triggers failover after a delay.'],
  ['Queues', 'Asynchronous work goes through a backlog. Consumers drain it at their own pace; lag and dead letters show when they cannot keep up.'],
  ['Deterministic', 'Runs are seeded: the same design and the same seed give exactly the same result, which is how challenges are scored fairly.'],
];

export function HelpModal() {
  const close = useApp((s) => s.closeModal);
  return (
    <Modal open onClose={close} width="max-w-3xl" title="How Stampede works" subtitle="Shortcuts, and the model behind the numbers.">
      <div className="grid gap-6 px-6 py-5 md:grid-cols-[240px_1fr]">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            <Keyboard size={13} /> Shortcuts
          </div>
          <ul className="space-y-1.5">
            {SHORTCUTS.map(([keys, what]) => (
              <li key={what} className="flex items-center justify-between gap-2 text-[12.5px] text-slate-300">
                <span>{what}</span>
                <span className="flex shrink-0 gap-0.5">
                  {keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 rounded-lg border border-white/[0.07] bg-black/20 p-3 text-[12px] leading-snug text-slate-400">
            <b className="text-slate-200">Reading the canvas.</b> Dots on a connection are requests; red dots are failures. A box glows amber when busy and
            red when overloaded. The <span className="text-rose-300">Bottleneck</span> ribbon marks the busiest component.
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
            <BookOpen size={13} /> The model
          </div>
          <dl className="space-y-3">
            {MODEL.map(([t, d]) => (
              <div key={t}>
                <dt className="text-[13px] font-semibold text-white">{t}</dt>
                <dd className="mt-0.5 text-[12.5px] leading-relaxed text-slate-400">{d}</dd>
              </div>
            ))}
          </dl>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-cyan-300 hover:text-cyan-200"
          >
            <GitBranch size={14} /> Source code, docs and issues
          </a>
        </div>
      </div>
    </Modal>
  );
}
