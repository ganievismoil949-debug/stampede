// One editable parameter row: label, help, slider and exact value.
import { Info, Lock } from 'lucide-react';
import type { ParamSpec } from '../engine/catalog';
import { NumberField, Select, Slider, Toggle, cx } from './primitives';

export function ParamControl<K extends string>({
  spec,
  value,
  onChange,
  disabled,
  lockedReason,
}: {
  spec: ParamSpec<K>;
  value: number | string | boolean;
  onChange: (v: number | string | boolean) => void;
  disabled?: boolean;
  lockedReason?: string;
}) {
  const locked = !!lockedReason;
  const off = disabled || locked;
  return (
    <div className={cx('py-1.5', off && 'opacity-70')}>
      <div className="mb-1 flex items-center gap-1.5">
        <label className="flex-1 truncate text-[12px] text-slate-300" title={spec.help}>
          {spec.label}
        </label>
        {locked && (
          <span title={lockedReason} className="text-slate-500">
            <Lock size={11} />
          </span>
        )}
        {spec.help && (
          <span className="group relative text-slate-500 hover:text-slate-300">
            <Info size={12} />
            <span className="pointer-events-none absolute right-0 top-5 z-30 hidden w-64 rounded-lg border border-white/10 bg-[#0b1020] p-2.5 text-[11.5px] leading-snug text-slate-300 shadow-xl group-hover:block">
              {spec.help}
            </span>
          </span>
        )}
        {spec.type === 'toggle' && <Toggle checked={!!value} onChange={(v) => onChange(v)} disabled={off} label={spec.label} />}
      </div>
      {spec.type === 'select' && (
        <Select value={String(value)} options={spec.options ?? []} onChange={(v) => onChange(v)} disabled={off} label={spec.label} />
      )}
      {(spec.type === 'number' || spec.type === 'percent') && (
        <div className="flex items-center gap-2">
          {spec.min !== undefined && spec.max !== undefined && (
            <Slider
              value={Number(value)}
              min={spec.min}
              max={spec.max}
              step={spec.type === 'percent' ? (spec.step ?? 0.01) : spec.integer ? 1 : spec.step}
              log={spec.log}
              onChange={(v) => onChange(spec.integer ? Math.round(v) : v)}
              disabled={off}
              label={spec.label}
            />
          )}
          {spec.type === 'percent' ? (
            <NumberField
              className="w-[92px] shrink-0"
              value={Math.round(Number(value) * 1000) / 10}
              min={(spec.min ?? 0) * 100}
              max={(spec.max ?? 1) * 100}
              suffix="%"
              disabled={off}
              onCommit={(v) => onChange(v / 100)}
              label={spec.label}
            />
          ) : (
            <NumberField
              className="w-[92px] shrink-0"
              value={Number(value)}
              min={spec.min}
              max={spec.max}
              integer={spec.integer}
              prefix={spec.unit === '$' ? '$' : undefined}
              suffix={spec.unit === '$' ? undefined : spec.unit}
              disabled={off}
              onCommit={(v) => onChange(v)}
              label={spec.label}
            />
          )}
        </div>
      )}
    </div>
  );
}
