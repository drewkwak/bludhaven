// Head tags for /biz/{id}, built on the server.
import { graph, type PageSeo, type Site } from "../seo/head";
import { localPath, getLocale } from "../../lib/i18n";
import { businessTitle } from "../../lib/businessSearch";
import type { BusinessView } from "./types";
import { gradeNow } from "./words";
import { m } from "../../paraglide/messages.js";
import { monthShort, prettyAddress } from "../dossier/format";
import { monthIndex } from "@bludhaven/schema/building";

/** Room for a title before the site name: search results show about 60 characters. */
const TITLE_MAX = 60;

/**
 * "Example Café, 123 Main Street: Grade A (Oct 2026)": the letter the city gave, with the month it was
 * given, as people search a restaurant's grade by its name. The street goes when it doesn't fit; no
 * letter in force (pending, or closed by the health department since) keeps the plain title.
 */
export function foodTitle(name: string, street: string | null, g: ReturnType<typeof gradeNow>): string {
  const graded = g.graded;
  if (g.letter == null || graded == null) return m.biz_seo_food({ name });
  if (g.closed != null && g.closed >= graded && g.reopened == null) return m.biz_seo_food({ name });
  const month = monthShort(monthIndex(Number(graded.slice(0, 4)), Number(graded.slice(5, 7))));
  const full = street == null || street === "" ? "" : m.biz_seo_food_grade({ name, where: street, letter: g.letter, month });
  return full !== "" && full.length <= TITLE_MAX ? full : m.biz_seo_food_grade_short({ name, letter: g.letter, month });
}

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
        ...(b.address ? { streetAddress: prettyAddress(b.address) ?? b.address } : {}),
        ...(boro ? { addressLocality: boro === "Manhattan" ? "New York" : boro } : {}),
        addressRegion: "NY",
        ...(b.zip ? { postalCode: b.zip } : {}),
        addressCountry: "US",
      },
      ...(b.lat != null && b.lon != null ? { geo: { "@type": "GeoCoordinates", latitude: b.lat, longitude: b.lon } } : {}),
    },
  ]);
}

/**
 * Search engines index a restaurant's page in English only: its Spanish copy repeats the same city
 * records, and two thin twins read as duplicate pages. A DCWP business page (licenses only) is not
 * indexed at all; both stay open to readers and to the site's own search.
 */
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
  // The city's records spell addresses in capitals ("351 WEST 57 STREET"); the page and its head say them as the page does.
  const street = prettyAddress(b.address);
  const where = [street, b.boro].filter(Boolean).join(", ");
  if (b.inspections) {
    const g = gradeNow(b.inspections, v.actions);
    const title = foodTitle(name, street, g);
    return {
      title,
      path: `/biz/${id}`,
      description: m.biz_seo_food_desc({ name, where: where ? `, ${where}` : "", grade: g.letter ? m.biz_seo_grade({ letter: g.letter }) : "", n: String(b.inspections.length) }),
      ld: businessLd(site, `/biz/${id}`, title, b, true, v.refreshed),
      englishOnly: true,
    };
  }
  const title = m.biz_seo_dcwp({ name });
  return {
    title,
    path: `/biz/${id}`,
    description: m.biz_seo_dcwp_desc({ name, where: where ? `, ${where}` : "" }),
    ld: businessLd(site, `/biz/${id}`, title, b, false, v.refreshed),
    noindex: true,
  };
}
