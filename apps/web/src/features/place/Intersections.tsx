// "Most dangerous intersections in Queens", "where do cyclists get hit most?" (usefulness Q26, Q27):
// the intersections set's citywide worst list, filtered to a borough when one is named, ranked by
// people killed then injured (or by pedestrians or cyclists injured). Each is a numbered mark on the
// map; a row and its mark light each other, and picking a row takes the map to it.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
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

/** Intersections drawn as rings: the worst ones, more than the list shows. */
const MAPPED = 100;

const SHOWN = 15;
/** The pipeline's distance for a bike route to count at a corner, when the index predates naming it. */
const BIKE_NEAR_M = 25;
const COLS = "20px minmax(0,1fr) auto";
const TITLE: Record<XBy, string> = { severity: "Most dangerous intersections", ped: "Where pedestrians are hit most", cyc: "Where cyclists are hit most" };
const WHO: Record<XBy, string> = { severity: "the most dangerous intersection", ped: "where pedestrians are hit most", cyc: "where cyclists are hit most" };
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const st = stylex.create({ none: { color: color.fg2 } });
const title = (b: string) => b.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export function IntersectionRank({ by, q, boot, places, ask }: { by: XBy; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const ix = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "intersections");
    return m?.files?.index ? pubJson<XIndex>(m.files.index) : null;
  }, []).data;
  const boro = boroughIn(q ?? "");
  const rows = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro).slice(0, SHOWN) : [];
  const head = by === "cyc" ? X.cyc : by === "ped" ? X.ped : undefined;
  const all = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro).slice(0, MAPPED) : [];
  // The worst intersections, each a numbered mark as in the list; the list shows them all on request.
  const [showAll, setShowAll] = useState(false);
  const listed = showAll ? all : rows;
  useAnswerMap(ix && all.length ? {
    kind: "marks",
    marks: all.map(({ row }) => (row[3] != null && row[4] != null ? { lon: row[3], lat: row[4] } : null)),
    title: `${TITLE[by]}${boro ? ` in ${title(boro)}` : ""}`,
    unit: `the worst ${count(all.length)} by ${head === X.cyc ? "cyclists injured" : head === X.ped ? "pedestrians injured" : "people hurt"} since ${ix.ranked_from}`,
  } : null, [ix, by, boro]);
  const mk = useMarkRow();
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => {
    if (picked && picked.i >= SHOWN) setShowAll(true);
  }, [picked]);
  // Cyclist rankings read against the street: which of the worst corners have a bike lane at all.
  const near = ix?.bike_near_m ?? BIKE_NEAR_M;
  const bikes = by === "cyc" ? bikeTally(rows.map((r) => r.row)) : undefined;
  const bikeLine = bikes ? ` Of these ${count(rows.length)}, ${count(bikes.protected)} ${bikes.protected === 1 ? "has" : "have"} a protected lane within ${near} m, ${count(bikes.other)} a painted or shared one, and ${count(bikes.none)} none.` : "";
  const where = boro ? ` in ${title(boro)}` : "";
  const top = rows[0];
  const worst = top ? (head != null ? `${count(top.t[head]!)} ${by === "cyc" ? "cyclists" : "pedestrians"} hurt` : `${top.t[X.killed]! ? `${plural(top.t[X.killed]!, "person", "people")} killed and ` : ""}${count(top.t[X.injured]!)} injured`) : "";
  return (
    <Answer
      label="Intersections ranked"
      kick={`Rank · intersections${where ? ` · ${title(boro!)}` : " · New York City"}${ix ? ` · ${ix.ranked_from} to today` : ""}`}
      headline={top ? <>{xName(top.row)} is {WHO[by]}{where}: {worst} since {ix!.ranked_from}.</> : `${TITLE[by]}${where}`}
      lede={ix === undefined ? "Reading the crash records…" : ix === null ? "The intersections data isn't published yet."
        : `Crashes reported by NYPD that name both streets, ranked by ${head === X.cyc ? "cyclists injured" : head === X.ped ? "pedestrians injured" : "people killed, then injured"}. ${bikeLine}`}
      note={ix ? `Only crashes naming both streets count; counts track traffic volume too.${bikes ? " Protected: separated or off-street." : ""}` : undefined}
      next={ix && ask ? [
        ...(by !== "ped" ? [{ label: "Pedestrians", go: () => ask(`where are pedestrians hit most${where}`) }] : []),
        ...(by !== "cyc" ? [{ label: "Cyclists", go: () => ask(`where do cyclists get hit most${where}`) }] : []),
        ...(by !== "severity" ? [{ label: "Most dangerous overall", go: () => ask(`most dangerous intersections${where}`) }] : []),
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
                    {row[5] ? `${places?.nta[row[5]]?.[0] ?? row[5]} · ` : ""}{plural(v[X.crashes]!, "crash", "crashes")}, {count(v[X.ped]!)} pedestrians and {count(v[X.cyc]!)} cyclists hurt
                  </span>
                  {by === "cyc" && bikeAt(row, near) ? <span {...stylex.props(s.sub, !row[7] && st.none)}>{cap(bikeAt(row, near)!)}</span> : null}
                </span>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>
                  {head != null ? count(v[head]!) : v[X.killed]! > 0 ? `${count(v[X.killed]!)} killed` : `${count(v[X.injured]!)} hurt`}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {all.length > SHOWN ? <button type="button" onClick={() => setShowAll(!showAll)} {...stylex.props(s.more)}>{showAll ? "Show fewer" : `Show all ${count(all.length)}`}</button> : null}
    </Answer>
  );
}
