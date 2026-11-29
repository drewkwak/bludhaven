// The browser side of Ask: send the question, and fill the answer's headline slots from the data
// this view already draws. The server never sends a number to show; this is where numbers come from.
import { ASK_STREAM, count, parseSearch, pct, usd, type AskAnswer, type AskEvent, type Slot, type ViewSearch } from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadCube, loadIds, loadManifest, type Places } from "./data";
import { eventFrame, type EventFrame } from "./eventFrame";
import { median, metricOf, parseFocus, tractsIn } from "./stats";
import { frame, resolve, type Frame, type Resolved } from "./view";

/**
 * Send the question and read the answer as a stream: each plain-words step arrives as the models
 * run (onStep), then the answer. A server that answers with plain JSON works the same, minus steps.
 */
export async function askQuestion(q: string, context: Record<string, string | number>, signal?: AbortSignal, deep = false, onStep?: (text: string) => void): Promise<AskAnswer & { q: string }> {
  const r = await fetch("/api/v1/ask", {
    method: "POST", headers: { "content-type": "application/json", accept: `${ASK_STREAM}, application/json` },
    body: JSON.stringify({ q, context, ...(deep ? { deep: true } : {}) }), signal,
  });
  if (!r.ok) {
    const p = (await r.json().catch(() => ({}))) as { title?: string };
    throw new Error(p.title ?? `Ask failed (${r.status})`);
  }
  if (!r.body || !(r.headers.get("content-type") ?? "").startsWith(ASK_STREAM)) return { ...((await r.json()) as AskAnswer), q };
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    buf += value ?? "";
    const lines = buf.split("\n");
    buf = done ? "" : lines.pop()!;
    for (const line of lines) {
      if (!line.trim()) continue;
      const ev = JSON.parse(line) as AskEvent;
      if (ev.type === "step") onStep?.(ev.text);
      else if (ev.type === "answer") return { ...ev.answer, q };
      else throw new Error(ev.title);
    }
    if (done) throw new Error("Ask stopped before it answered");
  }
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
    out.measure = ev.unit.replace(/[._-]+/g, " ");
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

/**
 * Slot values for a view that is not on screen (a deep-analysis section): load what that view would
 * draw and compute the same numbers the map would show. Rent views use the tract cube; dataset views
 * use the dataset's own frame.
 */
export async function valuesFor(boot: Boot, places: Places, raw: Record<string, string | number>): Promise<Partial<Record<Slot, string>>> {
  const search = parseSearch(raw);
  const rent = boot.datasets.rent!;
  const r = resolve(rent, search);
  if (!r) return {};
  const focus = parseFocus(search.focus, places);
  const working = focus ? tractsIn(focus, places) : undefined;
  const placeName = focus?.name;
  const primary = !search.layers.includes("rent") ? search.layers.find((l) => l !== "boro") : undefined;
  if (primary) {
    const m = await loadManifest(boot.root, boot.datasets, primary);
    const ev = m ? await eventFrame(m, search.year ?? 9999, search.cat) : undefined;
    return ev ? slotValues({ search, r, ev, working: ev.level === "tract" ? working : undefined, placeName, places }) : {};
  }
  const e = r.info.entry;
  const cur = e.slices[r.year]?.[r.basis];
  const base = r.lens === "change" ? e.slices[r.from]?.[r.basis] : undefined;
  if (!cur) return {};
  const [ids, c, b] = await Promise.all([loadIds(e.ids), loadCube(cur), base ? loadCube(base) : undefined]);
  return slotValues({ search, r, fr: frame(r, rent, ids, c, b), working, placeName, places });
}
