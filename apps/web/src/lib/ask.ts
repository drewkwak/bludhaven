// The browser side of Ask: send the question, and fill the answer's headline slots from the data
// this view already draws. The server never sends a number to show; this is where numbers come from.
import { count, pct, usd, type AskAnswer, type Slot, type ViewSearch } from "@bludhaven/schema";
import type { Places } from "./data";
import type { EventFrame } from "./eventFrame";
import { median, metricOf } from "./stats";
import type { Frame, Resolved } from "./view";

export async function askQuestion(q: string, context: Record<string, string | number>, signal?: AbortSignal): Promise<AskAnswer & { q: string }> {
  const r = await fetch("/api/v1/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q, context }), signal });
  if (!r.ok) {
    const p = (await r.json().catch(() => ({}))) as { title?: string };
    throw new Error(p.title ?? `Ask failed (${r.status})`);
  }
  return { ...((await r.json()) as AskAnswer), q };
}

const tractName = (places: Places | undefined, id: string) => {
  const t = places?.tract[id];
  if (!t) return places?.nta[id]?.[0] ?? id;
  return `${t[0].replace("Census tract", "Tract")}, ${places?.nta[t[1]]?.[0] ?? t[2]}`;
};

export function slotValues(a: {
  search: ViewSearch; r: Resolved; fr?: Frame; ev?: EventFrame; working?: Set<string>; placeName?: string; places?: Places;
}): Partial<Record<Slot, string>> {
  const { search, r, fr, ev, working, places } = a;
  const out: Partial<Record<Slot, string>> = { place: a.placeName ?? "the city" };
  if (ev) {
    out.period = ev.period;
    out.measure = ev.unit.replace(/\./g, " ");
    const rows = ev.frame.ids.map((id, i) => ({ id, v: ev.frame.areas[i]!.value })).filter((x) => x.v != null && (!working || working.has(x.id)));
    out.value = count(rows.reduce((s, x) => s + x.v!, 0));
    out.count = count(rows.length);
    rows.sort((p, q) => q.v! - p.v!);
    if (rows[0]) { out.top = tractName(places, rows[0].id); out.topValue = count(rows[0].v!); }
    const low = rows.filter((x) => x.v! > 0).pop();
    if (low) { out.bottom = tractName(places, low.id); out.bottomValue = count(low.v!); }
    return out;
  }
  if (!fr) return out;
  const per = (y: number) => r.info.entry.periods[y] ?? String(y);
  out.period = r.lens === "change" ? `${per(r.from)} to ${per(r.year)}` : per(r.year);
  out.measure = r.lens === "change" ? "rent change" : "median rent";
  const fmt = (v: number) => (r.lens === "change" ? pct(v) : usd(v));
  const rows = fr.ids.map((id, i) => ({ id, v: metricOf(r, fr, i), clear: fr.areas[i]!.clear }))
    .filter((x) => x.v != null && (!working || working.has(x.id)) && (r.lens !== "change" || !search.rank || x.clear));
  const m = median(rows.map((x) => x.v!));
  if (m != null) out.value = fmt(m);
  out.count = count(rows.length);
  rows.sort((p, q) => q.v! - p.v!);
  if (rows[0]) { out.top = tractName(places, rows[0].id); out.topValue = fmt(rows[0].v!); }
  const last = rows[rows.length - 1];
  if (last) { out.bottom = tractName(places, last.id); out.bottomValue = fmt(last.v!); }
  return out;
}
