// C6: the palettes as paint that follows the page's theme. Every string is a CSS light-dark() pair
// (light first), so an SVG fill or an inline style drawn on the server is right in either theme
// before any script runs, and changes with the theme switch without a re-render. Canvas and the map
// take plain colors: they read `palettes[scheme]` for the scheme on screen (apps/web lib/theme.ts).
import palettes from "../../palettes.json";

export type Scheme = "light" | "dark";
export type Palette = typeof palettes.dark;

export const PALETTES = palettes as unknown as Record<Scheme, Palette>;

/** One color for each theme, as a CSS value. */
export const ld = (light: string, dark: string): string => (light === dark ? dark : `light-dark(${light}, ${dark})`);

/** A color worked out from the palette (a mix, a gray), once per theme. */
export const inkOf = (f: (p: Palette) => string): string => ld(f(PALETTES.light), f(PALETTES.dark));

type Ink<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? Ink<U>[]
    : T extends object
      ? { [K in keyof T]: Ink<T[K]> }
      : T;

function pair<T>(l: unknown, d: T): Ink<T> {
  if (typeof d === "string") return (typeof l === "string" ? ld(l, d) : d) as Ink<T>;
  if (Array.isArray(d)) return d.map((x, i) => pair((l as unknown[] | undefined)?.[i], x)) as Ink<T>;
  if (d && typeof d === "object")
    return Object.fromEntries(
      Object.entries(d).map(([k, v]) => [k, pair((l as Record<string, unknown> | undefined)?.[k], v)]),
    ) as Ink<T>;
  return d as Ink<T>;
}

/** The palette's colors, each a light-dark() pair: `ink.amount[3]`, `ink.chart.fg3`. */
export const ink = pair(PALETTES.light, PALETTES.dark);

/** A paint string's color for one theme: one side of a light-dark() pair, or the string as it is. For canvas and the map. */
export function solid(c: string, scheme: Scheme): string {
  const m = /^light-dark\((.+), (.+)\)$/.exec(c);
  return m ? (scheme === "light" ? m[1]! : m[2]!) : c;
}

/**
 * Paint for a picture the server draws (an SVG file shown as an image): the palette for a theme
 * the reader picked, or, with no pick, the light-dark() pairs and the style that lets the picture
 * follow the device's setting by itself. `style` goes first inside the picture's <svg>.
 */
export function svgPaint(scheme: Scheme | null): { P: Palette; style: string } {
  return scheme
    ? { P: PALETTES[scheme], style: `<style>svg{color-scheme:${scheme}}</style>` }
    : { P: ink as unknown as Palette, style: "<style>svg{color-scheme:light dark}</style>" };
}

/** The theme a picture's URL asks for (`th=light` or `th=dark`); null follows the device. */
export const schemeParam = (v: string | null): Scheme | null => (v === "light" || v === "dark" ? v : null);
