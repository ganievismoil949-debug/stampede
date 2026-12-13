// Shared canvas constants (kept out of component files so Fast Refresh keeps working).

/** dataTransfer type used when dragging a component from the palette. */
export const DRAG_MIME = 'application/x-stampede-kind';

/** React Flow 13 reads a bare number as pixels, so the padding is given as a percentage. */
export const FIT_OPTIONS = { padding: { x: '6%', y: '12%' }, maxZoom: 1.1 } as const;

/** Approximate size of a component card, used to centre drops. */
export const NODE_W = 220;
export const NODE_H = 110;
