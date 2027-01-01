// /building-violations: what HPD's violation classes mean and how long a landlord has to fix each,
// how to read a building's record, an address box that opens the building's page, and the buildings
// with the most open violations. The list comes from the buildings set's top file.
import { createFileRoute } from "@tanstack/react-router";
import { count } from "@bludhaven/schema/format";
import {
  AddressLookup,
  BuildingList,
  Ext,
  Go,
  GuideFrame,
  GuideSection,
  GuideTitle,
  List,
  P,
  Sources,
} from "../features/guides/Guide";
import { getGuide } from "../features/guides/load";
import type { GuideRow } from "../features/guides/rows";
import { NY_DATE } from "../features/dossier/format";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";

const HPD = "https://www.nyc.gov/site/hpd/services-and-information";
const REPORT = `${HPD}/report-a-maintenance-issue.page`;

export const Route = createFileRoute("/building-violations")({
  loader: () => getGuide(),
  staleTime: 3_600_000,
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.vi_seo_title(), description: m.vi_seo_desc(), path: "/building-violations" }),
  component: BuildingViolations,
});

const openRow = (r: GuideRow) =>
  r.of === null || r.of === 0
    ? m.guide_row_open_bare({ n: count(r.n) })
    : m.guide_row_open({ count: r.of, n: count(r.n), homes: count(r.of) });

function BuildingViolations() {
  const g = Route.useLoaderData();
  const classes: [string, string, string][] = [
    ["C", m.vi_c(), m.vi_c_fix()],
    ["B", m.vi_b(), m.vi_b_fix()],
    ["A", m.vi_a(), m.vi_a_fix()],
  ];
  return (
    <GuideFrame crumb={m.vi_crumb()}>
      <GuideTitle title={m.vi_title()} lede={m.vi_lede()} />
      <AddressLookup note={m.vi_lookup_note()} />
      <GuideSection id="classes" title={m.vi_h_classes()}>
        <List
          items={classes.map(([c, name, fix]) => (
            <>
              <strong>
                {c} · {name}.
              </strong>{" "}
              {fix}
            </>
          ))}
        />
      </GuideSection>
      <GuideSection id="read" title={m.vi_h_read()}>
        <List items={[m.vi_read_open(), m.vi_read_c(), m.vi_read_size()]} />
        <P>
          {m.vi_read_report()} <Ext to={REPORT}>{m.vi_report_link()}</Ext>
        </P>
        <P>
          <Go to="/tenant-help">{m.th_link()}</Go>
        </P>
      </GuideSection>
      {g && g.open.length > 0 ? (
        <GuideSection id="most" title={m.vi_h_most()}>
          <P small>{g.openAsOf ? m.vi_most_cap({ date: NY_DATE(g.openAsOf) }) : m.vi_most_cap_bare()}</P>
          <BuildingList rows={g.open} hash="#still-open" right={openRow} />
        </GuideSection>
      ) : null}
      <Sources
        note={m.vi_note()}
        links={[
          { href: `${HPD}/clear-violations.page`, label: m.vi_src_clear() },
          { href: REPORT, label: m.vi_src_report() },
          {
            href: "https://data.cityofnewyork.us/Housing-Development/Housing-Maintenance-Code-Violations/wvxf-dwi5",
            label: m.vi_src_data(),
          },
        ]}
      />
    </GuideFrame>
  );
}
