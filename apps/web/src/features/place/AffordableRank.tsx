// "Cheapest neighborhoods near Midtown with low crime" (usefulness Q17): neighborhoods by median
// gross rent (ACS 5-year, in today's dollars), kept to those within reach of the place the question
// names and, when it asks for safety, at or below the city's typical felony rate per resident.
// Felonies stay beside each row on a rail against every neighborhood. Rows map the place.
import * as stylex from "@stylexjs/stylex";
import { NO_VALUE, CubeFlag, type LayerId } from "@bludhaven/schema";
import { affordable, radiusKm, type AffordIn } from "../../lib/affordable";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { parseQuestion } from "../../lib/parse";
import { railScale } from "../../lib/rail";
import { loadAcs, ratesPer } from "../../lib/rates";
import { pubJson } from "../../lib/pub";
import { commuteMinutes, decodeTransit, nearestStations, tripMinutes, type TransitFile } from "../../lib/transit";
import { LINE_WALK_MIN, lineAsked, lineStations, walkToLine } from "../../lib/subwayLine";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 72px 88px";
const COLS_RENT = "20px minmax(0,1fr) 72px";
const NEAR_KM = 6;
/** "Near" by subway: a scheduled weekday-morning trip this long or shorter, door to door. */
const NEAR_MIN = 30;
const BOROUGHS = ["Manhattan", "Brooklyn", "Queens", "Bronx", "Staten Island"];
const pcs = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

export function AffordableRank({ q = "", boot, places, nav, ask }: { q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const parsed = places ? parseQuestion(q, places).place : undefined;
  const borough = parsed?.kind === "borough" ? BOROUGHS.find((b) => parsed.name.toLowerCase().includes(b.toLowerCase())) : undefined;
  // "Near the L train" (QA-129): neighborhoods a short walk from one of the line's stations.
  const line = lineAsked(q);
  // Median rent covers every apartment; a question about one size gets told so.
  const size = /\b(\d) ?(?:-? ?bed(?:room)?s?|br)\b|\bstudios?\b/i.exec(q);
  const near = !line && parsed && parsed.kind !== "borough" && /\b(near|close to|around|by|within|commute|walk)\b/i.test(q) ? parsed : undefined;
  const asked = radiusKm(q);
  const radius = asked ?? NEAR_KM;
  const within = commuteMinutes(q) ?? NEAR_MIN;
  const safe = /\b(crime|safe\w*|dangerous|felon\w*)\b/i.test(q);
  const still = /\b(still|anymore|any more|left|remain\w*)\b/i.test(q);
  const d = useAsync(async () => {
    const rent = await loadManifest(boot.root, boot.datasets, "rent");
    const e = rent?.cubes["acs5_nta.nta.2020"];
    const path = e?.series["real-all"] ?? e?.series.nominal;
    if (!e || !path || !places) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const y = cube.years[cube.years.length - 1]!;
    const sc = e.scale ?? 1;
    const rows: AffordIn[] = ids.flatMap((id, i) => {
      const p = places.nta[id];
      const v = y.value[i]!;
      return p && v !== NO_VALUE ? [{ id, rent: v * sc, capped: !!(y.flags[i]! & CubeFlag.topCoded), x: p[2], y: p[3], borough: p[1] }] : [];
    });
    let crime = new Map<string, number>();
    const [acs, nypd] = await Promise.all([loadAcs(boot), loadManifest(boot.root, boot.datasets, "nypd")]);
    const ef = acs && nypd ? await eventFrame(nypd, 9999, "felony", undefined, "nta") : undefined;
    if (acs && ef?.level === "nta") {
      const counts = ef.frame.ids.flatMap((id, i) => { const v = ef.frame.areas[i]!.value; return v == null ? [] : [{ id, v }]; });
      crime = new Map(ratesPer(acs, "nta", "residents", counts).map((r) => [r.id, r.v]));
    }
    // Each neighborhood's real change since the last non-overlapping 5-year period, so "still" is answered.
    const y0 = cube.years.find((x) => x.year === y.year - 5) ?? (cube.years[0]!.year < y.year ? cube.years[0] : undefined);
    const change = new Map<string, number>();
    if (y0) ids.forEach((id, i) => { const a = y0.value[i]!, b = y.value[i]!; if (a !== NO_VALUE && b !== NO_VALUE && a > 0) change.set(id, (b / a - 1) * 100); });
    const ch = [...change.values()].sort((a, b) => a - b);
    // Near by subway, when the transit set is published and the question gives no distance: the
    // scheduled weekday-morning trip from each neighborhood's center to the place, door to door.
    let minutes: Map<string, number> | undefined;
    let lineFound = false;
    if (line) {
      const tm = await loadManifest(boot.root, boot.datasets, "transit");
      const tf = tm?.files?.matrix ? await pubJson<TransitFile>(tm.files.matrix).catch(() => null) : null;
      const stops = tf ? lineStations(tf.stations, line) : [];
      if (tf && stops.length) {
        lineFound = true;
        // A neighborhood is near the line when any part of it is (QA-133: Bushwick's center is far from
        // the L, its tracts along Wyckoff aren't): the shortest walk from any of its tracts' centers.
        const near = new Map<string, number>();
        for (const [, tr] of Object.entries(places.tract)) {
          const w = walkToLine(stops, [tr[3], tr[4]], tf.walk_m_per_min);
          if (w && w.minutes < (near.get(tr[1]) ?? Infinity)) near.set(tr[1], w.minutes);
        }
        for (const r of rows) if (!near.has(r.id)) { const w = walkToLine(stops, [r.x, r.y], tf.walk_m_per_min); if (w) near.set(r.id, w.minutes); }
        minutes = near;
      }
    } else if (near && asked == null) {
      const tm = await loadManifest(boot.root, boot.datasets, "transit");
      const tf = tm?.files?.matrix ? await pubJson<TransitFile>(tm.files.matrix).catch(() => null) : null;
      if (tf) {
        const t = decodeTransit(tf);
        const ends = nearestStations(t, near.center);
        minutes = new Map(rows.map((r) => [r.id, tripMinutes(t, [r.x, r.y], near.center, ends).minutes]));
      }
    }
    const out = affordable(rows, crime.size ? crime : new Map(rows.map((r) => [r.id, 0])), { near: near?.center, radius, minutes, within: line ? LINE_WALK_MIN : within, borough, safe: safe && crime.size > 0 });
    return { ...out, byTransit: !!minutes && !line, byLine: line && lineFound ? line : undefined, change, typicalChange: ch.length ? ch[ch.length >> 1] : undefined, period0: y0 ? e.periods?.[String(y0.year)] ?? String(y0.year) : undefined, shared: y0 ? Math.max(0, 5 - (y.year - y0.year)) : 0, hasCrime: crime.size > 0, period: rent!.cubes["acs5_nta.nta.2020"]!.periods?.[String(y.year)] ?? String(y.year), crimePeriod: ef?.period, scale: railScale([...crime.values()]) };
  }, [q, !!places]).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) => nav({ layers: ["rent" as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined }, { push: true });
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  // The map shows the neighborhoods the answer kept, by their rent (QA-89), not citywide rent change.
  const hover = useRowHover();
  useAnswerMap(d?.rows.length ? {
    kind: "areas", level: "nta", values: Object.fromEntries(d.rows.map((r) => [r.id, Math.round(r.rent)])),
    title: `Median gross rent${borough ? `, ${borough}` : ""}`, unit: `a month in today's dollars, ${d.period}, the neighborhoods this answer kept`, high: "dearer", low: "cheaper",
  } : null, [d, borough]);
  const top = shown[0];
  const scope = d?.byLine ? `within a ${LINE_WALK_MIN}-minute walk of ${/^[AEFLMNRS]/.test(d.byLine) ? "an" : "a"} ${d.byLine} train station` : line && d ? `in the city (the subway stations aren't published yet, so this isn't kept to the ${line} train)` : near && d?.byTransit ? `within ${within} minutes of ${near.name} by subway` : near ? `within ${radius % 1 ? radius.toFixed(1) : radius} km of ${near.name}` : borough ? `in ${borough === "Bronx" ? "the Bronx" : borough}` : "in the city";
  const headline = top && d ? (
    <>{name(top.id)} is the cheapest neighborhood {scope}{safe && d.hasCrime ? " with crime at or below the city's typical rate" : ""}: {usd(top.rent)} a month{top.min != null ? `, ${Math.round(top.min)} minutes ${d.byLine ? "on foot from the train" : "away"}` : ""}{d.hasCrime ? `, ${num(top.crime)} felonies per 1,000 residents` : ""}{still && d.change.has(top.id) && d.period0 ? `; up ${pcs(d.change.get(top.id)!)} after inflation since ${d.period0}, against ${pcs(d.typicalChange ?? 0)} for the typical neighborhood` : ""}.</>
  ) : undefined;
  return (
    <Answer
      label="Cheapest neighborhoods"
      kick={`Rank · median rent${d?.hasCrime ? " · felonies per 1,000 residents" : ""} · neighborhoods${d ? ` · ${d.period}` : ""}`}
      headline={headline ?? `Cheapest neighborhoods ${scope}`}
      lede={d === undefined ? "Reading rents, crime and the census…" : d === null ? "Neighborhood rents aren't published yet."
        : !d.rows.length ? `No neighborhood ${scope} meets every condition. ${d.byLine ? "Try another line, or a neighborhood near it." : d.byTransit ? `Try a longer trip ("within ${within + 15} minutes").` : 'Try a wider radius ("within 10 km").'}`
        : `Median gross rent, today's dollars, cheapest first: ${d.rows.length} of ${d.considered} neighborhoods ${scope}${safe && d.hasCrime ? `, at or below ${num(d.cityCrime)} felonies per 1,000` : ""}.${d.byTransit ? " Time: weekday-morning subway trip from the center, door to door." : d.byLine ? ` Walk to the nearest ${d.byLine} station.` : near ? " Straight-line distance from the center." : ""}${size ? ` All apartment sizes, not only ${size[1] ? `${size[1]}-bedrooms` : "studios"}.` : ""}`}
      note={d ? `${d.period0 ? `Each row's change is its median rent after inflation since ${d.period0}${d.shared ? `, the earliest neighborhood survey on file (the two share ${d.shared === 1 ? "a year" : `${d.shared} years`}, so the change is understated)` : ", the last 5-year survey that shares no year with this one"}. ` : ""}${d.hasCrime ? `Felonies are NYPD complaints, ${d.crimePeriod ?? "latest year"}, per resident, so places with many visitors read high. ` : "Crime per resident needs the census set, which isn't published yet, so this ranks rent only. "}${d.byTransit || d.byLine ? "Walk: 1.3× straight line at 80 m/min. No buses or late-night service. " : ""}A median is the middle apartment: half rent for less. Rents at the survey's cap ($3,500+) sort last.` : undefined}
      next={top && ask ? [
        { label: `Map ${name(top.id)}`, go: () => go(top.id) },
        { label: "Safest neighborhoods", go: () => ask("safest neighborhoods for families") },
        near && d?.byTransit ? { label: `Wider: within ${within + 15} minutes`, go: () => ask(`cheapest neighborhoods within ${within + 15} minutes of ${near.name} with low crime`) }
          : near ? { label: "Wider: within 10 km", go: () => ask(`cheapest neighborhoods within 10 km of ${near.name} with low crime`) } : { label: "Near Midtown", go: () => ask("cheapest neighborhoods near Midtown with low crime") },
      ] : undefined}
    >
      {shown.length && d ? (
        <>
          {/* The two numbers each row carries, named once above them (QA r41). */}
          {d.hasCrime ? (
            <div aria-hidden="true" {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
              <span />
              <span />
              <span {...stylex.props(s.sub, s.val)}>Rent</span>
              <span {...stylex.props(s.sub, s.val)}>Felonies / 1,000</span>
            </div>
          ) : null}
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: d.hasCrime ? COLS : COLS_RENT }}>
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>{[r.borough, r.min != null ? `${Math.round(r.min)} min ${d.byLine ? `walk to the ${d.byLine}` : "by subway"}` : r.km != null ? `${num(r.km)} km` : null, d.change.has(r.id) && d.period0 ? `${pcs(d.change.get(r.id)!)} since ${d.period0}` : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{usd(r.rent)}{r.capped ? "+" : ""}</span>
                  {d.hasCrime ? (
                    <span {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val)}>{num(r.crime)}</span>
                      <Rail scale={d.scale} value={r.crime} strong={i === 0} title={`${num(r.crime)} felonies per 1,000 residents, more than ${r.crimePct}% of neighborhoods`} />
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ol>
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(["rent", "nypd", "nypd.felony"])} lead={`Before you look in ${name(top.id)}:`} /> : null}
        </>
      ) : null}
    </Answer>
  );
}
