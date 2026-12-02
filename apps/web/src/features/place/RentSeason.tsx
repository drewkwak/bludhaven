// "When's the cheapest time to rent in Astoria?": the call first ("February is the cheapest month to
// rent in Astoria: … about 5% under July and August"), from the cheapest-month study's figures
// (lib/rentSeasons), then when to start looking and what the cheaper months cost in choice. A place
// with too few listings of its own reads its borough's season, and says so.
import * as stylex from "@stylexjs/stylex";
import type { EntityRef } from "@bludhaven/schema";
import type { Places } from "../../lib/data";
import { CITY_SEASON, monthName, seasonHeadline, seasonRead } from "../../lib/rentSeasons";
import { Answer, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

const COLS = "minmax(0,1fr) auto";
const st = stylex.create({ wrap: { whiteSpace: "normal" } });
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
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
      label: msg.pl2_rs_cheapest(),
      sub: read.from === "place" ? msg.pl2_rs_avg_place() : msg.pl2_rs_avg_where({ where: read.where }),
      value: cap(monthName(read.lo)),
    },
    read.hi
      ? { label: msg.pl2_rs_against({ month: monthName(read.hi) }), sub: msg.pl2_rs_priciest(), value: signed(read.gap) }
      : { label: msg.pl2_rs_winter(), sub: msg.pl2_rs_vs_summer(), value: signed(read.gap) },
    ...(read.won != null && read.years
      ? [
          {
            label: msg.pl2_rs_won(),
            // Every full year, the pandemic years included, and January and February against July and
            // August, not the two months above: "14 of 15" under "2010 to 2025 without 2020 and 2021"
            // read as a count that couldn't fit (Ask audit Q6).
            sub: read.from === "city" ? msg.pl2_rs_won_city() : msg.pl2_rs_won_place(),
            value: msg.pl2_n_of({ n: String(read.won), total: String(read.years) }),
          },
        ]
      : []),
    ...(read.from !== "city"
      ? [
          {
            label: msg.pl2_rs_city(),
            sub: msg.pl2_rs_lo_hi({ lo: monthName(CITY_SEASON.lo), hi: monthName(CITY_SEASON.hi) }),
            value: signed(-CITY_SEASON.gap),
          },
        ]
      : []),
  ];
  return (
    <Answer
      label={msg.pl2_rs_label()}
      kick={msg.pl2_rs_kick({ where: read.where })}
      headline={fallback && asked ? `${msg.pl2_rs_fallback({ asked, where: read.where })} ${seasonHeadline(read)}` : seasonHeadline(read)}
      lede={msg.pl2_rs_lede()}
      note={msg.pl2_rs_note()}
      next={
        ask && asked
          ? [
              { label: msg.pl2_rs_expensive({ asked }), go: () => ask(`is ${asked} expensive`) },
              { label: msg.pl2_everything_about({ name: asked }), go: () => ask(`everything about ${asked}`) },
            ]
          : undefined
      }
    >
      <ol {...stylex.props(s.rows)} aria-label={msg.pl2_rs_by_season()}>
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
