// Starter architectures for the sandbox.
import { LayoutTemplate } from 'lucide-react';
import { TEMPLATES } from '../../content/templates';
import type { Design } from '../../engine/types';
import { controller } from '../../sim/controller';
import { useApp } from '../../store/appStore';
import { useDesign } from '../../store/designStore';
import { DesignThumb } from '../DesignThumb';
import { Badge, Modal } from '../primitives';

const BLANK: Design = { name: 'Untitled design', nodes: [], edges: [] };

export function TemplatesModal() {
  const close = useApp((s) => s.closeModal);

  const open = (d: Design) => {
    if (useApp.getState().mode === 'challenge') controller.openSandbox(d);
    else {
      useDesign.getState().loadDesign(d);
      controller.reset();
    }
    close();
    useApp
      .getState()
      .toast(d.nodes.length ? `Loaded “${d.name}”. Press Space to run it — Ctrl+Z undoes the switch.` : 'Blank canvas. Drag components in from the left.', 'success');
  };

  return (
    <Modal
      open
      onClose={close}
      width="max-w-5xl"
      title={
        <span className="flex items-center gap-2">
          <LayoutTemplate size={18} className="text-cyan-300" /> Start from a template
        </span>
      }
      subtitle="Each one is a realistic, working architecture. Run it, push the load, then start breaking things."
    >
      <div className="grid grid-cols-1 gap-3 p-6 sm:grid-cols-2 lg:grid-cols-4">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => open(t.design)}
            className="group flex flex-col rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left transition-colors hover:border-cyan-400/40 hover:bg-white/[0.04]"
          >
            <div className="mb-2.5 overflow-hidden rounded-lg border border-white/[0.06] bg-black/30">
              <DesignThumb design={t.design} className="h-28 w-full opacity-80 transition-opacity group-hover:opacity-100" />
            </div>
            <div className="text-[14px] font-semibold text-white">{t.name}</div>
            <p className="mt-1 text-[12px] leading-snug text-slate-400">{t.description}</p>
            <div className="mt-auto flex flex-wrap gap-1 pt-2.5">
              {t.tags.map((tag) => (
                <Badge key={tag}>{tag}</Badge>
              ))}
            </div>
          </button>
        ))}
        <button
          type="button"
          onClick={() => open(BLANK)}
          className="group flex flex-col rounded-xl border border-dashed border-white/15 p-3 text-left transition-colors hover:border-white/30 hover:bg-white/[0.03]"
        >
          <div className="mb-2.5 overflow-hidden rounded-lg bg-black/20">
            <DesignThumb design={BLANK} className="h-28 w-full" />
          </div>
          <div className="text-[14px] font-semibold text-white">Blank canvas</div>
          <p className="mt-1 text-[12px] leading-snug text-slate-400">Start from nothing and build your own design.</p>
        </button>
      </div>
    </Modal>
  );
}
