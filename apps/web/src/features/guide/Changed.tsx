// "What changed in 311": the home page's look at the city's own records. A table of the requests
// that moved most between the last complete year and four years before, each with its line on one
// shared scale, beside a map of no-heat complaints in equal 250 m cells, each colored by whether it
// rose or fell. Both read the 311 dataset's own files (the manifest's citywide totals and the
// published hex cells), so they say what the map and the search say. Without those files (a
// deployment that lacks them) the section leaves the page.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ink, solid } from "@bludhaven/ui/tokens/ink";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { data } from "@bludhaven/ui/tokens/data.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { intlLocale } from "../../lib/i18n";
import { useScheme } from "../../lib/theme";
import type { Scheme } from "@bludhaven/ui/tokens/ink";
import { m } from "../../paraglide/messages.js";
import { worldX, worldY } from "../poster/geometry";
import { loadBlocks, MEASURES, type Blocks } from "./blocks";
import { pctOf, tableOf, type Table } from "./front311";

export function Changed({ boot, onMap }: { boot: Pick<Boot, "root" | "datasets">; onMap: () => void }) {
  const id = useId();
  const [table, setTable] = useState<Table | null | undefined>(undefined);
  const [blocks, setBlocks] = useState<Blocks | null | undefined>(undefined);
  useEffect(() => {
    let on = true;
    void loadManifest(boot.root, boot.datasets, "311x").then((mf) => {
      if (on) setTable(tableOf(mf?.headline) ?? null);
    });
    loadBlocks(boot.root, boot.datasets, "changed", MEASURES[0]).then(
      (b) => {
        if (on) setBlocks(b && b.blocks.length > 0 ? b : null);
      },
      () => {
        if (on) setBlocks(null);
      },
    );
    return () => {
      on = false;
    };
  }, [boot.root, boot.datasets]);
  // Nothing to show: the section leaves the page rather than stand empty.
  if (table === null) return null;
  const heading = table ? m.front_311_h({ from: table.from, to: table.to }) : m.front_311_h_plain();
  return (
    <section aria-labelledby={`${id}-h`} {...stylex.props(s.sec)}>
      <h2 id={`${id}-h`} {...stylex.props(s.h)}>
        {heading}
      </h2>
      <div {...stylex.props(s.grid)}>
        {blocks === null ? null : <ChangeFigure blocks={blocks} />}
        <ChangeTable table={table} wide={blocks === null} onMap={onMap} />
      </div>
    </section>
  );
}

/** The map and its key. */
function ChangeFigure({ blocks }: { blocks: Blocks | undefined }) {
  const keys = [
    [s.up, m.front_311_rose()],
    [s.down, m.front_311_fell()],
    [s.flat, m.front_311_within()],
  ] as const;
  return (
    <figure {...stylex.props(s.fig)}>
      <ChangeMap blocks={blocks} />
      <figcaption {...stylex.props(s.cap)}>
        <span>
          {blocks ? m.front_311_map_cap({ from: blocks.from ?? blocks.year - 4, to: blocks.year }) : "\u00a0"}
        </span>
        <span {...stylex.props(s.keys)}>
          {keys.map(([tone, said]) => (
            <span key={said} {...stylex.props(s.key)}>
              <i {...stylex.props(s.dot, tone)} />
              {said}
            </span>
          ))}
          <span>{m.front_311_bigger()}</span>
        </span>
      </figcaption>
    </figure>
  );
}

/** A change's text color: rises of 15% or more in the rose ink, falls in the fell ink, the rest plain. */
function toneOf(p: number, all: boolean) {
  if (all) return null;
  if (p >= 15) return s.upText;
  return p <= -15 ? s.downText : null;
}

function ChangeTable({ table, wide, onMap }: { table: Table | undefined; wide: boolean; onMap: () => void }) {
  const nf = new Intl.NumberFormat(intlLocale());
  const pf = new Intl.NumberFormat(intlLocale(), { signDisplay: "exceptZero" });
  const rows = table?.rows ?? [];
  // One scale for every line, so a steep line is a big change and a flat one a small change.
  const pcts = rows.flatMap((r) => r.values.map((v) => (v / r.first - 1) * 100));
  const lo = Math.min(-25, ...pcts),
    hi = Math.max(90, ...pcts);
  return (
    <table {...stylex.props(s.tbl, wide && s.tblWide)}>
      <caption {...stylex.props(s.tcap)}>
        {m.front_311_source()}{" "}
        <button type="button" onClick={onMap} {...stylex.props(s.link)}>
          {m.front_311_open_map()}
          <span aria-hidden="true">&nbsp;›</span>
        </button>
      </caption>
      <thead>
        <tr>
          <th scope="col" {...stylex.props(s.th, s.first)}>
            {m.front_311_col()}
          </th>
          <th scope="col" {...stylex.props(s.th)}>
            {table?.from ?? ""}
          </th>
          <th scope="col" {...stylex.props(s.th)}>
            {table?.to ?? ""}
          </th>
          <th scope="col" {...stylex.props(s.th)}>
            {m.front_311_change()}
          </th>
          <th scope="col" {...stylex.props(s.th, s.sparkCol)}>
            <span {...stylex.props(s.srOnly)}>{m.front_311_by_year()}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const p = pctOf(r);
          const all = !r.cat;
          return (
            <tr key={r.cat || "all"}>
              <th scope="row" {...stylex.props(s.td, s.first, s.name)}>
                {r.label}
              </th>
              <td {...stylex.props(s.td)}>{nf.format(r.first)}</td>
              <td {...stylex.props(s.td)}>{nf.format(r.last)}</td>
              <td {...stylex.props(s.td, s.pct, toneOf(p, all))}>{pf.format(p)}%</td>
              <td {...stylex.props(s.td, s.sparkCol)}>
                <Spark values={r.values} first={r.first} lo={lo} hi={hi} tone={lineOf(p, all)} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const UP = ink.change[6] ?? "currentColor";
const DOWN = ink.change[0] ?? "currentColor";
/** A row's line color: rose or fell, or plain for every request together. */
function lineOf(p: number, all: boolean): string {
  if (all) return ink.chart.fg3;
  return p >= 0 ? UP : DOWN;
}

/** A row's line, as percent change from its first year, on the table's shared scale with zero marked. */
function Spark({
  values,
  first,
  lo,
  hi,
  tone,
}: {
  values: number[];
  first: number;
  lo: number;
  hi: number;
  tone: string;
}) {
  const W = 60,
    H = 16;
  const y = (p: number) => H - 1 - ((p - lo) / (hi - lo)) * (H - 2);
  const step = (W - 2) / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${(i * step + 1).toFixed(1)},${y((v / first - 1) * 100).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" {...stylex.props(s.spark)}>
      <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke={ink.chart.rule2} strokeWidth="1" />
      <polyline
        points={pts.join(" ")}
        fill="none"
        stroke={tone}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** West, south, east and north edges of the five boroughs. */
const CITY = [-74.26, 40.49, -73.69, 40.92] as const;

/** Rose: at least 15% more than four years before; fell: at least 15% fewer; the rest held. */
const classOf = (was: number, n: number) => {
  if (n >= was * 1.15) return 2;
  return n <= was / 1.15 ? 0 : 1;
};

/** Draws the cells, the city fitted to the canvas; small first, so a big change is never buried. */
function paintCells(
  c: CanvasRenderingContext2D,
  cells: Blocks["blocks"],
  { w, h }: { w: number; h: number },
  scheme: Scheme,
) {
  const x0 = worldX(CITY[0], 0),
    x1 = worldX(CITY[2], 0),
    y0 = worldY(CITY[3], 0),
    y1 = worldY(CITY[1], 0);
  const pad = 8;
  const k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
  const ox = (w - (x1 - x0) * k) / 2,
    oy = (h - (y1 - y0) * k) / 2;
  const size = (b: Blocks["blocks"][number]) => Math.max(b.n, b.was ?? 0);
  const big = Math.sqrt(Math.max(1, ...cells.map(size)));
  // Dot size follows the map's own scale, so a phone's map reads like a laptop's, only smaller.
  const unit = Math.max(0.6, Math.min(1.6, w / 420));
  const paint = [ink.change[0], ink.withinMarginDot, ink.change[6]].map((x) => solid(x ?? ink.withinMarginDot, scheme));
  for (const b of [...cells].sort((p, q) => size(p) - size(q))) {
    c.fillStyle = paint[classOf(b.was ?? 0, b.n)] ?? "";
    c.beginPath();
    c.arc(
      ox + (worldX(b.lon, 0) - x0) * k,
      oy + (worldY(b.lat, 0) - y0) * k,
      unit * (0.7 + (2.4 * Math.sqrt(size(b))) / big),
      0,
      Math.PI * 2,
    );
    c.fill();
  }
}

/** The cells on one flat canvas; redrawn on a resize or a theme change. */
function ChangeMap({ blocks }: { blocks: Blocks | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scheme = useScheme();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize((o) => (o?.w === r.width && o.h === r.height ? o : { w: r.width, h: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current;
    const c = el?.getContext("2d");
    if (!el || !c || !size || !blocks) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    el.width = Math.round(size.w * dpr);
    el.height = Math.round(size.h * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size.w, size.h);
    paintCells(c, blocks.blocks, size, scheme);
  }, [blocks, size, scheme]);
  return <canvas ref={ref} role="img" aria-label={m.front_311_map_alt()} {...stylex.props(s.map)} />;
}

const s = stylex.create({
  sec: { display: "grid", gap: space.s4, paddingTop: space.s8 },
  h: {
    margin: 0,
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    color: color.fg,
  },
  grid: {
    display: { default: "grid", [media.phone]: "flex" },
    flexDirection: "column",
    gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
    columnGap: space.s8,
    rowGap: space.s6,
    alignItems: "start",
  },
  fig: { margin: 0, gridColumn: { default: "1 / 8", [media.narrow]: "1 / 13" }, minWidth: 0 },
  map: {
    display: "block",
    width: "100%",
    // A box that keeps the whole city in view: tall on a laptop, nearly square on a phone.
    height: { default: "28rem", [media.phone]: "auto" },
    aspectRatio: { default: "auto", [media.phone]: "1 / 1" },
    backgroundColor: color.well,
    borderRadius: shape.radiusMd,
  },
  cap: {
    display: "flex",
    flexWrap: "wrap",
    gap: `${space.s1} ${space.s4}`,
    marginTop: space.s2,
    fontSize: t.sm,
    color: color.fg2,
  },
  keys: { display: "flex", flexWrap: "wrap", gap: `${space.s1} ${space.s4}`, color: color.fg3 },
  key: { display: "inline-flex", alignItems: "center", gap: space.s1 },
  dot: { display: "inline-block", width: space.s2, height: space.s2, borderRadius: shape.round, cornerShape: "round" },
  up: { backgroundColor: data.change6 },
  down: { backgroundColor: data.change0 },
  flat: { backgroundColor: data.withinMarginDot },
  // A change of 15% or more, in its dot's color.
  // The rose ink is a fill color: text in it takes a little of the page's ink so it reads at 4.5:1.
  upText: { color: `color-mix(in oklab, ${data.change6} 80%, ${color.fg})` },
  downText: { color: data.change0 },
  tbl: {
    gridColumn: { default: "8 / 13", [media.narrow]: "1 / 13" },
    width: "100%",
    borderCollapse: "collapse",
    fontSize: t.md,
    fontVariantNumeric: "tabular-nums",
  },
  tblWide: { gridColumn: { default: "1 / 9", [media.narrow]: "1 / 13" } },
  tcap: { captionSide: "bottom", textAlign: "start", paddingTop: space.s3, fontSize: t.sm, color: color.fg3 },
  link: {
    font: "inherit",
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  th: {
    paddingBottom: space.s2,
    paddingInlineStart: { default: space.s3, [media.phone]: space.s2 },
    fontSize: t.sm,
    fontWeight: t.w500,
    color: color.fg3,
    textAlign: "end",
    whiteSpace: "nowrap",
  },
  td: {
    paddingBlock: space.s3,
    paddingInlineStart: { default: space.s3, [media.phone]: space.s2 },
    borderTopWidth: layout.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    textAlign: "end",
    color: color.fg,
    whiteSpace: "nowrap",
  },
  first: { textAlign: "start", paddingInlineStart: 0 },
  name: { fontWeight: t.w500, whiteSpace: "normal" },
  pct: { fontWeight: t.w600 },
  sparkCol: { width: layout.spark, display: { default: "table-cell", [media.phone]: "none" } },
  spark: { display: "block", width: layout.spark, height: layout.sparkH, overflow: "visible" },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
});
