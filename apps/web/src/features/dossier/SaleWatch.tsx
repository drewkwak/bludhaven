import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { SALE_ODDS, type SaleWatch as SaleWatchData } from "./afterSale";
import { monthLong } from "./format";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const sharePct = (x: number) => `${Math.round(x * 100)}%`;
const SALE_STEPS: { t: () => string; d: () => string; href?: string; link?: () => string }[] = [
  { t: m.bld_sold_step1, d: m.bld_sold_step1_d, href: "https://hcr.ny.gov/records-access", link: m.bld_sold_step1_link },
  { t: m.bld_sold_step2, d: m.bld_sold_step2_d, href: "https://www.nyc.gov/site/buildings/dob/file-a-complaint.page", link: m.bld_sold_step2_link },
  { t: m.bld_sold_step3, d: m.bld_sold_step3_d },
];

export default function SaleWatch({ w }: { w: SaleWatchData }) {
  const k = w.construction;
  return (
    <section aria-labelledby="sold" {...stylex.props(s.swBox)}>
      <h2 id="sold" {...stylex.props(s.swKick)}>{w.ago < 1 ? m.bld_sold_this_month() : m.bld_sold_ago({ count: w.ago, n: w.ago })}</h2>
      <p {...stylex.props(s.swLead)}>
        {k == null ? m.bld_sold_dob({ month: monthLong(w.sold), count: w.complaints, n: count(w.complaints) })
          : k > 0 ? m.bld_sold_work({ month: monthLong(w.sold), count: k, n: count(k) }) : m.bld_sold_no_work({ month: monthLong(w.sold) })}
      </p>
      <p {...stylex.props(s.swP)}>
        {k == null ? m.bld_sold_odds({ some: sharePct(SALE_ODDS.some), none: sharePct(SALE_ODDS.none), notSold: sharePct(SALE_ODDS.notSold) })
          : (k > 0 ? m.bld_sold_odds_with : m.bld_sold_odds_without)({ odds: sharePct(w.odds), notSold: sharePct(SALE_ODDS.notSold) })}{" "}
        {w.before && w.before.year !== w.latest.year
          ? m.bld_sold_bill_before({ n: count(w.latest.units), year: w.latest.year, before: count(w.before.units), beforeYear: w.before.year })
          : m.bld_sold_bill({ n: count(w.latest.units), year: w.latest.year })}
      </p>
      <h3 {...stylex.props(s.swKick2)}>{m.bld_sold_if_rent()}</h3>
      <ol {...stylex.props(s.plainList)}>
        {SALE_STEPS.map((x, i) => (
          <li key={x.href ?? i} {...stylex.props(s.swItem)}>
            <span {...stylex.props(s.swN)}>{i + 1}</span>
            <span>
              <span {...stylex.props(s.swT)}>{x.t()}</span>
              <span {...stylex.props(s.swD)}>
                {x.d()}{x.href ? <> <a href={localHref(x.href)} target="_blank" rel="noreferrer" {...stylex.props(s.extA)}>{x.link?.()}</a></> : null}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.cap)}>{m.bld_sold_pattern()}</p>
    </section>
  );
}

const s = stylex.create({
  plainList: { listStyle: "none", margin: 0, padding: 0 },
  swBox: { marginBlock: space.s4, marginInline: space.s5, padding: space.s4, borderRadius: shape.radiusMd, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: color.raise, boxShadow: depth.card },
  swKick: { margin: 0, fontSize: t.sm, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.ice },
  swKick2: { marginTop: space.s4, marginBottom: 0, fontSize: t.sm, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.fg3 },
  swLead: { marginBlock: space.s2, fontSize: t.lg, fontWeight: t.w500, lineHeight: t.lh, color: color.fg, textWrap: "pretty" },
  swP: { margin: 0, fontSize: t.md, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  swItem: { display: "grid", gridTemplateColumns: `${space.s4} minmax(0,1fr)`, columnGap: space.s2, paddingBlock: space.s2, borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule },
  swN: { color: color.ice, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  swT: { display: "block", fontWeight: t.w500, color: color.fg },
  swD: { display: "block", marginTop: space.s0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  extA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.ice } },
  cap: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
