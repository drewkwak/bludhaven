// /f/{id}: one finding, its evidence and its caveat; the link to share.
import { createFileRoute } from "@tanstack/react-router";
import { getFinding } from "../features/findings/fns";
import { FindingPage } from "../features/findings/Pages";
import { headline } from "../features/findings/words";
import { seoHead, siteOf } from "../features/seo/head";

export const Route = createFileRoute("/f/$id")({
  loader: ({ params }) => getFinding({ data: { id: params.id } }),
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => {
    const f = loaderData?.ok ? loaderData.v : null;
    return seoHead(siteOf(matches), f
      ? { title: headline(f), description: `${f.text} ${f.caveat}`, path: `/f/${encodeURIComponent(params.id)}`, image: `/og/f/${encodeURIComponent(params.id)}.png`, type: "article", noindex: f.status !== "published" }
      : { title: "No such finding", description: "This finding is not published.", path: `/f/${encodeURIComponent(params.id)}`, noindex: true });
  },
  component: () => {
    const r = Route.useLoaderData();
    return <FindingPage f={r.ok ? r.v : null} />;
  },
});
