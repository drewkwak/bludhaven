// Restaurant lists Ask answers on its own (usefulness Q30–Q32), from the restaurants set: those the
// Health Department closed in the last year, open again or not (or, before closures.json is
// published, those closed today), those failing in a place, and the cleanest
// A grades in a place. A place comes from the selection ("near me") or the question ("in the East
// Village"); closures without a place are citywide. Each listed restaurant is a numbered mark on the
// map; a row and its mark light each other, and picking a row takes the map to it and opens its latest
// inspection under it.
import { groupName } from "../../lib/ntaName";
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { parseQuestion } from "../../lib/parse";
import { pubJson } from "../../lib/pub";
import { bestByCuisine, bestFirst, gradeFirst, closedFirst, closuresSince, cuisineOf, failingNear, nearAsked, ntasNear, pestCodes, type Point, type RestaurantAsk } from "../../lib/restaurants";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { day, FAIL, joinPath, plainViolation, titleCase, toRestaurant, worstFirst, type Restaurant, type RestaurantsIndex } from "./failing";
import { lowerName } from "../../lib/lowerName";
import { addressAt } from "../../lib/addresses";
import { useAnswerMap, useMarkRow } from "../../lib/answerPaint";
import { AnswerMarks } from "../../lib/answerMap";
import { useContext, useEffect, useState } from "react";
import { RestaurantReport } from "./RestaurantReport";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
/** The most rows drawn as marks: past this a citywide list is a map of the city, not of these. */
const MARKED = 300;
const r2 = stylex.create({ end: { textAlign: "end" }, h: { margin: "14px 0 4px" } });
const COLS = "20px minmax(0,1fr) 96px";
type At = { level: "nta" | "tract" | "zip"; id: string };
type Row = Restaurant & { nta: string | null; lon: number | null; lat: number | null; m?: number };
/** Neighborhood shards read around a point: any whose centre is this close can hold a row within the widest radius. */
const SHARD_KM = 3;
/** How far back the closures list reaches. */
const CLOSURE_MONTHS = 12;
const monthsBefore = (iso: string, n: number) => { const x = new Date(`${iso}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() - n); return x.toISOString().slice(0, 10); };

export function RestaurantList({ kind, at: given, q = "", boot, places, ask }: { kind: RestaurantAsk; at?: At; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const named = !given && places ? parseQuestion(q, places).place : undefined;
  const at: At | undefined = given ?? (named?.kind === "nta" ? { level: "nta", id: named.id } : named?.kind === "tract" ? { level: "tract", id: named.id } : undefined);
  // "Near me" with a place on screen: by distance from the place's centre, not by its boundary.
  const centre = ((): Point | undefined => {
    if (kind !== "failing" || !at || !nearAsked(q) || !places) return undefined;
    const id0 = at.id.split("+")[0]!;
    const xy = at.level === "nta" ? places.nta[id0]?.slice(2) : at.level === "tract" ? places.tract[id0]?.slice(3) : places.zip?.[id0];
    return xy && typeof xy[0] === "number" && typeof xy[1] === "number" ? { lon: xy[0], lat: xy[1] } : undefined;
  })();
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "restaurantlists");
    const f = m?.files;
    if (!f?.index) return null;
    const index = await pubJson<RestaurantsIndex>(f.index);
    const col = (k: string) => (index.fields as readonly string[]).indexOf(k);
    const read = (rows: unknown[][]): Row[] => rows.map((r) => ({ ...toRestaurant(r, index.fields), nta: (r[col("nta")] as string | null) ?? null, lon: (r[col("lon")] as number | null) ?? null, lat: (r[col("lat")] as number | null) ?? null }));
    if (!at) {
      // Closures citywide: every one in the last year where the file exists, else those closed today.
      if (kind === "closed" && f.closures) return { index, rows: read(await pubJson<unknown[][]>(f.closures)), scope: undefined, history: true };
      if (kind === "best" || kind === "all" || !f.failed) return { index, rows: [] as Row[], scope: undefined };
      return { index, rows: read(await pubJson<unknown[][]>(f.failed)), scope: undefined };
    }
    if (!f.nta) return null;
    if (centre && places) {
      const raw = (await Promise.all(ntasNear(places.nta, centre, SHARD_KM).map((n) => pubJson<unknown[][]>(joinPath(f.nta!, `${n}.json`)).catch(() => [])))).flat();
      const near = failingNear(read(raw), centre);
      return { index, rows: near.rows as Row[], scope: at, near: { radius: near.radius, total: near.inRadius } };
    }
    // A name can cover several neighborhoods ("Astoria" is QN0103+QN0104): read each one's shard.
    const ids = at.id.split("+");
    const shards = at.level === "zip" ? index.zip_ntas?.[at.id] ?? [] : (at.level === "tract" ? ids.map((t) => places?.tract[t]?.[1]) : ids).filter((x): x is string => !!x);
    const raw = (await Promise.all(shards.map((n) => pubJson<unknown[][]>(joinPath(f.nta!, `${n}.json`)).catch(() => [])))).flat();
    const key = col(at.level === "zip" ? "zip" : at.level);
    const want = new Set(ids);
    const rows = read(raw.filter((r) => want.has(String(r[key]))));
    // A place's file holds every restaurant there, so its closures are a history too.
    return { index, rows, scope: at, history: kind === "closed" };
  }, [kind, at?.level, at?.id, centre?.lon, centre?.lat]).data;
  const near = d && "near" in d ? d.near : undefined;
  const history = !!d && "history" in d && d.history === true;
  const since = d?.index.as_of ? monthsBefore(d.index.as_of, CLOSURE_MONTHS) : "";

  const oneName = (lv: At["level"], id: string) => (lv === "nta" ? places?.nta[id]?.[0] : lv === "zip" ? msg.pl2_zip({ id }) : places?.tract[id]?.[0].replace("Census tract", msg.pl2_tract_word())) ?? id;
  // Follow-ups ask the search reader, which reads English: the place in English words.
  const oneQ = (lv: At["level"], id: string) => (lv === "nta" ? places?.nta[id]?.[0] : lv === "zip" ? `ZIP ${id}` : places?.tract[id]?.[0].replace("Census tract", "Tract")) ?? id;
  const placeName = (lv: At["level"], id: string) => groupName(id.split("+").map((x) => oneName(lv, x)));
  // "Near 100 Broadway": named by the address the question gave, measured from its tract (QA-192).
  const address = at?.level === "tract" ? addressAt(q) : undefined;
  // With its borough, so the answer says which copy of the address it read (QA-205).
  const boro = address && at?.level === "tract" ? places?.tract[at.id]?.[2] : undefined;
  const where = address ? msg.pl2_rl_tract_at({ address: titleCase(address), boroKnown: boro ? "yes" : "no", boro: boro ?? "" }) : at ? placeName(at.level, at.id) : msg.pl2_rl_city();
  const whereQ = address ? `the census tract at ${titleCase(address)}${boro ? `, ${boro}` : ""}` : at ? groupName(at.id.split("+").map((x) => oneQ(at.level, x))) : "the city";
  // "Best Chinese food grades in Flushing": the cleanest list kept to the cuisine named.
  const cuisine = (kind === "best" || kind === "all") && d ? cuisineOf(q, [...new Set(d.rows.map((r) => r.cuisine).filter(Boolean))]) : undefined;
  const pool = d ? (cuisine ? d.rows.filter((r) => r.cuisine === cuisine) : d.rows) : [];
  const byCuisine = kind === "best" && !cuisine && d ? bestByCuisine(d.rows, 6) : [];
  const closures = history && d ? closuresSince(d.rows, since) : [];
  const reopened = closures.filter((r) => r.reopened).length;
  // "Restaurants with rats": cited for that pest on the latest inspection, failing or not.
  const pest = kind === "pests" ? pestCodes(q) : undefined;
  const hasPest = (r: Row) => !!pest && r.codes.some((c) => pest.codes.includes(c));
  const list = !d ? [] : near ? d.rows : pest ? d.rows.filter(hasPest).sort(worstFirst) : kind === "closed" ? (history ? closures : closedFirst(d.rows)) : kind === "best" ? bestFirst(pool) : kind === "all" ? gradeFirst(pool) : d.rows.filter((r) => r.failed > 0).sort(worstFirst);
  // Every listed restaurant is a numbered mark on the map, so the list can show them all.
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, SHOWN);
  const top = shown[0];
  const asOf = d?.index.as_of ? ` · ${msg.pl2_rl_as_of({ date: day(d.index.as_of) })}` : "";
  const metres = (m: number) => (m < 100 ? `${Math.round(m / 10) * 10} m` : `${Math.round(m / 50) * 50} m`);
  const title = near ? msg.pl2_rl_t_near() : pest ? msg.pl2_rl_t_pest({ words: pest.words }) : kind === "closed" ? msg.pl2_rl_t_closed() : kind === "best" ? msg.pl2_rl_t_best() : kind === "all" ? (cuisine ? msg.pl2_rl_t_cuisine({ cuisine }) : msg.pl2_rl_t_all()) : msg.pl2_rest_title();
  const marked = list.slice(0, MARKED);
  useAnswerMap(d && marked.length ? {
    kind: "marks",
    marks: marked.map((r) => (r.lon != null && r.lat != null ? { lon: r.lon, lat: r.lat } : null)),
    title,
    unit: msg.pl2_rl_unit({ scope: near ? "near" : at ? "place" : "city", n: count(marked.length), dist: near ? metres(near.radius) : "", where }),
  } : null, [d, marked.length, list[0]?.camis, title, where]);
  const mk = useMarkRow();
  // A mark picked on the map past the first rows opens the whole list, so its row is there.
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => {
    if (picked && picked.i >= SHOWN) setAll(true);
  }, [picked]);
  const n = count(list.length);
  const kindOf = cuisine ? "yes" : "no", cuisineWords = cuisine ? lowerName(cuisine) : "";
  const headline = !d ? undefined
    : near ? (top?.m != null
      ? msg.pl2_rl_near({ count: list.length, n, total: count(near.total), dist: metres(near.radius), where, name: titleCase(top.name), away: metres(top.m), tail: top.failed & FAIL.closed ? "closed" : top.score != null ? "score" : "none", score: String(top.score ?? "") })
      : msg.pl2_rl_near_none({ total: count(near.total), dist: metres(near.radius), where }))
    : pest ? (list.length ? msg.pl2_rl_pest({ scoped: at ? "yes" : "no", count: list.length, n, total: count(d.rows.length), where, words: pest.words }) : at ? msg.pl2_rl_pest_none({ total: count(d.rows.length), where, words: pest.words }) : undefined)
    : kind === "all" ? (at ? msg.pl2_rl_all({ kind: kindOf, cuisine: cuisineWords, count: list.length, n, where, a: count(list.filter((r) => r.grade === "A" && !r.failed).length), failing: count(list.filter((r) => r.failed > 0).length) }) : undefined)
    : kind === "best" ? (top ? msg.pl2_rl_best({ name: titleCase(top.name), where, kind: kindOf, cuisine: cuisineWords, score: top.score ?? 0, points: String(top.score ?? ""), noCritical: top.critical === 0 ? "yes" : "no" }) : undefined)
    : kind === "closed" && history ? (list.length
      ? msg.pl2_rl_closed_history({ count: list.length, n, scoped: at ? "yes" : "no", where, months: String(CLOSURE_MONTHS), reopened, r: count(reopened), still: list.length - reopened, s: count(list.length - reopened) })
      : msg.pl2_rl_closed_history_none({ where, months: String(CLOSURE_MONTHS) }))
    : kind === "closed" ? (list.length
      ? msg.pl2_rl_closed_now({ count: list.length, n, scoped: at ? "yes" : "no", where, latest: top?.last_closed ? "yes" : "no", name: top ? titleCase(top.name) : "", date: top?.last_closed ? day(top.last_closed) : "" })
      : msg.pl2_rl_closed_now_none({ where }))
    : list.length ? msg.pl2_rl_failing({ count: list.length, n, total: count(at ? d.rows.length : d.index.totals.restaurants), where }) : at ? msg.pl2_rl_failing_none({ total: count(d.rows.length), where }) : undefined;
  const lede = d === undefined ? msg.pl2_rl_reading()
    : d === null ? msg.pl2_rl_unpublished()
    : pest && !at ? msg.pl2_rl_l_pest_city({ words: pest.words })
    : pest ? msg.pl2_rl_l_pest({ words: pest.words })
    : kind === "all" && !at ? msg.pl2_rl_l_all_city()
    : kind === "all" ? msg.pl2_rl_l_all()
    : kind === "best" && !at ? msg.pl2_rl_l_best_city()
    : kind === "best" ? msg.pl2_rl_l_best({ count: list.length, n, total: count(pool.length), kind: kindOf, cuisine: cuisineWords })
    : near ? msg.pl2_rl_l_near({ dist: metres(near.radius), where, widened: near.radius > 800 ? "yes" : "no" })
    : kind === "closed" && history ? msg.pl2_rl_l_history({ date: day(since) })
    : kind === "closed" ? msg.pl2_rl_l_closed()
    : msg.pl2_rl_l_failing();
  const sub = (r: Row) => [r.address && titleCase(r.address), r.cuisine, !at && r.nta ? places?.nta[r.nta]?.[0] : undefined].filter(Boolean).join(" · ");
  const val = (r: Row) => (kind === "closed" ? day(r.last_closed ?? r.inspected).replace(/, \d{4}$/, "") : r.failed & FAIL.closed ? msg.pl2_rest_closed() : r.score != null ? (r.grade ? `${r.grade} · ${r.score} pts` : `${r.score} pts`) : r.grade ?? "–");
  const why = (r: Row) => (pest ? r.codes.filter((c) => pest.codes.includes(c)) : r.codes).map((c) => d?.index.violations[c]).filter(Boolean)[0];
  return (
    <Answer
      label={title}
      kick={`${msg.pl2_rl_kick({ scope: near ? msg.pl2_rl_within({ dist: metres(near.radius), where }) : at ? where : msg.pl2_rl_citywide() })}${asOf}`}
      headline={headline ?? title}
      lede={lede}
      note={d ? msg.pl2_rl_note() : undefined}
      next={ask ? (kind === "closed" ? [{ label: msg.pl2_rl_n_selection(), go: () => ask("restaurants that failed inspection near me") }]
        : kind === "all" && at ? [{ label: msg.pl2_rl_n_failing({ where }), go: () => ask(`restaurants that failed inspection in ${whereQ}`) }, { label: msg.pl2_rl_n_cleanest({ where }), go: () => ask(`best food safety grades in ${whereQ}`) }]
        : kind === "best" ? [{ label: msg.pl2_rl_n_failing({ where }), go: () => ask(`restaurants that failed inspection in ${whereQ}`) }, { label: msg.pl2_rl_n_closed(), go: () => ask("which restaurants have been closed by the health department") }]
        : near ? [{ label: msg.pl2_rl_n_anywhere({ where }), go: () => ask(`restaurants that failed inspection in ${whereQ}`) }, { label: msg.pl2_rl_n_cleanest({ where }), go: () => ask(`best food safety grades in ${whereQ}`) }]
        : [{ label: msg.pl2_rl_n_cleanest({ where }), go: () => ask(`best food safety grades in ${whereQ}`) }, { label: msg.pl2_rl_n_closed(), go: () => ask("which restaurants have been closed by the health department") }]) : undefined}
    >
      {shown.length ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.camis}>
              <button type="button" {...mk.row(i)} title={why(r)} {...stylex.props(s.row, s.button, mk.lit === i && s.lit)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n, mk.lit === i && s.nLit)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{titleCase(r.name)}</span>
                  <span {...stylex.props(s.sub)}>{kind !== "best" && kind !== "all" && !near && why(r) ? plainViolation(why(r)) : sub(r)}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{val(r)}</span>
                  <span {...stylex.props(s.sub, r2.end)}>{history && kind === "closed" ? ((r as Row & { reopened?: boolean }).reopened ? msg.pl2_rl_reopened() : msg.pl2_rl_still_closed()) : r.m != null ? metres(r.m) : kind === "best" || kind === "all" ? (r.graded ? msg.pl2_rl_graded({ date: day(r.graded).replace(/, \d{4}$/, "") }) : "") : r.critical ? msg.pl2_rl_critical({ count: r.critical, n: String(r.critical) }) : ""}</span>
                </span>
              </button>
              {mk.open === i && d ? <RestaurantReport r={r} violations={d.index.violations} full={!!boot.root.datasets.businesses} where={kind !== "all"} /> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {list.length > SHOWN ? <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>{all ? msg.pl2_show_fewer() : msg.pl2_show_all({ n: count(list.length) })}</button> : null}
      {byCuisine.length > 1 ? (
        <>
          <p {...stylex.props(s.kick, r2.h)}>{msg.pl2_rl_cuisines()}</p>
          <ol {...stylex.props(s.rows)}>
            {byCuisine.map((c) => (
              <li key={c.cuisine}>
                <button type="button" onClick={() => ask?.(`best ${lowerName(c.cuisine)} food safety grades in ${whereQ}`)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span />
                  <span {...stylex.props(s.who)}><span {...stylex.props(s.name)}>{c.cuisine}</span><span {...stylex.props(s.sub)}>{msg.pl2_rl_with_a({ name: titleCase(c.best.name), n: count(c.count) })}</span></span>
                  <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>A · {c.best.score} pts</span></span>
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
