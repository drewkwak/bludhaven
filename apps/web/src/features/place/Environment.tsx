// "Where is air quality worst?" and "hottest neighborhoods in summer" (usefulness Q42, Q43), from the
// environment set: the Community Air Survey's annual means by community district, with the
// neighborhoods in each, and the Heat Vulnerability Index by ZIP. Rows select those places on the map.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { airRank, envPaint, heatGroups, type EnvSet } from "../../lib/environment";
import { useAnswerMap } from "../../lib/answerPaint";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";
import { listSep } from "../../lib/andList";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const fmt = (v: number) => v.toFixed(1);

export function EnvironmentRank({ cat, boot, places, nav, ask }: { cat: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const set = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "environment");
    return m?.files?.set ? pubJson<EnvSet>(m.files.set) : null;
  }, []).data;
  useAnswerMap(set ? envPaint(set, cat) : null, [set, cat]);
  const pick = (sel: string[], level: "nta" | "zip") => nav({ sel, level, rank: undefined, steps: [], query: undefined }, { push: true });
  const next = (skip: string) => (ask ? [["pm25", msg.pl_env_next_pm25(), "where is pm2.5 worst"], ["no2", msg.pl_env_next_no2(), "where is no2 worst"], ["hvi", msg.pl_env_next_hvi(), "hottest neighborhoods in summer"]]
    .filter(([k]) => k !== skip).map(([, label, q]) => ({ label: label!, go: () => ask(q!) })) : undefined);
  if (set === undefined) return <Answer label={msg.pl_env_label()} kick={msg.pl_env_label()} lede={msg.pl_env_loading()} />;
  if (set === null) return <Answer label={msg.pl_env_label()} kick={msg.pl_env_label()} lede={msg.pl_env_missing()} />;
  if (cat === "hvi") {
    const g = heatGroups(set);
    const five = g.find((x) => x.level === 5);
    const n5 = five?.boroughs.reduce((a, [, zs]) => a + zs.length, 0) ?? 0;
    return (
      <Answer
        label={msg.pl_env_heat_label()}
        kick={msg.pl_env_heat_kick()}
        headline={five ? msg.pl_env_heat_headline({ n: String(n5), boro: five.boroughs[0]![0] }) : msg.pl_env_heat_question()}
        lede={msg.pl_env_heat_lede()}
        note={msg.pl_env_heat_note()}
        next={next("hvi")}
      >
        {g.filter((x) => x.level >= 4).map((x) => (
          <div key={x.level} {...stylex.props(h.group)}>
            <p {...stylex.props(h.gh)}>{(x.level === 5 ? msg.pl_env_level_most : msg.pl_env_level)({ level: String(x.level), n: String(x.boroughs.reduce((a, [, zs]) => a + zs.length, 0)) })}</p>
            {x.boroughs.map(([b, zs]) => (
              <p key={b} {...stylex.props(h.chips)}>
                <span {...stylex.props(h.boro)}>{b}</span>
                {zs.map((z) => <button key={z} type="button" onClick={() => pick([`zip:${z}`], "zip")} {...stylex.props(h.chip, x.level === 5 && h.chipHot)}>{z}</button>)}
              </p>
            ))}
          </div>
        ))}
      </Answer>
    );
  }
  const key = set.air[cat] ? cat : "pm25";
  const r = airRank(set, key), r2 = airRank(set, key === "no2" ? "pm25" : "no2");
  const [name, kind, unit] = set.measures[key] ?? [key, "", ""];
  if (!r) return <Answer label={msg.pl_env_air()} kick={msg.pl_env_air()} lede={msg.pl_env_air_none()} />;
  const other = new Map(r2?.rows.map((x) => [x.cd, x.v]));
  const scale = railScale(r.rows.map((x) => x.v));
  const top = r.rows[0];
  const short = name.split(" (")[0]!;
  return (
    <Answer
      label={msg.pl_env_air_label()}
      kick={msg.pl_env_air_kick({ what: short, year: String(r.year) })}
      headline={top ? (r.city != null
        ? msg.pl_env_air_headline_city({ what: short, top: top.name, value: fmt(top.v), unit, city: fmt(r.city) })
        : msg.pl_env_air_headline({ what: short, top: top.name, value: fmt(top.v), unit })) : msg.pl_env_air_worst({ name })}
      lede={[
        msg.pl_env_air_lede({ kind, year: String(r.year), unit }),
        r2 ? msg.pl_env_air_beside({ other: String(set.measures[key === "no2" ? "pm25" : "no2"]?.[0]) }) : "",
        msg.pl_rail_note(),
        msg.pl_env_air_choose(),
      ].filter(Boolean).join(" ")}
      note={msg.pl_env_air_note()}
      next={next(key)}
    >
      <ol {...stylex.props(s.rows)}>
        {r.rows.slice(0, SHOWN).map((x, i) => (
          <li key={x.cd}>
            <button type="button" onClick={() => x.ntas.length && pick(x.ntas.map((n) => `nta:${n}`), "nta")} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.strong)}>{x.name}</span>
                <span {...stylex.props(s.sub)}>
                  {x.ntas.length > 3
                    ? msg.pl_env_and_more({ list: x.ntas.slice(0, 3).map((n) => places?.nta[n]?.[0] ?? n).join(listSep()), n: String(x.ntas.length - 3) })
                    : x.ntas.slice(0, 3).map((n) => places?.nta[n]?.[0] ?? n).join(listSep())}
                  {other.get(x.cd) != null ? ` · ${set.measures[key === "no2" ? "pm25" : "no2"]?.[0].split(" (")[0]} ${fmt(other.get(x.cd)!)}` : ""}
                </span>
              </span>
              <span {...stylex.props(s.cell)}>
                <span {...stylex.props(s.val, i === 0 && s.strong)}>{fmt(x.v)}</span>
                <Rail scale={scale} value={x.v} strong={i === 0} title={`${short} ${fmt(x.v)} ${unit}`} />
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
  gh: { margin: "0 0 6px", fontSize: t.sm, color: color.fg, fontWeight: t.w500 },
  chips: { margin: "0 0 6px", display: "flex", flexWrap: "wrap", gap: "4px", alignItems: "baseline" },
  boro: { fontSize: t.sm, color: color.fg3, minInlineSize: "96px" },
  chip: {
    font: "inherit", fontSize: t.sm, fontVariantNumeric: "tabular-nums", cursor: "pointer", color: color.fg2, paddingBlock: "2px", paddingInline: "6px",
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, borderRadius: "3px", backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    transitionProperty: "background-color, scale", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  chipHot: { color: color.fg, borderColor: color.fg3 },
});
