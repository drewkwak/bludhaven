// "Is crime going up in my neighborhood?" (usefulness Q25), and the same for any yearly count in one
// place: the last full year against the year before and three years before, each said as a clear
// rise, a clear fall or about level (Poisson), with the city's change beside and every year as a row.
// The neighborhood on screen ("my", "here") or the one named; several NTAs ("Bushwick") are summed.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { placementWords } from "../../lib/placement";
import { lastFullYear } from "../../lib/nightNoise";
import { placeTrend, verdict } from "../../lib/placeTrend";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { Spark } from "./Spark";

export type TrendLevel = "tract" | "nta" | "zip";
const COLS = "48px minmax(0,1fr) 72px 56px";
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const st = stylex.create({ end: { textAlign: "end" } });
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
  const ntaName = () => { const ns = ids.map((k) => places?.nta[k]?.[0] ?? k); const base = ns[0]!.replace(/\s*\(.*\)$/, ""); return ns.every((n) => n.startsWith(base)) ? base : ns.join(" and "); };
  const name = level === "nta" ? ntaName() : level === "zip" ? `ZIP ${ids[0]}` : places?.tract[ids[0]!]?.[0] ?? `Tract ${ids[0]}`;
  const what = `${LAYER_INFO[dataset as LayerId]?.name ?? dataset}${cat ? ` (${cat.replace(/[-_]/g, " ")})` : ""}`;
  const one = d?.steps[0], three = d?.steps[1];
  const go = () => nav({ layers: [dataset as LayerId, "boro"], sel: ids.map((k) => `${level}:${k}`), level, cat, rank: undefined, steps: [], query: undefined }, { push: true });
  const rows = d ? d.years.map((y, i) => ({ y, n: d.here[i]!, prev: i ? d.here[i - 1]! : null })).slice(-8).reverse() : [];
  const k = d && d.city[0] ? d.here[0]! / d.city[0] : 0;
  return (
    <Answer
      label={`${what} in ${name} over time`}
      kick={`Trend · ${what} · ${level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "census tract"}`}
      headline={one ? <>{what} in {name} {verdict(one)} in {one.to}: {count(one.b)} against {count(one.a)} the year before ({pc(one.pct)}{one.city != null ? `; the city ${pc(one.city)}` : ""}){three ? `, and ${verdict(three) === "held about level" ? "about level" : verdict(three) === "rose" ? "up" : "down"} over three years (${pc(three.pct)})` : ""}.</> : `${what} in ${name}`}
      lede={d === undefined ? "Reading the yearly counts…" : d === null ? `${what} isn't counted by year for this place.`
        : <>{d.placed ? <><strong>{d.placed}</strong> </> : null}Records counted in the place each full year. A change is called a rise or a fall only when it is larger than chance would make it (twice the spread of a count this size); otherwise it is about level.{d.partialLabel && d.partialN != null ? ` ${d.partialLabel}: ${count(d.partialN)} so far, not compared.` : ""}</>}
      note={d ? "Counts are records, not rates of harm: a rise can be more reporting, more enforcement or more people as well as more of the thing. Complaints are recorded where they were made, rounded to the place." : undefined}
      next={ask ? [{ label: `How has ${name} changed?`, go: () => ask(`how has ${name} changed`) }, { label: `Everything about ${name}`, go: () => nav({ sel: ids.map((x) => `${level}:${x}`), query: { op: "profile", entities: [{ kind: level, id: ids[0]! }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }] : undefined}
    >
      {d ? (
        <>
          <p {...stylex.props(s.big)}><span {...stylex.props(s.bigV)}>{count(d.here[d.here.length - 1]!)}</span> in {d.last} <Spark values={d.here} typical={d.city.map((v) => v * k)} w={96} h={20} /></p>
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
