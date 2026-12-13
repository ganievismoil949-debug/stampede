// Export the whole diagram as a PNG, framed to fit every node.
import { getViewportForBounds, type Rect } from '@xyflow/react';
import { toPng } from 'html-to-image';

export async function exportPng(bounds: Rect, fileName: string): Promise<void> {
  const viewport = document.querySelector<HTMLElement>('.react-flow__viewport');
  if (!viewport) throw new Error('Canvas not found');
  const width = Math.min(2400, Math.max(1200, Math.round(bounds.width * 1.25 + 160)));
  const height = Math.min(1600, Math.max(675, Math.round(bounds.height * 1.25 + 160)));
  const vp = getViewportForBounds(bounds, width, height, 0.2, 2, '6%');
  const url = await toPng(viewport, {
    backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#111113',
    width,
    height,
    pixelRatio: 2,
    style: { width: `${width}px`, height: `${height}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
  });
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName.replace(/[^\w\- ]+/g, '').trim() || 'stampede-design'}.png`;
  a.click();
}

export function downloadJson(data: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName.replace(/[^\w\- ]+/g, '').trim() || 'stampede-design'}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
