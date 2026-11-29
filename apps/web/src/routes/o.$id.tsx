// /o/{id}: an owner network (ADR 0013), server-rendered from one network file.
// Network pages are noindex: a grouping is an inference from registrations, so it is shown to people
// who look for it and not offered to search engines. The head is built on the server with the data,
// so this route file pulls nothing into the first view's bundle.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { loadNetwork } from "../features/dossier/data.server";
import { seoHead, siteOf } from "../features/seo/head";
import { OwnerRoute, type NetworkResult } from "../features/owners/routes";
import { networkSeo } from "../features/owners/seo";

const getNetwork = createServerFn({ method: "GET" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<NetworkResult> => {
    try {
      const v = await loadNetwork(id);
      return {
        ok: true,
        v,
        seo: networkSeo(id, "missing" in v ? undefined : v.file),
      };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

export const Route = createFileRoute("/o/$id")({
  loader: ({ params }): Promise<NetworkResult> | NetworkResult =>
    /^[0-9a-f]{10}$/.test(params.id)
      ? getNetwork({ data: params.id })
      : { ok: true, v: { missing: "network" } },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) =>
    seoHead(
      siteOf(matches),
      loaderData?.ok && loaderData.seo
        ? loaderData.seo
        : {
            title: "No such owner network",
            description:
              "There is no owner network with this id in the current build.",
            path: `/o/${params.id}`,
            noindex: true,
          },
    ),
  component: OwnerRoute,
});
