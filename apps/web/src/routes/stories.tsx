// /stories: every published story, newest first (features/stories).
import { createFileRoute } from "@tanstack/react-router";
import { StoriesPage } from "../features/stories/StoriesPage";
import { seoHead, siteOf } from "../features/seo/head";
import { m } from "../paraglide/messages.js";
import { getMailOn } from "../features/letter/flag";

export const Route = createFileRoute("/stories")({
  head: ({ matches }) =>
    seoHead(siteOf(matches), {
      title: m.app_seo_stories(),
      description: m.app_seo_stories_desc(),
      path: "/stories",
    }),
  loader: async () => ({ mail: await getMailOn() }),
  component: function Stories() {
    return <StoriesPage mail={Route.useLoaderData().mail} />;
  },
});
