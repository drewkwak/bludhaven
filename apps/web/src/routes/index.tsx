import { createFileRoute } from "@tanstack/react-router";
import { getBoot } from "../lib/boot";
import { WorkspacePage } from "../lib/useWorkspaceRoute";
import { BootError } from "../lib/BootError";
import { graph, seoHead, siteOf } from "../features/seo/head";
import { viewSeo } from "../features/seo/view";
import { websiteLd } from "../features/seo/site-ld";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>) => s,
  loader: () => getBoot(),
  staleTime: 60_000,
  head: ({ matches, match }) => {
    const site = siteOf(matches);
    const seo = viewSeo((match.search ?? {}) as Record<string, unknown>);
    return seoHead(
      site,
      seo.path === "/" ? { ...seo, ld: graph(websiteLd(site)) } : seo,
    );
  },
  component: Home,
});

function Home() {
  const res = Route.useLoaderData();
  const raw = Route.useSearch();
  if (!res.ok) return <BootError error={res.error} missing={res.missing} />;
  return <WorkspacePage boot={res.boot} raw={raw} />;
}
