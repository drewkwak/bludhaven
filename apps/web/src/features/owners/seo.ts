// Head tags for /o/{id}, built on the server. Always noindex (see the route).
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { PageSeo } from "../seo/head";
import { networkTitle } from "./words";

export function networkSeo(id: string, f: NetworkFile | undefined): PageSeo {
  if (!f)
    return {
      title: "No such owner network",
      description:
        "There is no owner network with this id in the current build.",
      path: `/o/${id}`,
      noindex: true,
    };
  return {
    title: `${networkTitle(f.name, !!f.office)}: ${f.n.toLocaleString("en-US")} lots`,
    description: `A landlord network of ${f.n.toLocaleString("en-US")} New York City tax lots and ${f.units.toLocaleString("en-US")} homes, grouped from HPD registrations.`,
    path: `/o/${id}`,
    noindex: true,
  };
}
