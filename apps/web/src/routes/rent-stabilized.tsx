// /rent-stabilized: is an apartment rent-stabilized, what that gives a tenant, how to know for sure
// (the HCR rent history), an address box that opens the building's page, and the buildings whose tax
// bills lost the most stabilized homes. The list comes from the buildings set's top file.
import { createFileRoute } from "@tanstack/react-router";
import { count } from "@bludhaven/schema/format";
import {
  AddressLookup,
  BuildingList,
  Ext,
  GuideFrame,
  GuideSection,
  GuideTitle,
  List,
  P,
  Sources,
} from "../features/guides/Guide";
import { getGuide } from "../features/guides/load";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";

const HCR = "https://hcr.ny.gov/records-access";

export const Route = createFileRoute("/rent-stabilized")({
  loader: () => getGuide(),
  staleTime: 3_600_000,
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.rs_seo_title(), description: m.rs_seo_desc(), path: "/rent-stabilized" }),
  component: RentStabilized,
});

function RentStabilized() {
  const g = Route.useLoaderData();
  const years = g?.stabYears;
  return (
    <GuideFrame crumb={m.rs_crumb()}>
      <GuideTitle title={m.rs_title()} lede={m.rs_lede()} />
      <AddressLookup note={years ? m.rs_lookup_note({ first: years[0], last: years[1] }) : m.rs_lookup_note_bare()} />
      <GuideSection id="which" title={m.rs_h_which()}>
        <P>{m.rs_which()}</P>
      </GuideSection>
      <GuideSection id="gives" title={m.rs_h_gives()}>
        <List items={[m.rs_gives_renew(), m.rs_gives_rgb(), m.rs_gives_pref(), m.rs_gives_succ()]} />
      </GuideSection>
      <GuideSection id="sure" title={m.rs_h_sure()}>
        <P>{m.rs_sure_1()}</P>
        <P>{m.rs_sure_2()}</P>
        <P>
          <Ext to={HCR}>{m.rs_sure_link()}</Ext>
        </P>
        <P>{m.rs_sure_3()}</P>
      </GuideSection>
      {g && g.lost.length > 0 && years ? (
        <GuideSection id="lost" title={m.rs_h_lost()}>
          <P small>{m.rs_lost_cap({ first: years[0], last: years[1] })}</P>
          <BuildingList
            rows={g.lost}
            hash="#stabilized"
            right={(r) => m.guide_row_lost({ n: count(r.n), of: count(r.of ?? 0) })}
          />
        </GuideSection>
      ) : null}
      <Sources
        note={m.rs_note()}
        links={[
          { href: "https://www.nyc.gov/RentStabilization", label: m.rs_src_city() },
          { href: HCR, label: m.rs_src_hcr() },
          { href: "https://rentguidelinesboard.cityofnewyork.us/rent-increases/", label: m.rs_src_rgb() },
        ]}
      />
    </GuideFrame>
  );
}
