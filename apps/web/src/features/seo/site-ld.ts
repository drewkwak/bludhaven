// The site's own schema.org nodes, on the home page only.
import { homeDescription, SITE_NAME, type Site } from "./head";
import { intlLocale } from "../../lib/i18n";

export const websiteLd = (site: Site | undefined) => {
  const o = site?.origin ?? "";
  return [
    { "@type": "WebSite", "@id": `${o}/#website`, url: `${o}/`, name: SITE_NAME, description: homeDescription(), inLanguage: intlLocale(), publisher: { "@id": `${o}/#org` } },
    { "@type": "Organization", "@id": `${o}/#org`, name: SITE_NAME, url: `${o}/` },
  ];
};
