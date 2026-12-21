// The block views' readout, under the Skyline's switcher: what the view says in one line, the
// numbers behind it, and its own control (the measure, the kinds, or the busiest blocks). It sits
// at the top left like the ZIP readout did: a card in a corner covered the Bronx on a laptop.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { ink } from "@bludhaven/ui/tokens/ink";
import type { Places } from "../../lib/data";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { RUN_EVENT } from "../brief/Brief";
import { KIND_COLORS } from "./BlockMarks";
import { KINDS, leaders, moved, placeOf, type Blocks, type Measure } from "./blocks";

const P = ink;
const fmt = (n: number) => n.toLocaleString(intlLocale());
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
  compact,
  kindOn,
  setKindOn,
  setMeasure,
  topOpen,
  setTopOpen,
  places,
}: {
  blocks: Blocks;
  /** A short stage: the headline and the choices only, so the city under them has the room. */
  compact: boolean;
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
        {compact ? null : (
          <p {...stylex.props(s.cap)}>
            {msg.side_city_changed_cap({ from: blocks.from ?? "", year: blocks.year, label: m.label })}
          </p>
        )}
        {a && b ? (
          <>
            <p {...stylex.props(s.head)}>
              {moved(m.title, a, b, blocks.year - blocks.from!)}
            </p>
            {compact ? null : (
              <p {...stylex.props(s.sub)}>
                {msg.side_city_changed_sub({ a: fmt(a), from: blocks.from ?? "", b: fmt(b), year: blocks.year })}
              </p>
            )}
          </>
        ) : null}
        <div role="radiogroup" aria-label={msg.side_city_lens_changed()} {...stylex.props(s.trends)}>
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
                {...stylex.props(s.trend, compact && s.trendLine, on && s.trendOn)}
              >
                <span>{x.measure.label}</span>
                <span {...stylex.props(s.trendV, compact && s.trendVLine)}>{p > 0 ? `+${p}%` : `${p}%`}</span>
                {compact ? null : <Line values={x.values} up={p > 0} />}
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
        {compact ? null : <p {...stylex.props(s.cap)}>{msg.side_city_sig_cap({ year: blocks.year })}</p>}
        <p {...stylex.props(s.head)}>{msg.side_city_sig_head()}</p>
        {compact ? null : <p {...stylex.props(s.sub)}>{leaders(blocks.wins ?? [])}</p>}
        <div role="group" aria-label={msg.side_city_sig_kinds()} {...stylex.props(s.kinds, compact && s.wide)}>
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
      {compact ? null : <p {...stylex.props(s.cap)}>{msg.side_city_city_cap({ year: blocks.year })}</p>}
      <p {...stylex.props(s.head, compact && s.wide)}>
        {msg.side_city_city_head({ n: fmt(blocks.blocks[0]?.n ?? 0), typical: fmt(typical) })}
      </p>
      {compact ? null : (
        <p {...stylex.props(s.sub)}>
          {msg.side_city_city_sub({ total: fmt(blocks.total), blocks: fmt(blocks.blocks.length) })}
        </p>
      )}
      <button type="button" aria-expanded={topOpen} onClick={() => setTopOpen((o) => !o)} {...stylex.props(s.more)}>
        {msg.side_city_busiest()} <span aria-hidden="true">{topOpen ? "▴" : "▾"}</span>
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
    "::first-letter": { textTransform: "uppercase" },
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
  // One line where the panel has the width, and even lines where it doesn't.
  wide: { maxWidth: "none", textWrap: "balance" },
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
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    cursor: "pointer",
    textAlign: "start",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // One line: the measure's name and its change side by side, its trend left to a taller stage.
  trendLine: { gridAutoFlow: "column", alignItems: "baseline", justifyContent: "space-between" },
  trendVLine: { fontSize: t.sm },
  trendOn: { color: color.fg, borderColor: color.edge2, backgroundColor: color.select, boxShadow: depth.lift },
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
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  kindOn: { color: color.fg, borderColor: color.edge2, backgroundColor: color.select, boxShadow: depth.lift },
  kindN: { color: color.fg3, fontVariantNumeric: "tabular-nums" },
  swatch: { width: "8px", height: "8px", borderRadius: "50%", cornerShape: "round" },
  more: {
    justifySelf: "start",
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.ice, [media.hover]: { default: color.ice, ":hover": color.fg } },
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
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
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
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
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
