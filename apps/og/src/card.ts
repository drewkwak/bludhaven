// What a share card says, from the same page data the web Worker renders: a kicker, the title, where
// it is, up to three figures and one small chart. Pure, so it is tested without fonts or wasm.
// Owner names never appear on a card (ADR 0011 covers pages; a card travels further).
import { count, usd } from "@bludhaven/schema/format";
import {
  formatBbl,
  laneSum,
  monthIndex,
  monthOf,
} from "@bludhaven/schema/building";
import {
  buildingClass,
  prettyAddress,
  rentChange,
} from "../../web/src/features/dossier/format";
import type {
  BuildingView,
  PlaceView,
} from "../../web/src/features/dossier/types";
import type { Finding } from "@bludhaven/schema/finding";
import {
  headline,
  KIND_WORDS,
  shortMonth,
  times,
} from "../../web/src/features/findings/words";

export interface Card {
  kicker: string;
  title: string;
  where: string;
  stats: { value: string; label: string }[];
  /** One bar per year; null where there is no value. */
  chart: {
    values: (number | null)[];
    caption: string;
    ramp: "count" | "amount";
  } | null;
}

const START = 2010;

export function buildingCard(v: BuildingView): Card {
  const { lot, place } = v;
  const last = monthOf(
    Math.max(...v.meta.lanes.map((l) => l.last ?? 0), monthIndex(START, 1)),
  );
  const years = Array.from(
    { length: last.year - START + 1 },
    (_, i) => START + i,
  );
  const perYear = (key: string) =>
    years.map((y) => laneSum(lot.e[key], monthIndex(y, 1), monthIndex(y, 12)));
  const hpd = perYear("hpdviol");
  const all = years.map((y) =>
    Object.entries(lot.e)
      .filter(([k]) => !k.includes(":") && !k.includes("."))
      .reduce(
        (n, [, p]) => n + laneSum(p, monthIndex(y, 1), monthIndex(y, 12)),
        0,
      ),
  );
  const useHpd = hpd.some((n) => n > 0);
  const series = useHpd ? hpd : all;
  const total = series.reduce((a, b) => a + b, 0);
  const rent = v.rent?.points.filter((p) => p.v != null).at(-1);
  const stats: Card["stats"] = [];
  if (lot.u)
    stats.push({ value: count(lot.u), label: lot.u === 1 ? "home" : "homes" });
  else if (lot.y) stats.push({ value: String(lot.y), label: "built" });
  stats.push({
    value: count(total),
    label: useHpd ? `HPD violations since ${START}` : `records since ${START}`,
  });
  if (rent)
    stats.push({
      value: usd(rent.v!, rent.m),
      label: `tract median rent, ${rent.period}`,
    });
  const kind = buildingClass(lot.c);
  return {
    kicker: `Building · BBL ${formatBbl(v.bbl)}`,
    title: prettyAddress(lot.a) ?? `Tax lot ${formatBbl(v.bbl)}`,
    where: [
      kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : null,
      place.ntaName,
      `${place.borough}${lot.z ? ` ${lot.z}` : ""}`,
    ]
      .filter(Boolean)
      .join(" · "),
    stats,
    chart: total
      ? {
          values: series,
          caption: `${useHpd ? "HPD violations" : "Public records"} by year, ${START}–${String(last.year).slice(2)}`,
          ramp: "count",
        }
      : null,
  };
}

const KIND = {
  tract: "Census tract",
  nta: "Neighborhood",
  zip: "ZIP code",
} as const;

export function placeCard(v: PlaceView): Card {
  const name =
    v.kind === "tract" ? v.name.replace("Census tract", "Tract") : v.name;
  const borough =
    v.parents.find((p) => p.kind === "borough")?.name ?? v.borough ?? null;
  const nta = v.parents.find((p) => p.kind === "nta")?.name;
  const pts = v.rent?.points ?? [];
  const known = pts.filter((p) => p.v != null);
  const rent = known.at(-1);
  const first = known.find((p) => p.year >= START) ?? known[0];
  const hpd = v.events.find((e) => e.ds === "hpd");
  const hpdLast = hpd
    ? hpd.values[
        hpd.values.length - 1 - (hpd.partialYear === hpd.years.at(-1) ? 1 : 0)
      ]
    : null;
  const stats: Card["stats"] = [];
  if (rent)
    stats.push({
      value: usd(rent.v!, rent.m),
      label: `median rent, ${rent.period}`,
    });
  // A change is stated only when it is clear of the combined margin of error, as on the page.
  const ch = rent && first && first !== rent ? rentChange(first, rent) : null;
  if (ch?.clear)
    stats.push({
      value: `${ch.pct >= 0 ? "+" : "−"}${Math.abs(ch.pct).toFixed(0)}%`,
      label: `since ${first!.period}, after inflation`,
    });
  if (hpdLast)
    stats.push({ value: count(hpdLast), label: "HPD violations a year" });
  else if (v.lots) stats.push({ value: count(v.lots.units), label: "homes" });
  const series = pts.filter((p) => p.year >= START);
  return {
    kicker: `${KIND[v.kind]} · ${v.id}`,
    title: name,
    where: [v.kind === "tract" ? nta : null, borough ?? "New York City"]
      .filter(Boolean)
      .join(" · "),
    stats: stats.slice(0, 3),
    chart: series.some((p) => p.v != null)
      ? {
          values: series.map((p) => p.v),
          caption: `Median rent, ${series[0]!.period} to ${series.at(-1)!.period}${v.rent?.baseYear ? `, ${v.rent.baseYear} dollars` : ""}`,
          ramp: "amount",
        }
      : null,
  };
}

/** A finding's card: what moved, by how much, where, and that it held on months it was not found in. */
export function findingCard(f: Finding): Card {
  const stats: Card["stats"] = [
    {
      value: times(f.ratio),
      label:
        f.kind === "anomaly"
          ? "the usual share of the city"
          : f.kind === "changepoint"
            ? "the earlier share of the city"
            : "the earlier citywide level",
    },
  ];
  stats.push({
    value: count(f.observed),
    label: `records, ${shortMonth(f.from)} to ${shortMonth(f.to)}`,
  });
  if (f.kind !== "data_change")
    stats.push({ value: "Held", label: "in months it was not found in" });
  return {
    kicker: `Finding · ${f.place}`,
    title: headline(f),
    where: `${KIND_WORDS[f.kind]}${f.since ? ` since ${shortMonth(f.since)}` : ""} · not why it happened`,
    stats,
    chart:
      f.months.length > 1
        ? {
            values: f.months.map((m) => m[1]),
            caption: `${f.label} by month, ${shortMonth(f.months[0]![0])} to ${shortMonth(f.months.at(-1)![0])}`,
            ramp: "count",
          }
        : null,
  };
}

export const DEFAULT_CARD: Card = {
  kicker: "New York City · public data",
  title: "Every block, every building, on the record",
  where:
    "Rent with its margin of error, and housing code, building, 311 and crime records",
  stats: [],
  chart: null,
};
