// "Do evictions track rent increases?" (usefulness Q40) and any "does X track rent": lib/relate's
// pairs for every residential neighborhood, drawn with Ask's two-measure scatter (by rank, the rank
// correlation, its 95% interval and the places off the pattern). Rows select the neighborhood.
import { NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { typicalBy } from "../../lib/gentrify";
import { corrWords } from "../../lib/join";
import { MIN_HOMES, percentRanks, relatePairs, rhoOf } from "../../lib/relate";
import type { ScatterData } from "../../lib/answer";
import { Body } from "../ask/Blocks";
import type { Nav } from "../shell/Workspace";
import { Answer } from "./Answer";

const at = (c: Cube, year: number, i: number, scale = 1) => {
  const v = c.years.find((y) => y.year === year)?.value[i];
  return v == null || v === NO_VALUE ? null : v * scale;
};

export function RelateRent({
  dataset,
  boot,
  places,
  nav,
  ask,
}: {
  dataset: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const name = (LAYER_INFO[dataset as LayerId]?.name ?? dataset).toLowerCase();
  const d = useAsync(async () => {
    if (!places) return undefined;
    const [rent, ev, pluto] = await Promise.all(
      ["rent", dataset, "pluto"].map((x) => loadManifest(boot.root, boot.datasets, x)),
    );
    const re = rent?.cubes["acs5.tract.2020"],
      rp = re?.series["real-all"];
    // A count by neighborhood: its NTA cube, else its tracts summed into neighborhoods.
    const pickCube = (m: typeof ev, base: string) => {
      if (!m) return undefined;
      for (const lv of ["nta", "tract"] as const) {
        const k = m.cubes[`${base}.${lv}.2020`] ? `${base}.${lv}.2020` : undefined;
        const e = k ? m.cubes[k] : undefined,
          p = e && (e.series.nominal ?? Object.values(e.series)[0]);
        if (e && p) return { lv, e, p };
      }
      return undefined;
    };
    const evc = pickCube(ev, dataset);
    const hk =
      pluto &&
      (["nta", "tract"] as const).map((lv) => ({ lv, e: pluto.cubes[`pluto.${lv}.2020.units_res`] })).find((x) => x.e);
    const hp = hk?.e && (hk.e.series.nominal ?? Object.values(hk.e.series)[0]);
    if (!re || !rp || !evc || !hk?.e || !hp) return null;
    const [tids, rc, eids, ec, hids, hc] = await Promise.all([
      loadIds(re.ids),
      loadCube(rp),
      loadIds(evc.e.ids),
      loadCube(evc.p),
      loadIds(hk.e.ids),
      loadCube(hp),
    ]);
    const ntaOf = (lv: "nta" | "tract", id: string) => (lv === "nta" ? id : places.tract[id]?.[1]);
    const add = (m: Map<string, number>, k: string | undefined, v: number) => {
      if (k) m.set(k, (m.get(k) ?? 0) + v);
    };
    const ys = rc.years.map((y) => y.year);
    const y0 = ys.includes(2010) ? 2010 : ys[0]!,
      y1 = ys[ys.length - 1]!;
    const chg: { nta: string; v: number }[] = [];
    tids.forEach((id, i) => {
      const nta = places.tract[id]?.[1],
        a = at(rc, y0, i),
        b = at(rc, y1, i);
      if (nta && a != null && b != null && a > 0) chg.push({ nta, v: (b / a - 1) * 100 });
    });
    const now = new Date().getFullYear();
    const years = ec.years.map((y) => y.year).filter((y) => y < now);
    const counts = new Map<string, number>();
    eids.forEach((id, i) =>
      add(
        counts,
        ntaOf(evc.lv, id),
        years.reduce((n, y) => n + (at(ec, y, i, evc.e.scale ?? 1) ?? 0), 0),
      ),
    );
    const hy = hc.years[hc.years.length - 1]!.year;
    const homes = new Map<string, number>();
    hids.forEach((id, i) => {
      const h = at(hc, hy, i, hk.e!.scale ?? 1);
      if (h != null) add(homes, ntaOf(hk.lv, id), h);
    });
    const pairs = relatePairs(counts, homes, typicalBy(chg));
    if (pairs.length < 8) return null;
    const ya = percentRanks(pairs.map((p) => p.a)),
      xb = percentRanks(pairs.map((p) => p.b));
    const scatter: ScatterData = {
      kind: "scatter",
      level: "nta",
      rho: rhoOf(pairs),
      yLabel: `${name} per 1,000 homes`,
      xLabel: "rent change",
      yUnit: "count",
      xUnit: "pct",
      points: pairs.map((p, i) => ({
        id: p.id,
        name: places.nta[p.id]?.[0] ?? p.id,
        x: xb[i]!,
        y: ya[i]!,
        a: Math.round(p.a * 10) / 10,
        b: p.b,
      })),
    };
    return {
      scatter,
      rentFrom: rent!.cubes["acs5.tract.2020"]?.periods?.[String(y0)] ?? String(y0),
      rentTo: rent!.cubes["acs5.tract.2020"]?.periods?.[String(y1)] ?? String(y1),
      first: years[0]!,
      last: years[years.length - 1]!,
    };
  }, [dataset, !!places]).data;
  const pick = (id: string) =>
    nav(
      {
        layers: [dataset as LayerId, "boro"],
        sel: [`nta:${id}`],
        level: "nta",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const rho = d?.scatter.rho;
  return (
    <Answer
      label={`${name} and rent`}
      kick={`Relate · ${name} and rent change · neighborhoods`}
      headline={
        d && rho != null ? (
          Math.abs(rho) < 0.1 ? (
            <>
              Across {d.scatter.points.length} neighborhoods, {name} per home and rent rises show no clear link (
              {corrWords(rho)}).
            </>
          ) : (
            <>
              Across {d.scatter.points.length} neighborhoods, more {name} per home goes with{" "}
              {rho > 0 ? "larger" : "smaller"} rent rises: a {corrWords(rho)} rank correlation.
            </>
          )
        ) : (
          `Does ${name} track rent increases?`
        )
      }
      lede={
        d === undefined ? (
          `Reading ${name}, homes and rent…`
        ) : d === null ? (
          `There isn't enough published here to set ${name} against rent yet.`
        ) : (
          <>
            Each dot is a residential neighborhood with at least {MIN_HOMES.toLocaleString("en-US")} homes: its {name}{" "}
            from {d.first} to {d.last} per 1,000 homes, against its typical tract's rent change after inflation from{" "}
            {d.rentFrom} to {d.rentTo}.
          </>
        )
      }
      note={
        d
          ? "Both are counts of what was recorded: a filing or a report, not every case. A link here says the two move together across neighborhoods, not that one causes the other."
          : undefined
      }
      next={
        ask
          ? [
              { label: `Where ${name} are highest`, go: () => ask(`most ${name} per home`) },
              { label: "Where rent rose most", go: () => ask("where is rent rising fastest") },
            ]
          : undefined
      }
    >
      {d ? <Body data={d.scatter} onHover={() => undefined} onPick={pick} /> : null}
    </Answer>
  );
}
