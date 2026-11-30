// "When's the cheapest time to rent in Astoria?": the call first ("February is the cheapest month to
// rent in Astoria: … about 5% under July and August"), from the cheapest-month study's figures
// (lib/rentSeasons), then when to start looking and what the cheaper months cost in choice. A place
// with too few listings of its own reads its borough's season, and says so.
import * as stylex from "@stylexjs/stylex";
import type { EntityRef } from "@bludhaven/schema";
import type { Places } from "../../lib/data";
import { CITY_SEASON, monthName, seasonHeadline, seasonRead } from "../../lib/rentSeasons";
import { Answer, s } from "./Answer";

const COLS = "minmax(0,1fr) auto";
const st = stylex.create({ wrap: { whiteSpace: "normal" } });
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;

export function RentSeason({
  at,
  q,
  places,
  ask,
}: {
  at: EntityRef[];
  q?: string;
  places: Places | undefined;
  ask?: (q: string) => void;
}) {
  const ntas = at.filter((e) => e.kind === "nta").map((e) => e.id);
  const names = ntas.map((id) => places?.nta[id]?.[0] ?? id);
  const boro =
    at[0]?.kind === "borough" ? places?.borough[at[0].id]?.[0] : ntas[0] ? places?.nta[ntas[0]]?.[1] : undefined;
  const asked = names.length ? names[0]!.replace(/\s*\(.*\)$/, "") : at[0]?.kind === "borough" ? boro : undefined;
  const read = seasonRead(names, boro, q);
  const fallback = asked && read.from !== "place" && asked !== read.where;
  const rows: { label: string; sub: string; value: string }[] = [
    {
      label: "Cheapest month",
      sub: read.from === "place" ? "on average, 2010 to 2025" : `${read.where}, on average`,
      value: monthName(read.lo),
    },
    read.hi
      ? { label: `Against ${monthName(read.hi)}`, sub: "the priciest month", value: signed(read.gap) }
      : { label: "January and February", sub: "against July and August", value: signed(read.gap) },
    ...(read.won != null && read.years
      ? [
          {
            label: "Years winter came in cheaper",
            // Every full year, the pandemic years included, and January and February against July and
            // August, not the two months above: "14 of 15" under "2010 to 2025 without 2020 and 2021"
            // read as a count that couldn't fit (Ask audit Q6).
            sub: read.from === "city" ? "January and February against July and August, every full year 2011 to 2025" : "January and February against July and August, each year on record",
            value: `${read.won} of ${read.years}`,
          },
        ]
      : []),
    ...(read.from !== "city"
      ? [
          {
            label: "New York City",
            sub: `${monthName(CITY_SEASON.lo)} against ${monthName(CITY_SEASON.hi)}`,
            value: signed(-CITY_SEASON.gap),
          },
        ]
      : []),
  ];
  return (
    <Answer
      label="Cheapest time to rent"
      kick={`Season · ${read.where} · asking rents by month · 2010 to 2025`}
      headline={`${fallback ? `${asked} has too few listings to show its own season, so this is ${read.where}'s. ` : ""}${seasonHeadline(read)}`}
      lede="If you can, start looking in October or November. Rents are already falling, and landlords cut more asking rents in October than in any other month, about one listing in five. The catch with winter is choice: about a third fewer apartments are listed than in July and August."
      note="These are asking rents for listed apartments, each month against its own yearly trend, leaving out the pandemic years 2020 and 2021. They aren't signed leases: a free month in winter doesn't show here. Bigger apartments come up in summer, so part of the gap is which apartments are listed. Source: StreetEasy."
      next={
        ask && asked
          ? [
              { label: `Is ${asked} expensive?`, go: () => ask(`is ${asked} expensive`) },
              { label: `Everything about ${asked}`, go: () => ask(`everything about ${asked}`) },
            ]
          : undefined
      }
    >
      <ol {...stylex.props(s.rows)} aria-label="Rent by season">
        {rows.map((x) => (
          <li key={x.label} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name)}>{x.label}</span>
              <span {...stylex.props(s.sub, st.wrap)}>{x.sub}</span>
            </span>
            <span {...stylex.props(s.val, s.strong)}>{x.value}</span>
          </li>
        ))}
      </ol>
    </Answer>
  );
}
