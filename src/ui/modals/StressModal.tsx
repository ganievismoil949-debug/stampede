// "Find the breaking point": sweep the load in a Web Worker and chart where the SLO breaks.
import { Crosshair, Flame, Gauge, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SweepPoint, SweepResult } from '../../engine/stress';
import type { SweepMessage, SweepRequest } from '../../engine/stress.worker';
import { fmtMoney, fmtMs, fmtPct, fmtRate } from '../../lib/format';
import { controller } from '../../sim/controller';
import { useApp } from '../../store/appStore';
import { useDesign } from '../../store/designStore';
import { Button, Modal, NumberField, cx } from '../primitives';

type Status = 'idle' | 'running' | 'done' | 'error';

export function StressModal() {
  const close = useApp((s) => s.closeModal);
  const nodeCount = useDesign((s) => s.nodes.length);
  const [p99, setP99] = useState(500);
  const [errPct, setErrPct] = useState(1);
  const [status, setStatus] = useState<Status>('idle');
  const [points, setPoints] = useState<SweepPoint[]>([]);
  const [total, setTotal] = useState(0);
  const [result, setResult] = useState<SweepResult | null>(null);
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const start = () => {
    worker.current?.terminate();
    setPoints([]);
    setResult(null);
    setError('');
    setStatus('running');
    const w = new Worker(new URL('../../engine/stress.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<SweepMessage>) => {
      const m = e.data;
      if (m.type === 'progress') {
        setTotal(m.total);
        setPoints((ps) => [...ps, m.point]);
      } else if (m.type === 'done') {
        setResult(m.result);
        setPoints(m.result.points);
        setStatus('done');
        w.terminate();
      } else {
        setError(m.message);
        setStatus('error');
        w.terminate();
      }
    };
    w.onerror = (e) => {
      setError(e.message || 'The worker crashed.');
      setStatus('error');
    };
    const req: SweepRequest = { design: controller.simDesign(), opts: { sloP99Ms: p99, sloErrorRate: errPct / 100, seed: 42 } };
    w.postMessage(req);
  };

  const focusNode = (id: string | null) => {
    if (!id) return;
    useDesign.getState().select(id);
    useApp.getState().setInspectorTab('live');
    close();
  };

  const tryLive = (m: number) => {
    controller.setLoad(m);
    controller.reset();
    controller.play();
    close();
    useApp.getState().toast(`Running at ×${m} traffic. Watch what breaks.`, 'info');
  };

  const fail = result?.firstFailing ?? null;
  const pass = result?.maxPassing ?? null;

  return (
    <Modal
      open
      onClose={close}
      width="max-w-3xl"
      title={
        <span className="flex items-center gap-2">
          <Gauge size={18} className="text-bad" /> Find the breaking point
        </span>
      }
      subtitle="Stampede re-runs your design at higher and higher traffic until it misses your service-level objective (SLO)."
    >
      <div className="space-y-4 px-6 py-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-fg-subtle">p99 latency must stay under</span>
            <NumberField className="w-32" value={p99} min={10} max={60000} integer suffix="ms" onCommit={setP99} label="p99 SLO" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-fg-subtle">Error rate must stay under</span>
            <NumberField className="w-28" value={errPct} min={0.01} max={50} suffix="%" onCommit={setErrPct} label="Error-rate SLO" />
          </label>
          <div className="flex-1" />
          <Button variant="primary" size="lg" onClick={start} disabled={status === 'running' || nodeCount === 0}>
            <Play size={15} /> {status === 'running' ? 'Testing…' : status === 'done' ? 'Run again' : 'Find it'}
          </Button>
        </div>

        <SweepChart points={points} sloP99={p99} running={status === 'running'} />

        {status === 'running' && (
          <div className="h-1 overflow-hidden rounded-full bg-fg/[0.07]">
            <div className="h-full bg-accent-solid transition-[width]" style={{ width: `${total ? Math.min(100, (points.length / total) * 100) : 4}%` }} />
          </div>
        )}
        {status === 'error' && <p className="text-sm text-bad">Something went wrong: {error}</p>}

        {status === 'done' && result && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-fg/[0.03] p-4">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ok">Handles up to</div>
              {pass ? (
                <>
                  <div className="mt-1 font-mono text-3xl font-semibold text-fg">×{pass.multiplier}</div>
                  <div className="mt-0.5 text-[12.5px] text-fg-subtle">
                    today&apos;s traffic — about {fmtRate(pass.offeredRps)} at p99 {fmtMs(pass.p99)}, {fmtMoney(pass.cost)}/mo
                  </div>
                </>
              ) : (
                <div className="mt-1 text-[13px] text-fg-muted">Not even ×{points[0]?.multiplier ?? 0.25} of today&apos;s traffic. Check the Design review tab first.</div>
              )}
            </div>
            <div className="rounded-xl border border-line bg-fg/[0.03] p-4">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-bad">First breaks at</div>
              {fail ? (
                <>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-3xl font-semibold text-fg">×{fail.multiplier}</span>
                    <span className="text-[12px] text-fg-subtle">
                      p99 {fmtMs(fail.p99)} · {fmtPct(fail.errorRate)} errors
                    </span>
                  </div>
                  {fail.bottleneckLabel && (
                    <div className="mt-1 text-[12.5px] text-fg-muted">
                      Bottleneck: <b className="text-fg">{fail.bottleneckLabel}</b> at {fmtPct(fail.bottleneckUtil, 0)} utilization
                    </div>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {fail.bottleneckId && (
                      <Button size="sm" variant="secondary" onClick={() => focusNode(fail.bottleneckId)}>
                        <Crosshair size={13} /> Show bottleneck
                      </Button>
                    )}
                    <Button size="sm" variant="danger" onClick={() => tryLive(fail.multiplier)}>
                      <Flame size={13} /> Watch it break live
                    </Button>
                  </div>
                </>
              ) : (
                <div className="mt-1 text-[13px] text-fg-muted">Nothing broke up to ×{points[points.length - 1]?.multiplier}. Your design may be over-provisioned — check the cost.</div>
              )}
            </div>
          </div>
        )}

        {points.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-fg/[0.07]">
            <table className="w-full text-left font-mono text-[11.5px]">
              <thead className="bg-fg/[0.03] font-sans text-[10.5px] uppercase tracking-wider text-fg-subtle">
                <tr>
                  <th className="px-3 py-1.5 font-semibold">Load</th>
                  <th className="px-3 py-1.5 font-semibold">Offered</th>
                  <th className="px-3 py-1.5 font-semibold">p99</th>
                  <th className="px-3 py-1.5 font-semibold">Errors</th>
                  <th className="px-3 py-1.5 font-semibold">Cost</th>
                  <th className="px-3 py-1.5 font-semibold">Busiest</th>
                </tr>
              </thead>
              <tbody>
                {points.map((pt) => (
                  <tr key={pt.multiplier} className={cx('border-t border-fg/[0.04]', pt.pass ? 'text-fg-muted' : 'text-bad')}>
                    <td className="px-3 py-1">×{pt.multiplier}</td>
                    <td className="px-3 py-1">{fmtRate(pt.offeredRps)}</td>
                    <td className="px-3 py-1">{fmtMs(pt.p99)}</td>
                    <td className="px-3 py-1">{fmtPct(pt.errorRate)}</td>
                    <td className="px-3 py-1">{fmtMoney(pt.cost)}</td>
                    <td className="truncate px-3 py-1 font-sans">
                      {pt.bottleneckLabel ?? '—'} <span className="font-mono text-fg-subtle">{pt.bottleneckLabel ? fmtPct(pt.bottleneckUtil, 0) : ''}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** p99 (log scale) against load multiplier (log scale), with the SLO line. */
function SweepChart({ points, sloP99, running }: { points: SweepPoint[]; sloP99: number; running: boolean }) {
  const W = 640;
  const H = 200;
  const L = 46;
  const B = 24;
  const maxM = Math.max(8, ...points.map((p) => p.multiplier));
  const minM = 0.25;
  const lat = points.map((p) => Math.max(1, p.p99));
  const yMin = 5;
  const yMax = Math.max(sloP99 * 4, ...lat, 100);
  const x = (m: number) => L + ((Math.log(m) - Math.log(minM)) / (Math.log(maxM) - Math.log(minM))) * (W - L - 12);
  const y = (ms: number) => 8 + (1 - (Math.log(Math.max(ms, yMin)) - Math.log(yMin)) / (Math.log(yMax) - Math.log(yMin))) * (H - B - 8);
  const xTicks = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 100].filter((m) => m <= maxM);
  const yTicks = [10, 30, 100, 300, 1000, 3000, 10000, 30000].filter((v) => v <= yMax && v >= yMin);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.multiplier).toFixed(1)},${y(Math.max(1, p.p99)).toFixed(1)}`).join('');

  return (
    <div className="rounded-xl border border-fg/[0.07] bg-inset p-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--fg)' }} strokeOpacity={0.07} />
            <text x={L - 6} y={y(v) + 3.5} textAnchor="end" className="fill-fg-subtle font-mono" fontSize={10}>
              {fmtMs(v)}
            </text>
          </g>
        ))}
        {xTicks.map((m) => (
          <text key={m} x={x(m)} y={H - 6} textAnchor="middle" className="fill-fg-subtle font-mono" fontSize={10}>
            ×{m}
          </text>
        ))}
        <line x1={x(1)} x2={x(1)} y1={8} y2={H - B} style={{ stroke: 'var(--accent)' }} strokeOpacity={0.5} strokeDasharray="2 4" />
        <text x={x(1) + 4} y={18} className="fill-accent/70" fontSize={10}>
          today
        </text>
        <line x1={L} x2={W - 8} y1={y(sloP99)} y2={y(sloP99)} style={{ stroke: 'var(--bad)' }} strokeOpacity={0.7} strokeDasharray="6 4" />
        <text x={W - 10} y={y(sloP99) - 5} textAnchor="end" className="fill-bad" fontSize={10}>
          SLO {fmtMs(sloP99)}
        </text>
        {points.length > 1 && <path d={line} fill="none" style={{ stroke: 'var(--chart-1)' }} strokeWidth={2.5} strokeLinejoin="round" />}
        {points.map((p) => (
          <circle key={p.multiplier} cx={x(p.multiplier)} cy={y(Math.max(1, p.p99))} r={4.5} style={{ fill: p.pass ? 'var(--chart-1)' : 'var(--bad)', stroke: 'var(--inset)' }} strokeWidth={2}>
            <title>
              ×{p.multiplier}: p99 {fmtMs(p.p99)}, errors {fmtPct(p.errorRate)}
            </title>
          </circle>
        ))}
        {!points.length && (
          <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-fg-subtle" fontSize={12}>
            {running ? 'Warming up the first run…' : 'Press “Find it” to start the sweep.'}
          </text>
        )}
      </svg>
    </div>
  );
}
