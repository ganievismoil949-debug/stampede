// Human-friendly number formatting shared by the engine (insights) and the UI.

export function fmtNum(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '∞';
  const a = Math.abs(n);
  if (a >= 1e9) return trim((n / 1e9).toFixed(digits)) + 'B';
  if (a >= 1e6) return trim((n / 1e6).toFixed(digits)) + 'M';
  if (a >= 1e3) return trim((n / 1e3).toFixed(digits)) + 'k';
  if (a >= 100) return Math.round(n).toString();
  if (a >= 10) return trim(n.toFixed(Math.min(digits, 1)));
  if (a === 0) return '0';
  return trim(n.toFixed(Math.max(digits, 1)));
}

function trim(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** 1234 → "1.2k/s" */
export function fmtRate(rps: number): string {
  return `${fmtNum(rps)}/s`;
}

/** Milliseconds → "0.8 ms", "45 ms", "1.24 s", "2.1 min" */
export function fmtMs(ms: number): string {
  if (!Number.isFinite(ms)) return '∞';
  if (ms < 1) return `${trim(ms.toFixed(2))} ms`;
  if (ms < 10) return `${trim(ms.toFixed(1))} ms`;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${trim((ms / 1000).toFixed(ms < 10_000 ? 2 : 1))} s`;
  return `${trim((ms / 60_000).toFixed(1))} min`;
}

export function fmtSec(sec: number): string {
  if (!Number.isFinite(sec)) return '∞';
  if (sec < 60) return `${trim(sec.toFixed(sec < 10 ? 1 : 0))}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`;
  return `${trim((sec / 3600).toFixed(1))}h`;
}

/** 0.1234 → "12.3%" */
export function fmtPct(x: number, digits = 1): string {
  if (!Number.isFinite(x)) return '—';
  const v = x * 100;
  if (v !== 0 && Math.abs(v) < 0.1) return `${trim(v.toFixed(2))}%`;
  return `${trim(v.toFixed(digits))}%`;
}

export function fmtMoney(usd: number): string {
  if (!Number.isFinite(usd)) return '—';
  if (usd >= 1e6) return `$${trim((usd / 1e6).toFixed(2))}M`;
  if (usd >= 1e4) return `$${trim((usd / 1e3).toFixed(1))}k`;
  return `$${Math.round(usd).toLocaleString('en-US')}`;
}

export function fmtClock(t: number): string {
  const s = Math.floor(t);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
