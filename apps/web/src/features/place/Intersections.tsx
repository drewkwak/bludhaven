// "Most dangerous intersections in Queens", "where do cyclists get hit most?" (usefulness Q26, Q27):
// the intersections set's citywide worst list, filtered to a borough when one is named, ranked by
// people killed then injured (or by pedestrians or cyclists injured). Each row maps crashes in its
// neighborhood.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import {
  boroughIn,
  rankIntersections,
  X,
  xName,
  type XBy,
  type XIndex,
} from "../../lib/intersections";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";

const SHOWN = 15;
const COLS = "20px minmax(0,1fr) auto";
const TITLE: Record<XBy, string> = {
  severity: "Most dangerous intersections",
  ped: "Where pedestrians are hit most",
  cyc: "Where cyclists are hit most",
};
const WHO: Record<XBy, string> = {
  severity: "the most dangerous intersection",
  ped: "where pedestrians are hit most",
  cyc: "where cyclists are hit most",
};
const plural = (n: number, one: string, many: string) =>
  `${count(n)} ${n === 1 ? one : many}`;
const title = (b: string) =>
  b.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export function IntersectionRank({
  by,
  q,
  boot,
  places,
  nav,
  ask,
}: {
  by: XBy;
  q?: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const ix = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "intersections");
    return m?.files?.index ? pubJson<XIndex>(m.files.index) : null;
  }, []).data;
  const boro = boroughIn(q ?? "");
  const rows = ix
    ? rankIntersections(ix.top, ix.ranked_from, by, boro).slice(0, SHOWN)
    : [];
  const head = by === "cyc" ? X.cyc : by === "ped" ? X.ped : undefined;
  const go = (nta: string | null) =>
    nta &&
    nav(
      {
        layers: ["collisions", "boro"],
        sel: [`nta:${nta}`],
        level: "nta",
        rank: undefined,
        steps: [],
        cat:
          by === "cyc"
            ? "cyclists_injured"
            : by === "ped"
              ? "pedestrians_injured"
              : undefined,
        query: undefined,
      },
      { push: true },
    );
  const where = boro ? ` in ${title(boro)}` : "";
  const top = rows[0];
  const worst = top
    ? head != null
      ? `${count(top.t[head]!)} ${by === "cyc" ? "cyclists" : "pedestrians"} hurt`
      : `${top.t[X.killed]! ? `${plural(top.t[X.killed]!, "person", "people")} killed and ` : ""}${count(top.t[X.injured]!)} injured`
    : "";
  return (
    <Answer
      label="Intersections ranked"
      kick={`Rank · intersections${where ? ` · ${title(boro!)}` : " · New York City"}${ix ? ` · ${ix.ranked_from} to today` : ""}`}
      headline={
        top ? (
          <>
            {xName(top.row)} is {WHO[by]}
            {where}: {worst} since {ix!.ranked_from}.
          </>
        ) : (
          `${TITLE[by]}${where}`
        )
      }
      lede={
        ix === undefined
          ? "Reading the crash records…"
          : ix === null
            ? "The intersections data isn't published yet."
            : `Crashes reported by NYPD that name both streets, ranked by ${head === X.cyc ? "cyclists injured" : head === X.ped ? "pedestrians injured" : "people killed, then injured"}. Choose one to map crashes in its neighborhood.`
      }
      note={
        ix
          ? "Only crashes whose report names both streets are counted at an intersection, so busy corridors are undercounted. A crash count reflects traffic volume as well as danger."
          : undefined
      }
      next={
        ix && ask
          ? [
              ...(by !== "ped"
                ? [
                    {
                      label: "Pedestrians",
                      go: () => ask(`where are pedestrians hit most${where}`),
                    },
                  ]
                : []),
              ...(by !== "cyc"
                ? [
                    {
                      label: "Cyclists",
                      go: () => ask(`where do cyclists get hit most${where}`),
                    },
                  ]
                : []),
              ...(by !== "severity"
                ? [
                    {
                      label: "Most dangerous overall",
                      go: () => ask(`most dangerous intersections${where}`),
                    },
                  ]
                : []),
            ]
          : undefined
      }
    >
      {rows.length ? (
        <ol {...stylex.props(s.rows)}>
          {rows.map(({ row, t: v }, i) => (
            <li key={`${row[0]}|${row[1]}|${row[2]}`}>
              <button
                type="button"
                onClick={() => go(row[5])}
                {...stylex.props(s.row, s.button)}
                style={{ gridTemplateColumns: COLS }}
              >
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>
                    {xName(row)}
                  </span>
                  <span {...stylex.props(s.sub)}>
                    {row[5] ? `${places?.nta[row[5]]?.[0] ?? row[5]} · ` : ""}
                    {plural(v[X.crashes]!, "crash", "crashes")},{" "}
                    {count(v[X.ped]!)} pedestrians and {count(v[X.cyc]!)}{" "}
                    cyclists hurt
                  </span>
                </span>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>
                  {head != null
                    ? count(v[head]!)
                    : v[X.killed]! > 0
                      ? `${count(v[X.killed]!)} killed`
                      : `${count(v[X.injured]!)} hurt`}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
