// "Anti-Asian hate crimes", "hate crimes in Queens": the hate crimes NYPD confirmed, counted by
// precinct (the precincts set's `hate` counts, lib/hate). The city's count year by year, the
// precincts with the most over the last three full years with their rate beside, the place asked
// about when one is named, and every motive when none is. Counts only: no victims, suspects or places.
import * as stylex from "@stylexjs/stylex";
import { acsValue, count, type EntityRef } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { loadAcs } from "../../lib/rates";
import { useAnswerMap } from "../../lib/answerPaint";
import { precinctName, type PrecinctSet } from "../../lib/precincts";
import { byMotive, cityByYear, hateYears, keysOf, motiveLabel, precinctsOf, rankHate } from "../../lib/hate";
import { Answer, num, Rail, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

const RECENT = 3;
const SHOWN = 10;
const COLS = "minmax(0,1fr) 112px";

/** The tracts of the place asked about: a borough's by county, a neighborhood's by the place list. */
function tractsOf(at: readonly EntityRef[], set: PrecinctSet, places: Places | undefined): string[] {
  const all = Object.keys(set.tract_pct);
  return at.flatMap((e) =>
    e.kind === "borough"
      ? all.filter((g) => g.startsWith(e.id))
      : e.kind === "tract"
        ? [e.id]
        : e.kind === "nta"
          ? all.filter((g) => places?.tract[g]?.[1] === e.id)
          : [],
  );
}

export function HateCrimes({
  bias,
  at,
  boot,
  places,
  ask,
}: {
  bias?: string;
  at: EntityRef[];
  boot: Boot;
  places: Places | undefined;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const [m, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, "precincts"), loadAcs(boot)]);
    if (!m?.files?.set || !acs) return null;
    const set = await pubJson<PrecinctSet>(m.files.set);
    if (!set.counts.hate) return null;
    const { years, last } = hateYears(set);
    if (last == null) return null;
    const keys = keysOf(set, bias);
    const labels = set.cat_labels?.hate ?? {};
    const full = years.filter((y) => y <= last);
    const city = cityByYear(set, keys, full);
    const partial = years.includes(last + 1) ? cityByYear(set, keys, [last + 1])[0] : undefined;
    const recent = full.slice(-RECENT);
    const residents = (g: string) => acsValue(acs, acs.tract[g], "population").e;
    const rows = rankHate(set, residents, keys, recent);
    // The place asked about: its precincts, whatever their count.
    const near = at.length ? precinctsOf(set, tractsOf(at, set, places)) : [];
    const local = near.length ? rankHate(set, residents, keys, recent, 0).filter((r) => near.includes(r.id)) : [];
    // Most first, as the city's list is; a precinct with none is last.
    const mine = [...local.map((r) => r.id), ...near.filter((id) => !local.some((r) => r.id === id))];
    const motives = bias
      ? []
      : byMotive(set, last)
          .slice(0, 8)
          .map((x) => ({ ...x, label: motiveLabel(labels[x.key] ?? x.key) }));
    const peak = city.reduce((a, b) => (b.n > a.n ? b : a), city[0]!);
    // The map: each tract in its precinct's count over the recent years.
    const n = new Map(rankHate(set, residents, keys, recent, 1).map((r) => [r.id, r.n]));
    const tracts: Record<string, number> = {};
    for (const [g, p] of Object.entries(set.tract_pct)) if (n.has(p)) tracts[g] = n.get(p)!;
    return {
      keys,
      last,
      city,
      partial,
      recent,
      rows,
      local,
      mine,
      motives,
      peak,
      tracts,
      cityScale: railScale(city.map((x) => x.n)),
      rowScale: railScale(rows.map((r) => r.n)),
      motiveScale: railScale(motives.map((x) => x.n)),
    };
  }, [bias, at.map((e) => `${e.kind}:${e.id}`).join(), !!places]).data;

  const what = bias ? msg.hate_bias({ bias }) : msg.hate_all();
  const span = d ? `${d.recent[0]}–${d.recent[d.recent.length - 1]}` : "";
  useAnswerMap(
    d?.rows.length
      ? {
          kind: "areas",
          level: "tract",
          values: d.tracts,
          over: true,
          title: msg.hate_map_title({ what }),
          unit: msg.hate_map_unit({ span }),
          high: msg.hate_map_high(),
          low: msg.pl2_fewer(),
        }
      : null,
    [d, what],
  );
  const now = d?.city[d.city.length - 1];
  const before = d?.city[d.city.length - 2];
  const placeName =
    at[0]?.kind === "borough"
      ? places?.borough[at[0].id]?.[0]
      : at[0]?.kind === "nta"
        ? places?.nta[at[0].id]?.[0]
        : undefined;
  return (
    <Answer
      label={msg.hate_label()}
      kick={msg.hate_kick({ what })}
      headline={
        d && now
          ? msg.hate_headline({
              what,
              n: count(now.n),
              year: String(now.year),
              dir: !before ? "none" : now.n > before.n ? "up" : now.n < before.n ? "down" : "same",
              prev: before ? count(before.n) : "",
              prevYear: before ? String(before.year) : "",
              peak: count(d.peak.n),
              peakYear: String(d.peak.year),
            })
          : ""
      }
      lede={
        d === undefined
          ? msg.hate_reading()
          : d === null
            ? msg.hate_unpublished()
            : !d.keys.length
              ? msg.hate_no_motive({ what })
              : d.partial
                ? msg.hate_partial({ n: count(d.partial.n), year: String(d.partial.year) })
                : msg.hate_lede()
      }
      note={d ? msg.hate_note() : undefined}
      next={
        d && ask
          ? bias
            ? [{ label: msg.hate_every_motive(), go: () => ask("hate crimes") }]
            : [
                { label: msg.hate_asian(), go: () => ask("anti-Asian hate crimes") },
                { label: msg.hate_jewish(), go: () => ask("antisemitic hate crimes") },
              ]
          : undefined
      }
    >
      {d && d.keys.length ? (
        <>
          {d.mine.length ? (
            <>
              <h3 {...stylex.props(st.h3)}>
                <span>{msg.hate_here({ place: placeName ?? msg.hate_the_place() })}</span>
                <span>{span}</span>
              </h3>
              <ol {...stylex.props(s.rows, st.gap)}>
                {d.mine.map((id) => {
                  const r = d.local.find((x) => x.id === id);
                  return (
                    <li key={id} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name, s.strong)}>{precinctName(id)}</span>
                        <span {...stylex.props(s.sub)}>
                          {r ? msg.hate_row_rate({ rate: num(r.per100k) }) : msg.hate_none_here()}
                        </span>
                      </span>
                      <span {...stylex.props(s.val, s.strong)}>{count(r?.n ?? 0)}</span>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : null}
          <h3 {...stylex.props(st.h3)}>
            <span>{msg.hate_city_years()}</span>
            <span>{msg.hate_full_years()}</span>
          </h3>
          <ol {...stylex.props(s.rows, st.gap)}>
            {[...d.city].reverse().map((r) => {
              const top = r.year === d.peak.year;
              return (
                <li key={r.year} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.name, top && s.strong)}>{r.year}</span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, top && s.strong)}>{count(r.n)}</span>
                    <Rail
                      scale={d.cityScale}
                      value={r.n}
                      strong={top}
                      title={msg.hate_rail({ n: count(r.n), year: String(r.year) })}
                    />
                  </span>
                </li>
              );
            })}
          </ol>
          {d.rows.length ? (
            <>
              <h3 {...stylex.props(st.h3)}>
                <span>{msg.hate_precincts()}</span>
                <span>{span}</span>
              </h3>
              <ol {...stylex.props(s.rows, st.gap)}>
                {d.rows.slice(0, SHOWN).map((r, i) => (
                  <li key={r.id} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                    <span {...stylex.props(s.who)}>
                      <span {...stylex.props(s.name, i === 0 && s.strong)}>{precinctName(r.id)}</span>
                      <span {...stylex.props(s.sub)}>{msg.hate_row_rate({ rate: num(r.per100k) })}</span>
                    </span>
                    <span {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val, i === 0 && s.strong)}>{count(r.n)}</span>
                      <Rail
                        scale={d.rowScale}
                        value={r.n}
                        strong={i === 0}
                        title={msg.hate_rail_precinct({ n: count(r.n), span })}
                      />
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {d.motives.length ? (
            <>
              <h3 {...stylex.props(st.h3)}>
                <span>{msg.hate_motives()}</span>
                <span>{String(d.last)}</span>
              </h3>
              <ol {...stylex.props(s.rows)}>
                {d.motives.map((x, i) => (
                  <li key={x.key} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{x.label}</span>
                    <span {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val, i === 0 && s.strong)}>{count(x.n)}</span>
                      <Rail
                        scale={d.motiveScale}
                        value={x.n}
                        strong={i === 0}
                        title={msg.hate_rail({ n: count(x.n), year: String(d.last) })}
                      />
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}

const st = stylex.create({
  h3: {
    marginTop: "12px",
    marginBottom: "6px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
  },
  gap: { marginBottom: "4px" },
});
