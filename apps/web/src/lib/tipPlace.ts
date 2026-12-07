// Where a hover hint goes and whether it is worth drawing (lib/tips draws it). Kept apart from the
// drawing so it can be tested without a browser.

/** Distance kept from the window's edges and from the control, in CSS px. */
export const TIP_EDGE = 8;
export const TIP_GAP = 6;
export const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Whether a hint says nothing the control doesn't already show: the same words, ignoring case,
 * spacing and symbols ("Ask ⌘↵" and "Ask (⌘↵)"). A label cut off by an ellipsis still gets its hint.
 */
export function isRedundant(tip: string, visible: string, truncated = false): boolean {
  const t = norm(tip);
  return !t || (!truncated && t === norm(visible));
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A width and a height, in CSS px. */
export type Size = readonly [number, number];

/**
 * Where a hint of size `w` x `h` goes for a control at `r`, in a window `vw` x `vh`: centred under
 * the control, above it when it would run past the bottom, and shifted to stay `TIP_EDGE` inside
 * both sides. Returns the hint's top-left corner.
 */
export function placeTip(r: Box, [w, h]: Size, [vw, vh]: Size): { x: number; y: number; above: boolean } {
  const below = r.bottom + TIP_GAP;
  const above = below + h > vh - TIP_EDGE && r.top - TIP_GAP - h >= TIP_EDGE;
  const y = above ? r.top - TIP_GAP - h : below;
  const centre = (r.left + r.right) / 2 - w / 2;
  const x = Math.max(TIP_EDGE, Math.min(centre, vw - TIP_EDGE - w));
  return { x: Math.round(x), y: Math.round(y), above };
}
