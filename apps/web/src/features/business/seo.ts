// Head tags for /biz/{id}, built on the server.
import { graph, type PageSeo, type Site } from "../seo/head";
import { localPath, getLocale } from "../../lib/i18n";
import { businessTitle } from "../../lib/businessSearch";
import type { BusinessView } from "./types";
import { gradeNow } from "./words";
import { m } from "../../paraglide/messages.js";

/**
 * schema.org for a business page: a WebPage about a Restaurant (DOHMH) or LocalBusiness (DCWP) with
 * the name, address and position the city's records give. Nothing about grades or violations: a
 * search result shows those from the page's own description, in the city's words.
 */
function businessLd(site: Site | undefined, path: string, title: string, b: BusinessView["b"], food: boolean, refreshed: string) {
  const url = `${site?.origin ?? ""}${localPath(path)}`;
  const id = `${url}#business`;
  const boro = b.boro ?? "";
  return graph([
    { "@type": "WebPage", "@id": url, url, name: title, inLanguage: getLocale(), about: { "@id": id }, dateModified: refreshed },
    {
      "@type": food ? "Restaurant" : "LocalBusiness",
      "@id": id,
      name: businessTitle(b.name),
      url,
      ...(food && b.what ? { servesCuisine: b.what } : {}),
      address: {
        "@type": "PostalAddress",
        ...(b.address ? { streetAddress: b.address } : {}),
        ...(boro ? { addressLocality: boro === "Manhattan" ? "New York" : boro } : {}),
        addressRegion: "NY",
        ...(b.zip ? { postalCode: b.zip } : {}),
        addressCountry: "US",
      },
      ...(b.lat != null && b.lon != null ? { geo: { "@type": "GeoCoordinates", latitude: b.lat, longitude: b.lon } } : {}),
    },
  ]);
}

export function businessSeo(id: string, v: BusinessView | undefined, site?: Site): PageSeo {
  if (!v)
    return {
      title: m.biz_seo_missing(),
      description: m.biz_seo_missing_desc(),
      path: `/biz/${id}`,
      noindex: true,
    };
  const b = v.b;
  const name = businessTitle(b.name);
  const where = [b.address, b.boro].filter(Boolean).join(", ");
  if (b.inspections) {
    const g = gradeNow(b.inspections, v.actions);
    const title = m.biz_seo_food({ name });
    return {
      title,
      path: `/biz/${id}`,
      description: m.biz_seo_food_desc({ name, where: where ? `, ${where}` : "", grade: g.letter ? m.biz_seo_grade({ letter: g.letter }) : "", n: String(b.inspections.length) }),
      ld: businessLd(site, `/biz/${id}`, title, b, true, v.refreshed),
    };
  }
  const title = m.biz_seo_dcwp({ name });
  return {
    title,
    path: `/biz/${id}`,
    description: m.biz_seo_dcwp_desc({ name, where: where ? `, ${where}` : "" }),
    ld: businessLd(site, `/biz/${id}`, title, b, false, v.refreshed),
  };
}
