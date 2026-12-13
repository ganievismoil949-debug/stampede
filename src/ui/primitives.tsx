// Small, dependency-free UI building blocks.
import { X } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react';

export function cx(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-accent-solid text-on-accent border border-transparent shadow-sm hover:brightness-110',
  secondary: 'bg-fg/[0.06] text-fg border border-fg/10 hover:bg-fg/[0.1] hover:border-fg/20',
  ghost: 'text-fg-muted hover:bg-fg/[0.07] hover:text-fg border border-transparent',
  danger: 'bg-bad/15 text-bad border border-bad/30 hover:bg-bad/25',
  success: 'bg-ok/15 text-ok border border-ok/30 hover:bg-ok/25',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all select-none',
        'disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent',
        size === 'sm' && 'h-7 px-2.5 text-xs',
        size === 'md' && 'h-8 px-3 text-[13px]',
        size === 'lg' && 'h-11 px-5 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  active,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cx(
        'inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors',
        'disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent',
        active
          ? 'border-accent/40 bg-accent/15 text-accent'
          : 'border-transparent text-fg-muted hover:border-fg/10 hover:bg-fg/[0.07] hover:text-fg',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-fg/15 bg-fg/[0.06] px-1 font-mono text-[10px] text-fg-muted">
      {children}
    </kbd>
  );
}

export type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad';

const TONES: Record<Tone, string> = {
  neutral: 'bg-fg/[0.06] text-fg-muted border-fg/10',
  accent: 'bg-accent/10 text-accent border-accent/25',
  ok: 'bg-ok/10 text-ok border-ok/25',
  warn: 'bg-warn/10 text-warn border-warn/25',
  bad: 'bg-bad/10 text-bad border-bad/25',
};

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium', TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  width = 'max-w-2xl',
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  width?: string;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="anim-fade absolute inset-0 bg-backdrop backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={cx(
          'anim-pop relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-fg/10 bg-panel shadow-pop',
          width,
        )}
      >
        {(title || subtitle) && (
          <div className="flex items-start gap-3 border-b border-fg/[0.07] px-6 pb-4 pt-5">
            <div className="min-w-0 flex-1">
              {title && <h2 className="text-lg font-semibold tracking-tight text-fg">{title}</h2>}
              {subtitle && <p className="mt-1 text-sm text-fg-subtle">{subtitle}</p>}
            </div>
            <IconButton label="Close" onClick={onClose} className="-mr-2 -mt-1">
              <X size={16} />
            </IconButton>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-fg/[0.07] px-6 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: ReactNode; badge?: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={cx('flex items-center gap-1', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx(
            'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors',
            value === t.value ? 'bg-fg/[0.1] text-fg' : 'text-fg-subtle hover:bg-fg/[0.05] hover:text-fg',
          )}
        >
          {t.label}
          {t.badge}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40',
        checked ? 'border-transparent bg-accent-solid' : 'border-fg/15 bg-fg/10',
      )}
    >
      <span className={cx('inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-[2px]')} />
    </button>
  );
}

/** Range slider; `log` maps the track logarithmically for values that span decades. */
export function Slider({
  value,
  min,
  max,
  step,
  log,
  onChange,
  disabled,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  log?: boolean;
  onChange: (v: number) => void;
  disabled?: boolean;
  label?: string;
}) {
  const lmin = Math.log(Math.max(min, 1e-6));
  const lmax = Math.log(Math.max(max, 1e-6));
  const toPos = (v: number) => (log ? ((Math.log(Math.max(v, 1e-6)) - lmin) / (lmax - lmin)) * 1000 : ((v - min) / (max - min || 1)) * 1000);
  const fromPos = (p: number) => {
    let v = log ? Math.exp(lmin + (p / 1000) * (lmax - lmin)) : min + (p / 1000) * (max - min);
    if (log) {
      const mag = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-6))) - 1);
      v = Math.round(v / mag) * mag;
    } else if (step) v = Math.round(v / step) * step;
    return Math.min(max, Math.max(min, Number(v.toPrecision(6))));
  };
  const pos = Math.min(1000, Math.max(0, toPos(value)));
  return (
    <input
      type="range"
      aria-label={label}
      className="stampede-range w-full"
      min={0}
      max={1000}
      step={1}
      value={pos}
      disabled={disabled}
      style={{ ['--fill' as string]: `${pos / 10}%` }}
      onChange={(e) => onChange(fromPos(Number(e.target.value)))}
    />
  );
}

/** Numeric text field that commits on blur / Enter and tolerates partial input. */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  integer,
  disabled,
  prefix,
  suffix,
  className,
  label,
}: {
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  disabled?: boolean;
  prefix?: string;
  suffix?: string;
  className?: string;
  label?: string;
}) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  const id = useId();
  useEffect(() => {
    if (!focused.current) setText(String(+value.toPrecision(6)));
  }, [value]);
  const commit = () => {
    let v = Number(text.replace(/[, _]/g, ''));
    if (!Number.isFinite(v)) {
      setText(String(value));
      return;
    }
    if (integer) v = Math.round(v);
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    setText(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <div className={cx('flex h-7 items-center rounded-md border border-fg/10 bg-inset focus-within:border-accent/50', className)}>
      {prefix && <span className="pl-2 font-mono text-[11px] text-fg-subtle">{prefix}</span>}
      <input
        id={id}
        aria-label={label}
        className="w-full min-w-0 bg-transparent px-2 text-right font-mono text-xs text-fg outline-none disabled:opacity-50"
        value={text}
        disabled={disabled}
        inputMode="decimal"
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(String(value));
            (e.target as HTMLInputElement).blur();
          }
          e.stopPropagation();
        }}
      />
      {suffix && <span className="pr-2 text-[10px] text-fg-subtle">{suffix}</span>}
    </div>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <select
      aria-label={label}
      className="h-7 w-full rounded-md border border-fg/10 bg-inset px-2 text-xs text-fg outline-none focus:border-accent/50 disabled:opacity-50"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-raised">
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Stars({ count, size = 14, className }: { count: number; size?: number; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-0.5', className)} aria-label={`${count} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" className={i < count ? 'text-star' : 'text-fg/15'}>
          <path
            fill="currentColor"
            d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"
          />
        </svg>
      ))}
    </span>
  );
}
