// Head tags for /o/{id}, built on the server. Always noindex (see the route).
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { PageSeo } from "../seo/head";
import { networkTitle } from "./words";
import { intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export function networkSeo(id: string, f: NetworkFile | undefined): PageSeo {
  if (!f) return { title: m.side_owner_seo_missing(), description: m.side_owner_seo_missing_desc(), path: `/o/${id}`, noindex: true };
  return {
    title: m.side_owner_seo_title({ name: networkTitle(f.name, !!f.office), n: f.n.toLocaleString(intlLocale()) }),
    description: m.side_owner_seo_desc({ lots: f.n.toLocaleString(intlLocale()), homes: f.units.toLocaleString(intlLocale()) }),
    path: `/o/${id}`, noindex: true,
  };
}
