// "Cheapest neighborhoods near Midtown with low crime" (usefulness Q17): neighborhoods by median
// gross rent (ACS 5-year, in today's dollars), kept to those within reach of the place the question
// names and, when it asks for safety, at or below the city's typical felony rate per resident.
// Felonies stay beside each row on a rail against every neighborhood. Rows map the place.
import * as stylex from "@stylexjs/stylex";
import { NO_VALUE, CubeFlag, type LayerId } from "@bludhaven/schema";
import { affordable, radiusKm, type AffordIn } from "../../lib/affordable";
import type { Boot } from "../../lib/boot";
import {
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
  type Places,
} from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { parseQuestion } from "../../lib/parse";
import { railScale } from "../../lib/rail";
import { loadAcs, ratesPer } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 72px 88px";
const COLS_RENT = "20px minmax(0,1fr) 72px";
const NEAR_KM = 6;
const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

export function AffordableRank({
  q = "",
  boot,
  places,
  nav,
  ask,
}: {
  q?: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const parsed = places ? parseQuestion(q, places).place : undefined;
  const borough =
    parsed?.kind === "borough"
      ? BOROUGHS.find((b) =>
          parsed.name.toLowerCase().includes(b.toLowerCase()),
        )
      : undefined;
  const near =
    parsed &&
    parsed.kind !== "borough" &&
    /\b(near|close to|around|by|within|commute|walk)\b/i.test(q)
      ? parsed
      : undefined;
  const radius = radiusKm(q) ?? NEAR_KM;
  const safe = /\b(crime|safe\w*|dangerous|felon\w*)\b/i.test(q);
  const d = useAsync(async () => {
    const rent = await loadManifest(boot.root, boot.datasets, "rent");
    const e = rent?.cubes["acs5_nta.nta.2020"];
    const path = e?.series["real-all"] ?? e?.series.nominal;
    if (!e || !path || !places) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const y = cube.years[cube.years.length - 1]!;
    const sc = e.scale ?? 1;
    const rows: AffordIn[] = ids.flatMap((id, i) => {
      const p = places.nta[id];
      const v = y.value[i]!;
      return p && v !== NO_VALUE
        ? [
            {
              id,
              rent: v * sc,
              capped: !!(y.flags[i]! & CubeFlag.topCoded),
              x: p[2],
              y: p[3],
              borough: p[1],
            },
          ]
        : [];
    });
    let crime = new Map<string, number>();
    const [acs, nypd] = await Promise.all([
      loadAcs(boot),
      loadManifest(boot.root, boot.datasets, "nypd"),
    ]);
    const ef =
      acs && nypd
        ? await eventFrame(nypd, 9999, "felony", undefined, "nta")
        : undefined;
    if (acs && ef?.level === "nta") {
      const counts = ef.frame.ids.flatMap((id, i) => {
        const v = ef.frame.areas[i]!.value;
        return v == null ? [] : [{ id, v }];
      });
      crime = new Map(
        ratesPer(acs, "nta", "residents", counts).map((r) => [r.id, r.v]),
      );
    }
    const out = affordable(
      rows,
      crime.size ? crime : new Map(rows.map((r) => [r.id, 0])),
      { near: near?.center, radius, borough, safe: safe && crime.size > 0 },
    );
    return {
      ...out,
      hasCrime: crime.size > 0,
      period:
        rent!.cubes["acs5_nta.nta.2020"]!.periods?.[String(y.year)] ??
        String(y.year),
      crimePeriod: ef?.period,
      scale: railScale([...crime.values()]),
    };
  }, [q, !!places]).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) =>
    nav(
      {
        layers: ["rent" as LayerId, "boro"],
        sel: [`nta:${id}`],
        level: "nta",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  const scope = near
    ? `within ${radius % 1 ? radius.toFixed(1) : radius} km of ${near.name}`
    : borough
      ? `in ${borough === "Bronx" ? "the Bronx" : borough}`
      : "in the city";
  const headline =
    top && d ? (
      <>
        {name(top.id)} is the cheapest neighborhood {scope}
        {safe && d.hasCrime
          ? " with crime at or below the city's typical rate"
          : ""}
        : {usd(top.rent)} a month
        {d.hasCrime ? `, ${num(top.crime)} felonies per 1,000 residents` : ""}.
      </>
    ) : undefined;
  return (
    <Answer
      label="Cheapest neighborhoods"
      kick={`Rank · median rent${d?.hasCrime ? " · felonies per 1,000 residents" : ""} · neighborhoods${d ? ` · ${d.period}` : ""}`}
      headline={headline ?? `Cheapest neighborhoods ${scope}`}
      lede={
        d === undefined
          ? "Reading rents, crime and the census…"
          : d === null
            ? "Neighborhood rents aren't published yet."
            : !d.rows.length
              ? `No neighborhood ${scope} meets every condition. Try a wider radius ("within 10 km").`
              : `Median gross rent (rent plus utilities) in today's dollars, cheapest first, among ${d.rows.length} of ${d.considered} neighborhoods ${scope}${safe && d.hasCrime ? `, keeping those at or below the typical ${num(d.cityCrime)} felonies per 1,000 residents` : ""}. Distance is straight-line from each neighborhood's center, not travel time.`
      }
      note={
        d
          ? `${d.hasCrime ? `Felonies are NYPD complaints, ${d.crimePeriod ?? "latest year"}, per resident, so places with many visitors read high. ` : "Crime per resident needs the census set, which isn't published yet, so this ranks rent only. "}A median is the middle apartment: half rent for less. Rents at the survey's cap ($3,500+) sort last.`
          : undefined
      }
      next={
        top && ask
          ? [
              { label: `Map ${name(top.id)}`, go: () => go(top.id) },
              {
                label: "Safest neighborhoods",
                go: () => ask("safest neighborhoods for families"),
              },
              near
                ? {
                    label: "Wider: within 10 km",
                    go: () =>
                      ask(
                        `cheapest neighborhoods within 10 km of ${near.name} with low crime`,
                      ),
                  }
                : {
                    label: "Near Midtown",
                    go: () =>
                      ask("cheapest neighborhoods near Midtown with low crime"),
                  },
            ]
          : undefined
      }
    >
      {shown.length && d ? (
        <>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => go(r.id)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: d.hasCrime ? COLS : COLS_RENT }}
                >
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>
                      {name(r.id)}
                    </span>
                    <span {...stylex.props(s.sub)}>
                      {[r.borough, r.km != null ? `${num(r.km)} km` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>
                    {usd(r.rent)}
                    {r.capped ? "+" : ""}
                  </span>
                  {d.hasCrime ? (
                    <span {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val)}>{num(r.crime)}</span>
                      <Rail
                        scale={d.scale}
                        value={r.crime}
                        strong={i === 0}
                        title={`${num(r.crime)} felonies per 1,000 residents, more than ${r.crimePct}% of neighborhoods`}
                      />
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ol>
          {top ? (
            <WorthKnowing
              level="nta"
              id={top.id}
              name={name(top.id)}
              boot={boot}
              nav={nav}
              skip={new Set(["rent", "nypd", "nypd.felony"])}
              lead={`Before you look in ${name(top.id)}:`}
            />
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
