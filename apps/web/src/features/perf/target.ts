// INP/CLS target labeling + lazy web-vitals beacon listener (loaded on idle by field.ts).
import type { CLSMetricWithAttribution, INPMetricWithAttribution } from "web-vitals/attribution";
import { FIELD_METRICS, routeShape, type FieldBeacon, type InpCause, type ShiftCause } from "./shape";

export interface TargetLike { tagName: string; id?: string; getAttribute(name: string): string | null; closest(selector: string): TargetLike | null; }

const CONTROL = "button,a,input,select,textarea,summary,label,[role=button],[role=option],[role=tab],[role=switch],[role=checkbox],[role=slider],[role=menuitem],[role=link]";
const AREA = "[role=application],[role=dialog],[role=listbox],[role=combobox],[role=toolbar],[role=tablist],[role=search],nav,header,main,aside,footer,form,[role=region]";
const kind = (e: TargetLike) => (e.getAttribute("role") || e.tagName).toLowerCase();
const fixedId = (e: TargetLike) => (e.id && /^[a-z][a-z-]{0,23}$/.test(e.id) ? `#${e.id}` : "");

export function targetLabel(el: TargetLike | null): string | undefined {
  if (!el || typeof el.closest !== "function") return undefined;
  const control = el.closest(CONTROL) ?? el;
  const area = control.closest(AREA);
  const here = kind(control);
  const label = area && area !== control ? `${kind(area)}${fixedId(area)}>${here}` : here;
  return label.replace(/[^a-z#>-]/g, "").slice(0, 60) || undefined;
}

export function shiftLabel(el: (TargetLike & { parentElement?: TargetLike | null }) | null): string | undefined {
  if (!el || typeof el.closest !== "function") return undefined;
  const area = el.closest(AREA);
  const up = el.parentElement && el.parentElement !== area ? el.parentElement : null;
  return [area && area !== el ? `${kind(area)}${fixedId(area)}` : "", up ? kind(up) : "", kind(el)].filter(Boolean).join(">").replace(/[^a-z#>-]/g, "").slice(0, 60) || undefined;
}

export function scriptName(url: string | undefined): string | undefined {
  const file = (url ?? "").split(/[?#]/)[0]!.split("/").pop() ?? "";
  const name = file.replace(/\.m?js$/, "").replace(/-[A-Za-z0-9_]{8}$/, "");
  return /^[A-Za-z0-9_.-]{1,40}$/.test(name) ? name : undefined;
}

export const hiddenDuring = (start: number, end: number, hidden: readonly number[]) => hidden.some((t) => t >= start && t <= end);

export function listen(v: typeof import("web-vitals/attribution")) {
  const queue = new Map<string, FieldBeacon["m"][number]>();
  const landing = routeShape(location.pathname);
  const phone = matchMedia("(max-width: 899.98px)").matches;
  const isolate = performance.getEntriesByType("navigation")[0]?.serverTiming?.find((t) => t.name === "isolate")?.description;
  const s = isolate === "cold" || isolate === "warm" ? isolate : undefined;
  const add = (m: { name: string; value: number; rating: string; navigationType: string }, a?: InpCause | ShiftCause) => {
    if (!FIELD_METRICS.includes(m.name as (typeof FIELD_METRICS)[number])) return;
    queue.set(m.name, { n: m.name as (typeof FIELD_METRICS)[number], v: Math.round(m.name === "CLS" ? m.value * 1000 : m.value), r: m.rating, t: m.navigationType, ...(a ? { a } : {}) });
  };
  const hidden: number[] = [];
  const inp = (m: INPMetricWithAttribution) => {
    const x = m.attribution;
    const start = m.entries[0]?.startTime ?? x.interactionTime;
    if (start !== undefined && hiddenDuring(start, start + m.value, hidden)) return;
    const el = x.interactionTarget;
    const sc = scriptName(x.longestScript?.entry.sourceURL);
    add(m, el ? { el, i: Math.round(x.inputDelay), p: Math.round(x.processingDuration), d: Math.round(x.presentationDelay), ...(sc ? { sc } : {}), w: routeShape(location.pathname) } : undefined);
  };
  const flush = () => {
    if (!queue.size) return;
    const body: FieldBeacon = { p: landing, d: phone ? "phone" : "desktop", m: [...queue.values()], ...(s ? { s } : {}) };
    queue.clear();
    navigator.sendBeacon("/api/v1/vitals", JSON.stringify(body));
  };
  const cls = (m: CLSMetricWithAttribution) => {
    const el = m.attribution.largestShiftTarget;
    add(m, el ? { el, w: routeShape(location.pathname) } : undefined);
  };
  v.onLCP(add);
  v.onINP(inp, { reportAllChanges: true, generateTarget: (n) => targetLabel(n as unknown as TargetLike | null) ?? "" });
  v.onCLS(cls, { reportAllChanges: true, generateTarget: (n) => shiftLabel(n as unknown as TargetLike | null) ?? "" });
  v.onFCP(add);
  v.onTTFB(add);
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { hidden.push(performance.now()); flush(); } });
  addEventListener("pagehide", flush);
}
