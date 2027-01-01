// The renters-insurance referral on a building page (ADR 0030): one labeled line under the home
// report, worded for what the report found (a fire hazard, a flood zone). Shown only when a referral
// link is configured. Marked "Sponsored" because we are paid when someone signs up (FTC disclosure).
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { insuranceReason } from "./config";
import { useMoney } from "./useMoney";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export function InsuranceLine({ items }: { items: { key: string; title: string }[] }) {
  const ins = useMoney().insurance;
  if (!ins) return null;
  return (
    <aside aria-label={m.side_money_sponsored()} {...stylex.props(s.wrap)} data-insurance="">
      <span {...stylex.props(s.label)}>{m.side_money_sponsored()}</span>
      <p {...stylex.props(s.p)}>
        {insuranceReason(items)}{" "}
        <a href={localHref(ins.url)} target="_blank" rel="sponsored noopener noreferrer" {...stylex.props(s.a)}>
          {m.side_money_quote({ name: ins.name })}
        </a>
      </p>
      <span {...stylex.props(s.note)}>
        {m.side_money_fee()}{" "}
        <a href={localHref("/privacy#ads")} {...stylex.props(s.noteA)}>
          {m.side_money_how_ads()}
        </a>
      </span>
    </aside>
  );
}

const s = stylex.create({
  wrap: {
    marginInline: space.s6,
    marginBottom: space.s3,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule,
    display: "grid",
    gap: space.s0,
  },
  label: { fontSize: t.xs, fontWeight: t.w500, color: color.fg3, "::first-letter": { textTransform: "uppercase" } },
  p: { margin: 0, fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  a: { color: color.ice, textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } }, whiteSpace: "nowrap" },
  note: { fontSize: t.xs, color: color.fg3 },
  noteA: { color: color.fg3 },
});
