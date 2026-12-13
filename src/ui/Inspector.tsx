// Right panel: configure, observe and learn about the selected component or connection.
import { ArrowRight, BookOpen, Bug, Copy, Eraser, HeartPulse, Lightbulb, Lock, Scissors, Skull, Snail, Trash, Zap } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { physicsFor } from '../content/challenges';
import { EDGE_PARAMS, KINDS, type ParamGroup, PHYSICS_KEYS, resolveEdgeParams, resolveNodeParams } from '../engine/catalog';
import type { ChaosAction, EdgeParams, NodeParams } from '../engine/types';
import type { AppEdge, AppNode } from '../lib/design';
import { fmtMoney, fmtMs, fmtNum, fmtPct, fmtRate, fmtSec } from '../lib/format';
import { controller } from '../sim/controller';
import { useApp } from '../store/appStore';
import { useDesign, useSelection } from '../store/designStore';
import { useSim } from '../store/simStore';
import { Sparkline } from './Charts';
import { KIND_ICONS } from './icons';
import { ParamControl } from './ParamControl';
import { Badge, Button, IconButton, Tabs, cx } from './primitives';

const GROUP_ORDER: ParamGroup[] = ['Traffic', 'Capacity', 'Scaling', 'Behavior', 'Reliability', 'Cost'];

export function Inspector() {
  const { node, edge } = useSelection();
  return (
    <aside className="flex h-full w-[320px] shrink-0 flex-col border-l border-white/[0.07] bg-panel/95">
      {node ? <NodeInspector key={node.id} node={node} /> : edge ? <EdgeInspector key={edge.id} edge={edge} /> : <Overview />}
    </aside>
  );
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-white/[0.06] px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Node
// ---------------------------------------------------------------------------

function NodeInspector({ node }: { node: AppNode }) {
  const def = KINDS[node.data.kind];
  const Icon = KIND_ICONS[node.data.kind];
  const tab = useApp((s) => s.inspectorTab);
  const setTab = useApp((s) => s.setInspectorTab);
  const live = useSim((s) => s.live);
  const status = useSim((s) => s.snapshot?.nodes[node.id]?.status);
  const { renameNode, removeNode, duplicateSelection } = useDesign.getState();

  return (
    <>
      <div className="border-b border-white/[0.07] px-4 pb-3 pt-3.5">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
            style={{ color: def.accent, background: `color-mix(in oklab, ${def.accent} 15%, transparent)`, borderColor: `color-mix(in oklab, ${def.accent} 30%, transparent)` }}
          >
            <Icon size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <input
              className="w-full truncate rounded bg-transparent px-1 -mx-1 text-[15px] font-semibold text-white outline-none hover:bg-white/[0.05] focus:bg-white/[0.07] disabled:hover:bg-transparent"
              value={node.data.label}
              disabled={node.data.locked}
              onChange={(e) => renameNode(node.id, e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              aria-label="Component name"
            />
            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
              {def.name}
              {node.data.locked && (
                <Badge>
                  <Lock size={9} /> locked
                </Badge>
              )}
              {live && status && <StatusBadge status={status} />}
            </div>
          </div>
          {!node.data.locked && (
            <div className="flex">
              <IconButton label="Duplicate (Ctrl+D)" onClick={() => duplicateSelection()}>
                <Copy size={15} />
              </IconButton>
              <IconButton label="Delete (Del)" onClick={() => removeNode(node.id)} className="hover:!text-rose-300">
                <Trash size={15} />
              </IconButton>
            </div>
          )}
        </div>
        <Tabs
          className="mt-3"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'configure', label: 'Configure' },
            { value: 'live', label: 'Live', badge: live ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> : undefined },
            { value: 'learn', label: 'Learn' },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'configure' && <NodeConfigure node={node} />}
        {tab === 'live' && <NodeLive node={node} />}
        {tab === 'learn' && <NodeLearn node={node} />}
      </div>
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    idle: ['Idle', 'slate'],
    ok: ['Healthy', 'emerald'],
    warn: ['Busy', 'amber'],
    hot: ['Overloaded', 'rose'],
    down: ['Down', 'rose'],
  };
  const [label, tone] = map[status] ?? map.idle;
  return <Badge tone={tone}>{label}</Badge>;
}

function NodeConfigure({ node }: { node: AppNode }) {
  const def = KINDS[node.data.kind];
  const p = useMemo(() => resolveNodeParams(node.data.kind, node.data.params), [node.data.kind, node.data.params]);
  const update = useDesign((s) => s.updateNodeParams);
  const challenge = useApp((s) => (s.mode === 'challenge' ? s.challengeId : null));
  const ch = challenge ? controller.challenge() : null;
  const fixed = useMemo(() => (ch ? new Set(Object.keys(physicsFor(ch, node.data.kind))) : null), [ch, node.data.kind]);

  const groups = GROUP_ORDER.map((g) => ({ g, specs: def.params.filter((s) => s.group === g && (!s.when || s.when(p))) })).filter((x) => x.specs.length);

  return (
    <>
      {node.data.locked && (
        <div className="mx-4 mt-3 flex gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-2.5 text-[11.5px] text-slate-400">
          <Lock size={14} className="mt-px shrink-0" />
          This component is part of the challenge and cannot be changed. Design around it.
        </div>
      )}
      {groups.map(({ g, specs }) => (
        <Section key={g} title={g}>
          {specs.map((spec) => {
            const isPhysics = !!ch && (PHYSICS_KEYS.includes(spec.key) || fixed?.has(spec.key));
            return (
              <ParamControl
                key={spec.key}
                spec={spec}
                value={p[spec.key] as number | string | boolean}
                disabled={node.data.locked}
                lockedReason={isPhysics ? 'Fixed in this challenge: you cannot buy faster hardware, only better architecture.' : undefined}
                onChange={(v) => update(node.id, { [spec.key]: v } as Partial<NodeParams>)}
              />
            );
          })}
        </Section>
      ))}
      {!ch && <ChaosPanel node={node} />}
    </>
  );
}

function ChaosPanel({ node }: { node: AppNode }) {
  const def = KINDS[node.data.kind];
  const stats = useSim((s) => s.snapshot?.nodes[node.id]);
  if (node.data.kind === 'client') return null;
  const act = (a: ChaosAction) => controller.chaos(node.id, a);
  return (
    <Section title="Chaos — break it on purpose">
      <div className="grid grid-cols-2 gap-1.5">
        <Button size="sm" variant="danger" onClick={() => act('crash')}>
          <Skull size={13} /> Crash
        </Button>
        {def.scalable && (
          <Button size="sm" variant="danger" onClick={() => act('killInstance')}>
            <Zap size={13} /> Kill instance
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => act('slow')}>
          <Snail size={13} /> {stats?.slowed ? 'Un-slow' : 'Slow ×5'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => act('errors')}>
          <Bug size={13} /> {stats?.injectedErrors ? 'Stop errors' : '30% errors'}
        </Button>
        {def.routing === 'cache' && (
          <Button size="sm" variant="secondary" onClick={() => act('flush')}>
            <Eraser size={13} /> Flush cache
          </Button>
        )}
        <Button size="sm" variant="success" onClick={() => act('restore')} title="Undo all chaos on this component">
          <HeartPulse size={13} /> Restore
        </Button>
      </div>
      <p className="mt-2 text-[11px] leading-snug text-slate-500">Chaos applies to the running simulation. Start it with Space and watch the failure spread.</p>
    </Section>
  );
}

function NodeLive({ node }: { node: AppNode }) {
  const stats = useSim((s) => s.snapshot?.nodes[node.id]);
  const live = useSim((s) => s.live);
  useSim((s) => s.t); // refresh history with every publish
  const source = useSim((s) => s.snapshot?.global.sources.find((x) => x.id === node.id));
  const hist = controller.nodeHistory(node.id);
  const isClient = node.data.kind === 'client';
  const ch = useApp((s) => s.mode === 'challenge');

  if (!live || !stats) {
    return (
      <div className="p-6 text-center text-sm text-slate-400">
        <p>No data yet.</p>
        <p className="mt-1 text-slate-500">
          Press <span className="rounded border border-white/15 px-1 font-mono text-[11px]">Space</span> to start the simulation.
        </p>
      </div>
    );
  }

  const rows: [string, string, boolean?][] = isClient
    ? [
        ['Sending', fmtRate(stats.rpsIn)],
        ['Succeeding', fmtRate(source?.okRps ?? stats.rpsOk)],
        ['Error rate', fmtPct(source?.errorRate ?? stats.failProb), (source?.errorRate ?? 0) > 0.01],
        ['p50 latency', fmtMs(source?.p50 ?? 0)],
        ['p95 latency', fmtMs(source?.p95 ?? 0)],
        ['p99 latency', fmtMs(source?.p99 ?? 0)],
      ]
    : [
        ['Arriving', `${fmtRate(stats.rpsIn)}`],
        ['Reads / writes', `${fmtNum(stats.readRps)} / ${fmtNum(stats.writeRps)}`],
        ['Utilization', fmtPct(stats.util, 0), stats.util > 0.9],
        ['Capacity', fmtRate(stats.capacity)],
        ['Time here', fmtMs(stats.ownMs)],
        ['Response (incl. calls)', fmtMs(stats.respMs)],
        ['Failing here', fmtRate(stats.rpsFailed), stats.rpsFailed > 0.5],
        ['Error rate (incl. downstream)', fmtPct(stats.failProb), stats.failProb > 0.01],
        ...(stats.queue >= 1 ? ([['Waiting in queue', fmtNum(stats.queue)]] as [string, string][]) : []),
        ...(KINDS[node.data.kind].scalable ? ([['Instances', `${stats.instances}${stats.starting ? ` (+${stats.starting} starting)` : ''}`]] as [string, string][]) : []),
        ...(stats.hitRate !== undefined ? ([['Hit rate', fmtPct(stats.hitRate)]] as [string, string][]) : []),
        ...(stats.backlog !== undefined ? ([['Backlog', fmtNum(stats.backlog)]] as [string, string][]) : []),
        ...(stats.lagSec !== undefined ? ([['Lag', fmtSec(stats.lagSec)]] as [string, string][]) : []),
        ...(stats.publishRps !== undefined ? ([['Published / consumed', `${fmtRate(stats.publishRps)} / ${fmtRate(stats.consumeRps ?? 0)}`]] as [string, string][]) : []),
        ...(stats.dlq ? ([['Dead-lettered', fmtNum(stats.dlq), true]] as [string, string, boolean][]) : []),
        ...(stats.coldStartPct !== undefined ? ([['Cold starts', fmtPct(stats.coldStartPct)]] as [string, string][]) : []),
        ...(stats.replicasUp !== undefined ? ([['Replicas up', String(stats.replicasUp)]] as [string, string][]) : []),
        ['Cost', `${fmtMoney(stats.costPerMonth)}/mo`],
      ];

  return (
    <>
      <div className="px-4 pt-3">
        <div
          className={cx(
            'flex gap-2 rounded-lg border p-2.5 text-[12px] leading-snug',
            stats.status === 'hot' || stats.status === 'down'
              ? 'border-rose-400/30 bg-rose-500/10 text-rose-100'
              : stats.status === 'warn'
                ? 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                : 'border-white/10 bg-white/[0.03] text-slate-300',
          )}
        >
          <Lightbulb size={14} className="mt-px shrink-0 opacity-80" />
          <span>{stats.insight}</span>
        </div>
      </div>
      <Section title="Right now">
        <dl className="divide-y divide-white/[0.05]">
          {rows.map(([k, v, bad]) => (
            <div key={k} className="flex items-center justify-between py-1.5 text-[12px]">
              <dt className="text-slate-400">{k}</dt>
              <dd className={cx('font-mono tabular-nums', bad ? 'text-rose-300' : 'text-slate-100')}>{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {hist.length > 1 && (
        <Section title="Last 3 minutes">
          <div className="space-y-3">
            <Sparkline label={isClient ? 'Requests/s' : 'Arrivals/s'} values={hist.map((h) => h.rps)} color="#38bdf8" format={fmtRate} />
            {!isClient && <Sparkline label="Utilization" values={hist.map((h) => h.util)} color="#a78bfa" format={(v) => fmtPct(v, 0)} danger={1} />}
            <Sparkline label="Response time" values={hist.map((h) => h.respMs)} color="#fbbf24" format={fmtMs} />
            <Sparkline label="Error rate" values={hist.map((h) => h.errRate)} color="#fb7185" format={(v) => fmtPct(v)} />
          </div>
        </Section>
      )}
      {!ch && <ChaosPanel node={node} />}
    </>
  );
}

function NodeLearn({ node }: { node: AppNode }) {
  const def = KINDS[node.data.kind];
  return (
    <div className="space-y-4 px-4 py-4 text-[12.5px] leading-relaxed text-slate-300">
      <div>
        <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          <BookOpen size={12} /> What it is
        </div>
        <p>{def.docs.what}</p>
        <p className="mt-1.5 text-[11.5px] text-slate-500">Examples: {def.examples}</p>
      </div>
      <div>
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Why use it</div>
        <p>{def.docs.why}</p>
      </div>
      <div>
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Numbers to know</div>
        <ul className="space-y-1">
          {def.docs.numbers.map((n) => (
            <li key={n} className="flex gap-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-cyan-400" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Common pitfalls</div>
        <ul className="space-y-1">
          {def.docs.pitfalls.map((n) => (
            <li key={n} className="flex gap-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-rose-400" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Edge
// ---------------------------------------------------------------------------

function EdgeInspector({ edge }: { edge: AppEdge }) {
  const src = useDesign((s) => s.nodes.find((n) => n.id === edge.source));
  const tgt = useDesign((s) => s.nodes.find((n) => n.id === edge.target));
  const update = useDesign((s) => s.updateEdgeParams);
  const remove = useDesign((s) => s.removeEdge);
  const stats = useSim((s) => s.snapshot?.edges[edge.id]);
  const live = useSim((s) => s.live);
  const challengeMode = useApp((s) => s.mode === 'challenge');
  if (!src || !tgt) return null;
  const p = resolveEdgeParams(edge.data?.params, src.data.kind, tgt.data.kind);
  const srcDef = KINDS[src.data.kind];
  const fromQueue = src.data.kind === 'queue';
  const fromClient = src.data.kind === 'client';
  const lockedLatency = challengeMode && (fromClient || src.data.kind === 'cdn');

  const visible = EDGE_PARAMS.filter((spec) => {
    if (fromQueue) return spec.key === 'latencyMs';
    if (spec.key === 'weight') return srcDef.routing === 'split' || srcDef.routing === 'source';
    if (spec.key === 'calls') return srcDef.routing === 'fanout';
    if (spec.key === 'optional') return srcDef.routing === 'fanout';
    return true;
  });

  return (
    <>
      <div className="border-b border-white/[0.07] px-4 pb-3 pt-3.5">
        <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">{fromQueue ? 'Message delivery' : 'Connection'}</div>
        <div className="mt-1 flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[14px] font-semibold text-white">
            <span className="truncate">{src.data.label}</span>
            <ArrowRight size={14} className="shrink-0 text-slate-500" />
            <span className="truncate">{tgt.data.label}</span>
          </div>
          <IconButton label="Delete connection" onClick={() => remove(edge.id)} className="hover:!text-rose-300">
            <Trash size={15} />
          </IconButton>
        </div>
        <p className="mt-1 text-[11.5px] leading-snug text-slate-500">
          {fromQueue
            ? `${tgt.data.label} pulls messages from ${src.data.label} as fast as it can process them.`
            : srcDef.routing === 'fanout'
              ? `${src.data.label} calls ${tgt.data.label} while handling each matching request.`
              : `${src.data.label} sends requests to ${tgt.data.label}.`}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {live && stats && (
          <Section title="Live">
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[11.5px]">
              <LiveTile label="Calls / s" value={fmtRate(stats.baseRps)} />
              <LiveTile label="Attempts / s" value={fmtRate(stats.rps)} warn={stats.amplification > 1.2} />
              <LiveTile label="Failed" value={fmtPct(stats.failRate)} warn={stats.failRate > 0.01} />
              <LiveTile label="Timed out" value={fmtPct(stats.timeoutRate)} warn={stats.timeoutRate > 0.01} />
              <LiveTile label="Retry amplification" value={`×${stats.amplification.toFixed(2)}`} warn={stats.amplification > 1.2} />
              <LiveTile label="Circuit" value={stats.circuit} warn={stats.circuit === 'open'} />
            </div>
          </Section>
        )}
        <Section title="Policy">
          {visible.map((spec) => (
            <ParamControl
              key={spec.key}
              spec={spec}
              value={p[spec.key] as number | string | boolean}
              lockedReason={spec.key === 'latencyMs' && lockedLatency ? 'The speed of light is fixed in this challenge.' : undefined}
              onChange={(v) => update(edge.id, { [spec.key]: v } as Partial<EdgeParams>)}
            />
          ))}
        </Section>
        {!challengeMode && !fromQueue && (
          <Section title="Chaos">
            <Button
              size="sm"
              variant={stats?.partitioned ? 'success' : 'danger'}
              onClick={() => controller.edgeChaos(edge.id, stats?.partitioned ? 'heal' : 'partition')}
            >
              <Scissors size={13} /> {stats?.partitioned ? 'Heal network' : 'Partition network'}
            </Button>
            <p className="mt-2 text-[11px] leading-snug text-slate-500">
              A partition makes calls hang until they time out — usually worse than a clean failure.
            </p>
          </Section>
        )}
      </div>
    </>
  );
}

function LiveTile({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-md border border-white/[0.06] bg-black/20 px-2 py-1.5">
      <div className="font-sans text-[10px] text-slate-500">{label}</div>
      <div className={warn ? 'text-amber-300' : 'text-slate-100'}>{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Nothing selected
// ---------------------------------------------------------------------------

function Overview() {
  const mode = useApp((s) => s.mode);
  return mode === 'challenge' ? <ChallengeOverview /> : <SandboxOverview />;
}

function SandboxOverview() {
  const name = useDesign((s) => s.name);
  const setName = useDesign((s) => s.setName);
  const nodeCount = useDesign((s) => s.nodes.length);
  const edgeCount = useDesign((s) => s.edges.length);
  const snapshot = useSim((s) => (s.live ? s.snapshot : null));
  const bottleneck = useDesign((s) => s.nodes.find((n) => n.id === snapshot?.global.bottleneckId));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="border-b border-white/[0.07] px-4 pb-4 pt-3.5">
        <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Design</div>
        <input
          className="-mx-1 mt-1 w-full rounded bg-transparent px-1 text-[15px] font-semibold text-white outline-none hover:bg-white/[0.05] focus:bg-white/[0.07]"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label="Design name"
        />
        <div className="mt-1 text-[12px] text-slate-500">
          {nodeCount} components · {edgeCount} connections
        </div>
      </div>
      {snapshot && (
        <Section title="Right now">
          <div className="space-y-1.5 text-[12px]">
            <Row k="Throughput" v={fmtRate(snapshot.global.okRps)} />
            <Row k="Error rate" v={fmtPct(snapshot.global.errorRate)} bad={snapshot.global.errorRate > 0.01} />
            <Row k="p99 latency" v={fmtMs(snapshot.global.p99)} />
            <Row k="Run rate" v={`${fmtMoney(snapshot.global.costPerMonth)}/mo`} />
            {bottleneck && <Row k="Busiest component" v={bottleneck.data.label} />}
          </div>
        </Section>
      )}
      <Section title="How to play">
        <ol className="space-y-2.5 text-[12.5px] leading-snug text-slate-300">
          {[
            ['Build', 'Drag components in and connect them. Click anything to configure it.'],
            ['Run', 'Press Space. Requests flow as particles; red ones are failing.'],
            ['Stress', 'Push the Load slider or hit Spike. Watch the hockey stick in latency.'],
            ['Break', 'Select a component and crash it, slow it or flush it. Does your design survive?'],
            ['Improve', 'Read the insight on overloaded boxes, check Review, then fix and re-run.'],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-2.5">
              <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.07] font-mono text-[10px] text-slate-300">{i + 1}</span>
              <span>
                <span className="font-semibold text-white">{t}.</span> {d}
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}

function Row({ k, v, bad }: { k: string; v: string; bad?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-400">{k}</span>
      <span className={cx('font-mono', bad ? 'text-rose-300' : 'text-slate-100')}>{v}</span>
    </div>
  );
}

function ChallengeOverview() {
  const ch = controller.challenge();
  const [shown, setShown] = useState(0);
  if (!ch) return null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="border-b border-white/[0.07] px-4 pb-4 pt-3.5">
        <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">Challenge · {ch.difficulty}</div>
        <h2 className="mt-1 text-[16px] font-semibold text-white">{ch.title}</h2>
        <div className="mt-2 space-y-2 text-[12.5px] leading-relaxed text-slate-300">
          {ch.brief.map((b) => (
            <p key={b}>{b}</p>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1">
          {ch.concepts.map((c) => (
            <Badge key={c} tone="violet">
              {c}
            </Badge>
          ))}
        </div>
      </div>
      <Section title={`Hints (${shown}/${ch.hints.length})`}>
        <div className="space-y-2">
          {ch.hints.slice(0, shown).map((h, i) => (
            <div key={h} className="flex gap-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-2.5 text-[12px] leading-snug text-amber-50/90">
              <span className="font-mono text-[10px] text-amber-300">{i + 1}</span>
              {h}
            </div>
          ))}
          {shown < ch.hints.length && (
            <Button size="sm" variant="ghost" onClick={() => setShown(shown + 1)}>
              <Lightbulb size={13} /> {shown === 0 ? 'Show a hint' : 'Another hint'}
            </Button>
          )}
        </div>
      </Section>
      <Section title="Tips">
        <p className="text-[12px] leading-snug text-slate-400">
          Hardware numbers are fixed in challenges — win with architecture. Select a component to change its instances, add caches, queues, replicas or
          timeouts. Then press <span className="font-semibold text-slate-200">Run test</span>.
        </p>
      </Section>
    </div>
  );
}
