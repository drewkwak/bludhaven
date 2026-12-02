// "Is crime going up in my neighborhood?" (usefulness Q25), and the same for any yearly count in one
// place: the last full year against the year before and three years before, each said as a clear
// rise, a clear fall or about level (Poisson), with the city's change beside and every year as a row.
// The neighborhood on screen ("my", "here") or the one named; several NTAs ("Bushwick") are summed.
import { groupName } from "../../lib/ntaName";
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { placementWords } from "../../lib/placement";
import { lastFullYear } from "../../lib/nightNoise";
import { placeTrend, type Step } from "../../lib/placeTrend";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { Spark } from "./Spark";
import { m as msg } from "../../paraglide/messages.js";

export type TrendLevel = "tract" | "nta" | "zip";
const COLS = "48px minmax(0,1fr) 72px 56px";
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const st = stylex.create({ end: { textAlign: "end" } });
/** A step said as a clear rise, a clear fall, or about level when the change is within chance. */
const dirOf = (x: Pick<Step, "pct" | "clear">) => (!x.clear ? "level" : x.pct > 0 ? "up" : "down");
const total = (c: Cube, year: number, pos: number[] | null, scale: number) => {
  const v = c.years.find((y) => y.year === year)?.value;
  if (!v) return 0;
  let n = 0;
  if (pos) for (const i of pos) { const x = v[i]; if (x != null && x !== NO_VALUE) n += x; }
  else for (const x of v) if (x !== NO_VALUE) n += x;
  return n * scale;
};

export function PlaceTrend({ level, ids, dataset, cat, boot, places, nav, ask }: { level: TrendLevel; ids: string[]; dataset: string; cat?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, dataset);
    const e = m?.cubes[`${dataset}.${level}.2020${cat ? `.${cat}` : ""}`];
    const path = e && e.unit === "count" ? (e.series.nominal ?? Object.values(e.series)[0]) : undefined;
    if (!e || !path) return null;
    const [cids, c] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const pos = ids.map((x) => cids.indexOf(x)).filter((i) => i >= 0);
    const years = c.years.map((y) => y.year);
    const last = lastFullYear(years, e.periods);
    if (!pos.length || last == null) return null;
    const sc = e.scale ?? 1;
    const t = placeTrend(years, years.map((y) => total(c, y, pos, sc)), years.map((y) => total(c, y, null, sc)), last);
    const partial = years.find((y) => y > last);
    const span = t?.steps[t.steps.length - 1];
    const placed = span ? placementWords(m?.quality, span.from, span.to) : undefined;
    return t ? { ...t, placed, partial, partialLabel: partial != null ? e.periods?.[String(partial)] : undefined, partialN: partial != null ? total(c, partial, pos, sc) : undefined, measure: e.measure } : null;
  }, [level, ids.join(), dataset, cat]).data;
  const ntaName = () => { return groupName(ids.map((k) => places?.nta[k]?.[0] ?? k)); };
  const name = level === "nta" ? ntaName() : level === "zip" ? msg.pl2_zip({ id: ids[0]! }) : places?.tract[ids[0]!]?.[0] ?? msg.pl2_tract({ id: ids[0]! });
  const what = `${LAYER_INFO[dataset as LayerId]?.name ?? dataset}${cat ? ` (${cat.replace(/[-_]/g, " ")})` : ""}`;
  const one = d?.steps[0], three = d?.steps[1];
  const go = () => nav({ layers: [dataset as LayerId, "boro"], sel: ids.map((k) => `${level}:${k}`), level, cat, rank: undefined, steps: [], query: undefined }, { push: true });
  const rows = d ? d.years.map((y, i) => ({ y, n: d.here[i]!, prev: i ? d.here[i - 1]! : null })).slice(-8).reverse() : [];
  const k = d && d.city[0] ? d.here[0]! / d.city[0] : 0;
  return (
    <Answer
      label={msg.pl2_pt_label({ what, name })}
      kick={msg.pl2_pt_kick({ what, level })}
      headline={one ? msg.pl2_pt_headline({ what, name, dir: dirOf(one), to: String(one.to), now: count(one.b), before: count(one.a), pc: pc(one.pct), city: one.city != null ? "yes" : "no", cityPc: one.city != null ? pc(one.city) : "", three: three ? dirOf(three) : "none", pc3: three ? pc(three.pct) : "" }) : msg.pl2_pt_title({ what, name })}
      lede={d === undefined ? msg.pl2_pt_reading() : d === null ? msg.pl2_pt_none({ what })
        : <>{d.placed ? <><strong>{d.placed}</strong> </> : null}{msg.pl2_pt_lede()}{d.partialLabel && d.partialN != null ? ` ${msg.pl2_pt_partial({ period: d.partialLabel, n: count(d.partialN) })}` : ""}</>}
      note={d ? msg.pl2_pt_note() : undefined}
      next={ask ? [{ label: msg.pl2_how_changed({ name }), go: () => ask(`how has ${name} changed`) }, { label: msg.pl2_everything_about({ name }), go: () => nav({ sel: ids.map((x) => `${level}:${x}`), query: { op: "profile", entities: [{ kind: level, id: ids[0]! }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }] : undefined}
    >
      {d ? (
        <>
          <p {...stylex.props(s.big)}><span {...stylex.props(s.bigV)}>{count(d.here[d.here.length - 1]!)}</span> {msg.pl2_pt_in_year({ year: String(d.last) })} <Spark values={d.here} typical={d.city.map((v) => v * k)} w={96} h={20} /></p>
          <ol {...stylex.props(s.rows)}>
            {rows.map((r, i) => (
              <li key={r.y}>
                <button type="button" onClick={go} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.n)}>{r.y}</span>
                  <span />
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{count(r.n)}</span>
                  <span {...stylex.props(s.sub, st.end)}>{r.prev ? pc((r.n / r.prev - 1) * 100) : ""}</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
