// How stories are read: per story, the median time in view and how many readers got halfway and to
// the end. Numbers right-aligned under small column names.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { type Reading as Row, secsText } from "./reads";
import { countText } from "./report";

/** A column name, shorter on a phone so the story's title keeps the room. */
function Label({ long, short }: { long: string; short: string }) {
  return (
    <>
      <span {...stylex.props(s.long)}>{long}</span>
      <span aria-hidden {...stylex.props(s.short)}>
        {short}
      </span>
    </>
  );
}

export function Reading({ rows }: { rows: Row[] | undefined }) {
  if (!rows) return null;
  const total = rows.reduce((a, r) => a + r.reads, 0);
  return (
    <section {...stylex.props(part.card, s.card)}>
      <div {...stylex.props(s.head)}>
        <h2 {...stylex.props(s.h2)}>How stories are read</h2>
        <span {...stylex.props(s.unit)}>{`${countText(total)} reads`}</span>
      </div>
      {rows.length === 0 ? (
        <p {...stylex.props(s.empty)}>No reads yet. Each counts when a reader leaves a story.</p>
      ) : (
        <table {...stylex.props(s.table)}>
          <thead>
            <tr>
              <th {...stylex.props(s.th, s.left)}>Story</th>
              <th {...stylex.props(s.th)}>
                <Label long="Median time" short="Time" />
              </th>
              <th {...stylex.props(s.th)}>
                <Label long="Halfway" short="Half" />
              </th>
              <th {...stylex.props(s.th)}>
                <Label long="To the end" short="End" />
              </th>
              <th {...stylex.props(s.th, s.wide)}>Reads</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} {...stylex.props(s.tr)}>
                <td {...stylex.props(s.td, s.left)}>
                  <a href={localHref(r.href)} target="_blank" rel="noopener" {...stylex.props(s.link, s.clamp)}>
                    {r.label}
                  </a>
                </td>
                <td {...stylex.props(s.td, s.num)}>{secsText(r.median)}</td>
                <td {...stylex.props(s.td, s.num)}>{r.half}%</td>
                <td {...stylex.props(s.td, s.num)}>{r.end}%</td>
                <td {...stylex.props(s.td, s.num, s.wide)}>{countText(r.reads)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const s = stylex.create({
  card: {
    gridColumn: "1 / -1",
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    padding: { default: space.s4, [media.phone]: space.s3 },
  },
  head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s2 },
  h2: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  unit: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  empty: { margin: 0, fontSize: t.sm, color: color.fg3 },
  table: { width: "100%", borderCollapse: "collapse" },
  th: {
    paddingBlock: space.s1,
    paddingInlineStart: space.s3,
    fontSize: t.sm,
    fontWeight: t.w500,
    color: color.fg3,
    textAlign: "end",
    whiteSpace: "nowrap",
  },
  left: { textAlign: "start", paddingInlineStart: 0, width: "100%" },
  wide: { display: { default: "table-cell", [media.phone]: "none" } },
  tr: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.edge },
  td: {
    paddingBlock: space.s2,
    paddingInlineStart: space.s3,
    fontSize: t.md,
    color: color.fg,
    verticalAlign: "baseline",
  },
  num: { textAlign: "end", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: t.w500 },
  long: { display: { default: "inline", [media.phone]: "none" } },
  short: { display: { default: "none", [media.phone]: "inline" } },
  clamp: { overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" },
  link: { color: color.fg, textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } } },
});
