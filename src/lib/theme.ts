// Light / dark theme. index.html applies the saved theme (or a ?theme= override) before
// the first paint, so there is no flash; this module keeps it in sync afterwards.
import { load } from './storage';

export type Theme = 'dark' | 'light';

export function initialTheme(): Theme {
  if (typeof document !== 'undefined') {
    const t = document.documentElement.dataset.theme;
    if (t === 'dark' || t === 'light') return t;
  }
  return load<Theme>('theme', 'dark') === 'light' ? 'light' : 'dark';
}

/** Switch <html data-theme> (all colours are CSS variables) and the browser's UI colour. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const canvas = getComputedStyle(root).getPropertyValue('--canvas').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas || (theme === 'light' ? '#f4f4f5' : '#111113'));
}
