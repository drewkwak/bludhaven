// The beacon the browser sends and the server checks (features/perf).

export const FIELD_METRICS = ["LCP", "INP", "CLS", "FCP", "TTFB"] as const;

export interface FieldBeacon {
  /** The route's shape: /t/:id, never the tract, building or address itself. */
  p: string;
  d: "desktop" | "phone";
  /** v in ms; CLS in thousandths. r: good, needs-improvement or poor. t: the navigation type. */
  m: { n: (typeof FIELD_METRICS)[number]; v: number; r: string; t: string }[];
  /** The server's isolate for the page itself (its Server-Timing): cold had just started. */
  s?: "cold" | "warm";
}

/** Lighthouse and other headless browsers: CI's lab runs, which are not visitors. */
export const isRobot = (ua: string) =>
  /Chrome-Lighthouse|HeadlessChrome|PTST|Googlebot|bot\b/i.test(ua);

const KNOWN = new Set([
  "/",
  "/places",
  "/catalog",
  "/changelog",
  "/compare",
  "/findings",
  "/privacy",
]);

export function routeShape(path: string): string {
  const m = /^\/(t|b|n|z|d|f|o)\/[^/]+\/?$/.exec(path);
  if (m) return `/${m[1]}/:id`;
  const p = path.replace(/\/+$/, "") || "/";
  return KNOWN.has(p) ? p : "other";
}

const RATINGS = new Set(["good", "needs-improvement", "poor"]);
const NAV = /^[a-z-]{1,24}$/;
const ROUTE = /^(\/|\/[a-z]+|\/[a-z]\/:id|other)$/;

/** The beacon, or undefined when it is not one this app sends. */
export function parseBeacon(x: unknown): FieldBeacon | undefined {
  const b = x as Partial<FieldBeacon> | null;
  if (
    !b ||
    typeof b.p !== "string" ||
    !ROUTE.test(b.p) ||
    (b.d !== "desktop" && b.d !== "phone") ||
    !Array.isArray(b.m) ||
    b.m.length > FIELD_METRICS.length
  )
    return undefined;
  if (b.s !== undefined && b.s !== "cold" && b.s !== "warm") return undefined;
  for (const m of b.m)
    if (
      !m ||
      !FIELD_METRICS.includes(m.n) ||
      typeof m.v !== "number" ||
      !Number.isFinite(m.v) ||
      m.v < 0 ||
      m.v > 600_000 ||
      !RATINGS.has(m.r) ||
      typeof m.t !== "string" ||
      !NAV.test(m.t)
    )
      return undefined;
  return b as FieldBeacon;
}
