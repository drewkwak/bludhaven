// /places: the directory of every neighborhood and ZIP page. The page is split into its own
// chunk by the router: preloaded when the page is served, fetched on demand on a client navigation.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { directoryOf } from "../features/seo/directory";
import { loadPlacesIndex } from "../features/seo/directory.server";
import { graph, seoHead, siteOf } from "../features/seo/head";
import { PlacesRoute } from "../features/seo/PlacesPage";

const getDirectory = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const pl = await loadPlacesIndex();
    if (!pl)
      return {
        ok: false as const,
        error: "The place index is not published yet.",
      };
    return { ok: true as const, v: directoryOf(pl) };
  } catch (e) {
    return { ok: false as const, error: String(e) };
  }
});

export const Route = createFileRoute("/places")({
  loader: () => getDirectory(),
  staleTime: 3_600_000,
  head: ({ matches }) => {
    const site = siteOf(matches);
    const o = site?.origin ?? "";
    return seoHead(site, {
      title: "Every neighborhood and ZIP code in New York City",
      description:
        "Every neighborhood, census tract and ZIP code in New York City, by borough, each with rent and its margin of error, housing code, building, 311 and crime records.",
      path: "/places",
      ld: graph([
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "New York City",
              item: `${o}/`,
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "Places",
              item: `${o}/places`,
            },
          ],
        },
      ]),
    });
  },
  component: PlacesRoute,
});
