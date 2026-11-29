// W3.F: the Table view, the non-map equivalent. Every area with its value, margin, change and
// whether the change is clear; sortable by any column, keyboard-driven, virtualized, filtered to
// the focused place when there is one. Rows link to the map and the dossier like everything else.
import * as stylex from "@stylexjs/stylex";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { moeUsd, pct, span, usd } from "@bludhaven/schema";
import type { Places } from "../../lib/data";
import type { Frame, Resolved } from "../../lib/view";

type Key = "name" | "nta" | "value" | "moe" | "change";

export function Table({ r, fr, places, inside, selected, onSelect, onHover }: {
  r: Resolved; fr: Frame; places: Places | undefined; inside?: Set<string>; selected: string | null;
  onSelect: (id: string) => void; onHover: (id: string | null) => void;
}) {
  const [sort, setSort] = useState<{ k: Key; desc: boolean }>({ k: r.lens === "change" ? "change" : "value", desc: true });
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const rows = useMemo(() => {
    const out = fr.ids.map((id, i) => {
      const a = fr.areas[i]!;
      const tr = places?.tract[id];
      const name = tr ? tr[0].replace("Census tract ", "") : (places?.nta[id]?.[0] ?? id);
      const nta = tr ? (places?.nta[tr[1]]?.[0] ?? "") : (places?.nta[id]?.[1] ?? "");
      return { id, name, nta, a };
    }).filter((x) => !inside || inside.has(x.id));
    const val = (x: (typeof out)[number]) =>
      sort.k === "name" ? x.name : sort.k === "nta" ? x.nta : sort.k === "value" ? x.a.value : sort.k === "moe" ? x.a.moe : x.a.change;
    out.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = typeof va === "string" ? va.localeCompare(vb as string, "en", { numeric: true }) : (va as number) - (vb as number);
      return sort.desc ? -c : c;
    });
    return out;
  }, [fr, places, inside, sort]);

  const box = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => box.current, estimateSize: () => 32, overscan: 12 });
  const head = (k: Key, label: string, num = false) => (
    <div role="columnheader" aria-sort={sort.k === k ? (sort.desc ? "descending" : "ascending") : "none"} {...stylex.props(s.thCell)}>
      <button type="button" onClick={() => setSort((s) => ({ k, desc: s.k === k ? !s.desc : k !== "name" && k !== "nta" }))} {...stylex.props(s.th, num && s.num)}>
        {label}<span aria-hidden="true">{sort.k === k ? (sort.desc ? " ↓" : " ↑") : ""}</span>
      </button>
    </div>
  );
  return (
    <div {...stylex.props(s.wrap)} role="table" aria-label={`${rows.length} areas`} aria-rowcount={rows.length}>
      <div {...stylex.props(s.row, s.headRow)} role="row">
        {head("name", r.info.level === "tract" ? "Tract" : "Area")}
        {head("nta", r.info.level === "tract" ? "Neighborhood" : "Borough")}
        {head("value", `Rent, ${per(r.year)}`, true)}
        {head("moe", "Margin", true)}
        {head("change", `Since ${per(r.from)}`, true)}
      </div>
      <div ref={box} {...stylex.props(s.scroll)}>
        <div style={{ height: v.getTotalSize(), position: "relative" }}>
          {v.getVirtualItems().map((it) => {
            const x = rows[it.index]!;
            return (
              <div key={x.id} role="row" tabIndex={0} aria-selected={x.id === selected}
                style={{ transform: `translateY(${it.start}px)` }}
                {...stylex.props(s.row, s.body, x.id === selected && s.sel)}
                onClick={() => onSelect(x.id)} onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(x.id); }
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const n = (e.currentTarget as HTMLElement)[e.key === "ArrowDown" ? "nextElementSibling" : "previousElementSibling"] as HTMLElement | null;
                    n?.focus();
                  }
                }}
                onMouseEnter={() => onHover(x.id)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(x.id)}>
                <span role="cell" {...stylex.props(s.td)}>{x.name}</span>
                <span role="cell" {...stylex.props(s.td, s.dim)}>{x.nta}</span>
                <span role="cell" {...stylex.props(s.td, s.num)}>{x.a.value == null ? "–" : `${usd(x.a.value, x.a.moe)}${x.a.top ? "+" : ""}`}</span>
                <span role="cell" {...stylex.props(s.td, s.num, s.dim)}>{x.a.moe == null ? "" : moeUsd(x.a.moe, x.a.value ?? undefined)}</span>
                <span role="cell" {...stylex.props(s.td, s.num, x.a.change != null && !x.a.clear && s.dim)}>
                  {x.a.change == null ? "–" : `${pct(x.a.change)}${x.a.clear ? "" : " ·"}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div {...stylex.props(s.foot)}>{rows.length.toLocaleString("en-US")} areas. A dot marks a change within its margin of error. Arrow keys move between rows; Enter opens one.</div>
    </div>
  );
}

const s = stylex.create({
  wrap: { position: "absolute", inset: 0, bottom: { default: "30px", [media.phone]: "44px" }, display: "grid", gridTemplateRows: "auto minmax(0,1fr) auto", backgroundColor: color.panel },
  scroll: { overflow: "auto", position: "relative" },
  row: { display: "grid", gridTemplateColumns: { default: "minmax(90px,0.8fr) minmax(140px,1.6fr) 110px 90px 140px", [media.phone]: "70px minmax(0,1fr) 84px 0 80px" },
    alignItems: "center", columnGap: "12px", paddingInline: "16px", minHeight: "32px", fontSize: t.md },
  headRow: { borderBottom: `1px solid ${color.rule}`, minHeight: "36px" },
  body: { position: "absolute", left: 0, right: 0, top: 0, height: "32px", borderBottom: `1px solid ${color.rule}`, cursor: "pointer",
    color: color.fg2, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-1px" },
  sel: { color: color.fg, backgroundColor: color.raise },
  thCell: { display: "grid", minWidth: 0 },
  th: { borderWidth: 0, backgroundColor: "transparent", padding: 0, minHeight: layout.hit, textAlign: "left", fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg2 }, whiteSpace: "nowrap",
    overflow: "hidden", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  td: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  dim: { color: color.fg3 },
  foot: { fontSize: t.sm, color: color.fg3, paddingInline: "16px", paddingBlock: "8px", borderTop: `1px solid ${color.rule}` },
});
