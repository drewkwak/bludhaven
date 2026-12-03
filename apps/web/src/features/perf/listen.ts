// Each page view sends one beacon when it is hidden. Nothing personal: the route's shape (not the
// address), the metric, the value, its rating, the kind of navigation and whether the screen is
// phone-sized. For INP, also what kind of control was tapped and which bundle file ran longest, and
// for CLS what moved, each with the route it happened on, so a slow tap or a jump can be traced.
// Links open pages in place (lib/instantLinks), so one page view can cover several routes: the
// beacon is filed under the route the page was loaded on, which LCP, FCP and TTFB describe.
// Loaded lazily by field.ts.
import type { CLSMetricWithAttribution, INPMetricWithAttribution } from "web-vitals/attribution";
import { FIELD_METRICS, routeShape, type FieldBeacon, type InpCause, type ShiftCause } from "./shape";
import { hiddenDuring, scriptName, shiftLabel, targetLabel, type TargetLike } from "./target";

export function listen(v: typeof import("web-vitals/attribution")) {
  const queue = new Map<string, FieldBeacon["m"][number]>();
  const landing = routeShape(location.pathname);
  const phone = matchMedia("(max-width: 899.98px)").matches;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const isolate = nav?.serverTiming?.find((t) => t.name === "isolate")?.description;
  const s = isolate === "cold" || isolate === "warm" ? isolate : undefined;
  const add = (m: { name: string; value: number; rating: string; navigationType: string }, a?: InpCause | ShiftCause) => {
    if (!FIELD_METRICS.includes(m.name as (typeof FIELD_METRICS)[number])) return;
    queue.set(m.name, {
      n: m.name as (typeof FIELD_METRICS)[number],
      v: Math.round(m.name === "CLS" ? m.value * 1000 : m.value),
      r: m.rating,
      t: m.navigationType,
      ...(a ? { a } : {}),
    });
  };
  // When the page was hidden, so a tap whose paint waited for the visitor to come back is left out.
  const hidden: number[] = [];
  const inp = (m: INPMetricWithAttribution) => {
    const x = m.attribution;
    const start = m.entries[0]?.startTime ?? x.interactionTime;
    if (start !== undefined && hiddenDuring(start, start + m.value, hidden)) return;
    const el = x.interactionTarget;
    const sc = scriptName(x.longestScript?.entry.sourceURL);
    add(
      m,
      el
        ? {
            el,
            i: Math.round(x.inputDelay),
            p: Math.round(x.processingDuration),
            d: Math.round(x.presentationDelay),
            ...(sc ? { sc } : {}),
            w: routeShape(location.pathname),
          }
        : undefined,
    );
  };
  const flush = () => {
    if (!queue.size) return;
    const body: FieldBeacon = {
      p: landing,
      d: phone ? "phone" : "desktop",
      m: [...queue.values()],
      ...(s ? { s } : {}),
    };
    queue.clear();
    navigator.sendBeacon("/api/v1/vitals", JSON.stringify(body));
  };
  const cls = (m: CLSMetricWithAttribution) => {
    const el = m.attribution.largestShiftTarget;
    add(m, el ? { el, w: routeShape(location.pathname) } : undefined);
  };
  v.onLCP(add);
  // Every change is reported as it happens, so the route read with it is the one on screen then.
  v.onINP(inp, { reportAllChanges: true, generateTarget: (n) => targetLabel(n as unknown as TargetLike | null) ?? "" });
  v.onCLS(cls, { reportAllChanges: true, generateTarget: (n) => shiftLabel(n as unknown as TargetLike | null) ?? "" });
  v.onFCP(add);
  v.onTTFB(add);
  addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    hidden.push(performance.now());
    flush();
  });
  addEventListener("pagehide", flush);
}
