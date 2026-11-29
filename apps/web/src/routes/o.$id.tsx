// /o/{id}: an owner network (ADR 0013), server-rendered from one network file.
// Network pages are noindex: a grouping is an inference from registrations, so it is shown to people
// who look for it and not offered to search engines.
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { isNetworkId } from "@bludhaven/schema/owners";
import { loadNetwork } from "../features/dossier/data.server";
import { seoHead, siteOf } from "../features/seo/head";
import { OwnerRoute, type NetworkResult } from "../features/owners/routes";
import { networkTitle } from "../features/owners/words";

const getNetwork = createServerFn({ method: "GET" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<NetworkResult> => {
    try {
      return { ok: true, v: await loadNetwork(id) };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  });

export const Route = createFileRoute("/o/$id")({
  loader: ({ params }): Promise<NetworkResult> | NetworkResult =>
    isNetworkId(params.id) ? getNetwork({ data: params.id }) : { ok: true, v: { missing: "network" } },
  staleTime: 300_000,
  head: ({ loaderData, matches, params }) => {
    const v = loaderData?.ok && !("missing" in loaderData.v) ? loaderData.v.file : undefined;
    return seoHead(siteOf(matches), v
      ? { title: `${networkTitle(v.name, !!v.office)}: ${v.n.toLocaleString("en-US")} lots`, description: `A landlord network of ${v.n.toLocaleString("en-US")} New York City tax lots and ${v.units.toLocaleString("en-US")} homes, grouped from HPD registrations.`, path: `/o/${params.id}`, noindex: true }
      : { title: "No such owner network", description: "There is no owner network with this id in the current build.", path: `/o/${params.id}`, noindex: true });
  },
  component: OwnerRoute,
});
