// "Most dangerous intersections in Queens", "where do cyclists get hit most?" (usefulness Q26, Q27):
// the intersections set's citywide worst list, filtered to a borough or neighborhood when one is named, ranked by
// people killed then injured (or by pedestrians or cyclists injured). Each is a numbered mark on the
// map; a row and its mark light each other, and picking a row takes the map to it and opens its
// crashes by year under it.
import * as stylex from "@stylexjs/stylex";
import { count, type EntityRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { bikeAt, bikeTally, boroughIn, rankIntersections, X, xName, type XBy, type XIndex } from "../../lib/intersections";
import type { Nav } from "../shell/Workspace";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { Answer, s } from "./Answer";
import { useAnswerMap, useMarkRow } from "../../lib/answerPaint";
import { AnswerMarks } from "../../lib/answerMap";
import { useContext, useEffect, useState } from "react";
import { placeName } from "./CrimeKinds";
import { m as msg } from "../../paraglide/messages.js";

/** Intersections drawn as rings: the worst ones, more than the list shows. */
const MAPPED = 100;

const SHOWN = 15;
/** The pipeline's distance for a bike route to count at a corner, when the index predates naming it. */
const BIKE_NEAR_M = 25;
const COLS = "20px minmax(0,1fr) auto";
const TITLE: Record<XBy, () => string> = { severity: msg.pl_x_title_severity, ped: msg.pl_x_title_ped, cyc: msg.pl_x_title_cyc };
const HEADLINE: Record<XBy, typeof msg.pl_x_headline_severity> = { severity: msg.pl_x_headline_severity, ped: msg.pl_x_headline_ped, cyc: msg.pl_x_headline_cyc };
const crashes = (n: number) => msg.pl_x_crashes({ count: n, n: count(n) });
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const st = stylex.create({ none: { color: color.fg2 } });
const title = (b: string) => b.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export function IntersectionRank({ by, q, at = [], boot, places, ask }: { by: XBy; q?: string; at?: EntityRef[]; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const ix = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "intersections");
    return m?.files?.index ? pubJson<XIndex>(m.files.index) : null;
  }, []).data;
  // A neighborhood asked about keeps its own corners; otherwise a borough named in the words.
  const hood = at.length && at.every((e) => e.kind === "nta") ? at : undefined;
  const ntas = hood ? new Set(hood.map((e) => e.id)) : undefined;
  const boro = ntas ? undefined : boroughIn(q ?? "");
  const ranked = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro, ntas) : [];
  const rows = ranked.slice(0, SHOWN);
  const head = by === "cyc" ? X.cyc : by === "ped" ? X.ped : undefined;
  const all = ranked.slice(0, MAPPED);
  const placeLabel = hood ? placeName(hood, places) : boro ? title(boro) : undefined;
  // The worst intersections, each a numbered mark as in the list; the list shows them all on request.
  const [showAll, setShowAll] = useState(false);
  const listed = showAll ? all : rows;
  useAnswerMap(ix && all.length ? {
    kind: "marks",
    marks: all.map(({ row }) => (row[3] != null && row[4] != null ? { lon: row[3], lat: row[4] } : null)),
    title: placeLabel ? msg.pl_x_title_in({ title: TITLE[by](), place: placeLabel }) : TITLE[by](),
    unit: (head === X.cyc ? msg.pl_x_unit_cyc : head === X.ped ? msg.pl_x_unit_ped : msg.pl_x_unit_hurt)({ n: count(all.length), year: String(ix.ranked_from) }),
  } : null, [ix, by, boro, placeLabel]);
  const mk = useMarkRow();
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => {
    if (picked && picked.i >= SHOWN) setShowAll(true);
  }, [picked]);
  // Cyclist rankings read against the street: which of the worst corners have a bike lane at all.
  const near = ix?.bike_near_m ?? BIKE_NEAR_M;
  const bikes = by === "cyc" ? bikeTally(rows.map((r) => r.row)) : undefined;
  const bikeLine = bikes ? msg.pl_x_bike_line({ count: bikes.protected, rows: count(rows.length), protected: count(bikes.protected), m: String(near), other: count(bikes.other), none: count(bikes.none) }) : "";
  // " in Queens": the place a list is kept to, read into each sentence that names it.
  const where = placeLabel ? msg.pl_x_where({ place: placeLabel }) : "";
  // The index keeps the city's worst corners, so a neighborhood's list is its share of those.
  const among = hood && ix ? msg.pl_x_among({ count: ranked.length, top: count(ix.top.length), n: count(ranked.length), where }) : "";
  const top = rows[0];
  const worst = top ? (head != null ? (by === "cyc" ? msg.pl_x_worst_cyc : msg.pl_x_worst_ped)({ n: count(top.t[head]!) })
    : top.t[X.killed]! ? msg.pl_x_worst_killed({ count: top.t[X.killed]!, killed: count(top.t[X.killed]!), n: count(top.t[X.injured]!) }) : msg.pl_x_worst_injured({ n: count(top.t[X.injured]!) })) : "";
  return (
    <Answer
      label={msg.pl_x_label()}
      kick={ix ? msg.pl_x_kick_years({ place: placeLabel ?? msg.pl_x_nyc(), year: String(ix.ranked_from) }) : msg.pl_x_kick({ place: placeLabel ?? msg.pl_x_nyc() })}
      headline={top ? HEADLINE[by]({ name: xName(top.row), where, worst, year: String(ix!.ranked_from) }) : ix && hood ? msg.pl_x_none_here({ n: count(ix.top.length), where }) : placeLabel ? msg.pl_x_title_in({ title: TITLE[by](), place: placeLabel }) : TITLE[by]()}
      lede={ix === undefined ? msg.pl_x_loading() : ix === null ? msg.pl_x_missing()
        : [among, (head === X.cyc ? msg.pl_x_lede_cyc : head === X.ped ? msg.pl_x_lede_ped : msg.pl_x_lede_severity)(), bikeLine].filter(Boolean).join(" ")}
      note={ix ? (bikes ? `${msg.pl_x_note()} ${msg.pl_x_note_protected()}` : msg.pl_x_note()) : undefined}
      next={ix && ask ? [
        ...(by !== "ped" ? [{ label: msg.pl_x_next_ped(), go: () => ask(`where are pedestrians hit most${placeLabel ? ` in ${placeLabel}` : ""}`) }] : []),
        ...(by !== "cyc" ? [{ label: msg.pl_x_next_cyc(), go: () => ask(`where do cyclists get hit most${placeLabel ? ` in ${placeLabel}` : ""}`) }] : []),
        ...(by !== "severity" ? [{ label: msg.pl_x_next_severity(), go: () => ask(`most dangerous intersections${placeLabel ? ` in ${placeLabel}` : ""}`) }] : []),
        ...(hood ? [{ label: msg.pl_x_next_citywide(), go: () => ask(by === "cyc" ? "where do cyclists get hit most" : by === "ped" ? "where are pedestrians hit most" : "most dangerous intersections") }] : []),
      ] : undefined}
    >
      {rows.length ? (
        <ol {...stylex.props(s.rows)}>
          {listed.map(({ row, t: v }, i) => (
            <li key={`${row[0]}|${row[1]}|${row[2]}`}>
              <button type="button" {...mk.row(i)} {...stylex.props(s.row, s.button, mk.lit === i && s.lit)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n, mk.lit === i && s.nLit)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{xName(row)}</span>
                  <span {...stylex.props(s.sub)}>
                    {row[5] ? `${places?.nta[row[5]]?.[0] ?? row[5]} · ` : ""}{msg.pl_x_row({ crashes: crashes(v[X.crashes]!), ped: count(v[X.ped]!), cyc: count(v[X.cyc]!) })}
                  </span>
                  {by === "cyc" && bikeAt(row, near) ? <span {...stylex.props(s.sub, !row[7] && st.none)}>{cap(bikeAt(row, near)!)}</span> : null}
                </span>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>
                  {head != null ? count(v[head]!) : v[X.killed]! > 0 ? msg.pl_x_killed({ n: count(v[X.killed]!) }) : msg.pl_x_hurt({ n: count(v[X.injured]!) })}
                </span>
              </button>
              {mk.open === i && ix ? (
                <div {...stylex.props(s.record)}>
                  <p {...stylex.props(s.recordLine)}>
                    {(v[X.killed]! ? msg.pl_x_record_killed : msg.pl_x_record)({ year: String(ix.ranked_from), crashes: crashes(v[X.crashes]!), hurt: count(v[X.injured]!), killed: count(v[X.killed]!), ped: count(v[X.ped]!), cyc: count(v[X.cyc]!) })}
                  </p>
                  {bikeAt(row, near) ? <p {...stylex.props(s.recordLine)}>{cap(bikeAt(row, near)!)}.</p> : null}
                  <ol aria-label={msg.pl_lane_by_year()} {...stylex.props(s.rows)}>
                    {row[6].filter((y) => y[0]! >= ix.ranked_from).toReversed().map((y) => (
                      <li key={y[0]} {...stylex.props(s.recordLine)}>
                        {(y[1 + X.killed]! ? msg.pl_x_year_killed : msg.pl_x_year)({ year: String(y[0]), crashes: crashes(y[1 + X.crashes]!), hurt: count(y[1 + X.injured]!), killed: count(y[1 + X.killed]!) })}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {all.length > SHOWN ? <button type="button" onClick={() => setShowAll(!showAll)} {...stylex.props(s.more)}>{showAll ? msg.pl_show_fewer() : msg.pl_show_all({ n: count(all.length) })}</button> : null}
    </Answer>
  );
}
