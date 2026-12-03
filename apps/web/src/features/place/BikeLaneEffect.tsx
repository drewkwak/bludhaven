// "Does a new bike lane reduce crashes?" (usefulness Q49): lib/bikelanes' before-and-after for every
// neighborhood that got a protected lane, against neighborhoods that got almost none over the same
// years. Cyclists injured come from NYPD crash reports; lanes from DOT's bike routes, by the year
// each segment went in. Rows map the neighborhood with its crashes.
import * as stylex from "@stylexjs/stylex";
import { NO_VALUE, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { laneEffect, type LaneRows } from "../../lib/bikelanes";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { isResidentialNta } from "../../lib/view";
import { railScale } from "../../lib/rail";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { m } from "../../paraglide/messages.js";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const W = 3;
const pc = (v: number) => (Number.isFinite(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%` : "–");
const pts = (v: number) => {
  const n = Math.abs(Math.round(v));
  return v < 0 ? m.pl_bike_points_better({ count: n, n: String(n) }) : m.pl_bike_points_worse({ count: n, n: String(n) });
};

export function BikeLaneEffect({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const [bm, cm] = await Promise.all([loadManifest(boot.root, boot.datasets, "bikelanes"), loadManifest(boot.root, boot.datasets, "collisions")]);
    const e = cm?.cubes["collisions.nta.2020.cyclists_injured"];
    const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
    if (!bm?.files?.set || !e || !path) return null;
    const [set, ids, cube] = await Promise.all([pubJson<{ nta: Record<string, LaneRows> }>(bm.files.set), loadIds(e.ids), loadCube(path)]);
    const injured = new Map(ids.map((id, i) => [id, new Map(cube.years.map((y) => [y.year, y.value[i] === NO_VALUE ? 0 : y.value[i]! * (e.scale ?? 1)]))]));
    const now = new Date().getFullYear();
    const full = cube.years.map((y) => y.year).filter((y) => y < now);
    const first = full[0]! + W, last = full[full.length - 1]! - W;
    const out = laneEffect(set.nta, injured, { first, last, w: W, keep: isResidentialNta });
    return { ...out, first, last, scale: railScale(out.rows.map((r) => r.diff)) };
  }, []).data;
  // QA-81: the map draws the answer, each neighborhood that got a lane by how far its cyclist
  // injuries beat or trailed the comparison, instead of leaving rent under it.
  const hover = useRowHover();
  useAnswerMap(d?.rows.length ? {
    kind: "areas", level: "nta", values: Object.fromEntries(d.rows.map((r) => [r.id, Math.round(r.diff)])),
    title: m.pl_bike_map_title(),
    unit: m.pl_bike_map_unit({ first: String(d.first), last: String(d.last) }), high: m.pl_bike_map_high(), low: m.pl_bike_map_low(),
  } : null, [d]);
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) => nav({ layers: ["collisions" as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", cat: "cyclists_injured", rank: undefined, steps: [], query: undefined }, { push: true });
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const n = d?.rows.length ?? 0;
  return (
    <Answer
      label={m.pl_bike_label()}
      kick={d ? m.pl_bike_kick_years({ first: String(d.first), last: String(d.last) }) : m.pl_bike_kick()}
      headline={d && n && Number.isFinite(d.median) ? (() => {
        const v = { n: String(n), first: String(d.first), last: String(d.last), w: String(W), pts: String(Math.abs(Math.round(d.median))), better: String(d.better) };
        return d.median < 0 ? (d.least ? m.pl_bike_headline_down_least(v) : m.pl_bike_headline_down_none(v)) : d.least ? m.pl_bike_headline_up_least(v) : m.pl_bike_headline_up_none(v);
      })() : m.pl_bike_question()}
      lede={d === undefined ? m.pl_bike_loading() : d === null ? m.pl_bike_missing()
        : !n ? m.pl_bike_no_comparison()
        : d.least ? m.pl_bike_lede_least({ w: String(W), control: String(d.control) }) : m.pl_bike_lede_none({ w: String(W), control: String(d.control) })}
      note={d ? m.pl_bike_note() : undefined}
      next={ask ? [{ label: m.pl_bike_next_hit(), go: () => ask("where do cyclists get hit most") }] : undefined}
    >
      {shown.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.id}>
              <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                  <span {...stylex.props(s.sub)}>{m.pl_bike_row_sub({ km: String(r.km), year: String(r.year), pre: String(r.pre), post: String(r.post), chg: pc(r.chg), ctrl: pc(r.ctrlChg) })}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{pts(r.diff)}</span>
                  <Rail scale={d.scale} value={r.diff} strong={i === 0} title={m.pl_bike_rail_title({ chg: pc(r.chg), ctrl: pc(r.ctrlChg) })} />
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
