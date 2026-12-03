// The sidebar's foot (ADR 0030): one sponsor line, labeled, and "Chip in". Its own chunk, loaded
// only when one of them is switched on, so the first view of every route is unchanged. The line
// comes from our own server (GET /api/v1/sponsor), plain text and a link: no ad script, image or
// cookie, and nothing about the visitor goes to the network.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Money, SponsorLine } from "./config";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export function SponsorFoot({ money }: { money: Money }) {
  const [line, setLine] = useState<SponsorLine | null>(null);
  useEffect(() => {
    if (!money.sponsor) return;
    let live = true;
    fetch("/api/v1/sponsor")
      .then((r) => (r.status === 200 ? (r.json() as Promise<SponsorLine>) : null))
      .then((x) => {
        if (live && x && typeof x.text === "string" && typeof x.url === "string" && x.url.startsWith("https://"))
          setLine(x);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [money.sponsor]);
  if (!line && !money.chipIn) return null;
  return (
    <aside aria-label={m.side_money_support()} {...stylex.props(s.foot)}>
      {line ? (
        <a href={localHref(line.url)} target="_blank" rel="sponsored noopener noreferrer" {...stylex.props(s.ad)} data-sponsor="">
          <span {...stylex.props(s.label)}>{line.via ? m.side_money_sponsor_via({ via: line.via }) : m.side_money_sponsor()}</span>
          <span {...stylex.props(s.text)}>{line.text}</span>
        </a>
      ) : null}
      <div {...stylex.props(s.row)}>
        {money.chipIn ? (
          <a href={localHref(money.chipIn)} target="_blank" rel="noopener" {...stylex.props(s.chip)}>
            {m.side_money_chip()}
          </a>
        ) : null}
        <span {...stylex.props(s.why)}>
          {money.chipIn ? m.side_money_keep_free() : ""}
          <a href={localHref("/privacy#ads")} {...stylex.props(s.whyA)}>
            {line ? m.side_money_no_tracking() : m.side_money_how_paid()}
          </a>
        </span>
      </div>
    </aside>
  );
}

const s = stylex.create({
  foot: {
    marginTop: space.s3,
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    paddingBlock: space.s3,
    paddingInline: { default: space.s5, [media.narrow]: space.s4 },
    display: "grid",
    gap: space.s2,
  },
  ad: { display: "grid", gap: space.s0, textDecoration: "none", color: color.fg2, ":hover": { color: color.fg } },
  label: { fontSize: t.xs, fontWeight: t.w500, letterSpacing: "0.06em", textTransform: "uppercase", color: color.fg3 },
  text: { fontSize: t.sm, lineHeight: t.lh },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s1,
    fontSize: t.sm,
    color: color.fg3,
  },
  chip: {
    color: color.fg,
    fontWeight: t.w500,
    textDecoration: "none",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2,
    ":hover": { borderBottomColor: color.fg2 },
  },
  why: { color: color.fg3 },
  whyA: {
    color: color.fg3,
    textDecoration: { default: "underline", ":hover": "underline" },
    textDecorationColor: color.rule2,
    ":hover": { color: color.fg2 },
  },
});
