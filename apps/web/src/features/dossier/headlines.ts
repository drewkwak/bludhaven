// The home report's headlines (direction A, Nov 30): the few things about one home a person living
// there is least likely to know, each in one plain sentence with a link to the records behind it.
// Every fact the page already has becomes a scored candidate; the page shows the top ones. Pure, so
// the ranking is tested without a page.
//
// Scores are on one scale: what someone should act on now (open hazards, rats this season) above
// what to know before signing (a flood zone, a tower going up next door, stabilized apartments lost)
// above good news and curiosities. A tone says which way the fact cuts for someone living there.
import { count } from "@bludhaven/schema/format";
import { laneSum, type Lot } from "@bludhaven/schema/building";
import type { OpenViolation } from "./openviol";
import type { PlanNear, NetworkRecord } from "./types";
import type { SaleWatch } from "./afterSale";
import { femaRank, stormRank, STORMS } from "../compare/flood";
import { HEAT_CAT, heatSeasons, seasonOf } from "../../lib/heatSeason";
import { monthOf } from "@bludhaven/schema/building";

export type Tone = "worse" | "typical" | "better";

export interface Headline {
  key: string;
  tone: Tone;
  /** A short tag above the sentence: "right now", "flood", "sun". */
  tag: string;
  title: string;
  body: string;
  /** Where the records behind it are: a lane on this page, a section, or another page. */
  href: string;
  go: string;
  score: number;
}

/** What the home report knows about one lot. Everything but the lot is optional: a build without a set leaves its headline out. */
export interface HomeFacts {
  bbl: string;
  lot: Lot;
  /** Last month with data (months since 2000-01). */
  end: number;
  open?: { all: number; c: number } | null;
  worst?: OpenViolation[] | null;
  /** Rat inspections over the last 36 months. */
  rat?: { n: number; rats: number; lastRats: number | null } | null;
  bed?: { m: number; units: number } | null;
  stab?: {
    first: { year: number; units: number };
    last: { year: number; units: number };
    peak: { year: number; units: number };
  } | null;
  planned?: PlanNear | null;
  sale?: SaleWatch | null;
  flood?: { fema: string | null; storm: (number | null)[] | null } | null;
  school?: { name: string; ela?: [number, number | null]; math?: [number, number | null] } | null;
  station?: { name: string; routes: string; m: number } | null;
  network?: { n: number; units: number; record?: NetworkRecord | null } | null;
  /** Direct sun on the shortest day, once the 3D worker has it: top and ground floor hours, and hours the sun is up. */
  sun?: { top: number; ground: number; up: number } | null;
}

const MON = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const when = (m: number, end: number) => {
  const x = monthOf(m);
  if (m === end) return "this month";
  if (end - m === 1) return "last month";
  return `in ${MON[x.month - 1]} ${x.year}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
/** Walking minutes at 80 m a minute, straight-line distance stretched by a quarter for streets. */
export const walkMin = (m: number) => Math.max(1, Math.round((m * 1.25) / 80));
const half = (h: number) => {
  const r = Math.round(h * 2) / 2;
  return r % 1 ? `${Math.floor(r) || ""}½` : String(r);
};

/** Ordered sentence words for HPD's order text: what the violation is about, for the headline. */
function hazardTopic(
  worst: OpenViolation[] | null | undefined,
): "hot water" | "heat" | "fire" | "lead" | "mold" | null {
  const c = (worst ?? []).filter((w) => w.cls === "C").map((w) => w.text.toLowerCase());
  if (c.some((t) => /hot water/.test(t))) return "hot water";
  if (c.some((t) => /\bheat|heating/.test(t))) return "heat";
  if (c.some((t) => /lead/.test(t))) return "lead";
  if (c.some((t) => /mold/.test(t))) return "mold";
  if (c.some((t) => /fire|smoke detector|carbon monoxide/.test(t))) return "fire";
  return null;
}

const TOPIC = {
  "hot water": "no hot water",
  heat: "no heat",
  fire: "a fire safety hazard",
  lead: "lead paint",
  mold: "mold",
} as const;

/** Every candidate this home has, unsorted. */
export function candidates(f: HomeFacts): Headline[] {
  const out: Headline[] = [];
  const { lot, bbl, end } = f;
  const homes = lot.u ?? 0;
  const b = (h: string) => `/b/${bbl}${h}`;

  // Hazards open right now.
  const c = f.open?.c ?? 0;
  if (c > 0) {
    const topic = hazardTopic(f.worst);
    const recent = (f.worst ?? []).filter(
      (w) => w.cls === "C" && w.issued && Date.now() - Date.parse(w.issued) < 62 * 864e5,
    ).length;
    out.push({
      key: "hazard",
      tone: "worse",
      tag: "right now",
      title: topic
        ? c === 1
          ? `An immediately hazardous violation is open here: ${TOPIC[topic]}.`
          : `${count(c)} immediately hazardous violations are open here, including ${TOPIC[topic]}.`
        : `${plural(c, "immediately hazardous violation")} ${c === 1 ? "is" : "are"} still open here.`,
      body: `The city's housing inspectors found ${c === 1 ? "it" : "them"} and the landlord hasn't fixed ${c === 1 ? "it" : "them"} yet${recent ? `; ${count(recent)} issued in the last two months` : ""}. ${count(f.open!.all)} violations are open in all.`,
      href: b("#card"),
      go: `See the ${count(f.open!.all)} open violations`,
      score: 92 + Math.min(c, 10) + (topic ? 4 : 0),
    });
  }

  // Heat complaints: the last full heat season, per home.
  const hp = lot.e[HEAT_CAT];
  if (hp?.length) {
    const cur = seasonOf(end);
    const last = (cur ?? monthOf(end).year - 1) - (cur != null ? 1 : 0);
    const h = heatSeasons(hp, last - 2, end);
    const full = h.seasons.find((s) => s.start === last);
    const now = cur != null ? h.seasons.find((s) => s.start === cur) : undefined;
    const n = full?.n ?? 0;
    const per100 = homes ? (n * 100) / homes : n;
    if (n >= 3 && per100 >= 5) {
      out.push({
        key: "heat",
        tone: "worse",
        tag: "winter heat",
        title: `Tenants made ${plural(n, "heat or hot-water complaint")} last winter.`,
        body: `${per100 >= 20 ? "That's a lot for a building this size" : "About one for every " + Math.max(2, Math.round(100 / per100)) + " homes"}${now?.n ? `, and ${count(now.n)} so far this winter` : ""}. Landlords must keep apartments at 68°F by day from October to May.`,
        href: b("#lane-hpdcomp"),
        go: "See the complaints by month",
        score: 70 + Math.min(per100, 40) / 2,
      });
    }
  }

  // Rats.
  if (f.rat && f.rat.rats > 0 && f.rat.lastRats != null) {
    const ago = end - f.rat.lastRats;
    out.push({
      key: "rats",
      tone: "worse",
      tag: "pests",
      title: `Rats were found on ${count(f.rat.rats)} of the last ${plural(f.rat.n, "inspection")}, most recently ${when(f.rat.lastRats, end)}.`,
      body: f.bed?.units
        ? `And ${plural(f.bed.units, "apartment")} reported bedbugs in the owner's last yearly filing.`
        : "From the Health Department's inspections of this lot over three years.",
      href: b("#lane-rodent"),
      go: "See the inspections",
      score: ago <= 6 ? 84 : ago <= 18 ? 64 : 48,
    });
  } else if (f.bed && f.bed.units > 0 && homes) {
    const share = f.bed.units / homes;
    out.push({
      key: "bedbugs",
      tone: "worse",
      tag: "pests",
      title: `${plural(f.bed.units, "apartment")} reported bedbugs in the owner's last yearly filing.`,
      body: `Owners must report bedbugs to the city every year; this filing was ${when(f.bed.m, end)}.`,
      href: b("#lane-bedbug"),
      go: "See the filings",
      score: 50 + Math.min(share * 200, 20),
    });
  }

  // Rent stabilization: what was lost, or that it's there.
  if (f.stab) {
    const { peak, last } = f.stab;
    const lost = peak.units - last.units;
    const shown = homes ? Math.min(last.units, homes) : last.units;
    if (lost >= 5 && last.units <= peak.units * 0.8) {
      out.push({
        key: "stab-lost",
        tone: "worse",
        tag: "rent",
        title:
          last.units === 0
            ? `This building had ${plural(peak.units, "rent-stabilized apartment")} in ${peak.year}. The latest tax bill lists none.`
            : `This building has lost ${plural(lost, "rent-stabilized apartment")} since ${peak.year}.`,
        body: `${count(peak.units)} on the ${peak.year} tax bill, ${count(last.units)} on the ${last.year} bill. If you live here, ask the state for your apartment's rent history to see whether it should still be stabilized.`,
        href: b("#stabilized"),
        go: "See it year by year",
        score: 80 + Math.min(lost / Math.max(peak.units, 1), 1) * 10,
      });
    } else if (last.units > 0 && homes >= 6) {
      const most = shown >= homes * 0.9;
      out.push({
        key: "stab",
        tone: "better",
        tag: "rent",
        title:
          shown >= homes
            ? "Every apartment here is rent-stabilized."
            : most
              ? "Nearly every apartment here is rent-stabilized."
              : shown >= homes / 2
                ? "Most apartments here are rent-stabilized."
                : `${plural(shown, "apartment")} here ${shown === 1 ? "is" : "are"} rent-stabilized.`,
        body: `${count(shown)} of ${count(homes)} homes on the ${last.year} tax bill. If yours is one, your rent can only rise by what the city's Rent Guidelines Board allows each year, and you can ask the state for its rent history for free.`,
        href: b("#stabilized"),
        go: "How to check yours",
        score: 56 + (shown / homes) * 10,
      });
    }
  }

  // A sale in the last two years, when stabilized apartments were on the bill.
  if (f.sale) {
    out.push({
      key: "sale",
      tone: "typical",
      tag: "new owner",
      title: `The building sold ${f.sale.ago <= 1 ? "last month" : `${f.sale.ago} months ago`}.`,
      body: `In similar rent-stabilized buildings, about ${Math.round(f.sale.odds * 10)} in 10 lost stabilized apartments within two years of a sale${f.sale.construction ? `; ${plural(f.sale.construction, "construction complaint")} came in since this one sold` : ""}.`,
      href: b("#sold"),
      go: "What to watch for",
      score: 74,
    });
  }

  // A tower going up next door.
  if (f.planned && f.planned.distM <= 250) {
    const p = f.planned;
    out.push({
      key: "planned",
      tone: "typical",
      tag: "next door",
      title: `A ${count(p.stories)}-story building is ${p.status === "permitted" ? "permitted" : "approved"} ${count(p.distM)} m to the ${p.side}.`,
      body: "Expect construction nearby, and check what it would do to your light.",
      href: b("#sunlight"),
      go: "See what it would take",
      score: 86 - p.distM / 10,
    });
  }

  // Flooding.
  if (f.flood) {
    const r = femaRank(f.flood.fema);
    const sr = stormRank(f.flood.storm);
    if (r <= 1) {
      out.push({
        key: "flood",
        tone: "worse",
        tag: "flood",
        title:
          r === 0
            ? "This building is in FEMA's coastal high-hazard flood zone."
            : "This building is in the 100-year floodplain.",
        body: "A 1% chance of flooding in any year. Renters' insurance doesn't cover floods; a separate flood policy does.",
        href: `/compare?e=lot:${bbl}&at=flood`,
        go: "See the flood maps",
        score: 82,
      });
    } else if (sr != null && sr <= 1) {
      out.push({
        key: "storm",
        tone: "worse",
        tag: "flood",
        title: `The street here floods in ${STORMS[sr]}.`,
        body: `${r === 2 ? "It's also in the 500-year floodplain. " : "FEMA's map doesn't show it, because FEMA maps the sea, not rain. "}Basement and ground-floor apartments flood first.`,
        href: `/compare?e=lot:${bbl}&at=flood`,
        go: "See the flood maps",
        score: 72,
      });
    }
  }

  // Sun on the shortest day.
  if (f.sun && f.sun.up > 0) {
    const { top, ground, up } = f.sun;
    if (top >= up * 0.75) {
      out.push({
        key: "sun",
        tone: "better",
        tag: "sun",
        title: "Sunny even on the shortest day of the year.",
        body: `About ${half(top)} hours of direct sun on the top floor on December 21${ground < top - 0.5 ? `, ${half(ground)} on the ground floor` : ""}, of ${half(up)} hours of daylight.`,
        href: b("#sunlight"),
        go: "See the sun hour by hour",
        score: 46,
      });
    } else if (top < 2) {
      out.push({
        key: "sun",
        tone: "worse",
        tag: "sun",
        title:
          top < 0.5
            ? "Almost no direct sun reaches this building in winter."
            : `Under ${top < 1 ? "an hour" : "2 hours"} of direct sun in winter, even on the top floor.`,
        body: `On December 21 the buildings around it block the sun for most of the ${half(up)} hours it's up.`,
        href: b("#sunlight"),
        go: "See the sun hour by hour",
        score: 66,
      });
    }
  }

  // The landlord's record across its buildings.
  const rec = f.network?.record;
  if (rec?.ranked && rec.pct != null && f.network!.n >= 3) {
    if (rec.pct >= 80)
      out.push({
        key: "landlord",
        tone: "worse",
        tag: "landlord",
        title: `The landlord's ${count(f.network!.n)} buildings get more violations than ${rec.pct}% of big landlords'.`,
        body: `${count(rec.violations)} housing-code violations across ${count(rec.homes)} homes in three years.`,
        href: b("#network"),
        go: "See the landlord's buildings",
        score: 60 + (rec.pct - 80) / 2,
      });
    else if (rec.pct <= 15)
      out.push({
        key: "landlord",
        tone: "better",
        tag: "landlord",
        title: `The landlord's buildings get fewer violations than ${100 - rec.pct}% of big landlords'.`,
        body: `${count(f.network!.n)} buildings and ${count(f.network!.units)} homes under one network of owners.`,
        href: b("#network"),
        go: "See the landlord's buildings",
        score: 38,
      });
  }

  // The zoned elementary school, when DOE's scores clear similar schools on both.
  const s = f.school;
  if (s?.ela && s.math && s.ela[1] != null && s.math[1] != null) {
    const up = s.ela[0] - s.ela[1] >= 0.1 && s.math[0] - s.math[1] >= 0.1;
    const down = s.ela[1] - s.ela[0] >= 0.1 && s.math[1] - s.math[0] >= 0.1;
    if (up || down)
      out.push({
        key: "school",
        tone: up ? "better" : "typical",
        tag: "school",
        title: `Zoned for ${s.name}, ${up ? "above" : "below"} similar schools in reading and math.`,
        body: "From the Department of Education's latest School Quality Report, against schools that serve similar students.",
        href: `/compare?e=lot:${bbl}&at=schools`,
        go: "See the school zones",
        score: up ? 36 : 40,
      });
  }

  // How old it is, when it's older than the subway (1904) or the five-borough city (1898).
  if (lot.y && lot.y >= 1700 && lot.y < 1904) {
    out.push({
      key: "age",
      tone: "typical",
      tag: "history",
      title:
        lot.y < 1898
          ? `Built in ${lot.y}, before the five boroughs were one city.`
          : `Built in ${lot.y}, before the first subway opened.`,
      body: `${monthOf(end).year - lot.y} years old, by the city's tax lot file. Old buildings can hide lead paint and old wiring; ask what's been redone.`,
      href: b("#facts"),
      go: "See the tax lot facts",
      score: 34,
    });
  }

  // A quiet record is news too.
  const recent = laneSum(lot.e.hpdviol, end - 11, end) + laneSum(lot.e.hpdcomp, end - 11, end);
  if (homes >= 3 && recent === 0 && !f.open?.all) {
    out.push({
      key: "quiet",
      tone: "better",
      tag: "record",
      title: "No housing complaints or violations here in the last year.",
      body: "Tenants filed nothing with the city's housing agency and inspectors found nothing open. A quiet record isn't a guarantee; ask current tenants.",
      href: b("#strip"),
      go: "See every record",
      score: 44,
    });
  }
  return out;
}

/**
 * The headlines to show, best first: at most `n`, no more than `maxWorse` of them bad news, and one
 * piece of good news kept when there is any, so a page never reads as a list of alarms alone.
 */
export function homeHeadlines(f: HomeFacts, n = 6, maxWorse = 4): Headline[] {
  const all = candidates(f).sort((a, b) => b.score - a.score);
  const out: Headline[] = [];
  let worse = 0;
  for (const h of all) {
    if (out.length >= n) break;
    if (h.tone === "worse") {
      if (worse >= maxWorse) continue;
      worse++;
    }
    out.push(h);
  }
  const good = all.find((h) => h.tone === "better");
  if (good && !out.includes(good)) {
    if (out.length >= n) out.pop();
    out.push(good);
  }
  return out;
}
