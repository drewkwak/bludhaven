import { afterEach, describe, expect, test } from "bun:test";
import { clip, contactFor, graph, seoHead, siteFrom, verifyMetaHtml, verifyTags, type Site } from "../src/features/seo/head";
import { buildingSeo, buildingTitle, placeSeo, TITLE_MAX } from "../src/features/seo/pages";
import { businessSeo } from "../src/features/business/seo";
import { STATIC_PAGES } from "../src/features/seo/crawl";
import { viewPath, viewSeo } from "../src/features/seo/view";
import { prefixed, robotsTxt, shardLocs, sitemapIndex, SITEMAP_MAX, urlset } from "../src/features/seo/crawl";
import { localPath } from "../src/lib/i18n";
import { getLocale, overwriteGetLocale, type Locale } from "../src/paraglide/runtime.js";
import { directoryOf } from "../src/features/seo/directory";
import { blockNeighbors, placeLinks } from "../src/features/dossier/links";
import { parseSearch, serializeSearch } from "@bludhaven/schema";
import type { BuildingView, PlaceView } from "../src/features/dossier/types";
import type { Headline } from "../src/features/dossier/headlines";
import type { Places } from "../src/lib/data";

/** A JSON-LD node, read loosely: the tests reach into nested schema.org properties. */
// oxlint-disable-next-line typescript/no-explicit-any
type LdNode = Record<string, any>;

const urlLocale = getLocale;
const as = (l: Locale) => overwriteGetLocale(() => l);
afterEach(() => overwriteGetLocale(urlLocale));

const prod: Site = { origin: "https://example.org", index: true };
const staging: Site = { origin: "https://staging.example.org", index: false };

const places: Places = {
  tract: {
    "36047025400": ["Census tract 254", "BK0302", "Brooklyn", -73.94, 40.68],
    "36047025600": ["Census tract 256", "BK0302", "Brooklyn", -73.941, 40.681],
    "36047099900": ["Census tract 999", "BK0901", "Brooklyn", -73.96, 40.65],
    "36061000100": ["Census tract 1", "MN0101", "Manhattan", -74.01, 40.70],
  },
  nta: {
    BK0302: ["Bedford-Stuyvesant (West)", "Brooklyn", -73.94, 40.68],
    BK0901: ["Flatbush", "Brooklyn", -73.96, 40.65],
    MN0101: ["Financial District", "Manhattan", -74.01, 40.70],
  },
  borough: {},
  zip: { "11216": [-73.945, 40.68], "10004": [-74.012, 40.70] },
};

function building(over: Partial<BuildingView["lot"]> = {}): BuildingView {
  return {
    bbl: "3018500001",
    lot: { a: "350 5TH AVE", z: "11216", t: "36047025400", u: 8, ut: 9, y: 1910, f: 4, c: "C1", lu: "2", lon: -73.94, lat: 40.68,
      e: { hpdviol: [130, 3, 200, 2], "311": [210, 5] }, o: "EXAMPLE OVAL LLC", ...over },
    place: { tract: "36047025400", tractName: "Census tract 254", nta: "BK0302", ntaName: "Bedford-Stuyvesant (West)", borough: "Brooklyn" },
    rent: { level: "tract", baseYear: 2024, points: [{ year: 2014, period: "2010–14", v: 1500, m: 90, top: false }, { year: 2023, period: "2019–23", v: 1850, m: 120, top: false }], source: "ACS", refreshed: "2026-11-01T00:00:00Z" },
    owner: { name: "EXAMPLE OVAL LLC", n: 3, units: 20, lots: [] },
    around: null,
    meta: { set: "x", plutoAsOf: null, owners: true, lots: 858000, lanes: [{ key: "hpdviol", sources: [], first: 120, last: 310, lots: 1 }], refreshed: "2026-11-28T00:00:00Z" },
  };
}

function place(kind: PlaceView["kind"], id: string): PlaceView {
  const base = { rent: null, events: [], lots: null, children: [], buildingsRefreshed: null, ...placeLinks(places, kind, id) };
  if (kind === "tract") return { ...base, kind, id, name: "Census tract 254", parents: [{ kind: "nta", id: "BK0302", name: "Bedford-Stuyvesant (West)" }, { kind: "borough", id: "36047", name: "Brooklyn" }] };
  if (kind === "nta") return { ...base, kind, id, name: "Bedford-Stuyvesant (West)", parents: [{ kind: "borough", id: "", name: "Brooklyn" }] };
  return { ...base, kind, id, name: `ZIP ${id}`, parents: [] };
}

const meta = (h: ReturnType<typeof seoHead>, key: string) =>
  (h.meta as Record<string, string>[]).find((m) => m.name === key || m.property === key)?.content;

describe("site config", () => {
  test("indexing needs both the switch and a configured origin", () => {
    expect(siteFrom({ SITE_ORIGIN: "https://example.org/", INDEXING: "on" }, "https://preview.example.net/x")).toEqual({ origin: "https://example.org", index: true, contact: "hello@example.org" });
    expect(siteFrom({ INDEXING: "on" }, "https://preview.example.net/x")).toEqual({ origin: "https://preview.example.net", index: false });
    expect(siteFrom({ SITE_ORIGIN: "https://example.org" }, "https://preview.example.net/x").index).toBe(false);
    expect(siteFrom({ SITE_ORIGIN: "not a url", INDEXING: "on" }, "https://preview.example.net/").origin).toBe("https://preview.example.net");
  });
});

describe("head tags", () => {
  test("canonical, cards and robots", () => {
    const h = seoHead(prod, { title: "A", description: "B", path: "/b/1" });
    expect(h.links[0]).toEqual({ rel: "canonical", href: "https://example.org/b/1" });
    // Each indexed language's copy of the page, and the English one as the default.
    expect(h.links.slice(1).map((l) => ["hrefLang" in l ? l.hrefLang : undefined, l.href])).toEqual([
      ["en", "https://example.org/b/1"],
      ["es", "https://example.org/es/b/1"],
      ["x-default", "https://example.org/b/1"],
    ]);
    expect(meta(h, "og:url")).toBe("https://example.org/b/1");
    expect(meta(h, "og:image")).toBe("https://example.org/og/default.png?v=5");
    expect(meta(h, "twitter:card")).toBe("summary_large_image");
    expect(meta(h, "robots")).toStartWith("index");
    expect((h.meta[0] as { title: string }).title).toBe("A · Pier");
  });

  test("staging and missing pages are noindex", () => {
    expect(meta(seoHead(staging, { title: "A", description: "B", path: "/" }), "robots")).toBe("noindex, follow");
    expect(meta(seoHead(prod, { title: "A", description: "B", path: "/", noindex: true }), "robots")).toBe("noindex, follow");
  });

  test("descriptions are clipped at a word", () => {
    const d = clip("word ".repeat(60));
    expect(d.length).toBeLessThanOrEqual(155);
    expect(d.endsWith("word…")).toBe(true);
  });

  test("JSON-LD cannot close its script tag", () => {
    expect(graph([{ name: "</script><b>" }])).not.toContain("<");
  });
});

describe("building pages", () => {
  test("title and description come from the lot", () => {
    const s = buildingSeo(prod, building());
    expect(s.title).toBe("350 5th Avenue, Brooklyn NY 11216: 5 violations since 2010");
    expect(s.description).toContain("4-floor walk-up apartment building with 8 homes built 1910");
    expect(s.description).toContain("5 HPD violations");
    expect(s.description).toContain("Owner: Example Oval LLC");
    expect(s.path).toBe("/b/3018500001");
    expect(s.image).toBe("/og/b/3018500001.png");
  });

  test("a housing complex's page is titled by its name, as its heading is", () => {
    const v = building();
    v.status = { complex: { name: "Lefrak City" } } as BuildingView["status"];
    expect(buildingSeo(prod, v).title).toBe("Lefrak City, Brooklyn NY 11216: 5 violations since 2010");
    expect(buildingSeo(prod, v).description).toContain("Lefrak City");
  });

  test("a small home's owner is never in the metadata", () => {
    const v = building({ o: undefined, oh: "small", u: 2, c: "B1" });
    v.owner = null;
    const s = buildingSeo(prod, v);
    expect(JSON.stringify(s)).not.toContain("OVAL LLC");
    expect(JSON.stringify(s).toLowerCase()).not.toContain("owner:");
  });

  test("schema.org: an apartment complex with an address, coordinates and breadcrumbs", () => {
    const g = JSON.parse(buildingSeo(prod, building()).ld!)["@graph"] as LdNode[];
    const node = g.find((n) => n["@type"] === "ApartmentComplex")!;
    expect(node.address).toMatchObject({ streetAddress: "350 5th Avenue", addressLocality: "Brooklyn", postalCode: "11216", addressRegion: "NY" });
    expect(node.geo).toMatchObject({ latitude: 40.68, longitude: -73.94 });
    expect(node.containedInPlace["@id"]).toBe("https://example.org/t/36047025400#place");
    const crumbs = g.find((n) => n["@type"] === "BreadcrumbList")!;
    expect(crumbs.itemListElement.map((i: { item: string }) => i.item)).toEqual([
      "https://example.org/", "https://example.org/n/BK0302", "https://example.org/t/36047025400", "https://example.org/b/3018500001",
    ]);
  });
});

const headline = (key: string, title: string, tag = ""): Headline => ({ key, tone: "worse", tag, title, body: "", href: "", go: "", score: 90 });
const report = (...pool: Headline[]): BuildingView["home"] => ({ pool, basics: {} });

describe("building page titles", () => {
  test("the title leads with the building's most telling record, and fits a search result", () => {
    const v = building();
    v.openViol = { open: { C: 1, B: 2, A: 0, I: 4 }, worst: [] };
    const s = buildingSeo(prod, v);
    // Class I orders are paperwork, not conditions, as on the page.
    expect(s.title).toBe("350 5th Avenue, Brooklyn NY 11216: 3 open violations");
    expect(s.description).toContain("Bedford-Stuyvesant (West): a 4-floor walk-up apartment building with 8 homes built 1910. 3 open HPD violations.");
    expect(s.title.length).toBeLessThanOrEqual(TITLE_MAX);
  });

  test("a vacate order in force outranks everything; a long address shortens before the hook drops", () => {
    const v = building({ a: "1234 NORTHERN BOULEVARD" });
    v.place = { ...v.place, borough: "Queens" };
    v.home = report(headline("vacate", "Under a vacate order since May 2026.", "right now"));
    const s = buildingSeo(prod, v);
    expect(s.title).toBe("1234 Northern Boulevard, Queens NY 11216: vacate order");
    expect(buildingTitle("1234 Northern Boulevard", "Queens", "11101", "12 rent-stabilized homes")).toBe("1234 Northern Blvd, Queens 11101: 12 rent-stabilized homes");
    expect(s.description).toContain("An open vacate order.");
    expect(buildingTitle("1234 Very Long Avenue Name That Never Ends Street", "Brooklyn", "11216", "vacate order")).toBe("1234 Very Long Avenue Name That Never Ends Street, Brooklyn NY 11216");
  });

  test("rent-stabilized homes and a recent sale, from the tax bills and deeds the page shows", () => {
    const v = building({ e: {}, rs: [2023, 6, 2024, 8] });
    v.lastDeed = { d: "2025-03-14", usd: 2_400_000, lots: 1, part: false };
    let s = buildingSeo(prod, v);
    expect(s.title).toBe("350 5th Avenue, Brooklyn NY 11216: 8 rent-stabilized homes");
    expect(s.description).toContain("8 rent-stabilized homes on its 2024 tax bill. Last sold Mar 2025 for $2.4M.");
    const sold = building({ e: {} });
    sold.lastDeed = { d: "2025-03-14", usd: 2_400_000, lots: 1, part: false };
    s = buildingSeo(prod, sold);
    expect(s.title).toBe("350 5th Avenue, Brooklyn NY 11216: sold 2025 for $2.4M");
    // A partial interest or an apartment's deed is not the building's price.
    sold.lastDeed = { ...sold.lastDeed, part: true };
    expect(buildingSeo(prod, sold).title).toBe("350 5th Avenue, Brooklyn NY 11216");
  });

  test("the commute and the school zone stay out of a building's description", () => {
    const v = building();
    v.home = report(
      headline("subway-delays", "Delays on the F cost a weekday commuter about 20 hours a year."),
      headline("rats", "Rats were found here in October."),
    );
    const d = buildingSeo(prod, v).description;
    expect(d).not.toContain("Delays");
    expect(d).toContain("Rats were found here in October.");
  });

  test("Spanish titles say the hook in Spanish", () => {
    as("es");
    const v = building({ e: {}, rs: [2024, 8] });
    expect(buildingSeo(prod, v).title).toBe("350 5th Avenue, Brooklyn NY 11216: 8 viviendas estabilizadas");
    expect(buildingSeo(prod, v).description).toContain("8 viviendas de renta estabilizada en su factura de impuestos de 2024.");
  });
});

describe("Spanish head tags", () => {
  test("a building page's title, description and JSON-LD read in Spanish", () => {
    as("es");
    const s = buildingSeo(prod, building());
    expect(s.title).toBe("350 5th Avenue, Brooklyn NY 11216: 5 infracciones desde 2010");
    expect(s.description).toStartWith("350 5th Avenue, en Bedford-Stuyvesant (West): un edificio de apartamentos sin ascensor de 4 pisos, con 8 viviendas, de 1910.");
    expect(s.description).toContain("Dueño: Example Oval LLC, que tiene otros 2 lotes.");
    expect(s.description).toContain("5 infracciones de HPD, 5 solicitudes al 311 desde 2010.");
    expect(s.imageAlt).toBe("350 5th Avenue: registros desde 2010");
    const g = JSON.parse(s.ld!)["@graph"] as LdNode[];
    const page = g.find((n) => n["@type"] === "WebPage")!;
    expect(page.url).toBe("https://example.org/es/b/3018500001");
    expect(page.inLanguage).toBe("es");
    const crumbs = g.find((n) => n["@type"] === "BreadcrumbList")!;
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Ciudad de Nueva York", "Bedford-Stuyvesant (West)", "Sector censal 254", "350 5th Avenue"]);
    expect(crumbs.itemListElement[0].item).toBe("https://example.org/es/");
  });

  test("a one-floor home takes the singular and its own article", () => {
    as("es");
    const v = building({ o: undefined, oh: "small", u: 1, f: 1, c: "A1", e: {} });
    v.owner = null;
    expect(buildingSeo(prod, v).description).toStartWith("350 5th Avenue, en Bedford-Stuyvesant (West): una casa de una familia de un piso, de 1910. Infracciones, quejas");
  });

  test("place pages and shared map views read in Spanish", () => {
    as("es");
    expect(placeSeo(prod, place("tract", "36047025400")).title).toBe("Sector censal 254, Bedford-Stuyvesant (West), Brooklyn: renta y registros");
    expect(placeSeo(prod, place("nta", "BK0302")).title).toBe("Bedford-Stuyvesant (West), Brooklyn: renta, infracciones y 311");
    expect(placeSeo(prod, place("nta", "BK0302")).description).toContain("Infracciones del código de vivienda");
    const v = viewSeo({ lens: "change", year: "2022", level: "nta", focus: "borough:36005" });
    expect(v.title).toBe("Cambio en la renta de 2010 a 2022 por barrio en el Bronx");
    expect(v.description).toStartWith("Cómo cambió la renta, ajustada por inflación, en cada barrio de Nueva York, con foco en el Bronx");
    expect(viewSeo({ lens: "amount", level: "zip", focus: "zip:11216" }).title).toBe("Renta mediana por código postal en el código postal 11216");
  });

  test("English stays as it was", () => {
    as("en");
    expect(buildingSeo(prod, building()).description).toStartWith("350 5th Avenue in Bedford-Stuyvesant (West): a 4-floor walk-up apartment building with 8 homes built 1910. Owner: Example Oval LLC, with 2 other lots. 5 HPD violations, 5 requests to 311 since 2010.");
    expect(viewSeo({ lens: "change", year: "2022", level: "nta", focus: "borough:36005" }).title).toBe("Rent change since 2010 to 2022 by neighborhood in the Bronx");
  });
});

describe("place pages", () => {
  test("a tract names its neighborhood and borough", () => {
    const s = placeSeo(prod, place("tract", "36047025400"));
    expect(s.title).toBe("Tract 254, Bedford-Stuyvesant (West), Brooklyn: rent and records");
  });

  test("a ZIP takes its borough from its nearest tract", () => {
    const v = place("zip", "11216");
    expect(v.borough).toBe("Brooklyn");
    expect(placeSeo(prod, v).title).toBe("ZIP 11216, Brooklyn: rent, violations and 311");
  });

  test("a tract with rent carries a Dataset", () => {
    const v = { ...place("tract", "36047025400"), rent: building().rent };
    const g = JSON.parse(placeSeo(prod, v).ld!)["@graph"] as LdNode[];
    const ds = g.find((n) => n["@type"] === "Dataset")!;
    expect(ds.description.length).toBeGreaterThan(50);
    expect(ds.temporalCoverage).toBe("2010/2023");
  });

  test("internal links: siblings first, then nearby neighborhoods", () => {
    const n = placeLinks(places, "tract", "36047025400").nearby!;
    expect(n[0]).toMatchObject({ kind: "tract", id: "36047025600" });
    expect(n.some((x) => x.kind === "nta" && x.id === "BK0302")).toBe(false);
  });
});

describe("block neighbors", () => {
  test("the addressed lots next to this one, not itself", () => {
    const lot = (a: string | null) => ({ a, z: null, t: null, u: 1, ut: 1, y: null, f: null, c: null, lu: null, lon: null, lat: null, e: {} });
    const block = { v: 1 as const, lots: { "3018500001": lot("1 A ST"), "3018500002": lot(null), "3018500003": lot("3 A ST"), "3018500004": lot("5 A ST") } };
    expect(blockNeighbors(block, "3018500003").map((x) => x[0])).toEqual(["3018500001", "3018500004"]);
  });
});

describe("map views", () => {
  test("the canonical drops camera state and sorts keys", () => {
    expect(viewPath({ z: "12/40.7/-73.9", pitch: "40", year: "2020", lens: "amount", junk: "1" })).toBe("/?lens=amount&year=2020");
    expect(viewPath({ lens: "change", layers: "rent,boro" })).toBe("/");
    // A map without the rent layer is not titled as a rent map.
    expect(viewSeo({ layers: "asp,boro" }).title).toBe("The New York City map");
  });

  test("the canonical keys agree with the schema's serializer", () => {
    const raw = { level: "nta", lens: "amount", year: "2021", focus: "borough:36047", layers: "rent,hpd,boro", sel: "tract:36047025400", z: "11/40.7/-73.9" };
    const s = serializeSearch(parseSearch(raw));
    delete s.z;
    expect(viewPath(raw)).toBe(viewPath(s));
    expect(viewPath(raw)).toBe(`/?${Object.keys(s).sort().map((k) => `${k}=${String(s[k])}`).join("&")}`);
  });

  test("a shared view names what it shows; a typed question is not indexed", () => {
    expect(viewSeo({ lens: "amount", year: "2020", level: "nta" }).title).toBe("Median rent in 2020 by neighborhood");
    const q = viewSeo({ q: "where did rent rise most" });
    expect(q.title).toBe("“where did rent rise most”");
    expect(q.noindex).toBe(true);
  });
});

describe("crawling", () => {
  test("robots.txt: staging disallows all, production points at the sitemap", () => {
    expect(robotsTxt(staging)).toContain("Disallow: /\n");
    expect(robotsTxt(prod)).toContain("Sitemap: https://example.org/sitemap.xml");
    // Open to all but the crawlers it names (crawlers.test.ts).
    expect(robotsTxt(prod).split("User-agent: *\n")[1]).toStartWith("Allow: /\n");
    expect(robotsTxt(prod).split("User-agent: *\n")[1]).not.toMatch(/Disallow: \/\n/);
  });

  test("robots.txt: crawlers skip comparisons and map states in every language", () => {
    const r = robotsTxt(prod);
    for (const p of ["/compare", "/?", "/es/compare", "/es/?", "/es?"]) expect(r).toContain(`Disallow: ${p}\n`);
    // Pages and their Spanish copies stay open.
    expect(r).not.toMatch(/Disallow: \/es\n|Disallow: \/b\//);
  });

  test("sitemaps escape URLs and refuse more than 50,000", () => {
    expect(urlset(prod, [{ path: "/?a=1&b=2", lastmod: "2026-11-28" }])).toContain("<loc>https://example.org/?a=1&amp;b=2</loc><lastmod>2026-11-28</lastmod>");
    expect(sitemapIndex(prod, [{ path: "/sitemaps/pages.xml" }])).toContain("<sitemap><loc>https://example.org/sitemaps/pages.xml</loc></sitemap>");
    expect(() => urlset(prod, Array.from({ length: SITEMAP_MAX + 1 }, () => ({ path: "/" })))).toThrow();
  });

  test("each language's sitemap lists its own URLs, each with every language's copy", () => {
    const es = urlset(prod, [{ path: "/b/1008350041" }], "es");
    expect(es).toContain("<loc>https://example.org/es/b/1008350041</loc>");
    expect(es).toContain('<xhtml:link rel="alternate" hreflang="en" href="https://example.org/b/1008350041"/>');
    expect(es).toContain('<xhtml:link rel="alternate" hreflang="es" href="https://example.org/es/b/1008350041"/>');
    expect(es).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://example.org/b/1008350041"/>');
    expect(urlset(prod, [{ path: "/" }])).toContain("<loc>https://example.org/</loc>");
    for (const p of ["/", "/b/1", "/?a=1&b=2", "/s/you-might-be-rent-stabilized"]) for (const l of ["en", "es"] as const) expect(prefixed(l, p)).toBe(localPath(p, l));
  });

  test("the directory groups neighborhoods and ZIPs by borough", () => {
    const d = directoryOf(places);
    expect(d.boroughs.map((b) => b.name)).toEqual(["Manhattan", "Brooklyn"]);
    expect(d.boroughs[1]!.zips).toEqual(["11216"]);
    expect(d.boroughs[1]!.ntas.find((n) => n.id === "BK0302")!.tracts).toBe(2);
  });
});

test("a study page is an Article with a short headline and the site as publisher", async () => {
  const { studyLd } = await import("../src/features/seo/study-ld");
  const ld = JSON.parse(studyLd({ origin: "https://example.org", index: true }, {
    name: "Is it so?", headline: "A very long headline ".repeat(10), description: "What it found.", path: "/s/x", image: "/og/s/x.png", date: "2026-11-30",
  }));
  const a = ld["@graph"][0];
  expect(a["@type"]).toBe("Article");
  expect(a.headline.length).toBeLessThanOrEqual(110);
  expect(a.url).toBe("https://example.org/s/x");
  expect(a.datePublished).toBe("2026-11-30");
  expect(a.publisher).toMatchObject({ "@type": "Organization", url: "https://example.org/" });
});

describe("verifyTags", () => {
  test("reads name=token pairs and skips anything else", () => {
    expect(verifyTags("impact-site-verification=1a2b-3c, google-site-verification=Ab_9 <script>=x bad")).toEqual([
      { name: "impact-site-verification", content: "1a2b-3c" },
      { name: "google-site-verification", content: "Ab_9" },
    ]);
    expect(verifyTags(undefined)).toEqual([]);
  });
  test("rides on the site config only when set", () => {
    expect(siteFrom({ SITE_VERIFY: "x-check=abc" }, "https://preview.example.net/").verify).toEqual([{ name: "x-check", content: "abc" }]);
    expect("verify" in siteFrom({}, "https://preview.example.net/")).toBe(false);
  });
});

describe("contact address", () => {
  test("is hello@ at the configured domain, www dropped", () => {
    expect(siteFrom({ SITE_ORIGIN: "https://www.example.org/" }, "https://example.org/").contact).toBe("hello@example.org");
    expect(contactFor("https://example.org")).toBe("hello@example.org");
  });
  test("is absent without a configured origin, so previews show none", () => {
    expect("contact" in siteFrom({}, "https://preview.example.net/")).toBe(false);
    expect(contactFor("http://127.0.0.1:5180")).toBeUndefined();
    expect(contactFor("http://localhost:5180")).toBeUndefined();
  });
});

describe("verifyMetaHtml", () => {
  test("writes one meta per tag with the token in content and value", () => {
    expect(verifyMetaHtml(verifyTags("x-check=abc"))).toBe('<meta name="x-check" content="abc" value="abc">');
    expect(verifyMetaHtml([])).toBe("");
  });
});

describe("business pages", () => {
  const b = { id: "50012345", name: "GREENBERG'S BAGELS", what: "Bagels/Pretzels", address: "123 Main Street", boro: "Manhattan", zip: "10001", bbl: null, lon: -73.99, lat: 40.75 };
  const view = (extra: object) => ({ b: { ...b, ...extra }, violations: {}, actions: {}, same: [], as_of: {}, refreshed: "2026-12-01T00:00:00Z" });

  test("a restaurant page carries a Restaurant node with its address and position, nothing about grades", () => {
    const seo = businessSeo("50012345", view({ inspections: [] }), prod);
    const g = JSON.parse(seo.ld!)["@graph"] as Record<string, unknown>[];
    const r = g.find((n) => n["@type"] === "Restaurant")!;
    expect(r).toMatchObject({ url: "https://example.org/biz/50012345", servesCuisine: "Bagels/Pretzels", geo: { latitude: 40.75, longitude: -73.99 } });
    expect(r.address).toMatchObject({ streetAddress: "123 Main Street", addressLocality: "New York", postalCode: "10001" });
    expect(JSON.stringify(r)).not.toMatch(/grade|violation|rating/i);
  });

  test("a restaurant's title quotes its letter grade and the month it was given", () => {
    const ins = (date: string, grade: string | null, action = 0) => [date, "Cycle Inspection / Re-inspection", 10, grade, action, []] as [string, string, number, string | null, number, string[]];
    const seo = (inspections: ReturnType<typeof ins>[], actions: Record<number, string> = {}) => businessSeo("50012345", { ...view({ inspections }), actions }, prod).title;
    expect(businessSeo("50012345", { ...view({ inspections: [ins("2026-10-14", "A")], address: "351 WEST 57 STREET" }), actions: {} }, prod).title).toBe("Greenberg's Bagels, 351 West 57th Street: Grade A (Oct 2026)");
    expect(seo([ins("2026-10-14", "A")])).toMatch(/^Greenberg.s Bagels, 123 Main Street: Grade A \(Oct 2026\)$/i);
    // Pending, or closed by the health department after the grade: no letter in the title.
    expect(seo([ins("2026-10-14", "P")])).toMatch(/: health grade and inspections$/);
    expect(seo([ins("2026-11-02", null, 1), ins("2026-10-14", "A")], { 1: "Establishment Closed by DOHMH." })).toMatch(/: health grade and inspections$/);
  });

  test("a DCWP business is a LocalBusiness; a missing one has no structured data", () => {
    const seo = businessSeo("BA-9-2022", view({ id: "BA-9-2022", what: "Tobacco Retail Dealer" }), prod);
    expect(JSON.parse(seo.ld!)["@graph"][1]["@type"]).toBe("LocalBusiness");
    expect(seo.ld).not.toContain("servesCuisine");
    expect(businessSeo("BA-9-2022", undefined, prod).ld).toBeUndefined();
  });

  test("a restaurant is indexed in English only; a license-only business is not indexed", () => {
    const food = businessSeo("50012345", view({ inspections: [] }), prod);
    as("en");
    const en = seoHead(prod, food);
    expect(meta(en, "robots")).toStartWith("index");
    expect(en.links).toEqual([{ rel: "canonical", href: "https://example.org/biz/50012345" }]);
    as("es");
    const es = seoHead(prod, food);
    expect(meta(es, "robots")).toBe("noindex, follow");
    expect(es.links).toEqual([{ rel: "canonical", href: "https://example.org/es/biz/50012345" }]);
    as("en");
    expect(meta(seoHead(prod, businessSeo("BA-9-2022", view({ id: "BA-9-2022", what: "Tobacco Retail Dealer" }), prod)), "robots")).toBe("noindex, follow");
  });

  test("a sitemap shard reads each line's own date, and old shards of bare ids still work", () => {
    expect(shardLocs("3044540060\t2026-10-01\n1009720001\nnot-an-id\t2026-01-01\n", /^\d{10}$/, "/b/", "2026-12-01")).toEqual([
      { path: "/b/3044540060", lastmod: "2026-10-01" },
      { path: "/b/1009720001", lastmod: "2026-12-01" },
    ]);
    expect(shardLocs("50012345\n", /^\d{5,10}$/, "/biz/", undefined)).toEqual([{ path: "/biz/50012345" }]);
  });

  test("a one-language sitemap lists no other copies", () => {
    const xml = urlset(prod, [{ path: "/s/a-story", lastmod: "2026-12-06" }], "en", true);
    expect(xml).toContain("<loc>https://example.org/s/a-story</loc><lastmod>2026-12-06</lastmod></url>");
    expect(xml).not.toContain("hreflang");
  });

  test("the stories list is in the pages sitemap, and the removed findings list is not", () => {
    expect(STATIC_PAGES).toContain("/stories");
    expect(STATIC_PAGES).not.toContain("/findings");
  });
});
