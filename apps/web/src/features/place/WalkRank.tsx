// "Most walkable areas with parks" (usefulness Q23): neighborhoods ranked on what a walk passes, per
// km² of land: open storefronts, subway entrances and street trees, with the share of land that is
// park. Each place's percentile on each measure is averaged (lib/multiRank); every measure stays
// beside the order on its own rail. A stated proxy, not a walk score: sidewalks, crossings and
// block length aren't in it.
import * as stylex from "@stylexjs/stylex";
import type { LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { MIN_KM2, perKm2, type AreaSet } from "../../lib/area";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { multiRank } from "../../lib/multiRank";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { lowerName } from "../../lib/lowerName";

/** What a walk passes: dataset, category, and the words for it. Change the list, not the panel. */
const MEASURES = [
  { dataset: "storefronts", cat: "occupied", label: "Open shops", short: "Shops", unit: "per km²" },
  { dataset: "mta-subway-entrances-and-exits", cat: undefined, label: "Subway entries", short: "Subway", unit: "per km²" },
  { dataset: "trees", cat: undefined, label: "Street trees", short: "Trees", unit: "per km²" },
] as const;
const SHOWN = 12;
const st = stylex.create({ span: { gridColumn: "1 / -1" } });
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function WalkRank({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const am = await loadManifest(boot.root, boot.datasets, "area");
    const set = am?.files?.area ? await pubJson<AreaSet>(am.files.area).catch(() => null) : null;
    const areas = set?.areas.nta;
    if (!areas) return null;
    const series = (await Promise.all(MEASURES.map(async (m) => {
      const man = await loadManifest(boot.root, boot.datasets, m.dataset);
      const ef = man ? await eventFrame(man, 9999, m.cat, undefined, "nta") : undefined;
      if (!ef || ef.level !== "nta") return null;
      const rows = ef.frame.ids.flatMap((id, i) => { const v = ef.frame.areas[i]!.value; return v == null ? [] : [{ id, v }]; });
      return { key: m.dataset as string, label: m.label as string, short: m.short as string, period: ef.period, rows: perKm2(rows, areas) };
    }))).filter((x): x is NonNullable<typeof x> => !!x);
    // Park: the share of the place's land that is park.
    series.push({ key: "park", label: "Park land", short: "Park", period: "", rows: Object.entries(areas).filter(([, a]) => a[0] >= MIN_KM2).map(([id, a]) => ({ id, v: a[2] })) });
    const rows = multiRank(series, "high");
    const kept = new Set(rows.map((r) => r.id));
    return { series, rows, scales: series.map((x) => railScale(x.rows.filter((r) => kept.has(r.id)).map((r) => r.v))) };
  }, []).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) => nav({ layers: ["storefronts" as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], cat: "occupied", query: undefined }, { push: true });
  const top = d?.rows[0];
  const cols = d ? `20px repeat(${d.series.length}, minmax(0,1fr))` : undefined;
  const val = (k: number, v: number) => (d?.series[k]!.key === "park" ? pct(v) : num(v));
  return (
    <Answer
      label="Most walkable neighborhoods with parks"
      kick={`Rank · ${MEASURES.length + 1} measures · per km² of land`}
      headline={top && d ? <>{name(top.id)} has the most to walk to: {d.series.map((x, k) => `${val(k, top.vals[k]!)} ${lowerName(x.label)}${x.key === "park" ? "" : " per km²"}`).join(", ")}.</> : "Most walkable neighborhoods with parks"}
      lede={d === undefined ? "Reading shops, subway entries, trees and park land…" : d === null ? "Land area per neighborhood isn't published yet, so nothing can be counted per km²."
        : `Neighborhoods ordered by the average of their percentiles on open shops, subway entries and street trees per km² of land, and the share of land that is park, among ${d.rows.length} neighborhoods. Each rail is every neighborhood: the notch is the median, the mark is this one.`}
      note={d?.rows.length ? `A proxy for walkability, not a walk score: sidewalks, crossings, block length and hills aren't in it. Shops are storefronts registered as occupied; trees are the 2015 street tree census. Places under a quarter km² of land are left out.` : undefined}
      next={ask && top ? [{ label: `Everything about ${name(top.id)}`, go: () => nav({ sel: [`nta:${top.id}`], query: { op: "profile", entities: [{ kind: "nta", id: top.id }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }, { label: "Where are the fewest trees?", go: () => ask("where are the fewest trees") }] : undefined}
    >
      {d?.rows.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: cols }}>
            <span />
            {d.series.map((x) => <span key={x.key} {...stylex.props(s.hcol)}>{x.short}</span>)}
          </div>
          <ol {...stylex.props(s.rows)}>
            {d.rows.slice(0, SHOWN).map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: cols }}>
                  <span {...stylex.props(s.who, st.span)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{i + 1}. {name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>{ord(r.score)} percentile on average</span>
                  </span>
                  <span />
                  {r.vals.map((v, k) => (
                    <span key={k} {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val)}>{val(k, v)}</span>
                      <Rail scale={d.scales[k]!} value={v} strong={i === 0} title={`${d.series[k]!.label}: ${val(k, v)}, higher than ${r.pcts[k]}% of neighborhoods`} />
                    </span>
                  ))}
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
