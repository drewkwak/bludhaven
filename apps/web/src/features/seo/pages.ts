// Titles, descriptions and schema.org graphs for the entity pages, built from the page's own data.
// Owner names appear only where the page shows them (ADR 0011).
import { count, pct, usd } from "@bludhaven/schema/format";
import { BUILDING_LANES, formatBbl, laneSum, monthIndex, monthOf } from "@bludhaven/schema/building";
import { buildingClass, buildingWord, kindArticle, monthShort, prettyAddress, prettyOwner, rentChange, usdShort } from "../dossier/format";
import { openCounts, partialSale, STAB_STALE_YEARS, stabilized, stabShown } from "../dossier/card";
import type { BuildingView, PlaceView, RentSeries } from "../dossier/types";
import { lotName, tractLabel } from "../dossier/meta";
import { getLocale, localPath } from "../../lib/i18n";
import { article } from "../../lib/article";
import { m } from "../../paraglide/messages.js";
import { graph, type PageSeo, type Site } from "./head";

const START = monthIndex(2010, 1);
const NYC = { "@type": "City", name: "New York", sameAs: "https://www.wikidata.org/wiki/Q60" } as const;
const locality = (borough: string) => (borough === "Manhattan" ? "New York" : borough);
export const ogPath = (kind: "b" | "t" | "n" | "z", id: string) => `/og/${kind}/${id}.png`;
const url = (site: Site | undefined, path: string) => `${site?.origin ?? ""}${localPath(path)}`;
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,]+| (?=,)/g, "").trim();
const cap = (s: string) => s.charAt(0).toLocaleUpperCase(getLocale()) + s.slice(1);

function entityLd(site: Site | undefined, path: string, title: string, node: Record<string, unknown>, crumbs: { name: string; path: string }[], dateModified?: string | null, extra?: Record<string, unknown>) {
  const u = url(site, path);
  const ld: Record<string, unknown>[] = [
    { "@type": "WebPage", "@id": u, url: u, name: title, inLanguage: getLocale(), about: { "@id": `${u}#place` }, ...(dateModified ? { dateModified } : {}) },
    node,
    { "@type": "BreadcrumbList", itemListElement: crumbs.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: url(site, it.path) })) },
    ...(extra ? [extra] : []),
  ];
  return graph(ld);
}

const latestRent = (r: RentSeries | null) => {
  const pts = r?.points.filter((p) => p.v != null) ?? [];
  return pts[pts.length - 1];
};

function rentTrend(r: RentSeries | null) {
  const pts = r?.points.filter((p) => p.v != null) ?? [];
  const last = pts[pts.length - 1];
  const base = pts.find((p) => p.year === 2010) ?? pts.find((p) => p.year === 2014) ?? pts.find((p) => p.year >= 2010);
  if (!last || !base || base === last) return null;
  const ch = rentChange(base, last);
  return ch ? { ...ch, from: base.period, to: last.period } : null;
}

function rentDataset(site: Site | undefined, r: RentSeries, where: string, path: string, placeId: string) {
  const pts = r.points.filter((p) => p.v != null), first = pts[0], last = pts[pts.length - 1];
  return {
    "@type": "Dataset", "@id": `${url(site, path)}#rent`, name: m.seo_ds_name({ where }),
    description: r.baseYear ? m.seo_ds_desc({ where, year: r.baseYear, from: first?.period ?? "", to: last?.period ?? "" }) : m.seo_ds_desc_nominal({ where, from: first?.period ?? "", to: last?.period ?? "" }),
    inLanguage: getLocale(), url: `${url(site, path)}#rent`, isAccessibleForFree: true,
    creator: { "@type": "Organization", name: "U.S. Census Bureau", url: "https://www.census.gov/programs-surveys/acs" },
    isBasedOn: "https://www.census.gov/programs-surveys/acs", variableMeasured: m.seo_ds_measure(),
    measurementTechnique: "American Community Survey 5-year estimates",
    ...(first && last ? { temporalCoverage: `${first.year - 4}/${last.year}` } : {}),
    spatialCoverage: { "@id": placeId }, ...(r.refreshed ? { dateModified: r.refreshed } : {}),
  };
}

export const TITLE_MAX = 60;
const SALE_TITLE_YEARS = 3;
const SALE_MIN_USD = 10_000;
const NOT_IN_DESCRIPTION = /^(subway-|school$|vacate$|stab$|sold$|sale$)/;
const STREET_SHORT: [RegExp, string][] = [
  [/ Street\b/, " St"], [/ Avenue\b/, " Ave"], [/ Boulevard\b/, " Blvd"], [/ Place\b/, " Pl"],
  [/ Road\b/, " Rd"], [/ Parkway\b/, " Pkwy"], [/ Drive\b/, " Dr"],
];

export function buildingTitle(name: string, borough: string, zip: string | null, hook: string | null) {
  const full = `${name}, ${borough}${zip ? ` NY ${zip}` : ""}`;
  if (!hook) return full;
  const short = STREET_SHORT.reduce((a, [re, to]) => a.replace(re, to), name);
  const tries = [full, `${short}, ${borough}${zip ? ` NY ${zip}` : ""}`, ...(zip ? [`${short}, ${borough} ${zip}`] : []), `${short}, ${borough}`];
  return tries.map((t) => `${t}: ${hook}`).find((t) => t.length <= TITLE_MAX) ?? full;
}

function saleOf(v: BuildingView) {
  const d = v.lastDeed;
  if (!d || d.part || d.lots !== 1 || d.usd < SALE_MIN_USD || partialSale(d.usd, v.lot.u) || v.housing === "coop" || v.housing === "condo") return null;
  const year = Number(d.d.slice(0, 4));
  return { usd: d.usd, year, month: monthIndex(year, Number(d.d.slice(5, 7))) };
}

function buildingFacts(v: BuildingView, end: number) {
  const { lot } = v, year = Number(v.meta.refreshed.slice(0, 4)) || monthOf(end).year;
  const st = stabilized(lot);
  return {
    open: openCounts(lot, v.openViol?.open).all,
    vacate: !!v.home?.pool.some((h) => h.key === "vacate" && h.tag === "right now"),
    stab: st && st.last.units > 0 && year - st.last.year <= STAB_STALE_YEARS ? { n: stabShown(st.last.units, lot.u), year: st.last.year } : null,
    sold: saleOf(v), landmark: !!v.status?.landmark?.landmark, year,
  };
}

type Facts = ReturnType<typeof buildingFacts>;
function titleHook(f: Facts, viol: number, r311: number): string | null {
  if (f.vacate) return m.seo_b_t_vacate();
  if (f.open) return m.seo_b_t_open({ count: f.open, n: count(f.open) });
  if (f.stab) return m.seo_b_t_stab({ count: f.stab.n, n: count(f.stab.n) });
  if (f.sold && f.year - f.sold.year <= SALE_TITLE_YEARS) return m.seo_b_t_sold({ year: f.sold.year, usd: usdShort(f.sold.usd) });
  if (f.landmark) return m.seo_b_t_landmark();
  if (viol) return m.seo_b_t_viol({ count: viol, n: count(viol) });
  return r311 ? m.seo_b_t_311({ count: r311, n: count(r311) }) : null;
}

export function buildingSeo(site: Site | undefined, v: BuildingView): PageSeo {
  const { lot, place } = v, addr = prettyAddress(lot.a);
  const name = lotName(v.status) || (addr ?? `Tax lot ${formatBbl(v.bbl)}`);
  const where = place.ntaName ?? place.borough, kind = buildingClass(lot.c);
  const lastM = monthOf(Math.max(...v.meta.lanes.map((l) => l.last ?? 0), START));
  const end = monthIndex(lastM.year, lastM.month);
  const counts = BUILDING_LANES.map((l) => ({ l, n: laneSum(lot.e[l.key], START, end) })).filter((x) => x.n > 0);
  const hpd = counts.find((x) => x.l.key === "hpdviol")?.n ?? 0;
  const dob = (counts.find((x) => x.l.key === "dobviol")?.n ?? 0) + (counts.find((x) => x.l.key === "ecb")?.n ?? 0);
  const r311 = counts.find((x) => x.l.key === "311")?.n ?? 0;
  const rent = latestRent(v.rent), f = buildingFacts(v, end);
  const title = buildingTitle(name, place.borough, lot.z, titleHook(f, hpd + dob, r311));
  const noun = kind ?? buildingWord();
  const what = tidy(m.seo_b_what({
    floors: lot.f ? m.seo_b_floors({ count: lot.f, n: count(lot.f) }) : "", kind: noun,
    homes: lot.u && !/^[AB]/i.test(lot.c ?? "") ? m.seo_b_homes({ count: lot.u, n: count(lot.u) }) : "",
    built: lot.y ? m.seo_b_built({ year: lot.y }) : "",
  }));
  const records = [hpd ? m.seo_b_hpd({ count: hpd, n: count(hpd) }) : "", dob ? m.seo_b_dob({ count: dob, n: count(dob) }) : "", r311 ? m.seo_b_311({ count: r311, n: count(r311) }) : ""].filter(Boolean);
  const facts = [
    f.vacate ? m.seo_b_f_vacate() : "", f.open ? m.seo_b_f_open({ count: f.open, n: count(f.open) }) : "",
    f.stab ? m.seo_b_f_stab({ count: f.stab.n, n: count(f.stab.n), year: f.stab.year }) : "",
    f.sold ? m.seo_b_f_sold({ month: monthShort(f.sold.month), usd: usdShort(f.sold.usd) }) : "",
  ].filter(Boolean).map((x) => m.seo_b_facts({ list: cap(x) }));
  const headline = v.home?.pool.find((h) => !NOT_IN_DESCRIPTION.test(h.key))?.title ?? "";
  const a = getLocale() === "en" ? article(what) : kindArticle(noun), owner = lot.o ? prettyOwner(lot.o) : "";
  const description = [
    where ? m.seo_b_lead_where({ name, where, a, what }) : m.seo_b_lead({ name, a, what }), ...facts, headline,
    owner ? (v.owner && v.owner.n > 1 ? m.seo_b_owner_more({ count: v.owner.n - 1, owner, n: count(v.owner.n - 1) }) : m.seo_b_owner({ owner })).replace(/\.\.$/, ".") : "",
    records.length ? m.seo_b_records({ list: records.join(", ") }) : m.seo_b_records_none(),
    rent && v.housing === "rental" ? m.seo_b_rent({ rent: usd(rent.v!, rent.m), period: rent.period }) : "",
  ].filter(Boolean).join(" ");

  const path = `/b/${v.bbl}`, type = lot.u != null && lot.u > 0 ? (lot.u >= 3 ? "ApartmentComplex" : "SingleFamilyResidence") : "Place";
  const node: Record<string, unknown> = {
    "@type": type, "@id": `${url(site, path)}#place`, name, url: url(site, path),
    identifier: { "@type": "PropertyValue", propertyID: "BBL", value: v.bbl },
    address: { "@type": "PostalAddress", ...(addr ? { streetAddress: addr } : {}), addressLocality: locality(place.borough), addressRegion: "NY", ...(lot.z ? { postalCode: lot.z } : {}), addressCountry: "US" },
    ...(lot.lat != null && lot.lon != null ? { geo: { "@type": "GeoCoordinates", latitude: lot.lat, longitude: lot.lon } } : {}),
    containedInPlace: place.tract ? { "@id": url(site, `/t/${place.tract}#place`) } : NYC,
    ...(type === "ApartmentComplex" ? { numberOfAccommodationUnits: { "@type": "QuantitativeValue", value: lot.u } } : {}),
    ...(lot.aka && lot.aka.length > 1 ? { alternateName: lot.aka.filter((x) => x !== lot.a).map((x) => prettyAddress(x)) } : {}),
  };
  const crumbs = [
    { name: m.seo_nyc(), path: "/" },
    ...(place.nta ? [{ name: place.ntaName ?? place.nta, path: `/n/${place.nta}` }] : []),
    ...(place.tract ? [{ name: tractLabel(place.tractName ?? place.tract), path: `/t/${place.tract}` }] : []),
    { name, path },
  ];
  return { title, description, path, image: ogPath("b", v.bbl), imageAlt: m.seo_b_alt({ name }), type: "article", ld: entityLd(site, path, title, node, crumbs, v.meta.refreshed) };
}

const KIND_PATH = { tract: "t", nta: "n", zip: "z" } as const;
export const placeName = (v: PlaceView) => (v.kind === "tract" ? tractLabel(v.name) : v.name);

export function placeSeo(site: Site | undefined, v: PlaceView): PageSeo {
  const name = placeName(v), borough = v.parents.find((p) => p.kind === "borough")?.name ?? v.borough ?? null, nta = v.parents.find((p) => p.kind === "nta");
  const title = v.kind === "tract" ? m.seo_pl_title_tract({ name, where: [nta?.name, borough].filter(Boolean).join(", ") })
    : v.kind === "nta" ? m.seo_pl_title({ name, where: borough ?? m.seo_nyc() })
    : borough ? m.seo_pl_title({ name, where: borough }) : m.seo_pl_title_alone({ name });
  const rent = latestRent(v.rent), trend = rentTrend(v.rent);
  const hpd = v.events.map((e) => ({ e, n: e.values[e.values.length - 1 - (e.partialYear === e.years[e.years.length - 1] ? 1 : 0)] ?? null })).find((x) => x.n && x.e.ds === "hpd");
  const inNta = v.kind === "tract" && nta, where = [inNta ? nta.name : null, borough].filter(Boolean).join(", ");
  const description = [
    inNta ? m.seo_pl_lead_in({ name, where }) : where ? m.seo_pl_lead_where({ name, where }) : m.seo_pl_lead({ name }),
    rent ? (trend?.clear ? m.seo_pl_rent_trend({ rent: usd(rent.v!, rent.m), period: rent.period, pct: pct(trend.pct), from: trend.from }) : m.seo_pl_rent({ rent: usd(rent.v!, rent.m), period: rent.period })) : "",
    hpd?.n ? m.seo_pl_hpd({ count: hpd.n, n: count(hpd.n) }) : "",
    v.lots ? m.seo_pl_lots({ lots: count(v.lots.lots), units: count(v.lots.units) }) : "",
    m.seo_pl_records(),
  ].filter(Boolean).join(" ");

  const path = `/${KIND_PATH[v.kind]}/${v.id}`, id = `${url(site, path)}#place`;
  const parent = v.kind === "tract" && nta ? { "@id": url(site, `/n/${nta.id}#place`) } : borough ? { "@type": "AdministrativeArea", name: borough, containedInPlace: NYC } : NYC;
  const node: Record<string, unknown> = {
    "@type": "Place", "@id": id, name, url: url(site, path), containedInPlace: parent,
    ...(v.at ? { geo: { "@type": "GeoCoordinates", latitude: v.at[1], longitude: v.at[0] } } : {}),
    identifier: { "@type": "PropertyValue", propertyID: v.kind === "tract" ? "GEOID" : v.kind === "nta" ? "NTA2020" : "ZCTA", value: v.id },
    ...(v.kind === "zip" ? { address: { "@type": "PostalAddress", postalCode: v.id, addressRegion: "NY", addressCountry: "US", ...(borough ? { addressLocality: locality(borough) } : {}) } } : {}),
    ...(v.kind === "nta" && v.children.length ? { containsPlace: v.children.slice(0, 60).map((c) => ({ "@id": url(site, `/t/${c.id}#place`) })) } : {}),
  };
  const crumbs = [{ name: m.seo_nyc(), path: "/" }, ...(v.kind === "tract" && nta ? [{ name: nta.name, path: `/n/${nta.id}` }] : []), { name, path }];
  const extra = v.rent && rent ? rentDataset(site, v.rent, `${name}${borough ? `, ${borough}` : ""}`, path, id) : undefined;
  return { title, description, path, image: ogPath(KIND_PATH[v.kind], v.id), imageAlt: m.seo_pl_alt({ name }), ld: entityLd(site, path, title, node, crumbs, v.rent?.refreshed, extra) };
}
