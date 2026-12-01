// Each page view sends one beacon when it is hidden. Nothing personal: the route's shape (not the
// address), the metric, the value, its rating, the kind of navigation and whether the screen is
// phone-sized. For INP, also what kind of control was tapped and which bundle file ran longest, so a
// slow tap can be traced. Loaded lazily by field.ts.
import type { INPMetricWithAttribution } from "web-vitals/attribution";
import { FIELD_METRICS, routeShape, type FieldBeacon, type InpCause } from "./shape";
import { scriptName, targetLabel, type TargetLike } from "./target";

export function listen(v: typeof import("web-vitals/attribution")) {
  const queue = new Map<string, FieldBeacon["m"][number]>();
  const phone = matchMedia("(max-width: 899.98px)").matches;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const isolate = nav?.serverTiming?.find((t) => t.name === "isolate")?.description;
  const s = isolate === "cold" || isolate === "warm" ? isolate : undefined;
  const add = (m: { name: string; value: number; rating: string; navigationType: string }, a?: InpCause) => {
    if (!FIELD_METRICS.includes(m.name as (typeof FIELD_METRICS)[number])) return;
    queue.set(m.name, {
      n: m.name as (typeof FIELD_METRICS)[number],
      v: Math.round(m.name === "CLS" ? m.value * 1000 : m.value),
      r: m.rating,
      t: m.navigationType,
      ...(a ? { a } : {}),
    });
  };
  const inp = (m: INPMetricWithAttribution) => {
    const x = m.attribution;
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
          }
        : undefined,
    );
  };
  const flush = () => {
    if (!queue.size) return;
    const body: FieldBeacon = {
      p: routeShape(location.pathname),
      d: phone ? "phone" : "desktop",
      m: [...queue.values()],
      ...(s ? { s } : {}),
    };
    queue.clear();
    navigator.sendBeacon("/api/v1/vitals", JSON.stringify(body));
  };
  v.onLCP(add);
  v.onINP(inp, { generateTarget: (n) => targetLabel(n as unknown as TargetLike | null) ?? "" });
  v.onCLS(add);
  v.onFCP(add);
  v.onTTFB(add);
  addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  addEventListener("pagehide", flush);
}
