// W3.F: the Table view, the non-map equivalent. Every area with its value, margin, change and
// whether the change is clear; sortable by any column, keyboard-driven, virtualized, filtered to
// the focused place when there is one. Rows link to the map and the dossier like everything else.
import * as stylex from "@stylexjs/stylex";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { moeUsd, pct, span, usd } from "@bludhaven/schema";
import type { Places } from "../../lib/data";
import type { Frame, Resolved } from "../../lib/view";
import palettes from "@bludhaven/ui/palettes.json";

type Key = "name" | "nta" | "value" | "moe" | "change";

export function Table({
  r,
  fr,
  places,
  inside,
  selected,
  onSelect,
  onHover,
}: {
  r: Resolved;
  fr: Frame;
  places: Places | undefined;
  inside?: Set<string>;
  selected: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const [sort, setSort] = useState<{ k: Key; desc: boolean }>({
    k: r.lens === "change" ? "change" : "value",
    desc: true,
  });
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const rows = useMemo(() => {
    const out = fr.ids
      .map((id, i) => {
        const a = fr.areas[i]!;
        const tr = places?.tract[id];
        const name = tr
          ? tr[0].replace("Census tract ", "")
          : (places?.nta[id]?.[0] ?? id);
        const nta = tr
          ? (places?.nta[tr[1]]?.[0] ?? "")
          : (places?.nta[id]?.[1] ?? "");
        return { id, name, nta, a };
      })
      .filter((x) => !inside || inside.has(x.id));
    const val = (x: (typeof out)[number]) =>
      sort.k === "name"
        ? x.name
        : sort.k === "nta"
          ? x.nta
          : sort.k === "value"
            ? x.a.value
            : sort.k === "moe"
              ? x.a.moe
              : x.a.change;
    out.sort((a, b) => {
      const va = val(a),
        vb = val(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      const c =
        typeof va === "string"
          ? va.localeCompare(vb as string, "en", { numeric: true })
          : (va as number) - (vb as number);
      return sort.desc ? -c : c;
    });
    return out;
  }, [fr, places, inside, sort]);

  // One shared axis for the interval column: the 1st to 99th percentile of the lens's values, and zero.
  const chg = r.lens === "change";
  const ramp = chg ? palettes.dark.change : palettes.dark.amount;
  const [d0, d1] = useMemo(() => {
    const xs = fr.areas
      .map((a) => (chg ? a.change : a.value))
      .filter((x): x is number => x != null)
      .sort((a, b) => a - b);
    if (!xs.length) return [0, 1];
    const lo = xs[Math.floor(xs.length * 0.01)]!,
      hi = xs[Math.floor(xs.length * 0.99)]!;
    return chg ? [Math.min(lo, 0), Math.max(hi, 0)] : [lo, hi];
  }, [fr, chg]);
  const X = (v: number) =>
    Math.max(0, Math.min(100, ((v - d0) / (d1 - d0 || 1)) * 100));
  const box = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({
    count: rows.length,
    getScrollElement: () => box.current,
    estimateSize: () => 32,
    overscan: 12,
  });
  const head = (k: Key, label: string, num = false) => (
    <button
      type="button"
      role="columnheader"
      aria-sort={
        sort.k === k ? (sort.desc ? "descending" : "ascending") : "none"
      }
      onClick={() =>
        setSort((s) => ({
          k,
          desc: s.k === k ? !s.desc : k !== "name" && k !== "nta",
        }))
      }
      {...stylex.props(s.th, num && s.num)}
    >
      {label}
      {sort.k === k ? (sort.desc ? " ↓" : " ↑") : ""}
    </button>
  );
  return (
    <div
      {...stylex.props(s.wrap)}
      role="table"
      aria-label={`${rows.length} areas`}
      aria-rowcount={rows.length}
    >
      <div {...stylex.props(s.row, s.headRow)} role="row">
        <span role="columnheader" aria-label="Map color" />
        {head("name", r.info.level === "tract" ? "Tract" : "Area")}
        {head("nta", r.info.level === "tract" ? "Neighborhood" : "Borough")}
        {head("value", `Rent, ${per(r.year)}`, true)}
        {head("moe", "Margin", true)}
        {head("change", `Since ${per(r.from)}`, true)}
        <span role="columnheader" {...stylex.props(s.th, s.axisHead)}>
          <span>{chg ? pct(d0, 0) : usd(d0)}</span>
          {chg && d0 < 0 ? (
            <span {...stylex.props(s.axisZero)} style={{ left: `${X(0)}%` }}>
              0
            </span>
          ) : null}
          <span>{chg ? pct(d1, 0) : usd(d1)}</span>
        </span>
      </div>
      <div ref={box} {...stylex.props(s.scroll)}>
        <div style={{ height: v.getTotalSize(), position: "relative" }}>
          {v.getVirtualItems().map((it) => {
            const x = rows[it.index]!;
            return (
              <div
                key={x.id}
                role="row"
                tabIndex={0}
                aria-selected={x.id === selected}
                style={{ transform: `translateY(${it.start}px)` }}
                {...stylex.props(s.row, s.body, x.id === selected && s.sel)}
                onClick={() => onSelect(x.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSelect(x.id);
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const n = (e.currentTarget as HTMLElement)[
                      e.key === "ArrowDown"
                        ? "nextElementSibling"
                        : "previousElementSibling"
                    ] as HTMLElement | null;
                    n?.focus();
                  }
                }}
                onMouseEnter={() => onHover(x.id)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(x.id)}
              >
                <span
                  role="cell"
                  aria-hidden="true"
                  {...stylex.props(s.sw, x.a.k < 0 && s.swNone)}
                  style={
                    x.a.k >= 0
                      ? {
                          backgroundColor: ramp[x.a.k],
                          backgroundImage:
                            chg && x.a.change != null && !x.a.clear
                              ? DOTS
                              : undefined,
                        }
                      : undefined
                  }
                />
                <span role="cell" {...stylex.props(s.td)}>
                  {x.name}
                </span>
                <span role="cell" {...stylex.props(s.td, s.dim)}>
                  {x.nta}
                </span>
                <span role="cell" {...stylex.props(s.td, s.num)}>
                  {x.a.value == null
                    ? "–"
                    : `${usd(x.a.value, x.a.moe)}${x.a.top ? "+" : ""}`}
                </span>
                <span role="cell" {...stylex.props(s.td, s.num, s.dim)}>
                  {x.a.moe == null
                    ? ""
                    : moeUsd(x.a.moe, x.a.value ?? undefined)}
                </span>
                <span
                  role="cell"
                  {...stylex.props(
                    s.td,
                    s.num,
                    x.a.change != null && !x.a.clear && s.dim,
                  )}
                >
                  {x.a.change == null
                    ? "–"
                    : `${pct(x.a.change)}${x.a.clear ? "" : " ·"}`}
                </span>
                <Interval
                  v={chg ? x.a.change : x.a.value}
                  m={chg ? x.a.changeMoe : x.a.moe}
                  open={!chg && x.a.top}
                  within={chg && x.a.change != null && !x.a.clear}
                  X={X}
                  zero={chg && d0 < 0 ? X(0) : null}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div {...stylex.props(s.foot)}>
        {rows.length.toLocaleString("en-US")} areas. A dot marks a change within
        its margin of error. The last column draws each value with its 90%
        margin on one axis, from the 1st to the 99th percentile; an arrow means
        the value itself is past the edge. Arrow keys move between rows; Enter
        opens one.
      </div>
    </div>
  );
}

const DOTS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect x='1' y='1' width='1' height='1' fill='%23a3afbc'/%3E%3C/svg%3E")`; // tokens-allow: the legend's dot texture

/** A value as a dot and its margin as a whisker, clipped to the shared axis with an arrow past either edge. */
function Interval({
  v,
  m,
  open,
  within,
  X,
  zero,
}: {
  v: number | null;
  m: number | null;
  open: boolean;
  within: boolean;
  X: (v: number) => number;
  zero: number | null;
}) {
  if (v == null) return <span role="cell" {...stylex.props(s.iv)} />;
  const a = X(v - (m ?? 0)),
    b = open ? 100 : X(v + (m ?? 0)),
    c = X(v);
  const past = c === 0;
  const pastR = c === 100;
  return (
    <span role="cell" aria-hidden="true" {...stylex.props(s.iv)}>
      {zero != null ? (
        <i {...stylex.props(s.ivZero)} style={{ left: `${zero}%` }} />
      ) : null}
      {m != null ? (
        <i
          {...stylex.props(s.ivWhisk, within && s.ivDashed)}
          style={{ left: `${a}%`, width: `${Math.max(0.5, b - a)}%` }}
        />
      ) : null}
      {c > 0 && c < 100 ? (
        <i
          {...stylex.props(s.ivDot, within && s.ivDotOpen)}
          style={{ left: `${c}%` }}
        />
      ) : null}
      {past || pastR ? (
        <svg
          width="7"
          height="10"
          viewBox="0 0 7 10"
          {...stylex.props(s.ivArrow, past ? s.ivArrowL : s.ivArrowR)}
        >
          <path
            d={past ? "M7 0L0 5L7 10Z" : "M0 0L7 5L0 10Z"}
            {...stylex.props(s.ivArrowFill)}
          />
        </svg>
      ) : null}
    </span>
  );
}

const s = stylex.create({
  sw: { width: "8px", height: "8px", display: "block" },
  swNone: {
    backgroundColor: color.raise,
    backgroundImage: `repeating-linear-gradient(-45deg, ${color.rule2} 0 1px, transparent 1px 3px)`,
  },
  axisHead: {
    position: "relative",
    display: { default: "flex", [media.phone]: "none" },
    justifyContent: "space-between",
    fontVariantNumeric: "tabular-nums",
    fontSize: t.xs,
  },
  axisZero: { position: "absolute", transform: "translateX(-50%)" },
  iv: {
    position: "relative",
    height: "10px",
    display: { default: "block", [media.phone]: "none" },
  },
  ivZero: {
    position: "absolute",
    top: "-6px",
    bottom: "-6px",
    width: "1px",
    backgroundColor: color.rule2,
  },
  ivWhisk: {
    position: "absolute",
    top: "4px",
    height: "2px",
    backgroundColor: color.fg3,
  },
  ivDashed: {
    backgroundColor: "transparent",
    backgroundImage: `repeating-linear-gradient(90deg, ${color.fg3} 0 3px, transparent 3px 5px)`,
  },
  ivDot: {
    position: "absolute",
    top: "1px",
    width: "8px",
    height: "8px",
    marginLeft: "-4px",
    borderRadius: "50%",
    backgroundColor: color.fg2,
  },
  ivDotOpen: {
    backgroundColor: color.panel,
    boxShadow: `inset 0 0 0 1.5px ${color.fg2}`,
  },
  ivArrow: { position: "absolute", top: 0, display: "block" },
  ivArrowL: { left: 0 },
  ivArrowR: { right: 0 },
  ivArrowFill: { fill: color.fg2 },
  wrap: {
    position: "absolute",
    inset: 0,
    bottom: { default: "30px", [media.phone]: "44px" },
    display: "grid",
    gridTemplateRows: "auto minmax(0,1fr) auto",
    backgroundColor: color.panel,
  },
  scroll: { overflow: "auto", position: "relative" },
  row: {
    display: "grid",
    gridTemplateColumns: {
      default:
        "8px minmax(70px,0.6fr) minmax(140px,1.4fr) 96px 84px 96px minmax(140px,1.2fr)",
      [media.phone]: "8px 70px minmax(0,1fr) 84px 0 80px 0",
    },
    alignItems: "center",
    columnGap: "12px",
    paddingInline: "16px",
    minHeight: "32px",
    fontSize: t.md,
  },
  headRow: { borderBottom: `1px solid ${color.rule}`, minHeight: "36px" },
  body: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: "32px",
    borderBottom: `1px solid ${color.rule}`,
    cursor: "pointer",
    color: color.fg2,
    backgroundColor: {
      default: "transparent",
      [media.hover]: { default: "transparent", ":hover": color.raise },
    },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    outlineOffset: "-1px",
  },
  sel: { color: color.fg, backgroundColor: color.raise },
  th: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    textAlign: "left",
    fontSize: t.sm,
    color: { default: color.fg3, ":hover": color.fg2 },
    whiteSpace: "nowrap",
    overflow: "hidden",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  td: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
  dim: { color: color.fg3 },
  foot: {
    fontSize: t.sm,
    color: color.fg3,
    paddingInline: "16px",
    paddingBlock: "8px",
    borderTop: `1px solid ${color.rule}`,
  },
});
