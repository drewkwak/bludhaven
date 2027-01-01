// /priority-streets/{board}: one community board's Vision Zero priority corridors (each stretch from
// and to a street) and intersections in DOT's 2027–2031 Streets Plan, traced from the plan's map.
// ≈ marks a street or corner the tracing could not pin down: the next one over may be meant.
import { createFileRoute } from "@tanstack/react-router";
import { Go, GuideFrame, GuideSection, GuideTitle, List, P, Sources } from "../features/guides/Guide";
import { getBoard } from "../features/priority-streets/load";
import { boardLabel } from "../features/priority-streets/label";
import { partsOf } from "../features/priority-streets/names";
import { PS_SOURCES } from "../features/priority-streets/sources";
import { priorityMapHref } from "../features/priority-streets/views";
import { seoHead, siteOf } from "../features/seo/head";
import { notFoundHeaders } from "../features/seo/status";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/priority-streets/$board")({
  loader: async ({ params }) => {
    const board = partsOf(params.board) ? await getBoard({ data: params.board }) : null;
    return board ? { ok: true as const, v: board } : { ok: true as const, v: { missing: "board" as const } };
  },
  staleTime: 3_600_000,
  headers: ({ loaderData }) => notFoundHeaders(loaderData),
  head: ({ matches, params }) => {
    const name = boardLabel(params.board);
    return seoHead(siteOf(matches), {
      title: m.ps_board_title({ board: name }),
      description: m.ps_board_seo_desc({ board: name }),
      path: `/priority-streets/${params.board}`,
    });
  },
  component: Board,
});

const end = (s: string) => s || m.ps_edge();

function Board() {
  const { v } = Route.useLoaderData();
  const { board } = Route.useParams();
  if ("missing" in v)
    return (
      <GuideFrame crumb={m.ps_crumb()}>
        <GuideTitle title={m.ps_missing()} lede="" />
        <P>
          <Go to="/priority-streets">{m.ps_back()}</Go>
        </P>
      </GuideFrame>
    );
  const name = boardLabel(board);
  return (
    <GuideFrame crumb={m.ps_crumb()}>
      <GuideTitle title={m.ps_board_title({ board: name })} lede={m.ps_board_lede()} />
      <P>
        <Go to={priorityMapHref(board, `${name} ${m.ps_crumb().toLowerCase()}`)}>{m.ps_on_map()}</Go>
      </P>
      <GuideSection id="corridors" title={m.ps_h_corridors()}>
        {v.c.length ? (
          <List
            items={v.c.map(([street, spans, unsure]) => (
              <>
                <strong>
                  {unsure === 1 ? "≈ " : ""}
                  {street}
                </strong>
                {": "}
                {spans.map(([from, to]) => m.ps_span({ from: end(from), to: end(to) })).join("; ")}
              </>
            ))}
          />
        ) : (
          <P>{m.ps_none()}</P>
        )}
      </GuideSection>
      <GuideSection id="intersections" title={m.ps_h_inters()}>
        {v.i.length ? (
          <List items={v.i.map(([corner, sure]) => `${sure ? "" : "≈ "}${corner}`)} />
        ) : (
          <P>{m.ps_none()}</P>
        )}
      </GuideSection>
      <GuideSection id="how" title={m.ps_h_how()}>
        <P>{m.ps_how_trace()}</P>
        <P>
          <Go to="/suggest">{m.ps_report()}</Go> · <Go to="/priority-streets">{m.ps_back()}</Go>
        </P>
      </GuideSection>
      <Sources note={m.ps_note()} links={PS_SOURCES()} />
    </GuideFrame>
  );
}
