// Titles, descriptions and schema.org graphs for the entity pages, built from the page's own data.
// Owner names appear only where the page shows them (ADR 0011): `lot.o` is present only for
// buildings with three or more homes and for companies and agencies, never for small homes.
import { count, pct, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex, monthOf } from "@bludhaven/schema/building";
import { buildingClass, buildingWord, kindArticle, prettyAddress, prettyOwner, rentChange } from "../dossier/format";
import type { BuildingView, PlaceView, RentSeries } from "../dossier/types";
import { lotName, tractLabel } from "../dossier/meta";
import { getLocale, localPath } from "../../lib/i18n";
import { article } from "../../lib/article";
import { m } from "../../paraglide/messages.js";
import { graph, type PageSeo, type Site } from "./head";

const START = monthIndex(2010, 1);
const NYC = { "@type": "City", name: "New York", sameAs: "https://www.wikidata.org/wiki/Q60" } as const;
/** schema.org addressLocality: Manhattan addresses are "New York", the rest use the borough. */
const locality = (borough: string) => (borough === "Manhattan" ? "New York" : borough);

export const ogPath = (kind: "b" | "t" | "n" | "z", id: string) => `/og/${kind}/${id}.png`;

/** An absolute URL in the page's language: "/b/1" on a Spanish page is "/es/b/1". */
const url = (site: Site | undefined, path: string) => `${site?.origin ?? ""}${localPath(path)}`;
/** Collapses the gaps an empty optional phrase leaves in a message. */
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,]+| (?=,)/g, "").trim();

function breadcrumbs(site: Site | undefined, items: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: url(site, it.path) })),
  };
}

const latestRent = (r: RentSeries | null) => {
  const pts = r?.points.filter((p) => p.v != null) ?? [];
  return pts[pts.length - 1];
};

/** The rent change from 2014 (or the first estimate after 2010) to the latest, when it is clear of the margin. */
function rentTrend(r: RentSeries | null) {
  const pts = r?.points.filter((p) => p.v != null) ?? [];
  const last = pts[pts.length - 1];
  const base = pts.find((p) => p.year === 2010) ?? pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  if (!last || !base || base === last) return null;
  const ch = rentChange(base, last);
  return ch ? { ...ch, from: base.period, to: last.period } : null;
}

function rentDataset(site: Site | undefined, r: RentSeries, where: string, path: string, placeId: string) {
  const pts = r.points.filter((p) => p.v != null);
  const first = pts[0], last = pts[pts.length - 1];
  return {
    "@type": "Dataset",
    "@id": `${url(site, path)}#rent`,
    name: m.seo_ds_name({ where }),
    description: r.baseYear
      ? m.seo_ds_desc({ where, year: r.baseYear, from: first?.period ?? "", to: last?.period ?? "" })
      : m.seo_ds_desc_nominal({ where, from: first?.period ?? "", to: last?.period ?? "" }),
    inLanguage: getLocale(),
    url: `${url(site, path)}#rent`,
    isAccessibleForFree: true,
    creator: { "@type": "Organization", name: "U.S. Census Bureau", url: "https://www.census.gov/programs-surveys/acs" },
    isBasedOn: "https://www.census.gov/programs-surveys/acs",
    variableMeasured: m.seo_ds_measure(),
    measurementTechnique: "American Community Survey 5-year estimates",
    ...(first && last ? { temporalCoverage: `${first.year - 4}/${last.year}` } : {}),
    spatialCoverage: { "@id": placeId },
    ...(r.refreshed ? { dateModified: r.refreshed } : {}),
  };
}

function lastRecordMonth(v: BuildingView) {
  return monthOf(Math.max(...v.meta.lanes.map((l) => l.last ?? 0), START));
}

export function buildingSeo(site: Site | undefined, v: BuildingView): PageSeo {
  const { lot, place } = v;
  const addr = prettyAddress(lot.a);
  // The name the page's heading uses (an official landmark, QA-206, or a complex such as Lefrak City);
  // the address stays in the description.
  const name = lotName(v.status) || (addr ?? `Tax lot ${formatBbl(v.bbl)}`);
  const where = [place.ntaName, place.borough].filter(Boolean).join(", ");
  const title = `${name}, ${place.borough}${lot.z ? ` NY ${lot.z}` : ""}`;
  const kind = buildingClass(lot.c);
  const end = monthIndex(lastRecordMonth(v).year, lastRecordMonth(v).month);
  const counts = BUILDING_LANES.map((l) => ({ l, n: laneSum(lot.e[l.key], START, end) })).filter((x) => x.n > 0);
  const hpd = counts.find((x) => x.l.key === "hpdviol")?.n ?? 0;
  const dob = (counts.find((x) => x.l.key === "dobviol")?.n ?? 0) + (counts.find((x) => x.l.key === "ecb")?.n ?? 0);
  const r311 = counts.find((x) => x.l.key === "311")?.n ?? 0;
  const rent = latestRent(v.rent);

  const noun = kind ?? buildingWord();
  const what = tidy(m.seo_b_what({
    floors: lot.f ? m.seo_b_floors({ count: lot.f, n: count(lot.f) }) : "",
    kind: noun,
    // "a two-family home with 2 homes" says nothing; the count is for apartment buildings.
    homes: lot.u && !/^[AB]/i.test(lot.c ?? "") ? m.seo_b_homes({ count: lot.u, n: count(lot.u) }) : "",
    built: lot.y ? m.seo_b_built({ year: lot.y }) : "",
  }));
  const records = [
    hpd ? m.seo_b_hpd({ count: hpd, n: count(hpd) }) : "",
    dob ? m.seo_b_dob({ count: dob, n: count(dob) }) : "",
    r311 ? m.seo_b_311({ count: r311, n: count(r311) }) : "",
  ].filter(Boolean);
  const a = getLocale() === "en" ? article(what) : kindArticle(noun);
  const owner = lot.o ? prettyOwner(lot.o) : "";
  const description = [
    where ? m.seo_b_lead_where({ name, where, a, what }) : m.seo_b_lead({ name, a, what }),
    // The home report's top headline: the most telling thing the page says about this building.
    v.home?.pool[0]?.title ?? "",
    owner
      ? (v.owner && v.owner.n > 1 ? m.seo_b_owner_more({ count: v.owner.n - 1, owner, n: count(v.owner.n - 1) }) : m.seo_b_owner({ owner })).replace(/\.\.$/, ".")
      : "",
    records.length ? m.seo_b_records({ list: records.join(", ") }) : m.seo_b_records_none(),
    // The tract's rent describes renters nearby, so it is said only for a rental building.
    rent && v.housing === "rental" ? m.seo_b_rent({ rent: usd(rent.v!, rent.m), period: rent.period }) : "",
  ].filter(Boolean).join(" ");

  const path = `/b/${v.bbl}`;
  const id = `${url(site, path)}#place`;
  const residential = lot.u != null && lot.u > 0;
  const type = residential ? (lot.u! >= 3 ? "ApartmentComplex" : "SingleFamilyResidence") : "Place";
  const node: Record<string, unknown> = {
    "@type": type,
    "@id": id,
    name,
    url: url(site, path),
    identifier: { "@type": "PropertyValue", propertyID: "BBL", value: v.bbl },
    address: {
      "@type": "PostalAddress",
      ...(addr ? { streetAddress: addr } : {}),
      addressLocality: locality(place.borough),
      addressRegion: "NY",
      ...(lot.z ? { postalCode: lot.z } : {}),
      addressCountry: "US",
    },
    ...(lot.lat != null && lot.lon != null ? { geo: { "@type": "GeoCoordinates", latitude: lot.lat, longitude: lot.lon } } : {}),
    containedInPlace: place.tract ? { "@id": url(site, `/t/${place.tract}#place`) } : NYC,
  };
  // Units are only claimed for an apartment complex (schema.org numberOfAccommodationUnits).
  if (type === "ApartmentComplex") node.numberOfAccommodationUnits = { "@type": "QuantitativeValue", value: lot.u };
  if (lot.aka && lot.aka.length > 1) node.alternateName = lot.aka.filter((a) => a !== lot.a).map((a) => prettyAddress(a));
  const crumbs = [
    { name: m.seo_nyc(), path: "/" },
    ...(place.nta ? [{ name: place.ntaName ?? place.nta, path: `/n/${place.nta}` }] : []),
    ...(place.tract ? [{ name: tractLabel(place.tractName ?? place.tract), path: `/t/${place.tract}` }] : []),
    { name, path },
  ];
  const ld: Record<string, unknown>[] = [
    { "@type": "WebPage", "@id": url(site, path), url: url(site, path), name: title, inLanguage: getLocale(), about: { "@id": id }, dateModified: v.meta.refreshed },
    node,
    breadcrumbs(site, crumbs),
  ];
  return { title, description, path, image: ogPath("b", v.bbl), imageAlt: m.seo_b_alt({ name }), type: "article", ld: graph(ld) };
}

const KIND_PATH = { tract: "t", nta: "n", zip: "z" } as const;

export function placeName(v: PlaceView) {
  return v.kind === "tract" ? tractLabel(v.name) : v.name;
}

export function placeSeo(site: Site | undefined, v: PlaceView): PageSeo {
  const name = placeName(v);
  const borough = v.parents.find((p) => p.kind === "borough")?.name ?? v.borough ?? null;
  const nta = v.parents.find((p) => p.kind === "nta");
  const title =
    v.kind === "tract" ? m.seo_pl_title_tract({ name, where: [nta?.name, borough].filter(Boolean).join(", ") })
    : v.kind === "nta" ? m.seo_pl_title({ name, where: borough ?? m.seo_nyc() })
    : borough ? m.seo_pl_title({ name, where: borough }) : m.seo_pl_title_alone({ name });
  const rent = latestRent(v.rent);
  const trend = rentTrend(v.rent);
  const top = [...v.events].map((e) => ({ e, n: e.values[e.values.length - 1 - (e.partialYear === e.years[e.years.length - 1] ? 1 : 0)] ?? null })).filter((x) => x.n);
  const hpd = top.find((x) => x.e.ds === "hpd");
  const inNta = v.kind === "tract" && nta;
  const where = [inNta ? nta.name : null, borough].filter(Boolean).join(", ");
  const description = [
    inNta ? m.seo_pl_lead_in({ name, where }) : where ? m.seo_pl_lead_where({ name, where }) : m.seo_pl_lead({ name }),
    rent
      ? trend?.clear
        ? m.seo_pl_rent_trend({ rent: usd(rent.v!, rent.m), period: rent.period, pct: pct(trend.pct), from: trend.from })
        : m.seo_pl_rent({ rent: usd(rent.v!, rent.m), period: rent.period })
      : "",
    hpd?.n ? m.seo_pl_hpd({ count: hpd.n, n: count(hpd.n) }) : "",
    v.lots ? m.seo_pl_lots({ lots: count(v.lots.lots), units: count(v.lots.units) }) : "",
    m.seo_pl_records(),
  ].filter(Boolean).join(" ");

  const path = `/${KIND_PATH[v.kind]}/${v.id}`;
  const id = `${url(site, path)}#place`;
  const parent = v.kind === "tract" && nta ? { "@id": url(site, `/n/${nta.id}#place`) }
    : borough ? { "@type": "AdministrativeArea", name: borough, containedInPlace: NYC } : NYC;
  const node: Record<string, unknown> = {
    "@type": "Place",
    "@id": id,
    name,
    url: url(site, path),
    containedInPlace: parent,
    ...(v.at ? { geo: { "@type": "GeoCoordinates", latitude: v.at[1], longitude: v.at[0] } } : {}),
    identifier: { "@type": "PropertyValue", propertyID: v.kind === "tract" ? "GEOID" : v.kind === "nta" ? "NTA2020" : "ZCTA", value: v.id },
  };
  if (v.kind === "zip") {
    // A ZIP is a Place whose address is the postal code.
    node.address = { "@type": "PostalAddress", postalCode: v.id, addressRegion: "NY", addressCountry: "US", ...(borough ? { addressLocality: locality(borough) } : {}) };
  }
  if (v.kind === "nta" && v.children.length) node.containsPlace = v.children.slice(0, 60).map((c) => ({ "@id": url(site, `/t/${c.id}#place`) }));
  const crumbs = [
    { name: m.seo_nyc(), path: "/" },
    ...(v.kind === "tract" && nta ? [{ name: nta.name, path: `/n/${nta.id}` }] : []),
    { name, path },
  ];
  const ld: Record<string, unknown>[] = [
    { "@type": "WebPage", "@id": url(site, path), url: url(site, path), name: title, inLanguage: getLocale(), about: { "@id": id }, ...(v.rent?.refreshed ? { dateModified: v.rent.refreshed } : {}) },
    node,
    breadcrumbs(site, crumbs),
  ];
  if (v.rent && rent) ld.push(rentDataset(site, v.rent, `${name}${borough ? `, ${borough}` : ""}`, path, id));
  return { title, description, path, image: ogPath(KIND_PATH[v.kind], v.id), imageAlt: m.seo_pl_alt({ name }), ld: graph(ld) };
}
