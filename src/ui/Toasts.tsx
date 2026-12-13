import { CircleCheck, CircleX, Info, TriangleExclamationPoint } from 'lucide-react';
import { useApp } from '../store/appStore';
import { cx } from './primitives';

const ICONS = { info: Info, success: CircleCheck, warn: TriangleExclamationPoint, error: CircleX } as const;
const TONES = {
  info: 'text-accent',
  success: 'text-ok',
  warn: 'text-warn',
  error: 'text-bad',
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
            className="anim-pop pointer-events-auto flex w-full items-start gap-2.5 rounded-xl border border-line-strong bg-raised px-3.5 py-2.5 text-left text-[13px] leading-snug text-fg shadow-pop"
          >
            <Icon size={16} className={cx('mt-px shrink-0', TONES[t.kind])} />
            <span>{t.text}</span>
          </button>
        );
      })}
    </div>
  );
}
