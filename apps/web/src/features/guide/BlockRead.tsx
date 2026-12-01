// The block views' readout, under the Skyline's switcher: what the view says in one line, the
// numbers behind it, and its own control (the measure, the kinds, or the busiest blocks). It sits
// at the top left like the ZIP readout did: a card in a corner covered the Bronx on a laptop.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import palettes from "@bludhaven/ui/palettes.json";
import type { Places } from "../../lib/data";
import { RUN_EVENT } from "../brief/Brief";
import { KIND_COLORS } from "./BlockMarks";
import { KINDS, leaders, moved, placeOf, type Blocks, type Measure } from "./blocks";

const P = palettes.dark;
const fmt = (n: number) => n.toLocaleString("en-US");
const ROWS = 6;

function Line({ values, up }: { values: number[]; up: boolean }) {
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${30 - ((v - lo) / (hi - lo || 1)) * 26}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" {...stylex.props(s.line)}>
      <polyline
        points={pts}
        fill="none"
        stroke={up ? P.change[6] : P.change[0]}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function BlockRead({
  blocks,
  kindOn,
  setKindOn,
  setMeasure,
  topOpen,
  setTopOpen,
  places,
}: {
  blocks: Blocks;
  kindOn: number | null;
  setKindOn: (k: number | null) => void;
  setMeasure: (m: Measure) => void;
  topOpen: boolean;
  setTopOpen: (f: (o: boolean) => boolean) => void;
  places: Places | undefined;
}) {
  if (blocks.form === "changed") {
    const m = blocks.measure!;
    const line = blocks.trend?.find((x) => x.measure.cat === m.cat)?.values ?? [];
    const a = line[0],
      b = line[line.length - 1];
    return (
      <>
        <p {...stylex.props(s.cap)}>
          311 · {blocks.from} to {blocks.year} · {m.label}
        </p>
        {a && b ? (
          <>
            <p {...stylex.props(s.head)}>
              {m.title} {moved(a, b)} in {blocks.year - blocks.from!} years
            </p>
            <p {...stylex.props(s.sub)}>
              {fmt(a)} in {blocks.from}, {fmt(b)} in {blocks.year}, city-wide.
            </p>
          </>
        ) : null}
        <div role="radiogroup" aria-label="What changed" {...stylex.props(s.trends)}>
          {blocks.trend?.map((x) => {
            const p = Math.round((x.values[x.values.length - 1]! / x.values[0]! - 1) * 100);
            const on = x.measure.cat === m.cat;
            return (
              <button
                key={x.measure.cat}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setMeasure(x.measure)}
                {...stylex.props(s.trend, on && s.trendOn)}
              >
                <span>{x.measure.label}</span>
                <span {...stylex.props(s.trendV)}>{p > 0 ? `+${p}%` : `${p}%`}</span>
                <Line values={x.values} up={p > 0} />
              </button>
            );
          })}
        </div>
      </>
    );
  }

  if (blocks.form === "signature") {
    return (
      <>
        <p {...stylex.props(s.cap)}>311 · {blocks.year} · each block's most common request</p>
        <p {...stylex.props(s.head)}>Every block has a signature</p>
        <p {...stylex.props(s.sub)}>{leaders(blocks.wins ?? [])}</p>
        <div role="group" aria-label="Show one kind" {...stylex.props(s.kinds)}>
          {/* Most blocks first, the same order as the sentence above. */}
          {KINDS.map((k, i) => ({ k, i }))
            .sort((a, b) => (blocks.wins?.[b.i] ?? 0) - (blocks.wins?.[a.i] ?? 0))
            .map(({ k, i }) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kindOn === i}
              onClick={() => setKindOn(kindOn === i ? null : i)}
              {...stylex.props(s.kind, kindOn === i && s.kindOn)}
            >
              <i {...stylex.props(s.swatch)} style={{ backgroundColor: KIND_COLORS[i] }} />
              {k.label}
              <span {...stylex.props(s.kindN)}>{fmt(blocks.wins?.[i] ?? 0)}</span>
            </button>
          ))}
        </div>
      </>
    );
  }

  const typical = blocks.median ?? 0;
  const top = blocks.blocks.slice(0, ROWS);
  const max = top[0]?.n ?? 1;
  return (
    <>
      <p {...stylex.props(s.cap)}>311 · {blocks.year} · every 250 m block</p>
      <p {...stylex.props(s.head)}>
        The busiest block logged {fmt(blocks.blocks[0]?.n ?? 0)} requests. The typical one, {fmt(typical)}.
      </p>
      <p {...stylex.props(s.sub)}>
        {fmt(blocks.total)} requests on {fmt(blocks.blocks.length)} blocks. Most of the city is low; a few blocks call
        all year.
      </p>
      <button type="button" aria-expanded={topOpen} onClick={() => setTopOpen((o) => !o)} {...stylex.props(s.more)}>
        Busiest blocks <span aria-hidden="true">{topOpen ? "▴" : "▾"}</span>
      </button>
      {topOpen && places ? (
        <ol {...stylex.props(s.list)}>
          {top.map((b, i) => {
            const at = placeOf(places, b.lon, b.lat);
            return (
              <li key={i}>
                <button
                  type="button"
                  disabled={!at.zip}
                  onClick={() =>
                    at.zip && dispatchEvent(new CustomEvent(RUN_EVENT, { detail: `311 requests in ${at.zip}` }))
                  }
                  {...stylex.props(s.row)}
                >
                  <span {...stylex.props(s.near)}>{at.near}</span>
                  <span {...stylex.props(s.bar)}>
                    <i {...stylex.props(s.fill)} style={{ width: `${(b.n / max) * 100}%` }} />
                  </span>
                  <span {...stylex.props(s.n)}>{fmt(b.n)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
    </>
  );
}

const s = stylex.create({
  cap: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  head: {
    margin: 0,
    fontSize: t.xl,
    fontWeight: t.w600,
    lineHeight: t.lhTight,
    letterSpacing: t.trackTitle,
    color: color.fg,
    maxWidth: "34rem",
  },
  sub: { margin: 0, fontSize: t.sm, color: color.fg2, maxWidth: "34rem" },
  trends: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 7.5rem))", columnGap: space.s1 },
  trend: {
    display: "grid",
    justifyItems: "start",
    rowGap: "2px",
    paddingBlock: space.s1,
    paddingInline: space.s2,
    font: "inherit",
    fontSize: t.xs,
    color: { default: color.fg3, ":hover": color.fg },
    backgroundColor: "transparent",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    cursor: "pointer",
    textAlign: "start",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  trendOn: { color: color.fg, borderColor: color.ice, backgroundColor: color.raise },
  trendV: { fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums" },
  line: { display: "block", width: "100%", height: "20px" },
  kinds: { display: "flex", flexWrap: "wrap", columnGap: space.s1, rowGap: space.s1, maxWidth: "40rem" },
  kind: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: space.s1,
    paddingBlock: space.s1,
    paddingInline: space.s2,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    backgroundColor: "transparent",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  kindOn: { color: color.fg, borderColor: color.ice, backgroundColor: color.raise },
  kindN: { color: color.fg3, fontVariantNumeric: "tabular-nums" },
  swatch: { width: "8px", height: "8px", borderRadius: "50%" },
  more: {
    justifySelf: "start",
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.ice, ":hover": color.fg },
    backgroundColor: "transparent",
    borderWidth: 0,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  list: {
    listStyle: "none",
    margin: 0,
    padding: space.s2,
    width: "min(20rem, 100%)",
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) 2.5rem 3.5rem",
    alignItems: "center",
    columnGap: space.s2,
    width: "100%",
    minHeight: "28px",
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    backgroundColor: { default: "transparent", ":hover": color.raise },
    borderWidth: 0,
    cursor: "pointer",
    textAlign: "start",
    fontVariantNumeric: "tabular-nums",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  near: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  bar: { position: "relative", height: "3px", backgroundColor: color.rule2 },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.ice },
  n: { textAlign: "end" },
});
