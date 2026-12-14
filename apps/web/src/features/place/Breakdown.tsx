// The Breakdown tab (interaction model v4, Dossier "Overview and Breakdown"): a dataset's count by
// kind for the place in view, for the year on the map and the year before, as bars. Each kind is
// one click from coloring the map. Category cubes load only when this tab opens.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, NO_VALUE, pct, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { headlineCube, loadCube, loadIds, loadManifest, useAsync } from "../../lib/data";
import { TO_DATE_MIN, type EventFrame } from "../../lib/eventFrame";
import type { Nav } from "../shell/Workspace";
import { onActivate } from "../../lib/activate";
import { m as msg } from "../../paraglide/messages.js";

const MAX = 14;

export function Breakdown({ boot, ev, inside, place, search, nav }: {
  boot: Boot; ev: EventFrame; inside?: Set<string>; place: string; search: ViewSearch; nav: Nav;
}) {
  const partial = ev.partial === ev.year;
  const pace = partial ? (ev.share != null && ev.share >= TO_DATE_MIN ? ev.share : null) : 1;
  const st = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, ev.dataset);
    const head = m && headlineCube(m);
    if (!m || !head) return [];
    const headName = Object.entries(m.cubes).find(([, v]) => v === head)![0];
    const cats = [...ev.categories].sort((a, b) => b.total - a.total).slice(0, MAX);
    const ids = await loadIds(head.ids);
    const pick = inside ? ids.map((id, i) => (inside.has(id) ? i : -1)).filter((i) => i >= 0) : null;
    return Promise.all(cats.map(async (c) => {
      const e = m.cubes[`${headName}.${c.key}`];
      const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
      if (!e || !path) return { ...c, now: null, prev: null };
      const cube = await loadCube(path);
      const sum = (year: number) => {
        const y = cube.years.find((x) => x.year === year);
        if (!y) return null;
        let n = 0;
        const add = (i: number) => { const v = y.value[i]!; if (v !== NO_VALUE) n += v; };
        if (pick) pick.forEach(add); else for (let i = 0; i < y.value.length; i++) add(i);
        return n * (e.scale ?? 1);
      };
      // A year so far against the year before at the same pace; no through date, no comparison.
      const was = sum(ev.year - 1);
      return { ...c, now: sum(ev.year), prev: was != null && pace != null ? was * pace : null };
    }));
  }, [ev.dataset, ev.year, inside, pace]);
  const rows = (st.data ?? []).filter((r) => r.now).sort((a, b) => (b.now ?? 0) - (a.now ?? 0));
  const max = Math.max(1, ...rows.map((r) => r.now ?? 0));
  const name = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  // A name that already says how it splits ("311 service requests by type") isn't split "by kind" again.
  const title = / by \w+$/.test(name) ? name : msg.pl_breakdown_by_kind({ name });
  return (
    <div {...stylex.props(s.blk)}>
      <h3 {...stylex.props(s.h3)}><span>{place === "the city" ? msg.pl_breakdown_heading_city({ title }) : msg.pl_breakdown_heading({ title, place })}</span><span>{partial ? ev.period : ev.year}</span></h3>
      {st.loading && !st.data ? <div {...stylex.props(s.sk)} /> : null}
      {st.data && !rows.length ? <p {...stylex.props(s.note)}>{msg.pl_breakdown_none({ year: String(ev.year) })}</p> : null}
      <table {...stylex.props(s.table)}>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} tabIndex={0} onClick={() => nav({ cat: search.cat === r.key ? undefined : r.key }, { push: true })}
              onKeyDown={onActivate(() => nav({ cat: search.cat === r.key ? undefined : r.key }, { push: true }))} {...stylex.props(s.row, search.cat === r.key && s.on)}>
              <td {...stylex.props(s.td, s.label)}>{r.label}</td>
              <td {...stylex.props(s.td, s.barCell)}><span {...stylex.props(s.bar, search.cat === r.key && s.barOn)} style={{ width: `${(100 * (r.now ?? 0)) / max}%` }} /></td>
              <td {...stylex.props(s.td, s.v)}>{count(r.now!)}</td>
              <td {...stylex.props(s.td, s.d)}>{r.prev ? pct(((r.now ?? 0) / r.prev - 1) * 100, 0) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p {...stylex.props(s.note)}>{search.cat ? msg.pl_breakdown_tap_again() : msg.pl_breakdown_tap()}{" "}
        {inside
          ? msg.pl_breakdown_note_inside({ n: String(Math.min(MAX, ev.categories.length)), place, prev: String(ev.year - 1) })
          : msg.pl_breakdown_note_city({ n: String(Math.min(MAX, ev.categories.length)), prev: String(ev.year - 1) })}
        {partial && pace != null ? ` ${msg.pl_ev_pace_note({ year: String(ev.year), was: String(ev.year - 1) })}` : ""}</p>
    </div>
  );
}

const s = stylex.create({
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px" },
  h3: { marginTop: 0, marginBottom: "8px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px" },
  sk: { height: "220px", backgroundColor: color.raise },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  row: { cursor: "pointer", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-1px" },
  on: { color: color.fg },
  td: { paddingBlock: "5px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, verticalAlign: "middle" },
  label: { paddingRight: "10px" },
  barCell: { width: "34%" },
  bar: { display: "block", height: "8px", backgroundColor: color.fg3 },
  barOn: { backgroundColor: color.ice },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "10px", color: color.fg },
  d: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "8px", color: color.fg3, fontSize: t.sm, width: "48px" },
  note: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
});
