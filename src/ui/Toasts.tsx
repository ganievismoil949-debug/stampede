import { CircleCheck, CircleX, Info, TriangleExclamationPoint } from 'lucide-react';
import { useApp } from '../store/appStore';
import { cx } from './primitives';

const ICONS = { info: Info, success: CircleCheck, warn: TriangleExclamationPoint, error: CircleX } as const;
const TONES = {
  info: 'border-sky-400/25 text-sky-100',
  success: 'border-emerald-400/30 text-emerald-100',
  warn: 'border-amber-400/30 text-amber-100',
  error: 'border-rose-400/35 text-rose-100',
} as const;

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed left-1/2 top-[68px] z-[60] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.kind];
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            className={cx(
              'anim-pop pointer-events-auto flex w-full items-start gap-2.5 rounded-xl border bg-[#0d1322]/95 px-3.5 py-2.5 text-left text-[13px] leading-snug shadow-xl shadow-black/50 backdrop-blur',
              TONES[t.kind],
            )}
          >
            <Icon size={16} className="mt-px shrink-0" />
            <span>{t.text}</span>
          </button>
        );
      })}
    </div>
  );
}
