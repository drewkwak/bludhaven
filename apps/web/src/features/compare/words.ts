// The compare page's words that come from data keys: preset measures and groups, place kinds, school
// levels. The data keeps its English names (they key the page's logic and the search); these give each
// one in the page's language.
import { m } from "../../paraglide/messages.js";

const MEASURE: Record<string, () => string> = {
  hpdviol: m.side_cmp_m_hpdviol,
  "hpdviol:C": m.side_cmp_m_hpdviol_c,
  hpdcomp: m.side_cmp_m_hpdcomp,
  heat: m.side_cmp_m_heat,
  dobviol: m.side_cmp_m_dobviol,
  ecb: m.side_cmp_m_ecb,
  bedbugs: m.side_cmp_m_bedbugs,
  evict: m.side_cmp_m_evict,
  litig: m.side_cmp_m_litig,
  sales: m.side_cmp_m_sales,
  felony: m.side_cmp_m_felony,
  nypd: m.side_cmp_m_nypd,
  shootings: m.side_cmp_m_shootings,
  arrests: m.side_cmp_m_arrests,
  crashes: m.side_cmp_m_crashes,
  peds: m.side_cmp_m_peds,
  killed: m.side_cmp_m_killed,
  noise: m.side_cmp_m_noise,
  rats: m.side_cmp_m_rats,
  restaurants: m.side_cmp_m_restaurants,
  trees: m.side_cmp_m_trees,
  childcare: m.side_cmp_m_childcare,
};
/** A preset measure's label; one the page has no words for keeps the catalog's. */
export const measureLabel = (def: { id: string; label: string }) => MEASURE[def.id]?.() ?? def.label;

const GROUP: Record<string, () => string> = {
  "The building": m.side_cmp_sec_building,
  Tenancy: m.side_cmp_sec_tenancy,
  Safety: m.side_cmp_sec_safety,
  Streets: m.side_cmp_sec_streets,
  "Getting around": m.side_cmp_sec_around,
  "Flood risk": m.side_cmp_sec_flood,
};
/** A section's title, by its English name (which keys the verdict's tally). */
export const groupTitle = (title: string) => GROUP[title]?.() ?? title;

const PRESET: Record<string, () => string> = { home: m.side_cmp_preset_home };
export const presetTitle = (p: { id: string; title: string }) => PRESET[p.id]?.() ?? p.title;

/** Lowercases the first letter for use mid-sentence; a label that opens with an acronym ("HPD violations") keeps its case. */
export const lowerFirst = (x: string) => (/^[A-Z0-9]{2,}/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));
export const upperFirst = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
