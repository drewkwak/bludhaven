// One restaurant's latest inspection, opened under its row in a list: when it was inspected, its
// score, grade and any closure, each violation cited in the Health Department's words, and a link to
// its full page with every inspection on file.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema";
import { day, titleCase, type Restaurant } from "./failing";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

export function RestaurantReport({
  r,
  violations,
  full,
  where,
}: {
  r: Restaurant;
  /** Violation code to the Health Department's words. */
  violations: Record<string, string>;
  /** Link to the restaurant's own page, where its inspections are published. */
  full?: boolean;
  /** Show the address and cuisine too, when the row above doesn't. */
  where?: boolean;
}) {
  return (
    <div {...stylex.props(s.detail)}>
      {where && (r.address || r.cuisine) ? (
        <p {...stylex.props(s.dl)}>{[r.address && titleCase(r.address), r.cuisine].filter(Boolean).join(" · ")}</p>
      ) : null}
      <p {...stylex.props(s.dl)}>
        {[
          r.inspected
            ? msg.pl2_rr_inspected({ date: day(r.inspected), scored: r.score != null ? "yes" : "no", score: String(r.score ?? ""), crit: r.critical ? "yes" : "no", critical: r.critical ?? 0, n: count(r.critical ?? 0) })
            : msg.pl2_rr_not_inspected(),
          r.last_closed ? msg.pl2_rr_closed({ date: day(r.last_closed) }) : null,
          r.grade && r.graded ? msg.pl2_rr_grade({ grade: r.grade, date: day(r.graded) }) : null,
        ].filter(Boolean).join(" ")}
      </p>
      {r.codes.length ? (
        <ul aria-label={msg.pl2_rr_cited()} {...stylex.props(s.codes)}>
          {r.codes.map((c) => (
            <li key={c} {...stylex.props(s.code)}>
              <span {...stylex.props(s.cc)}>{c}</span>
              {violations[c] ?? ""}
            </li>
          ))}
        </ul>
      ) : null}
      {full ? (
        <a href={localHref(`/biz/${encodeURIComponent(r.camis)}`)} {...stylex.props(s.link)}>
          {msg.pl2_rr_every()}
        </a>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  detail: { paddingLeft: "32px", paddingBottom: "8px" },
  dl: { marginTop: 0, marginBottom: "6px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  codes: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", rowGap: "4px" },
  code: {
    display: "grid",
    gridTemplateColumns: "34px minmax(0, 1fr)",
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg3,
  },
  cc: { color: color.fg2, fontVariantNumeric: "tabular-nums" },
  link: {
    display: "inline-block",
    marginTop: "6px",
    fontSize: t.sm,
    color: { default: color.ice, [media.hover]: { default: color.ice, ":hover": color.fg } },
  },
});
