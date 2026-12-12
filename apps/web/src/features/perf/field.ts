// Real-user Core Web Vitals: lazy-loaded on idle so initial bundle stays tiny.
import { isRobot } from "./shape";

export function startFieldVitals() {
  if (typeof navigator === "undefined" || !("sendBeacon" in navigator) || isRobot(navigator.userAgent)) return;
  const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1));
  ric(() => void Promise.all([import("web-vitals/attribution"), import("./target")]).then(([v, l]) => l.listen(v)), { timeout: 4000 });
}
