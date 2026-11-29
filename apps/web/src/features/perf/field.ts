// Real-user Core Web Vitals: what visitors actually get, next to the lab numbers CI measures.
// web-vitals loads after the page is idle, in its own small chunk, and each page view sends one
// beacon when it is hidden. Nothing personal: the route's shape (not the address), the metric, the
// value, its rating, the kind of navigation and whether the screen is phone-sized.
import { FIELD_METRICS, isRobot, routeShape, type FieldBeacon } from "./shape";

export function startFieldVitals() {
  if (
    typeof navigator === "undefined" ||
    !("sendBeacon" in navigator) ||
    isRobot(navigator.userAgent)
  )
    return;
  const ric =
    (
      globalThis as {
        requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void;
      }
    ).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1));
  ric(() => void import("web-vitals").then(listen), { timeout: 4000 });
}

function listen(v: typeof import("web-vitals")) {
  const queue = new Map<string, FieldBeacon["m"][number]>();
  const phone = matchMedia("(max-width: 899.98px)").matches;
  const nav = performance.getEntriesByType("navigation")[0] as
    PerformanceNavigationTiming | undefined;
  const isolate = nav?.serverTiming?.find(
    (t) => t.name === "isolate",
  )?.description;
  const s = isolate === "cold" || isolate === "warm" ? isolate : undefined;
  const add = (m: {
    name: string;
    value: number;
    rating: string;
    navigationType: string;
  }) => {
    if (!FIELD_METRICS.includes(m.name as (typeof FIELD_METRICS)[number]))
      return;
    queue.set(m.name, {
      n: m.name as (typeof FIELD_METRICS)[number],
      v: Math.round(m.name === "CLS" ? m.value * 1000 : m.value),
      r: m.rating,
      t: m.navigationType,
    });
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
  v.onINP(add);
  v.onCLS(add);
  v.onFCP(add);
  v.onTTFB(add);
  addEventListener(
    "visibilitychange",
    () => document.visibilityState === "hidden" && flush(),
  );
  addEventListener("pagehide", flush);
}
