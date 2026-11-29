// The browser side of Ask: send the question, and fill the answer's headline slots from the data
// this view already draws. The server never sends a number to show; this is where numbers come from.
import {
  ASK_STREAM,
  count,
  parseSearch,
  pct,
  usd,
  whereStep,
  type AskAnswer,
  type AskEvent,
  type AskVia,
  type Slot,
  type ViewSearch,
} from "@bludhaven/schema";
import type { Boot } from "./boot";
import { loadCube, loadIds, loadManifest, type Places } from "./data";
import { eventFrame, type EventFrame } from "./eventFrame";
import { median, metricOf, parseFocus, tractsIn } from "./stats";
import { frame, inRank, resolve, type Frame, type Resolved } from "./view";
import { ChallengeError } from "./pool";
import {
  corrWords,
  joinStats,
  loadSecond,
  withinAt,
  type JoinStats,
  type Series,
} from "./join";

/**
 * Send the question and read the answer as a stream: each plain-words step arrives as the models
 * run (onStep), then the answer. A server that answers with plain JSON works the same, minus steps.
 */
export async function askQuestion(
  q: string,
  context: Record<string, string | number>,
  signal?: AbortSignal,
  deep = false,
  onStep?: (text: string) => void,
  turnstile?: string,
  via?: AskVia,
): Promise<AskAnswer & { q: string }> {
  const r = await fetch("/api/v1/ask", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: `${ASK_STREAM}, application/json`,
      ...(turnstile ? { "x-turnstile": turnstile } : {}),
    },
    body: JSON.stringify({
      q,
      context,
      ...(deep ? { deep: true } : {}),
      ...(via ? { via } : {}),
    }),
    signal,
  });
  if (!r.ok) {
    const p = (await r.json().catch(() => ({}))) as {
      title?: string;
      type?: string;
      detail?: string;
    };
    // The pool's abuse check: run Turnstile, then ask again with its token (lib/pool.ts).
    if (
      r.status === 403 &&
      p.type === "urn:bludhaven:ask:challenge" &&
      p.detail
    )
      throw new ChallengeError(p.detail);
    throw new Error(p.title ?? `Ask failed (${r.status})`);
  }
  if (!r.body || !(r.headers.get("content-type") ?? "").startsWith(ASK_STREAM))
    return { ...((await r.json()) as AskAnswer), q };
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
  if (!t)
    return places?.nta[id]?.[0] ?? (/^\d{5}$/.test(id) ? `ZIP ${id}` : id);
  return `${t[0].replace("Census tract", "Tract")}, ${places?.nta[t[1]]?.[0] ?? t[2]}`;
};

export function slotValues(a: {
  search: ViewSearch;
  r: Resolved;
  fr?: Frame;
  ev?: EventFrame;
  working?: Set<string>;
  placeName?: string;
  places?: Places;
  join?: JoinStats;
  /** A rank already made fair (lib/rates): its leaders name the top and bottom. */
  rate?: { per: string; rows: { id: string; v: number | null }[] };
}): Partial<Record<Slot, string>> {
  const { search, r, fr, ev, working, places, join } = a;
  const out: Partial<Record<Slot, string>> = {
    place: a.placeName ?? "the city",
  };
  if (join) {
    // Counts are an average per area, one decimal under ten ("2.4"); rent is dollars or a percent.
    const fmt = (v: number) =>
      ev
        ? v < 10
          ? v.toFixed(1)
          : count(v)
        : r.lens === "change"
          ? pct(v)
          : usd(v);
    if (join.inValue != null) out.inValue = fmt(join.inValue);
    if (join.outValue != null) out.outValue = fmt(join.outValue);
    if (join.ratio != null)
      out.ratio = `${join.ratio < 10 ? join.ratio.toFixed(1) : count(join.ratio)}× the rate`;
    else if (join.inValue != null && join.outValue != null && !ev)
      out.ratio =
        r.lens === "change"
          ? `${pct(join.inValue - join.outValue)} points apart`
          : `${usd(join.inValue - join.outValue)} apart`;
    if (join.rho != null) out.corr = corrWords(join.rho);
  }
  if (ev) {
    out.period = ev.period;
    out.measure = ev.unit.replace(/[._-]+/g, " ");
    const all = ev.frame.ids
      .map((id, i) => ({
        id,
        v: ev.frame.areas[i]!.value,
        ok: inRank(ev.frame.areas[i]!),
      }))
      .filter((x) => x.v != null && (!working || working.has(x.id)));
    out.value = count(all.reduce((s, x) => s + x.v!, 0));
    out.count = count(all.length);
    // The total counts every area; the top and bottom name only areas the quality step lets rank.
    const rows = ev.rankable ? all.filter((x) => x.ok) : [];
    rows.sort((p, q) => q.v! - p.v!);
    if (rows[0]) {
      out.top = tractName(places, rows[0].id);
      out.topValue = count(rows[0].v!);
    }
    const low = rows.filter((x) => x.v! > 0).pop();
    if (low) {
      out.bottom = tractName(places, low.id);
      out.bottomValue = count(low.v!);
    }
    const lead = a.rate?.rows[0];
    if (lead?.v != null) {
      const v = `${lead.v < 10 ? lead.v.toFixed(1) : count(Math.round(lead.v))} per 1,000 ${a.rate!.per}`;
      if (search.rank === "bottom") {
        out.bottom = tractName(places, lead.id);
        out.bottomValue = v;
      } else {
        out.top = tractName(places, lead.id);
        out.topValue = v;
      }
    }
    return out;
  }
  if (!fr) return out;
  const per = (y: number) => r.info.entry.periods[y] ?? String(y);
  out.period =
    r.lens === "change" ? `${per(r.from)} to ${per(r.year)}` : per(r.year);
  out.measure = r.lens === "change" ? "rent change" : "median rent";
  const fmt = (v: number) => (r.lens === "change" ? pct(v) : usd(v));
  const all = fr.ids
    .map((id, i) => ({
      id,
      v: metricOf(r, fr, i),
      clear: fr.areas[i]!.clear,
      ok: inRank(fr.areas[i]!),
    }))
    .filter(
      (x) =>
        x.v != null &&
        (!working || working.has(x.id)) &&
        (r.lens !== "change" || !search.rank || x.clear),
    );
  const m = median(all.map((x) => x.v!));
  if (m != null) out.value = fmt(m);
  out.count = count(all.length);
  const rows = all.filter((x) => x.ok);
  rows.sort((p, q) => q.v! - p.v!);
  // A top-coded median ("$3,619+") ties with every other one at the cap: name the tie, not a tract.
  const capped =
    r.lens === "amount"
      ? rows.filter(
          (x) => x.v === rows[0]?.v && fr.areas[fr.ids.indexOf(x.id)]?.top,
        ).length
      : 0;
  if (rows[0]) {
    out.top =
      capped > 1
        ? `${count(capped)} tracts tied at the Census cap`
        : tractName(places, rows[0].id);
    out.topValue = `${fmt(rows[0].v!)}${capped ? "+" : ""}`;
  }
  const last = rows[rows.length - 1];
  if (last) {
    out.bottom = tractName(places, last.id);
    out.bottomValue = fmt(last.v!);
  }
  return out;
}

/**
 * Slot values for a view that is not on screen (a deep-analysis section): load what that view would
 * draw and compute the same numbers the map would show. Rent views use the tract cube; dataset views
 * use the dataset's own frame.
 */
export async function valuesFor(
  boot: Boot,
  places: Places,
  raw: Record<string, string | number>,
): Promise<Partial<Record<Slot, string>>> {
  const search = parseSearch(raw);
  const rent = boot.datasets.rent!;
  const r = resolve(rent, search);
  if (!r) return {};
  const focus = parseFocus(search.focus, places);
  const working = focus ? tractsIn(focus, places) : undefined;
  const placeName = focus?.name;
  const primary = !search.layers.includes("rent")
    ? search.layers.find((l) => l !== "boro")
    : undefined;
  if (primary) {
    const m = await loadManifest(boot.root, boot.datasets, primary);
    const ev = m
      ? await eventFrame(
          m,
          search.year ?? 9999,
          search.cat,
          undefined,
          whereStep(search.steps) ? search.level : undefined,
        )
      : undefined;
    if (!ev) return {};
    const join = await joinFor(
      boot,
      search,
      places,
      {
        level: ev.level,
        ids: ev.frame.ids,
        values: ev.frame.areas.map((x) => x.value),
        kind: "count",
        label: ev.unit,
      },
      working,
    );
    return slotValues({
      search,
      r,
      ev,
      working:
        join && join.cmp !== "vs"
          ? join.lit
          : withinAt(ev.level, working, places),
      placeName,
      places,
      join,
    });
  }
  const e = r.info.entry;
  const cur = e.slices[r.year]?.[r.basis];
  const base = r.lens === "change" ? e.slices[r.from]?.[r.basis] : undefined;
  if (!cur) return {};
  const [ids, c, b] = await Promise.all([
    loadIds(e.ids),
    loadCube(cur),
    base ? loadCube(base) : undefined,
  ]);
  const fr = frame(r, rent, ids, c, b);
  const join = await joinFor(
    boot,
    search,
    places,
    {
      level: r.info.level as Series["level"],
      ids,
      values: ids.map((_, i) => metricOf(r, fr, i)),
      kind: "rent",
      label: "rent",
    },
    working,
  );
  return slotValues({
    search,
    r,
    fr,
    working: join && join.cmp !== "vs" ? join.lit : working,
    placeName,
    places,
    join,
  });
}

async function joinFor(
  boot: Boot,
  search: ViewSearch,
  places: Places,
  primary: Series,
  within?: Set<string>,
): Promise<JoinStats | undefined> {
  const step = whereStep(search.steps);
  if (!step) return undefined;
  const second = await loadSecond(boot, search, step, primary.level, places);
  return second
    ? joinStats(
        primary,
        second,
        step.cmp,
        withinAt(primary.level, within, places),
      )
    : undefined;
}
