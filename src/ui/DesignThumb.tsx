// A tiny static drawing of a design, for template and level cards.
import type { Design } from '../engine/types';

const W = 220;
const H = 96;

export function DesignThumb({ design, className }: { design: Design; className?: string }) {
  const nodes = design.nodes;
  if (!nodes.length) {
    return (
      <svg viewBox="0 0 400 180" className={className} aria-hidden="true">
        <rect x="140" y="62" width="120" height="56" rx="12" fill="none" strokeDasharray="6 5" strokeWidth="2" style={{ stroke: 'var(--fg-faint)' }} />
        <path d="M200 78v24M188 90h24" strokeWidth="2.5" strokeLinecap="round" style={{ stroke: 'var(--fg-subtle)' }} />
      </svg>
    );
  }
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + W));
  const maxY = Math.max(...nodes.map((n) => n.y + H));
  const pad = 60;
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return (
    <svg viewBox={vb} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {design.edges.map((e) => {
        const s = byId.get(e.source);
        const t = byId.get(e.target);
        if (!s || !t) return null;
        const x1 = s.x + W;
        const y1 = s.y + H / 2;
        const x2 = t.x;
        const y2 = t.y + H / 2;
        const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
        return (
          <path
            key={e.id}
            d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`}
            fill="none"
            strokeWidth={6}
            strokeDasharray={s.kind === 'queue' ? '12 10' : undefined}
            strokeOpacity={0.5}
            style={{ stroke: 'var(--accent)' }}
          />
        );
      })}
      {nodes.map((n) => (
        <g key={n.id}>
          <rect x={n.x} y={n.y} width={W} height={H} rx={18} strokeWidth={4} style={{ fill: 'var(--raised)', stroke: 'var(--line-strong)' }} />
          <rect x={n.x + 16} y={n.y + 22} width={52} height={52} rx={12} fillOpacity={0.12} style={{ fill: 'var(--fg)' }} />
          <rect x={n.x + 84} y={n.y + 30} width={110} height={12} rx={6} fillOpacity={0.5} style={{ fill: 'var(--fg)' }} />
          <rect x={n.x + 84} y={n.y + 54} width={74} height={10} rx={5} fillOpacity={0.2} style={{ fill: 'var(--fg)' }} />
        </g>
      ))}
    </svg>
  );
}
