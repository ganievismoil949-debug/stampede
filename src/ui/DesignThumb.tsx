// A tiny static drawing of a design, for template and level cards.
import { KINDS } from '../engine/catalog';
import type { Design } from '../engine/types';

const W = 220;
const H = 96;

export function DesignThumb({ design, className }: { design: Design; className?: string }) {
  const nodes = design.nodes;
  if (!nodes.length) {
    return (
      <svg viewBox="0 0 400 180" className={className} aria-hidden="true">
        <rect x="140" y="62" width="120" height="56" rx="12" fill="none" stroke="rgba(148,163,184,0.35)" strokeDasharray="6 5" strokeWidth="2" />
        <path d="M200 78v24M188 90h24" stroke="rgba(148,163,184,0.5)" strokeWidth="2.5" strokeLinecap="round" />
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
            stroke={s.kind === 'queue' ? 'rgba(45,212,191,0.55)' : 'rgba(125,211,252,0.45)'}
            strokeWidth={6}
          />
        );
      })}
      {nodes.map((n) => {
        const accent = KINDS[n.kind]?.accent ?? '#94a3b8';
        return (
          <g key={n.id}>
            <rect x={n.x} y={n.y} width={W} height={H} rx={18} fill="#111827" stroke={accent} strokeOpacity={0.55} strokeWidth={4} />
            <rect x={n.x + 16} y={n.y + 22} width={52} height={52} rx={12} fill={accent} fillOpacity={0.28} />
            <rect x={n.x + 84} y={n.y + 30} width={110} height={12} rx={6} fill="rgba(255,255,255,0.55)" />
            <rect x={n.x + 84} y={n.y + 54} width={74} height={10} rx={5} fill="rgba(255,255,255,0.2)" />
          </g>
        );
      })}
    </svg>
  );
}
