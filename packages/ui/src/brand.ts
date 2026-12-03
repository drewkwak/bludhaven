// The Pier logo as geometry, so the app header, the share cards and the icons draw the same shapes.
// The mark is a pier seen side-on: a deck on three pilings, cut by the waterline; the pilings run
// deeper the further out they stand, so the mark also reads as a small bar chart. The wordmark is
// drawn, not typeset, so it holds its squared shapes at every size.
//
// Each shape carries a role instead of a color: `fg` is the ink, `ice` the waterline (the one accent),
// `deep` the pilings under water (the ink at half strength). Callers map roles to their own tokens.

export type Role = "fg" | "ice" | "deep";
export interface Shapes {
  viewBox: string;
  width: number;
  height: number;
  /** One path per role; every subpath winds the same way, so overlaps fill. */
  paths: Record<Role, string>;
}

const n = (v: number) => Math.round(v * 100) / 100;
const rect = (x: number, y: number, w: number, h: number) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;

/** A box on the mark's 32-unit square: x, y, width, height. */
export type Box = readonly [number, number, number, number];
const PILES: [number, number][] = [
  [6, 24],
  [14.2, 26],
  [22.4, 28],
];
/** The mark's pieces one by one, for drawings that move them apart (the searching screen builds the pier). */
export const MARK_BOXES: { deck: Box; piles: Box[]; water: Box; deep: Box[] } = {
  deck: [3, 7, 26, 3.6],
  piles: PILES.map(([x]) => [x, 10.6, 3.6, 8.4] as const),
  water: [1.5, 19, 29, 2.4],
  deep: PILES.map(([x, bottom]) => [x, 21.4, 3.6, n(bottom - 21.4)] as const),
};

/** The mark on a 32-unit square. */
function markParts(dx = 0, dy = 0, k = 1): Record<Role, string[]> {
  const r = ([x, y, w, h]: Box) => rect(dx + x * k, dy + y * k, w * k, h * k);
  const b = MARK_BOXES;
  return {
    fg: [r(b.deck), ...b.piles.map(r)],
    ice: [r(b.water)],
    deep: b.deep.map(r),
  };
}

/** PIER in squared capitals: cap height h, stroke s, letter gap g. Returns the parts and the width. */
function word(x0: number, y0: number, h: number, s: number, g: number): { d: string[]; width: number } {
  const d: string[] = [];
  let x = x0;
  const bowl = h * 0.6;
  const pw = h * 0.66;
  const stemAndBowl = () => {
    d.push(
      rect(x, y0, s, h),
      rect(x + s, y0, pw - s, s),
      rect(x + pw - s, y0 + s, s, bowl - 2 * s),
      rect(x + s, y0 + bowl - s, pw - s, s),
    );
  };
  // P
  stemAndBowl();
  x += pw + g;
  // I
  d.push(rect(x, y0, s, h));
  x += s + g;
  // E
  const ew = h * 0.6;
  d.push(
    rect(x, y0, s, h),
    rect(x + s, y0, ew - s, s),
    rect(x + s, y0 + (h - s) / 2, ew * 0.82 - s, s),
    rect(x + s, y0 + h - s, ew - s, s),
  );
  x += ew + g;
  // R: the P with a leg from the bowl to the baseline
  stemAndBowl();
  const lx = x + pw * 0.42;
  const lw = s * 1.15;
  d.push(`M${n(lx)} ${n(y0 + bowl)}H${n(lx + lw)}L${n(x + pw)} ${n(y0 + h)}H${n(x + pw - lw)}Z`);
  x += pw;
  return { d, width: x - x0 };
}

const join = (p: Record<Role, string[]>): Record<Role, string> => ({
  fg: p.fg.join(""),
  ice: p.ice.join(""),
  deep: p.deep.join(""),
});

/** The mark alone, for icons. */
export const MARK: Shapes = { viewBox: "0 0 32 32", width: 32, height: 32, paths: join(markParts()) };

/** Mark and wordmark side by side, 32 units tall; the capitals sit centered on the mark. */
export const LOCKUP: Shapes = (() => {
  const cap = 32 / 1.45;
  const gap = cap * 0.6;
  const w = word(32 + gap, (32 - cap) / 2, cap, (4.2 * cap) / 26, (5 * cap) / 26);
  const parts = markParts();
  parts.fg.push(...w.d);
  const width = n(32 + gap + w.width);
  return { viewBox: `0 0 ${width} 32`, width, height: 32, paths: join(parts) };
})();

/** The name as people should read it, wherever the logo stands in for text. */
export const BRAND_NAME = "Pier";
