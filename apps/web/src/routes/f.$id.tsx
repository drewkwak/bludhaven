// /f/{id}: one finding, its evidence and its caveat; the link to share.
import { createFileRoute } from "@tanstack/react-router";
import { getFinding } from "../features/findings/fns";
import { FindingPage } from "../features/findings/Pages";
import { headline } from "../features/findings/words";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";
import { notFoundHeaders } from "../features/seo/status";

export const Route = createFileRoute("/f/$id")({
  loader: ({ params }) => getFinding({ data: { id: params.id } }),
  staleTime: 300_000,
  headers: ({ loaderData }) => notFoundHeaders(loaderData, loaderData?.ok ? !loaderData.v?.f : undefined),
  head: ({ loaderData, matches, params }) => {
    const f = loaderData?.ok ? loaderData.v?.f ?? null : null;
    return seoHead(siteOf(matches), f
      ? { title: headline(f), description: `${f.text} ${f.caveat}`, path: `/f/${encodeURIComponent(params.id)}`, image: `/og/f/${encodeURIComponent(params.id)}.png`, type: "article", noindex: f.status !== "published" }
      : { title: m.app_seo_no_finding(), description: m.app_seo_no_finding_desc(), path: `/f/${encodeURIComponent(params.id)}`, noindex: true });
  },
  component: () => {
    const r = Route.useLoaderData();
    return <FindingPage page={r.ok ? r.v : null} />;
  },
});
