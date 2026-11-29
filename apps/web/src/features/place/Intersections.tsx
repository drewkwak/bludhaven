// "Most dangerous intersections in Queens", "where do cyclists get hit most?" (usefulness Q26, Q27):
// the intersections set's citywide worst list, filtered to a borough when one is named, ranked by
// people killed then injured (or by pedestrians or cyclists injured). Each row maps crashes in its
// neighborhood.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { bikeAt, bikeTally, boroughIn, rankIntersections, X, xName, type XBy, type XIndex } from "../../lib/intersections";
import type { Nav } from "../shell/Workspace";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { Answer, s } from "./Answer";
import { useAnswerMap } from "../../lib/answerPaint";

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

export function IntersectionRank({ by, q, boot, places, nav, ask }: { by: XBy; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const ix = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "intersections");
    return m?.files?.index ? pubJson<XIndex>(m.files.index) : null;
  }, []).data;
  const boro = boroughIn(q ?? "");
  const rows = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro).slice(0, SHOWN) : [];
  const head = by === "cyc" ? X.cyc : by === "ped" ? X.ped : undefined;
  const all = ix ? rankIntersections(ix.top, ix.ranked_from, by, boro).slice(0, MAPPED) : [];
  const size = head ?? X.injured;
  useAnswerMap(ix ? {
    kind: "points",
    points: all.flatMap(({ row, t: v }) => (row[3] != null && row[4] != null ? [[row[3], row[4], v[size]!] as [number, number, number]] : [])),
    title: `${TITLE[by]}${boro ? ` in ${title(boro)}` : ""}`,
    unit: `${head === X.cyc ? "cyclists injured" : head === X.ped ? "pedestrians injured" : "people injured"} since ${ix.ranked_from}, one ring per intersection, the worst ${count(all.length)}`,
  } : null, [ix, by, boro]);
  const go = (nta: string | null) => nta && nav({ layers: ["collisions", "boro"], sel: [`nta:${nta}`], level: "nta", rank: undefined, steps: [], cat: by === "cyc" ? "cyclists_injured" : by === "ped" ? "pedestrians_injured" : undefined, query: undefined }, { push: true });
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
        : `Crashes reported by NYPD that name both streets, ranked by ${head === X.cyc ? "cyclists injured" : head === X.ped ? "pedestrians injured" : "people killed, then injured"}. Choose one to map crashes in its neighborhood.${bikeLine}`}
      note={ix ? `Only crashes whose report names both streets are counted at an intersection, so busy corridors are undercounted. A crash count reflects traffic volume as well as danger.${bikes ? " A bike lane counts when DOT's current bike routes pass within that distance of the corner; protected means a lane separated from traffic or an off-street path." : ""}` : undefined}
      next={ix && ask ? [
        ...(by !== "ped" ? [{ label: "Pedestrians", go: () => ask(`where are pedestrians hit most${where}`) }] : []),
        ...(by !== "cyc" ? [{ label: "Cyclists", go: () => ask(`where do cyclists get hit most${where}`) }] : []),
        ...(by !== "severity" ? [{ label: "Most dangerous overall", go: () => ask(`most dangerous intersections${where}`) }] : []),
      ] : undefined}
    >
      {rows.length ? (
        <ol {...stylex.props(s.rows)}>
          {rows.map(({ row, t: v }, i) => (
            <li key={`${row[0]}|${row[1]}|${row[2]}`}>
              <button type="button" onClick={() => go(row[5])} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n)}>{i + 1}</span>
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
    </Answer>
  );
}
