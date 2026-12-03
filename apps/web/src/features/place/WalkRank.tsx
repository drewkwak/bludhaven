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
import { m as msg } from "../../paraglide/messages.js";

/** What a walk passes: dataset, category, and the words for it. Change the list, not the panel. */
const MEASURES = [
  { dataset: "storefronts", cat: "occupied", label: msg.pl2_wr_shops, short: msg.pl2_wr_shops_short },
  { dataset: "mta-subway-entrances-and-exits", cat: undefined, label: msg.pl2_wr_subway, short: msg.pl2_wr_subway_short },
  { dataset: "trees", cat: undefined, label: msg.pl2_wr_trees, short: msg.pl2_wr_trees_short },
] as const;
const SHOWN = 12;
const st = stylex.create({ span: { gridColumn: "1 / -1" } });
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
      return { key: m.dataset as string, label: m.label() as string, short: m.short() as string, period: ef.period, rows: perKm2(rows, areas) };
    }))).filter((x): x is NonNullable<typeof x> => !!x);
    // Park: the share of the place's land that is park.
    series.push({ key: "park", label: msg.pl2_wr_park(), short: msg.pl2_wr_park_short(), period: "", rows: Object.entries(areas).filter(([, a]) => a[0] >= MIN_KM2).map(([id, a]) => ({ id, v: a[2] })) });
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
      label={msg.pl2_wr_label()}
      kick={msg.pl2_wr_kick({ n: String(MEASURES.length + 1) })}
      headline={top && d ? msg.pl2_wr_headline({ name: name(top.id), list: d.series.map((x, k) => msg.pl2_wr_item({ value: val(k, top.vals[k]!), label: lowerName(x.label), park: x.key === "park" ? "yes" : "no" })).join(", ") }) : msg.pl2_wr_label()}
      lede={d === undefined ? msg.pl2_wr_reading() : d === null ? msg.pl2_wr_unpublished()
        : msg.pl2_wr_lede({ n: String(d.rows.length) })}
      note={d?.rows.length ? msg.pl2_wr_note() : undefined}
      next={ask && top ? [{ label: msg.pl2_everything_about({ name: name(top.id) }), go: () => nav({ sel: [`nta:${top.id}`], query: { op: "profile", entities: [{ kind: "nta", id: top.id }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) }, { label: msg.pl2_wr_fewest_trees(), go: () => ask("where are the fewest trees") }] : undefined}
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
                    <span {...stylex.props(s.sub)}>{msg.pl2_pctile_avg({ n: r.score })}</span>
                  </span>
                  <span />
                  {r.vals.map((v, k) => (
                    <span key={k} {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val)}>{val(k, v)}</span>
                      <Rail scale={d.scales[k]!} value={v} strong={i === 0} title={msg.pl2_wr_rail({ label: d.series[k]!.label, value: val(k, v), p: String(r.pcts[k]) })} />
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
