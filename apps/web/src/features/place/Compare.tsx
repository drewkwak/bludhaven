// Compare (interaction model v4, flow 5): shift-click a second area. The dossier splits into one
// column per area plus a difference, and a rent difference within the combined margin of error is
// said to be no clear difference, never a gap. For tracts, every dataset's latest count from the
// Around index comes next, largest first.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, pct, usd, signed } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";

type Around = Record<string, [number, number, number | null]>;

export function CompareDossier({ boot, r, fr, places, ids, nav }: {
  boot: Boot; r: Resolved; fr: Frame | undefined; places: Places | undefined; ids: { kind: string; id: string }[]; nav: Nav;
}) {
  const [around, setAround] = useState<(Around | null)[]>([]);
  const key = ids.map((x) => x.id).join();
  useEffect(() => {
    let dead = false;
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "around");
      const rows = await Promise.all(ids.map((x) => (m?.profiles && ((m.headline as { levels?: string[] } | undefined)?.levels ?? ["tract"]).includes(x.kind) ? pubJson<Around>(`${m.profiles}${x.kind}/${x.id}.json`).catch(() => null) : Promise.resolve(null))));
      if (!dead) setAround(rows);
    })();
    return () => { dead = true; };
  }, [key]);

  const name = (x: { kind: string; id: string }) => {
    const tr = places?.tract[x.id];
    if (tr) return { title: tr[0].replace("Census tract", "Tract"), sub: places?.nta[tr[1]]?.[0] ?? tr[2] };
    if (places?.nta[x.id]) return { title: places.nta[x.id]![0], sub: places.nta[x.id]![1] };
    return { title: x.kind === "zip" ? `ZIP ${x.id}` : x.id, sub: "" };
  };
  const idx = ids.map((x) => fr?.ids.indexOf(x.id) ?? -1);
  const area = (i: number) => (idx[i]! >= 0 && fr ? fr.areas[idx[i]!] : undefined);
  const two = ids.length === 2;
  const per = r.info.entry.periods[r.year] ?? String(r.year);

  // Rent amount and change, with the margin test on the difference (two areas only).
  const rentRow = (() => {
    const vals = ids.map((_, i) => area(i));
    const a = vals[0], b = vals[1];
    let diff: string | undefined;
    let clear = true;
    if (two && a?.value != null && b?.value != null) {
      const d = b.value - a.value;
      const moe = Math.sqrt((a.moe ?? 0) ** 2 + (b.moe ?? 0) ** 2);
      clear = Math.abs(d) > moe;
      diff = clear ? `${signed(d).replace(/^(\D?)/, "$1$")}` : "no clear difference";
    }
    return { vals: vals.map((v) => (v?.value != null ? usd(v.value, v.moe) : "–")), moes: vals.map((v) => (v?.moe ? `± ${usd(v.moe).slice(1)}` : "")), diff, clear };
  })();
  const changeRow = ids.map((_, i) => area(i)).map((v) => (v?.change != null ? pct(v.change) : "–"));

  const datasets = (() => {
    const seen = new Map<string, number>();
    for (const row of around) for (const [ds, [, n]] of Object.entries(row ?? {})) if (LAYER_INFO[ds]) seen.set(ds, Math.max(seen.get(ds) ?? 0, n));
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([ds]) => ds).slice(0, 16);
  })();

  return (
    <div>
      <div {...stylex.props(s.head)}>
        <div {...stylex.props(s.ty)}>Compare <button type="button" onClick={() => nav({ sel: [] }, { push: true })} {...stylex.props(s.clear)}>Clear</button></div>
        <p {...stylex.props(s.tip)}>Shift-click another area to add it, or a compared one to take it out.</p>
      </div>
      <div {...stylex.props(s.scroll)}>
        <table {...stylex.props(s.table)}>
          <thead>
            <tr>
              <th {...stylex.props(s.th, s.rowh)} />
              {ids.map((x) => (
                <th key={x.id} {...stylex.props(s.th)}>
                  <button type="button" onClick={() => nav({ sel: [`${x.kind}:${x.id}`] }, { push: true })} {...stylex.props(s.name)}>{name(x).title}</button>
                  <span {...stylex.props(s.sub)}>{name(x).sub}</span>
                </th>
              ))}
              {two ? <th {...stylex.props(s.th, s.diffH)}>Difference</th> : null}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td {...stylex.props(s.td, s.rowh)}>Median rent<span {...stylex.props(s.sub)}>{per}</span></td>
              {rentRow.vals.map((v, i) => <td key={i} {...stylex.props(s.td, s.v)}>{v}<span {...stylex.props(s.sub)}>{rentRow.moes[i]}</span></td>)}
              {two ? <td {...stylex.props(s.td, s.v, !rentRow.clear && s.unclear)}>{rentRow.diff ?? "–"}</td> : null}
            </tr>
            {r.lens === "change" ? <tr>
              <td {...stylex.props(s.td, s.rowh)}>Rent change<span {...stylex.props(s.sub)}>{r.info.entry.periods[r.from] ?? r.from} on, after inflation</span></td>
              {changeRow.map((v, i) => <td key={i} {...stylex.props(s.td, s.v)}>{v}</td>)}
              {two ? <td {...stylex.props(s.td, s.v)} /> : null}
            </tr> : null}
            {datasets.map((ds) => {
              const ns = around.map((row) => row?.[ds]);
              const year = ns.find((x) => x)?.[0];
              return (
                <tr key={ds}>
                  <td {...stylex.props(s.td, s.rowh)}>
                    <button type="button" onClick={() => nav({ layers: [ds, "boro"], cat: undefined }, { push: true })} {...stylex.props(s.ds)}>{LAYER_INFO[ds]!.name}</button>
                    <span {...stylex.props(s.sub)}>{year}</span>
                  </td>
                  {ns.map((n, i) => <td key={i} {...stylex.props(s.td, s.v)}>{n ? count(n[1]) : "0"}</td>)}
                  {two ? <td {...stylex.props(s.td, s.v)}>{(() => { const a = ns[0]?.[1] ?? 0, b = ns[1]?.[1] ?? 0; return a || b ? signed(b - a) : "–"; })()}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p {...stylex.props(s.note)}>
        Rent is the ACS 5-year median with its 90% margin of error; a difference smaller than the two margins combined is shown as no clear difference.
        {datasets.length ? ` Counts are each dataset's latest full year in that area; areas differ in size, so compare like with like.${ids.some((x) => x.kind === "zip") ? " For ZIPs, tract datasets are summed over the tracts whose center is in the ZIP." : ""}` : ""}
      </p>
    </div>
  );
}

const s = stylex.create({
  head: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "6px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  clear: { borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer" },
  tip: { margin: "4px 0 0", fontSize: t.sm, color: color.fg3 },
  scroll: { overflowX: "auto", paddingInline: "20px" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  th: { textAlign: "right", verticalAlign: "bottom", fontWeight: t.w400, paddingBlock: "8px", paddingLeft: "10px", borderBottom: `1px solid ${color.rule2}` },
  rowh: { textAlign: "left", paddingLeft: 0, color: color.fg2 },
  diffH: { color: color.fg3, fontSize: t.sm },
  name: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: { default: color.fg, ":hover": color.ice }, fontSize: t.md, fontWeight: t.w500, cursor: "pointer", textAlign: "right" },
  sub: { display: "block", fontSize: t.xs, color: color.fg3, fontWeight: t.w400 },
  td: { paddingBlock: "6px", borderBottom: `1px solid ${color.rule}`, verticalAlign: "top" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "10px", color: color.fg, whiteSpace: "nowrap" },
  unclear: { color: color.fg3, fontSize: t.sm, whiteSpace: "normal" },
  ds: { borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: t.md, color: { default: color.fg2, ":hover": color.fg }, cursor: "pointer" },
  note: { margin: 0, paddingInline: "20px", paddingBlock: "10px 16px", fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
});
