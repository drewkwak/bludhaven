// Real-user Core Web Vitals: what visitors actually get, next to the lab numbers CI measures.
// web-vitals and the code that reads it (listen.ts) load after the page is idle, in their own small
// chunks, so a first view carries only this check.
import { isRobot } from "./shape";

export function startFieldVitals() {
  if (typeof navigator === "undefined" || !("sendBeacon" in navigator) || isRobot(navigator.userAgent)) return;
  const ric = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1));
  ric(() => void Promise.all([import("web-vitals/attribution"), import("./listen")]).then(([v, l]) => l.listen(v)), { timeout: 4000 });
}
