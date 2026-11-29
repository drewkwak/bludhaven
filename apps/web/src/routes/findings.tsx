// /findings: everything the nightly scan has published, newest kinds first, with the retired ones.
import { createFileRoute } from "@tanstack/react-router";
import { getFindings } from "../features/findings/fns";
import { FindingsPage } from "../features/findings/Pages";
import { seoHead, siteOf } from "../features/seo/head";

export const Route = createFileRoute("/findings")({
  loader: () => getFindings(),
  staleTime: 300_000,
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: "Findings",
      description:
        "Patterns in New York City's public records that the nightly scan found and tested on months it was not found in, each with what it does not show.",
      path: "/findings",
    }),
  component: () => {
    const r = Route.useLoaderData();
    return (
      <FindingsPage
        v={r.ok ? r.v : null}
        {...(r.ok ? {} : { error: r.error })}
      />
    );
  },
});
