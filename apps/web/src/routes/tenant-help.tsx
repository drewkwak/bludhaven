// /tenant-help: what the law says about a problem with the asker's own apartment or landlord, one
// section a topic (heat, eviction, a lockout, a rent increase, repairs, mold, pests, lead paint, a
// deposit, harassment), with who to call. A search about one opens the page there (lib/tenantAsked).
// Every rule is from the city, the courts or the state Attorney General, linked under it. The rent
// limits change yearly: th_rent_1 each October 1, th_rent_3 when the state posts its new standard.
import { createFileRoute } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { AddressLookup, Ext, Go, GuideFrame, GuideSection, GuideTitle, List, P } from "../features/guides/Guide";
import { seoHead, siteOf } from "../features/seo/head";
import type { TenantTopic } from "../lib/tenantAsked";
import { m } from "../paraglide/messages.js";

const CITY = "https://www.nyc.gov";
const HPD = `${CITY}/site/hpd/services-and-information`;
const COURT = "https://www.nycourts.gov/new-york-city-housing-court";
const AG = "https://ag.ny.gov/publications";

export const Route = createFileRoute("/tenant-help")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.th_seo_title(), description: m.th_seo_desc(), path: "/tenant-help" }),
  component: TenantHelp,
});

interface Topic {
  id: TenantTopic;
  title: string;
  items: string[];
  sources: { href: string; label: string }[];
}

const topics = (): Topic[] => [
  {
    id: "heat",
    title: m.th_heat(),
    items: [m.th_heat_1(), m.th_heat_2(), m.th_heat_3()],
    sources: [{ href: "https://portal.311.nyc.gov/article/?kanumber=KA-01036", label: m.th_heat_src() }],
  },
  {
    id: "repairs",
    title: m.th_fix(),
    items: [m.th_fix_1(), m.th_fix_2(), m.th_fix_3()],
    sources: [
      { href: `${HPD}/report-a-maintenance-issue.page`, label: m.th_fix_src() },
      { href: `${COURT}/appearing-hp-case-tenant-initiated-action`, label: m.th_fix_court() },
    ],
  },
  {
    id: "eviction",
    title: m.th_evict(),
    items: [m.th_evict_1(), m.th_evict_2(), m.th_evict_3()],
    sources: [
      { href: `${CITY}/site/hra/help/legal-services-for-tenants.page`, label: m.th_evict_src() },
      { href: `${COURT}/answering-case-nyc-housing-court`, label: m.th_evict_court() },
    ],
  },
  {
    id: "lockout",
    title: m.th_lock(),
    items: [m.th_lock_1(), m.th_lock_2(), m.th_lock_3()],
    sources: [{ href: `${CITY}/site/mayorspeu/resources/illegal-lockouts.page`, label: m.th_lock_src() }],
  },
  {
    id: "rent",
    title: m.th_rent(),
    items: [m.th_rent_1(), m.th_rent_2(), m.th_rent_3()],
    sources: [{ href: `${CITY}/main/services/rent-increase-guide`, label: m.th_rent_src() }],
  },
  {
    id: "mold",
    title: m.th_mold(),
    items: [m.th_mold_1(), m.th_mold_2()],
    sources: [{ href: `${HPD}/report-a-maintenance-issue.page`, label: m.th_fix_src() }],
  },
  {
    id: "pests",
    title: m.th_pest(),
    items: [m.th_pest_1(), m.th_pest_2(), m.th_pest_3()],
    sources: [{ href: `${HPD}/bedbugs.page`, label: m.th_pest_src() }],
  },
  {
    id: "lead",
    title: m.th_lead(),
    items: [m.th_lead_1(), m.th_lead_2(), m.th_lead_3()],
    sources: [{ href: `${CITY}/lead-based-paint`, label: m.th_lead_src() }],
  },
  {
    id: "deposit",
    title: m.th_dep(),
    items: [m.th_dep_1(), m.th_dep_2(), m.th_dep_3()],
    sources: [{ href: `${AG}/residential-tenants-rights-guide`, label: m.th_dep_src() }],
  },
  {
    id: "harassment",
    title: m.th_har(),
    items: [m.th_har_1(), m.th_har_2(), m.th_har_3()],
    sources: [{ href: `${AG}/tenant-harassment-nyc`, label: m.th_har_src() }],
  },
];

function TenantHelp() {
  const all = topics();
  return (
    <GuideFrame crumb={m.th_crumb()}>
      <GuideTitle title={m.th_title()} lede={m.th_lede()} />
      <nav aria-label={m.th_topics()}>
        <ul {...stylex.props(s.topics)}>
          {all.map((x) => (
            <li key={x.id}>
              <a href={`#${x.id}`} {...stylex.props(s.topic)}>
                {x.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {all.map((x) => (
        <GuideSection key={x.id} id={x.id} title={x.title}>
          <List items={x.items} />
          {x.id === "rent" ? (
            <P>
              <Go to="/rent-stabilized">{m.th_rent_check()}</Go>
            </P>
          ) : null}
          <p {...stylex.props(s.sources)}>
            {x.sources.map((y) => (
              <Ext key={y.href} to={y.href}>
                {y.label}
              </Ext>
            ))}
          </p>
        </GuideSection>
      ))}
      <AddressLookup note={m.th_lookup_note()} />
      <P small>{m.th_note()}</P>
    </GuideFrame>
  );
}

const s = stylex.create({
  topics: {
    margin: 0,
    paddingInline: 0,
    paddingBlock: `0 ${space.s3}`,
    listStyle: "none",
    display: "grid",
    gridTemplateColumns: { default: "1fr 1fr", [media.phone]: "1fr" },
    columnGap: space.s6,
  },
  topic: {
    display: "block",
    paddingBlock: space.s2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    fontSize: t.md,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "none",
  },
  sources: {
    margin: 0,
    marginTop: space.s3,
    display: "flex",
    flexWrap: "wrap",
    columnGap: space.s5,
    rowGap: space.s1,
    fontSize: t.sm,
  },
});
