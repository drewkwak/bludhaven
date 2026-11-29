// "Where is air quality worst?" and "hottest neighborhoods in summer" (usefulness Q42, Q43), from the
// environment set: the Community Air Survey's annual means by community district, with the
// neighborhoods in each, and the Heat Vulnerability Index by ZIP. Rows select those places on the map.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { airRank, heatGroups, type EnvSet } from "../../lib/environment";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const fmt = (v: number) => v.toFixed(1);

export function EnvironmentRank({
  cat,
  boot,
  places,
  nav,
  ask,
}: {
  cat: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const set = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "environment");
    return m?.files?.set ? pubJson<EnvSet>(m.files.set) : null;
  }, []).data;
  const pick = (sel: string[], level: "nta" | "zip") =>
    nav(
      { sel, level, rank: undefined, steps: [], query: undefined },
      { push: true },
    );
  const next = (skip: string) =>
    ask
      ? [
          ["pm25", "Fine particles", "where is pm2.5 worst"],
          ["no2", "Nitrogen dioxide", "where is no2 worst"],
          ["hvi", "Heat risk", "hottest neighborhoods in summer"],
        ]
          .filter(([k]) => k !== skip)
          .map(([, label, q]) => ({ label: label!, go: () => ask(q!) }))
      : undefined;
  if (set === undefined)
    return (
      <Answer
        label="Environment"
        kick="Environment"
        lede="Reading the environment data…"
      />
    );
  if (set === null)
    return (
      <Answer
        label="Environment"
        kick="Environment"
        lede="The environment data isn't published yet."
      />
    );
  if (cat === "hvi") {
    const g = heatGroups(set);
    const five = g.find((x) => x.level === 5);
    const n5 = five?.boroughs.reduce((a, [, zs]) => a + zs.length, 0) ?? 0;
    return (
      <Answer
        label="Heat vulnerability"
        kick="Heat · ZIP codes · Heat Vulnerability Index"
        headline={
          five ? (
            <>
              Summer heat is most dangerous in {n5} ZIP codes, most of them in{" "}
              {five.boroughs[0]![0]}.
            </>
          ) : (
            "Where summer heat is most dangerous"
          )
        }
        lede="DOHMH's Heat Vulnerability Index scores each ZIP code from 1 to 5 on surface temperature, green space, air conditioning, and residents' age, income and health. Level 5 is where heat waves send the most people to hospital. Choose a ZIP to select it on the map."
        note="The index measures who is hurt by heat, not the temperature alone; it is published by ZIP, so it can't be read block by block."
        next={next("hvi")}
      >
        {g
          .filter((x) => x.level >= 4)
          .map((x) => (
            <div key={x.level} {...stylex.props(h.group)}>
              <p {...stylex.props(h.gh)}>
                Level {x.level}
                {x.level === 5 ? ", most vulnerable" : ""} ·{" "}
                {x.boroughs.reduce((a, [, zs]) => a + zs.length, 0)} ZIP codes
              </p>
              {x.boroughs.map(([b, zs]) => (
                <p key={b} {...stylex.props(h.chips)}>
                  <span {...stylex.props(h.boro)}>{b}</span>
                  {zs.map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => pick([`zip:${z}`], "zip")}
                      {...stylex.props(h.chip, x.level === 5 && h.chipHot)}
                    >
                      {z}
                    </button>
                  ))}
                </p>
              ))}
            </div>
          ))}
      </Answer>
    );
  }
  const key = set.air[cat] ? cat : "pm25";
  const r = airRank(set, key),
    r2 = airRank(set, key === "no2" ? "pm25" : "no2");
  const [name, kind, unit] = set.measures[key] ?? [key, "", ""];
  if (!r)
    return (
      <Answer
        label="Air"
        kick="Air"
        lede="No air survey values for this pollutant."
      />
    );
  const other = new Map(r2?.rows.map((x) => [x.cd, x.v]));
  const scale = railScale(r.rows.map((x) => x.v));
  const top = r.rows[0];
  const short = name.split(" (")[0]!;
  return (
    <Answer
      label="Air quality ranked"
      kick={`Rank · community districts · ${short} · ${r.year}`}
      headline={
        top ? (
          <>
            {short} is worst in {top.name}: {fmt(top.v)} {unit}
            {r.city != null ? `, against ${fmt(r.city)} for the city` : ""}.
          </>
        ) : (
          `${name}, worst community districts`
        )
      }
      lede={`${kind} in ${r.year} from the NYC Community Air Survey, in ${unit}.${r2 ? ` ${set.measures[key === "no2" ? "pm25" : "no2"]?.[0]} beside it.` : ""} Each rail is every district: the notch is the median. Choose a district to select its neighborhoods.`}
      note="Survey values are modeled annual means for whole districts; streets beside highways and truck routes run higher than their district."
      next={next(key)}
    >
      <ol {...stylex.props(s.rows)}>
        {r.rows.slice(0, SHOWN).map((x, i) => (
          <li key={x.cd}>
            <button
              type="button"
              onClick={() =>
                x.ntas.length &&
                pick(
                  x.ntas.map((n) => `nta:${n}`),
                  "nta",
                )
              }
              {...stylex.props(s.row, s.button)}
              style={{ gridTemplateColumns: COLS }}
            >
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.strong)}>
                  {x.name}
                </span>
                <span {...stylex.props(s.sub)}>
                  {x.ntas
                    .slice(0, 3)
                    .map((n) => places?.nta[n]?.[0] ?? n)
                    .join(", ")}
                  {x.ntas.length > 3 ? ` and ${x.ntas.length - 3} more` : ""}
                  {other.get(x.cd) != null
                    ? ` · ${set.measures[key === "no2" ? "pm25" : "no2"]?.[0].split(" (")[0]} ${fmt(other.get(x.cd)!)}`
                    : ""}
                </span>
              </span>
              <span {...stylex.props(s.cell)}>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>
                  {fmt(x.v)}
                </span>
                <Rail
                  scale={scale}
                  value={x.v}
                  strong={i === 0}
                  title={`${short} ${fmt(x.v)} ${unit}`}
                />
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Answer>
  );
}

const h = stylex.create({
  group: { marginBottom: "10px" },
  gh: {
    margin: "0 0 6px",
    fontSize: t.sm,
    color: color.fg,
    fontWeight: t.w500,
  },
  chips: {
    margin: "0 0 6px",
    display: "flex",
    flexWrap: "wrap",
    gap: "4px",
    alignItems: "baseline",
  },
  boro: { fontSize: t.sm, color: color.fg3, minInlineSize: "96px" },
  chip: {
    font: "inherit",
    fontSize: t.sm,
    fontVariantNumeric: "tabular-nums",
    cursor: "pointer",
    color: color.fg2,
    paddingBlock: "2px",
    paddingInline: "6px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    borderRadius: "3px",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    transitionProperty: "background-color",
    transitionDuration: motion.press,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  chipHot: { color: color.fg, borderColor: color.fg3 },
});
