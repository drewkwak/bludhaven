// The report card at the top of a dossier: the questions people ask first, one line each, the answer
// right-aligned and a plain sentence of context under it. A bad answer is the only color on it.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

export interface CardRow {
  q: string;
  a: ReactNode;
  sub?: ReactNode;
  bad?: boolean;
  dim?: boolean;
}

export function ReportCard({
  title,
  aside,
  rows,
  id,
}: {
  title: string;
  aside?: ReactNode;
  rows: CardRow[];
  id: string;
}) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id} {...stylex.props(s.card)}>
      <h2 id={id} {...stylex.props(s.h)}>
        <span {...stylex.props(s.t)}>{title}</span>
        {aside ? <span>{aside}</span> : null}
      </h2>
      <dl {...stylex.props(s.qs)}>
        {rows.map((q) => (
          <div key={q.q} {...stylex.props(s.q)}>
            <dt {...stylex.props(s.ql)}>{q.q}</dt>
            <dd {...stylex.props(s.qa, q.bad && s.bad, q.dim && s.dim)}>
              {q.a}
            </dd>
            {q.sub ? <dd {...stylex.props(s.sub)}>{q.sub}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

const s = stylex.create({
  card: { paddingTop: "12px", paddingBottom: "4px", paddingInline: "24px" },
  h: {
    margin: 0,
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
  },
  t: { color: color.fg, fontWeight: t.w500 },
  qs: { margin: 0 },
  q: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0,1fr)",
    alignItems: "baseline",
    columnGap: "12px",
    rowGap: "2px",
    paddingBlock: "9px",
    borderBottom: { default: `1px solid ${color.rule}`, ":last-child": "none" },
  },
  ql: { color: color.fg3, fontSize: t.sm },
  qa: {
    margin: 0,
    textAlign: "right",
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  bad: { color: color.danger, fontWeight: t.w600 },
  dim: { color: color.fg2, fontWeight: t.w400 },
  sub: {
    margin: 0,
    gridColumn: "1 / -1",
    fontSize: t.sm,
    color: color.fg3,
    lineHeight: t.lh,
  },
});
