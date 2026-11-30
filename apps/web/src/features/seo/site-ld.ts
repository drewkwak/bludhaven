// The site's own schema.org nodes, on the home page only.
import { HOME_DESCRIPTION, SITE_NAME, type Site } from "./head";

export const websiteLd = (site: Site | undefined) => {
  const o = site?.origin ?? "";
  return [
    { "@type": "WebSite", "@id": `${o}/#website`, url: `${o}/`, name: SITE_NAME, description: HOME_DESCRIPTION, inLanguage: "en-US", publisher: { "@id": `${o}/#org` } },
    { "@type": "Organization", "@id": `${o}/#org`, name: SITE_NAME, url: `${o}/` },
  ];
};
