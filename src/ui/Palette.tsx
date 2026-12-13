// Component library: drag onto the canvas, or click to drop it in the middle.
// Collapses to a narrow icon rail to leave more room for the canvas.
import { useReactFlow } from '@xyflow/react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { DragEvent } from 'react';
import { CATEGORIES, KIND_ORDER, KINDS } from '../engine/catalog';
import type { ComponentKind } from '../engine/types';
import { addComponent } from '../sim/controller';
import { useApp } from '../store/appStore';
import { DRAG_MIME, NODE_H, NODE_W } from './canvasConfig';
import { KIND_ICONS } from './icons';
import { IconButton, cx } from './primitives';

export function Palette() {
  const { screenToFlowPosition } = useReactFlow();
  const challengeMode = useApp((s) => s.mode === 'challenge');
  const collapsed = useApp((s) => s.paletteCollapsed);
  const toggle = useApp((s) => s.togglePalette);

  const addCentered = (kind: ComponentKind) => {
    const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
    const center = pane ? { x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 };
    const p = screenToFlowPosition(center);
    const jitter = () => Math.round((Math.random() - 0.5) * 8) * 10;
    addComponent(kind, { x: Math.round((p.x - NODE_W / 2) / 10) * 10 + jitter(), y: Math.round((p.y - NODE_H / 2) / 10) * 10 + jitter() });
  };

  const onDragStart = (kind: ComponentKind) => (e: DragEvent) => {
    e.dataTransfer.setData(DRAG_MIME, kind);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const tile = (kind: ComponentKind, size: number) => {
    const def = KINDS[kind];
    const Icon = KIND_ICONS[kind];
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-md border"
        style={{
          width: size,
          height: size,
          color: def.accent,
          background: `color-mix(in oklab, ${def.accent} 13%, transparent)`,
          borderColor: `color-mix(in oklab, ${def.accent} 28%, transparent)`,
        }}
      >
        <Icon size={size > 30 ? 17 : 15} />
      </span>
    );
  };

  if (collapsed) {
    return (
      <aside className="flex h-full w-[60px] shrink-0 flex-col items-center border-r border-white/[0.07] bg-panel/95">
        <div className="flex h-11 items-center">
          <IconButton label="Show component names" onClick={toggle}>
            <PanelLeftOpen size={16} />
          </IconButton>
        </div>
        <div className="min-h-0 w-full flex-1 overflow-y-auto pb-3">
          {CATEGORIES.map((cat, ci) => (
            <div key={cat.id} className={cx('flex flex-col items-center gap-1 py-1.5', ci > 0 && 'border-t border-white/[0.06]')}>
              {KIND_ORDER.filter((k) => KINDS[k].category === cat.id).map((kind) => {
                const def = KINDS[kind];
                const disabled = challengeMode && kind === 'client';
                return (
                  <button
                    key={kind}
                    type="button"
                    draggable={!disabled}
                    disabled={disabled}
                    onDragStart={onDragStart(kind)}
                    onClick={() => addCentered(kind)}
                    title={`${def.name} — ${def.tagline}\nDrag onto the canvas or click to add.`}
                    aria-label={`Add ${def.name}`}
                    className="rounded-lg p-1 transition-colors hover:bg-white/[0.07] disabled:opacity-35 enabled:cursor-grab"
                  >
                    {tile(kind, 34)}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-white/[0.07] bg-panel/95">
      <div className="flex items-start gap-2 px-4 pb-2 pt-3">
        <div className="flex-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Components</h2>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">Drag onto the canvas or click to add.</p>
        </div>
        <IconButton label="Collapse to icons" onClick={toggle} className="-mr-2 -mt-1">
          <PanelLeftClose size={16} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2.5 pb-4">
        {CATEGORIES.map((cat) => (
          <div key={cat.id}>
            <div className="px-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-600">{cat.label}</div>
            <div className="space-y-0.5">
              {KIND_ORDER.filter((k) => KINDS[k].category === cat.id).map((kind) => {
                const def = KINDS[kind];
                const disabled = challengeMode && kind === 'client';
                return (
                  <button
                    key={kind}
                    type="button"
                    draggable={!disabled}
                    disabled={disabled}
                    onDragStart={onDragStart(kind)}
                    onClick={() => addCentered(kind)}
                    title={`${def.name}: ${def.tagline}\nExamples: ${def.examples}`}
                    className={cx(
                      'group flex w-full items-center gap-2.5 rounded-lg border border-transparent px-1.5 py-1.5 text-left transition-colors',
                      'hover:border-white/10 hover:bg-white/[0.05] active:cursor-grabbing disabled:opacity-35',
                      !disabled && 'cursor-grab',
                    )}
                  >
                    {tile(kind, 28)}
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-medium text-slate-200 group-hover:text-white">{def.name}</span>
                      <span className="block truncate text-[10.5px] text-slate-500">{def.tagline}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
