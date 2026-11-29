// "Does a new bike lane reduce crashes?" (usefulness Q49): lib/bikelanes' before-and-after for every
// neighborhood that got a protected lane, against neighborhoods that got almost none over the same
// years. Cyclists injured come from NYPD crash reports; lanes from DOT's bike routes, by the year
// each segment went in. Rows map the neighborhood with its crashes.
import * as stylex from "@stylexjs/stylex";
import { NO_VALUE, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { laneEffect, type LaneRows } from "../../lib/bikelanes";
import {
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
  type Places,
} from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const W = 3;
const pc = (v: number) =>
  Number.isFinite(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%` : "–";
const pts = (v: number) =>
  `${Math.abs(Math.round(v))} points ${v < 0 ? "better" : "worse"}`;

export function BikeLaneEffect({
  boot,
  places,
  nav,
  ask,
}: {
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const [bm, cm] = await Promise.all([
      loadManifest(boot.root, boot.datasets, "bikelanes"),
      loadManifest(boot.root, boot.datasets, "collisions"),
    ]);
    const e = cm?.cubes["collisions.nta.2020.cyclists_injured"];
    const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
    if (!bm?.files?.set || !e || !path) return null;
    const [set, ids, cube] = await Promise.all([
      pubJson<{ nta: Record<string, LaneRows> }>(bm.files.set),
      loadIds(e.ids),
      loadCube(path),
    ]);
    const injured = new Map(
      ids.map((id, i) => [
        id,
        new Map(
          cube.years.map((y) => [
            y.year,
            y.value[i] === NO_VALUE ? 0 : y.value[i]! * (e.scale ?? 1),
          ]),
        ),
      ]),
    );
    const now = new Date().getFullYear();
    const full = cube.years.map((y) => y.year).filter((y) => y < now);
    const first = full[0]! + W,
      last = full[full.length - 1]! - W;
    const out = laneEffect(set.nta, injured, { first, last, w: W });
    return {
      ...out,
      first,
      last,
      scale: railScale(out.rows.map((r) => r.diff)),
    };
  }, []).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) =>
    nav(
      {
        layers: ["collisions" as LayerId, "boro"],
        sel: [`nta:${id}`],
        level: "nta",
        cat: "cyclists_injured",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const n = d?.rows.length ?? 0;
  return (
    <Answer
      label="Bike lanes and crashes"
      kick={`Relate · protected lanes and cyclists injured · neighborhoods${d ? ` · lanes ${d.first}–${d.last}` : ""}`}
      headline={
        d && n ? (
          <>
            In the {n} neighborhoods that got a protected bike lane from{" "}
            {d.first} to {d.last}, cyclist injuries over the next {W} years went{" "}
            {d.median < 0 ? "down" : "up"} by a median{" "}
            {Math.abs(Math.round(d.median))} points more than in neighborhoods
            that got none over the same years; {d.better} of {n} did better than
            the comparison.
          </>
        ) : (
          "Does a new bike lane reduce crashes?"
        )
      }
      lede={
        d === undefined ? (
          "Reading bike lanes and crashes…"
        ) : d === null ? (
          "Bike lanes by install year aren't published yet."
        ) : (
          <>
            For each neighborhood, the year it gained the most protected lane
            (DOT class I, at least 1 km). Cyclists injured in the {W} years
            before that year are set against the {W} after, and set beside the
            same years in the {d.control} neighborhoods that got almost no
            protected lane. A row reads: the neighborhood's change, then how far
            it beat or trailed that comparison.
          </>
        )
      }
      note={
        d
          ? "This is not a controlled study. Lanes go where people already ride and where crashes were already a problem, more people ride once a lane is built (so injuries per rider can fall while counts rise), and NYPD crash reports miss many cyclist injuries. Neighborhoods with fewer than 10 injuries before are left out."
          : undefined
      }
      next={
        ask
          ? [
              {
                label: "Where cyclists get hit most",
                go: () => ask("where do cyclists get hit most"),
              },
            ]
          : undefined
      }
    >
      {shown.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => go(r.id)}
                {...stylex.props(s.row, s.button)}
                style={{ gridTemplateColumns: COLS }}
              >
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>
                    {name(r.id)}
                  </span>
                  <span {...stylex.props(s.sub)}>
                    {r.km} km protected in {r.year} · {r.pre} → {r.post} hurt (
                    {pc(r.chg)}, elsewhere {pc(r.ctrlChg)})
                  </span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>
                    {pts(r.diff)}
                  </span>
                  <Rail
                    scale={d.scale}
                    value={r.diff}
                    strong={i === 0}
                    title={`Cyclists injured ${pc(r.chg)} against ${pc(r.ctrlChg)} in comparison neighborhoods`}
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
