// Studies: one-off analyses that hold up across many cuts, written up by hand from the hunt's
// numbers. Static data, no fetch. A study stays noindex and unlinked until it is approved
// (`approved: true`), so a draft can be reviewed on staging by its link alone.

import { MYTH_STUDIES, type MythStudy } from "./myth.server";
import { SEASON_STUDIES, type SeasonStudy } from "./season.server";
import { FLOOD_STUDIES, type FloodStudy } from "./flood.server";
import { RENTER_STUDIES } from "./renter.server";
import { MYTH_STUDIES_ES } from "./myth.server.es";
import { RENTER_STUDIES_ES } from "./renter.server.es";
import { FLOOD_STUDIES_ES } from "./flood.server.es";
import type { Locale } from "../../paraglide/runtime.js";

export type Cut = { label: string; sold: number; control?: number };
/** A study around one event (a sale): the rate by month either side of it, against a comparison group. */
export type EventStudy = {
  kind: "event";
  slug: string;
  approved: boolean;
  kicker: string;
  ratio: number;
  title: string;
  lede: string;
  /** Per 1,000 lots each month, months -12..+12 from the event. */
  months: { sold: number[]; control: number[] };
  eventLabel: string;
  peakNote: string;
  soldLabel: string;
  controlLabel: string;
  caption: string;
  /** Year after over year before, for the treated and the comparison buildings. */
  chain: Cut[];
  /** Difference-in-differences ratio per complaint category. */
  categories: Cut[];
  cuts: { label: string; range: string; note: string }[];
  /** Where the event leads: share of buildings with a later outcome, by how much of the pattern they showed. */
  leads?: {
    title: string;
    body: string;
    rows: { label: string; share: number; n: number }[];
    before: string;
    caveat: string;
    /** Plain-language answer to "isn't stabilization permanent?": the legal and illegal ways apartments leave. */
    routes?: { title: string; items: { name: string; body: string }[]; limits: string };
  };
  sure: string;
  notShown: string;
  method: string[];
  datasets: { name: string; id: string }[];
  date: string;
};

export type Study = EventStudy | SeasonStudy | MythStudy | FloodStudy;
export type { MythStudy, SeasonStudy, FloodStudy };

const EVENT_STUDIES: EventStudy[] = [
  {
    kind: "event",
    slug: "building-sales-and-construction",
    approved: false,
    kicker: "Study · Citywide · 2018 to 2022",
    ratio: 6.2,
    title: "When a New York rental building sells, complaints about construction without permits jump within a month.",
    lede: "One in nine bought buildings gets a complaint about work without a permit, after hours or past a stop-work order in the year after the sale. Among buildings that sold a few years later, the same year brought one in 44.",
    months: {
      sold: [
        4.72, 3.45, 3.49, 4.13, 3.17, 3.22, 3.31, 2.99, 2.4, 3.9, 2.27, 2.95, 10.06, 24.03, 28.29, 23.62, 21.35, 22.99,
        19.81, 21.76, 19.68, 18.5, 18.72, 15.73, 14.96,
      ],
      control: [
        2.94, 4.32, 3.57, 3.38, 4.15, 3.99, 3.55, 3.41, 2.53, 3.71, 3.19, 2.89, 3.44, 3.19, 3.6, 2.64, 2.58, 2.25, 2.53,
        3.6, 3.13, 2.72, 3.38, 3.08, 3.05,
      ],
    },
    eventLabel: "The sale",
    peakNote: "28 per 1,000, two months after",
    soldLabel: "Bought buildings",
    controlLabel: "Buildings that sold years later",
    caption:
      "Complaints to the Department of Buildings in five categories (work without a permit, after hours, past a stop-work order, tenant safety, illegal work) per 1,000 buildings, by month from the sale. 22,057 sales of buildings with 3 or more homes, against 36,374 windows of buildings that sold two to four years later.",
    chain: [
      { label: "Building permits filed", sold: 3.8, control: 1.05 },
      { label: "All building complaints", sold: 2.55, control: 1.07 },
      { label: "Building violations (ECB)", sold: 1.77, control: 0.93 },
      { label: "Heat complaints", sold: 1.24, control: 1.09 },
      { label: "Housing violations", sold: 1.19, control: 1.07 },
      { label: "Housing complaints", sold: 1.18, control: 1.06 },
      { label: "Housing court cases", sold: 1.0, control: 1.12 },
      { label: "Evictions", sold: 0.7, control: 0.81 },
    ],
    categories: [
      { label: "Working past a stop-work order", sold: 13.08 },
      { label: "Neighbors not protected", sold: 9.82 },
      { label: "Work without a permit", sold: 7.92 },
      { label: "After-hours work", sold: 6.64 },
      { label: "Tenant safety during work", sold: 6.26 },
      { label: "Illegal work", sold: 5.54 },
      { label: "Debris", sold: 4.71 },
      { label: "Work contrary to plans", sold: 2.26 },
      { label: "Illegal conversion", sold: 1.42 },
    ],
    leads: {
      title: "Where it leads",
      body: "About 3 in 10 buildings with construction complaints in the year after they are bought lose rent-stabilized apartments within two years, against 1 in 6 bought buildings without complaints and 1 in 11 that did not sell. The same buildings also need about 1.5 times more emergency repairs by the city's own crews.",
      rows: [
        { label: "Not yet sold", share: 0.094, n: 2459 },
        { label: "Bought, no complaints", share: 0.156, n: 1181 },
        { label: "Bought, 1 complaint", share: 0.259, n: 81 },
        { label: "Bought, 2 or 3", share: 0.344, n: 64 },
        { label: "Bought, 4 or more", share: 0.297, n: 37 },
      ],
      before:
        "Share of buildings that lost any rent-stabilized apartments from the year before the sale to two years after. In the year before the sale there is no such pattern: 4 to 11% in every group, with no rise.",
      caveat:
        "Counts come from the city's tax bills for buildings listed as stabilized in every year from 2018 to 2024, sales from 2019 to 2022, leaving out buildings whose stabilized count is ever above their apartment count (a known error in the bill scrapes). The buildings stay registered; individual apartments leave the rolls. Buildings that left the rolls entirely are not counted here, and do not show the pattern. The groups with complaints are small (37 to 81 buildings), too small to tell apart: the number of complaints does not clearly matter, whether there were any does.",
      routes: {
        title: "Isn't rent stabilization permanent?",
        items: [
          {
            name: "Tax-break apartments",
            body: "Many apartments are stabilized only because the building took a 421-a or J-51 tax break. When the break ends, they can leave.",
          },
          {
            name: "Combining or gutting apartments",
            body: "Merging two apartments, or rebuilding one from the studs, lets an owner argue it is a new apartment.",
          },
          {
            name: "Condo or co-op conversion, or demolition",
            body: "Apartments can leave when the building is converted or torn down.",
          },
          {
            name: "High rents on vacancy, before June 2019",
            body: "Until the 2019 rent law, a vacant apartment over a rent threshold could leave. Some sales here are from before that law.",
          },
          { name: "Breaking the rules", body: "Some owners stop registering apartments or remove them illegally." },
        ],
        limits:
          "The tax bills show only that the registered count fell, not which route it took, so we matched each loss to other city records. About a quarter of the losses in bought buildings with complaints came with a permit to combine apartments or a major alteration: 9 per 100 buildings, against under 1 for buildings not yet sold. Expiring tax breaks, conversions and demolitions explain almost none. Most losses in every group leave no other trace in open data, and bought buildings with complaints still lose more than twice as often there. After the 2019 rent law, buildings not yet sold lost stabilized apartments at about half the earlier rate. Bought buildings with complaints kept losing them at the same pace, about 3 in 10 within two years.",
      },
    },
    cuts: [
      { label: "Each year", range: "×4.8 to ×10.7", note: "2018 through 2022" },
      { label: "Each borough", range: "×3.6 to ×9.3", note: "Highest in Brooklyn" },
      { label: "Each size", range: "×3.1 to ×11.3", note: "Strongest in 3 to 5 homes" },
      { label: "Real purchases only", range: "×10.3 vs ×1.4", note: "Paid sales vs paper transfers" },
    ],
    sure: "The one pattern of about 670,000 tests that survived every check. Compared against buildings that sold later, so the kind of building that sells is the same on both sides. The top 10 buildings carry 6.5% of the rise, and tenants' own 311 calls about doors, paint and lead rise too.",
    notShown:
      "A complaint is not proof of work: half closed without a violation. The records cannot say who called, or what a buyer meant to do. Landlord networks are drawn from today's registrations, not the day of the sale.",
    method: [
      "Each sale of a building with 3 or more homes from 2018 to 2022 in the Department of Finance's rolling sales is matched to its tax lot. Its comparison is the same kind of building that sold two to four years later, so both groups are buildings that sell.",
      "We count complaints per building in the year before and the year after, and compare the change with the change for the comparison buildings (a difference in differences).",
      "Transfers for no money between related companies are counted apart: they show almost nothing (×1.4 against ×1.3), while paid purchases show ×10.3. A building bought again shows the jump again (×3.8).",
      "Checks that would have killed it and did not: one building or one buyer carrying the rise, bulk complaints on one day, complaints that close for no access, a change in how the city records complaints.",
    ],
    datasets: [
      { name: "DOF rolling sales", id: "w2pb-icbu" },
      { name: "DOB complaints", id: "eabe-havv" },
      { name: "DOB permits", id: "ipu4-2q9a" },
      { name: "DOB NOW permits", id: "rbx6-tga4" },
      { name: "ECB violations", id: "6bgk-3dad" },
      { name: "HPD complaints", id: "ygpa-z7cr" },
      { name: "HPD violations", id: "wvxf-dwi5" },
      { name: "Housing litigation", id: "59kj-x8nc" },
      { name: "Evictions", id: "6z8x-wfk4" },
      { name: "311 requests", id: "erm2-nwe9" },
      { name: "ACRIS deeds", id: "bnx9-e6tj" },
      { name: "PLUTO", id: "64uk-42ks" },
    ],
    date: "2026-11-29",
  },
];

export const STUDIES: Study[] = [...EVENT_STUDIES, ...SEASON_STUDIES, ...MYTH_STUDIES, ...RENTER_STUDIES, ...FLOOD_STUDIES];

/**
 * Each language's copy of the written studies (ADR 0037). Long-form prose stays out of messages: a
 * language keeps whole studies beside the English, with the same shape and figures. A study with no
 * copy in a language (the unlisted drafts) is shown in English.
 */
const COPY: Record<Locale, Study[]> = { en: STUDIES, es: [...MYTH_STUDIES_ES, ...RENTER_STUDIES_ES, ...FLOOD_STUDIES_ES] };

export const studyOf = (slug: string, lang: Locale = "en") =>
  COPY[lang].find((s) => s.slug === slug) ?? STUDIES.find((s) => s.slug === slug) ?? null;
/** The copies a language keeps, for the test that holds them to the English. */
export const studyCopies = (lang: Locale) => COPY[lang];

export const studyPath = (slug: string) => `/s/${slug}`;
