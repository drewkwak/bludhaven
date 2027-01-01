// /priority-streets: the Vision Zero priority corridors and intersections in DOT's 2027–2031 Streets
// Plan, by community board. DOT shows them only on a map; each board's page lists them by street.
import { createFileRoute } from "@tanstack/react-router";
import { Go, GuideFrame, GuideSection, GuideTitle, List, P, Sources } from "../features/guides/Guide";
import { getBoards } from "../features/priority-streets/load";
import { boardLabel } from "../features/priority-streets/label";
import { BOROUGHS } from "../features/priority-streets/names";
import { PS_SOURCES } from "../features/priority-streets/sources";
import { priorityMapHref } from "../features/priority-streets/views";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/priority-streets/")({
  loader: () => getBoards(),
  staleTime: 3_600_000,
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.ps_seo_title(), description: m.ps_seo_desc(), path: "/priority-streets" }),
  component: PriorityStreets,
});

function PriorityStreets() {
  const boards = Route.useLoaderData();
  return (
    <GuideFrame crumb={m.ps_crumb()}>
      <GuideTitle title={m.ps_title()} lede={m.ps_lede()} />
      <P>
        <Go to={priorityMapHref(undefined)}>{m.ps_on_map()}</Go>
      </P>
      <GuideSection id="boards" title={m.ps_h_boards()}>
        {BOROUGHS.map(([slug, name]) => {
          const here = boards.filter((b) => b.key.startsWith(`${slug}-`));
          return here.length ? (
            <div key={slug}>
              <P>
                <strong>{name}</strong>
              </P>
              <List
                items={here.map((b) => (
                  <>
                    <Go to={`/priority-streets/${b.key}`}>{boardLabel(b.key)}</Go> ·{" "}
                    {m.ps_count({ c: String(b.c), i: String(b.i) })}
                  </>
                ))}
              />
            </div>
          ) : null;
        })}
      </GuideSection>
      <GuideSection id="how" title={m.ps_h_how()}>
        <List items={[m.ps_how_corr(), m.ps_how_int(), m.ps_how_trace()]} />
        <P>
          <Go to="/suggest">{m.ps_report()}</Go>
        </P>
      </GuideSection>
      <Sources note={m.ps_note()} links={PS_SOURCES()} />
    </GuideFrame>
  );
}
