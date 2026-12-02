// /findings: everything the nightly scan has published, newest kinds first, with the retired ones.
import { createFileRoute } from "@tanstack/react-router";
import { getFindings } from "../features/findings/fns";
import { FindingsPage } from "../features/findings/Pages";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/findings")({
  loader: () => getFindings(),
  staleTime: 300_000,
  head: ({ matches }) => seoHead(siteOf(matches), {
    title: m.app_seo_findings(),
    description: m.app_seo_findings_desc(),
    path: "/findings",
  }),
  component: () => {
    const r = Route.useLoaderData();
    return <FindingsPage v={r.ok ? r.v : null} {...(r.ok ? {} : { error: r.error })} />;
  },
});
