// The after-a-sale warning on a building page: shown only for a rent-stabilized building that sold in
// the last two years. Plain words for the tenant who lives there, and three things they can do.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { monthLong } from "./format";
import { SALE_ODDS, type SaleWatch as W } from "./afterSale";

const share = (x: number) => `${Math.round(x * 100)}%`;
const months = (n: number) => (n < 1 ? "this month" : n === 1 ? "a month ago" : `${n} months ago`);
const group = (k: number) =>
  k === 0
    ? "no such complaints"
    : k === 1
      ? "one such complaint"
      : k <= 3
        ? "two or three such complaints"
        : "four or more";

const STEPS: { t: string; d: string; href?: string; link?: string }[] = [
  {
    t: "Get your apartment's rent history",
    d: "Free from the state's housing agency (HCR): ask for your rent history with form REC-1. It shows whether your apartment is still registered as stabilized, and every rent on record.",
    href: "https://hcr.ny.gov/records-access",
    link: "HCR records",
  },
  {
    t: "Report work without a permit",
    d: "Work in an occupied building needs a permit and a plan to keep tenants safe. Report unsafe or unpermitted work to the Buildings Department, online or by calling 311.",
    href: "https://www.nyc.gov/site/buildings/dob/file-a-complaint.page",
    link: "File a complaint",
  },
  {
    t: "Get advice before you sign anything",
    d: "Before a buyout, a new lease or a move, call 311 and ask for the Tenant Helpline. The advice is free.",
  },
];

export function SaleWatch({ w }: { w: W }) {
  const k = w.construction;
  return (
    <section aria-labelledby="sold" {...stylex.props(s.box)}>
      <h2 id="sold" {...stylex.props(s.kick)}>
        This building sold {months(w.ago)}
      </h2>
      <p {...stylex.props(s.lead)}>
        {k == null ? (
          <>
            Since the sale in {monthLong(w.sold)}, the Buildings Department has received {count(w.complaints)}{" "}
            {w.complaints === 1 ? "complaint" : "complaints"} about this building.
          </>
        ) : k > 0 ? (
          <>
            Since the sale in {monthLong(w.sold)}, the city has received {count(k)}{" "}
            {k === 1 ? "complaint" : "complaints"} about construction without a permit, after hours or past a stop-work
            order.
          </>
        ) : (
          <>No complaints about construction without a permit since the sale in {monthLong(w.sold)}.</>
        )}
      </p>
      <p {...stylex.props(s.p)}>
        {k == null ? (
          <>
            Among rent-stabilized buildings bought from 2019 to 2022, {share(SALE_ODDS.none)} to {share(SALE_ODDS.many)}{" "}
            lost some stabilized apartments within two years: the more construction complaints followed the sale, the
            higher the share. Of buildings that hadn't sold, {share(SALE_ODDS.notSold)} did.
          </>
        ) : (
          <>
            Among rent-stabilized buildings bought from 2019 to 2022, {share(w.odds)} of those with {group(k)} lost some
            stabilized apartments within two years. Of buildings that hadn't sold, {share(SALE_ODDS.notSold)} did.
          </>
        )}{" "}
        On the tax bill here: {count(w.latest.units)} stabilized in {w.latest.year}
        {w.before && w.before.year !== w.latest.year ? `, ${count(w.before.units)} in ${w.before.year}` : ""}.
      </p>
      <h3 {...stylex.props(s.kick2)}>If you rent here</h3>
      <ol {...stylex.props(s.list)}>
        {STEPS.map((x, i) => (
          <li key={x.t} {...stylex.props(s.item)}>
            <span {...stylex.props(s.n)}>{i + 1}</span>
            <span>
              <span {...stylex.props(s.t)}>{x.t}</span>
              <span {...stylex.props(s.d)}>
                {x.d}
                {x.href ? (
                  <>
                    {" "}
                    <a href={x.href} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
                      {x.link}
                    </a>
                  </>
                ) : null}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p {...stylex.props(s.cap)}>
        A pattern across thousands of building sales, not a prediction about this one. A complaint is not proof that
        work happened.
      </p>
    </section>
  );
}

const s = stylex.create({
  box: {
    marginBlock: space.s4,
    marginInline: space.s5,
    padding: space.s4,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.ice,
    backgroundColor: color.raise,
  },
  kick: {
    margin: 0,
    fontSize: t.sm,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.ice,
  },
  kick2: {
    marginTop: space.s4,
    marginBottom: 0,
    fontSize: t.sm,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  lead: {
    marginTop: space.s2,
    marginBottom: space.s2,
    fontSize: t.lg,
    fontWeight: t.w500,
    lineHeight: t.lh,
    color: color.fg,
    textWrap: "pretty",
  },
  p: { margin: 0, fontSize: t.md, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  item: {
    display: "grid",
    gridTemplateColumns: `${space.s4} minmax(0, 1fr)`,
    columnGap: space.s2,
    paddingBlock: space.s2,
    borderBottom: { default: `1px solid ${color.rule}`, ":last-child": "none" },
  },
  n: { color: color.ice, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  t: { display: "block", fontWeight: t.w500, color: color.fg },
  d: { display: "block", marginTop: space.s0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  a: {
    color: color.fg,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    ":hover": { color: color.ice },
  },
  cap: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
