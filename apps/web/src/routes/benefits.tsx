// /benefits: the benefits checkup (features/benefits). Linked from the start page and search;
// answers stay in the page and are never sent, stored or put in the URL.
import { createFileRoute } from "@tanstack/react-router";
import { Checkup } from "../features/benefits/Checkup";
import { seoHead, siteOf } from "../features/seo/head";
import { DocFrame } from "../features/shell/DocPage";
import { m } from "../paraglide/messages.js";

export const Route = createFileRoute("/benefits")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.benefits_title(), description: m.benefits_desc(), path: "/benefits" }),
  component: () => (
    <DocFrame crumb={m.benefits_title()} bg="void" fill>
      <Checkup />
    </DocFrame>
  ),
});
