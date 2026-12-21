// The beacon the browser sends and the server checks (features/perf).

export const FIELD_METRICS = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;

export interface FieldBeacon {
  /** The shape of the route the page was loaded on: /t/:id, never the tract, building or address
   * itself. LCP, FCP and TTFB belong to it; a slow tap or a shift after an in-place page change
   * names its own route in `w`. */
  p: string;
  d: "desktop" | "phone";
  /** v in ms; CLS in thousandths. r: good, needs-improvement or poor. t: the navigation type. */
  m: { n: (typeof FIELD_METRICS)[number]; v: number; r: string; t: string; a?: InpCause | ShiftCause }[];
  /** The server's isolate for the page itself (its Server-Timing): cold had just started. */
  s?: "cold" | "warm";
}

/**
 * Where a slow interaction (INP) went, so the field numbers point at a control and a script.
 * el: the kind of control in the kind of area (targetLabel), never its text or label. i, p, d: input
 * delay, event processing and presentation, in ms. sc: the bundle file of the longest script, with
 * its content hash dropped. w: the shape of the route the tap was on.
 */
export interface InpCause {
  el: string;
  i: number;
  p: number;
  d: number;
  sc?: string;
  w?: string;
}

/** What moved in the largest layout shift (CLS): el from shiftLabel, w the route it happened on. */
export interface ShiftCause {
  el: string;
  w?: string;
}

/** Lighthouse and other headless browsers: CI's lab runs, which are not visitors. */
export const isRobot = (ua: string) => /Chrome-Lighthouse|HeadlessChrome|PTST|Googlebot|bot\b/i.test(ua);

const KNOWN = new Set([
  "/", "/places", "/catalog", "/compare", "/stories", "/privacy", "/park", "/restaurant-grades", "/rent-stabilized", "/building-violations", "/tenant-help",
  "/priority-streets",
  "/benefits", "/donate", "/suggest", "/accessibility",
]);

/**
 * The route's shape: the Spanish and Chinese sites' pages count as their English page (the language
 * travels apart, in the events beacon's l); a business page is /biz.
 */
export function routeShape(path: string): string {
  const en = path.replace(/^\/(?:es|zh-hans|zh-hant)(?=\/|$)/, "") || "/";
  const m = /^\/(t|b|n|z|d|f|o|s)\/[^/]+\/?$/.exec(en);
  if (m) return `/${m[1]}/:id`;
  if (/^\/biz\/[^/]+\/?$/.test(en)) return "/biz";
  const p = en.replace(/\/+$/, "") || "/";
  return KNOWN.has(p) ? p : "other";
}

const ROUTE = /^(\/|\/[a-z]+|\/[a-z]\/:id|other)$/;
const ms = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 600_000;
const where = (w: unknown) => w === undefined || (typeof w === "string" && ROUTE.test(w));
const label = (a: { el?: unknown } | null) => !!a && typeof a.el === "string" && /^[a-z#>-]{1,60}$/.test(a.el);
const inpCause = (a: Partial<InpCause> | null) =>
  !!a && label(a) && ms(a.i) && ms(a.p) && ms(a.d) && (a.sc === undefined || (typeof a.sc === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(a.sc))) && where(a.w);
const shiftCause = (a: Partial<ShiftCause> | null) => !!a && label(a) && where(a.w) && Object.keys(a).every((k) => k === "el" || k === "w");
const cause = (n: string, a: unknown) => (n === "INP" ? inpCause(a as Partial<InpCause>) : n === "CLS" && shiftCause(a as Partial<ShiftCause>));
const RATINGS = new Set(["good", "needs-improvement", "poor"]);
const NAV = /^[a-z-]{1,24}$/;

/** The beacon, or undefined when it is not one this app sends. */
export function parseBeacon(x: unknown): FieldBeacon | undefined {
  const b = x as Partial<FieldBeacon> | null;
  if (!b || typeof b.p !== "string" || !ROUTE.test(b.p) || (b.d !== "desktop" && b.d !== "phone") || !Array.isArray(b.m) || b.m.length > FIELD_METRICS.length) return undefined;
  if (b.s !== undefined && b.s !== "cold" && b.s !== "warm") return undefined;
  for (const m of b.m)
    if (!m || !FIELD_METRICS.includes(m.n) || !ms(m.v) || !RATINGS.has(m.r) || typeof m.t !== "string" || !NAV.test(m.t) || (m.a !== undefined && !cause(m.n, m.a)))
      return undefined;
  return b as FieldBeacon;
}
