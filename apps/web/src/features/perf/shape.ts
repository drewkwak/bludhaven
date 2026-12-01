// The beacon the browser sends and the server checks (features/perf).

export const FIELD_METRICS = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;

export interface FieldBeacon {
  /** The route's shape: /t/:id, never the tract, building or address itself. */
  p: string;
  d: "desktop" | "phone";
  /** v in ms; CLS in thousandths. r: good, needs-improvement or poor. t: the navigation type. */
  m: { n: (typeof FIELD_METRICS)[number]; v: number; r: string; t: string; a?: InpCause }[];
  /** The server's isolate for the page itself (its Server-Timing): cold had just started. */
  s?: "cold" | "warm";
}

/**
 * Where a slow interaction (INP) went, so the field numbers point at a control and a script.
 * el: the kind of control in the kind of area (targetLabel), never its text or label. i, p, d: input
 * delay, event processing and presentation, in ms. sc: the bundle file of the longest script, with
 * its content hash dropped.
 */
export interface InpCause {
  el: string;
  i: number;
  p: number;
  d: number;
  sc?: string;
}

/** Lighthouse and other headless browsers: CI's lab runs, which are not visitors. */
export const isRobot = (ua: string) => /Chrome-Lighthouse|HeadlessChrome|PTST|Googlebot|bot\b/i.test(ua);

const KNOWN = new Set(["/", "/places", "/catalog", "/changelog", "/compare", "/findings", "/privacy", "/park"]);

export function routeShape(path: string): string {
  const m = /^\/(t|b|n|z|d|f|o)\/[^/]+\/?$/.exec(path);
  if (m) return `/${m[1]}/:id`;
  const p = path.replace(/\/+$/, "") || "/";
  return KNOWN.has(p) ? p : "other";
}

const ms = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 600_000;
const cause = (a: Partial<InpCause> | null) =>
  !!a && typeof a.el === "string" && /^[a-z#>-]{1,60}$/.test(a.el) && ms(a.i) && ms(a.p) && ms(a.d) && (a.sc === undefined || (typeof a.sc === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(a.sc)));
const RATINGS = new Set(["good", "needs-improvement", "poor"]);
const NAV = /^[a-z-]{1,24}$/;
const ROUTE = /^(\/|\/[a-z]+|\/[a-z]\/:id|other)$/;

/** The beacon, or undefined when it is not one this app sends. */
export function parseBeacon(x: unknown): FieldBeacon | undefined {
  const b = x as Partial<FieldBeacon> | null;
  if (!b || typeof b.p !== "string" || !ROUTE.test(b.p) || (b.d !== "desktop" && b.d !== "phone") || !Array.isArray(b.m) || b.m.length > FIELD_METRICS.length) return undefined;
  if (b.s !== undefined && b.s !== "cold" && b.s !== "warm") return undefined;
  for (const m of b.m)
    if (!m || !FIELD_METRICS.includes(m.n) || !ms(m.v) || !RATINGS.has(m.r) || typeof m.t !== "string" || !NAV.test(m.t) || (m.a !== undefined && !cause(m.a)))
      return undefined;
  return b as FieldBeacon;
}
