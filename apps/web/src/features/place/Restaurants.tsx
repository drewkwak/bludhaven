// The restaurants behind a restaurant-inspection count, by name: the ones failing right now (closed
// by the Health Department, a latest grade of C, or a latest score of 28 or more), worst first.
// Restaurants are businesses and their inspections are public records, so they are named; nobody's
// personal name is. Open a row for its latest inspection and the violations cited.
import * as stylex from "@stylexjs/stylex";
import { useContext, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { BootContext } from "../timeline/events";
import { FAIL, failing, joinPath, titleCase, toRestaurant, worstFirst, type RestaurantsIndex } from "./failing";
import { RestaurantReport } from "./RestaurantReport";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 6;
/** Stands in for a value that is set in bold, so the sentence stays one message and splits around it. */
const MARK = "\u0001";

export function Restaurants({ id, level, places }: { id: string; level: "tract" | "nta" | "zip"; places: Places | undefined }) {
  const boot = useContext(BootContext);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const nta = level === "tract" ? places?.tract[id]?.[1] : level === "nta" ? id : undefined;
  const st = useAsync(boot && boot.root.datasets.restaurantlists ? async () => {
    const m = await loadManifest(boot.root, boot.datasets, "restaurantlists");
    const f = m?.files;
    if (!f?.index || !f.nta) return null;
    const index = await pubJson<RestaurantsIndex>(f.index);
    const shards = level === "zip" ? index.zip_ntas?.[id] ?? [] : nta ? [nta] : [];
    if (!shards.length) return null;
    const rows = (await Promise.all(shards.map((n) => pubJson<unknown[][]>(joinPath(f.nta!, `${n}.json`)).catch(() => [])))).flat();
    const col = (k: string) => (index.fields as readonly string[]).indexOf(k);
    const key = level === "tract" ? col("tract") : level === "zip" ? col("zip") : col("nta");
    const here = rows.filter((r) => String(r[key]) === id).map((r) => toRestaurant(r, index.fields));
    return { here, violations: index.violations ?? {} };
  } : null, [id, level, nta]).data;
  if (!st) return null;
  const bad = failing(st.here).sort(worstFirst);
  const total = st.here.length;
  const shown = all ? bad : bad.slice(0, SHOWN);
  return (
    <div {...stylex.props(s.wrap)}>
      <h3 {...stylex.props(s.h3)}><span {...stylex.props(s.title)}>{msg.pl2_rest_title()}</span><span>{msg.pl2_rest_latest()}</span></h3>
      <p {...stylex.props(s.lede)}>
        {bad.length
          ? (([a, b]) => <>{a}<b {...stylex.props(s.b)}>{count(bad.length)}</b>{b}</>)(msg.pl2_rest_failing({ count: bad.length, n: MARK, total: count(total) }).split(MARK))
          : msg.pl2_rest_none({ total: count(total) })}
      </p>
      {shown.length ? (
        <ul {...stylex.props(s.list)}>
          {shown.map((r, n) => {
            const isOpen = open === r.camis;
            return (
              <li key={r.camis} {...stylex.props(n > 0 && s.ruled)}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.camis)} {...stylex.props(s.row)}>
                  <span {...stylex.props(s.mark, r.failed & FAIL.closed ? s.markClosed : r.grade ? null : s.markNone)}>{r.failed & FAIL.closed ? "✕" : r.grade ?? "–"}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name)}>{titleCase(r.name)}</span>
                    <span {...stylex.props(s.sub)}>{[r.address && titleCase(r.address), r.cuisine].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span {...stylex.props(s.score)}>{r.failed & FAIL.closed ? <span {...stylex.props(s.closed)}>{msg.pl2_rest_closed()}</span> : r.score != null ? <>{r.score}<span {...stylex.props(s.pts)}>{msg.pl2_rest_pts()}</span></> : null}</span>
                </button>
                {isOpen ? <RestaurantReport r={r} violations={st.violations} full={!!boot?.root.datasets.businesses} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {bad.length > SHOWN ? (
        <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>{all ? msg.pl2_show_fewer() : msg.pl2_show_all({ n: count(bad.length) })}</button>
      ) : null}
      <p {...stylex.props(s.mth)}>{msg.pl2_rest_method()}</p>
    </div>
  );
}

const s = stylex.create({
  wrap: { marginTop: "16px", paddingTop: "14px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  h3: { display: "flex", justifyContent: "space-between", marginTop: 0, marginBottom: "8px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  title: { color: color.fg2 },
  lede: { marginTop: 0, marginBottom: "8px", fontSize: t.md, lineHeight: t.lh, color: color.fg2 },
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  ruled: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  row: {
    display: "grid", gridTemplateColumns: "22px minmax(0, 1fr) auto", alignItems: "baseline", columnGap: "10px", width: "100%",
    paddingBlock: "7px", paddingInline: 0, borderWidth: 0, backgroundColor: "transparent", textAlign: "left", fontFamily: "inherit", fontSize: "inherit",
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, cursor: "pointer",
  },
  mark: { fontSize: t.sm, fontWeight: t.w500, color: color.fg, textAlign: "center", fontVariantNumeric: "tabular-nums" },
  markClosed: { color: color.danger },
  markNone: { color: color.fg3 },
  who: { display: "flex", flexDirection: "column", minWidth: 0 },
  name: { fontSize: t.md, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  sub: { fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  score: { fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  pts: { fontSize: t.sm, color: color.fg3 },
  closed: { fontSize: t.sm, color: color.danger },
  more: { marginTop: "6px", padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.ice } }, cursor: "pointer" },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
});
