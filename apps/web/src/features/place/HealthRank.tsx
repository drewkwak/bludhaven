// A health indicator by place (usefulness Q41, "asthma rates by neighborhood"), from the Health
// Department's Environment and Health Data Portal: community districts (or UHF42 neighborhoods)
// for the latest period, highest first, against the city, each with its change since the last
// period. Any of the portal's indicators works; lib/health picks the one the question names.
// A row selects that district's neighborhoods (or its ZIP codes) on the map.
import * as stylex from "@stylexjs/stylex";
import type { LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { latest, type EhdpData, type EhdpIndex } from "../../lib/health";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const GEO_WORD = {
  CD: "community districts",
  UHF42: "health neighborhoods",
} as const;

export function HealthRank({
  ind,
  measure,
  low = false,
  boot,
  nav,
  ask,
}: {
  ind: number;
  measure: number;
  low?: boolean;
  boot: Boot;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "ehdp");
    if (!m?.files?.index || !m.files.ind) return null;
    const [idx, data] = await Promise.all([
      pubJson<EhdpIndex>(m.files.index),
      pubJson<EhdpData>(`${m.files.ind}${ind}.json`),
    ]);
    const indicator = idx.indicators.find((i) => i.id === ind);
    const meas = indicator?.measures.find((x) => x.id === measure);
    if (!indicator || !meas) return null;
    const geo = meas.geos.includes("CD") ? ("CD" as const) : ("UHF42" as const);
    const l = latest(data[String(measure)]?.[geo]);
    if (!l) return null;
    if (low) l.rows.reverse();
    const cityRow = Object.values(data[String(measure)]?.Citywide ?? {})[0];
    const city = cityRow?.find(([p]) => p === l.period)?.[1] ?? null;
    const siblings = indicator
      ? idx.indicators
          .filter(
            (i) =>
              i.id !== ind &&
              i.name.split(/[ (,:]/)[0] === indicator.name.split(/[ (,:]/)[0],
          )
          .slice(0, 2)
      : [];
    return {
      idx,
      indicator,
      meas,
      geo,
      ...l,
      city,
      siblings,
      scale: railScale(l.rows.map((r) => r.v)),
    };
  }, [ind, measure, low]).data;
  const name = (id: string) =>
    d ? (d.idx.names[d.geo]?.[id] ?? id).replace(/\s*\(CD\d+\)$/, "") : id;
  const where = (id: string) =>
    d?.geo === "CD"
      ? `${["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"][Number(id[0])] ?? ""} district ${Number(id.slice(1))}`
      : "";
  const unit = d?.meas.display
    ? ` ${d.meas.display}`
    : /percent/i.test(d?.meas.type ?? "")
      ? "%"
      : "";
  const deg = /degrees fahrenheit/i.test(d?.meas.type ?? "");
  const fmt = (v: number) =>
    unit === "%" ? `${num(v)}%` : deg ? `${Math.round(v)}°F` : num(v);
  /** A level (a percent, degrees, an index) reads "ranks highest on"; a rate reads "highest rate of". */
  const level = unit === "%" || !d?.meas.display;
  const go = (id: string) => {
    if (!d) return;
    const sel =
      d.geo === "CD"
        ? Object.entries(d.idx.nta_cd)
            .filter(([, cd]) => cd === id)
            .map(([nta]) => `nta:${nta}`)
        : Object.entries(d.idx.zip_uhf)
            .filter(([, u]) => u === id)
            .map(([zip]) => `zip:${zip}`);
    if (sel.length)
      nav(
        {
          layers: ["boro" as LayerId],
          sel,
          level: d.geo === "CD" ? "nta" : "zip",
          rank: undefined,
          steps: [],
          query: undefined,
        },
        { push: true },
      );
  };
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  const what = d
    ? d.indicator.name.replace(/\s*\(([^)]+)\)/, " among $1").toLowerCase()
    : "";
  const times = top && d?.city ? top.v / d.city : undefined;
  const tied = top && d ? d.rows.filter((r) => r.v === top.v).length : 0;
  const hi = low ? "lowest" : "highest";
  return (
    <Answer
      label={d?.indicator.name ?? "Health by neighborhood"}
      kick={`Rank · ${d ? `${d.meas.type.toLowerCase()}${unit === "%" ? "" : unit}` : "health"} · ${d ? GEO_WORD[d.geo] : "districts"}${d ? ` · ${d.period}` : ""}`}
      headline={
        top && d ? (
          tied > 1 ? (
            <>
              {tied} {GEO_WORD[d.geo]} tie for the {hi}{" "}
              {d.indicator.name.toLowerCase()} at {fmt(top.v)}
              {unit === "%" ? "" : unit}, {name(top.id)} among them
              {d.city != null ? `; across the city it is ${fmt(d.city)}` : ""}.
            </>
          ) : level ? (
            <>
              {name(top.id)} ranks {hi} on {d.indicator.name.toLowerCase()}:{" "}
              {fmt(top.v)}
              {d.city != null ? `, against ${fmt(d.city)} across the city` : ""}
              .
            </>
          ) : (
            <>
              {name(top.id)} has the city's {hi} rate of {what}: {fmt(top.v)}
              {unit}
              {d.city != null
                ? `, against ${fmt(d.city)} across the city${times && times >= 1.5 ? ` (${times.toFixed(1)}×)` : ""}`
                : ""}
              .
            </>
          )
        ) : (
          "Health by neighborhood"
        )
      }
      lede={
        d === undefined ? (
          "Reading the Health Department's data…"
        ) : d === null ? (
          "This indicator isn't published by place yet."
        ) : (
          <>
            {d.indicator.about ? `${d.indicator.about} ` : ""}
            {d.meas.type}
            {unit && unit !== "%" ? unit : ""}, {d.period}, for {d.rows.length}{" "}
            {GEO_WORD[d.geo]}, {hi} first.
            {/age-adjusted/i.test(d.meas.type)
              ? " Age-adjusted, so places with older or younger residents compare fairly."
              : ""}{" "}
            Each rail is every district: the notch is the median.
          </>
        )
      }
      note={
        d ? (
          <>
            From the Health Department's Environment and Health Data Portal
            {d.meas.geos.includes("CD")
              ? ""
              : "; UHF neighborhoods are groups of ZIP codes the Health Department reports by"}
            . A district's rate covers all of its neighborhoods, so a row
            selects them together.
          </>
        ) : undefined
      }
      next={
        top && d && ask
          ? [
              { label: `Map ${name(top.id)}`, go: () => go(top.id) },
              ...d.siblings.map((x) => ({
                label: x.name,
                go: () => ask(`${x.name} by neighborhood`),
              })),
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
                    {[
                      where(r.id),
                      r.prev != null
                        ? `${r.v > r.prev ? "up" : r.v < r.prev ? "down" : "level"} from ${fmt(r.prev)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>
                    {fmt(r.v)}
                  </span>
                  <Rail
                    scale={d.scale}
                    value={r.v}
                    strong={i === 0}
                    title={`${fmt(r.v)}${unit === "%" ? "" : unit}`}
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
