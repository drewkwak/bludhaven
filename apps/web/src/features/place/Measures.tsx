// Several measures in one place (ADR 0028). The stage shows one small map per measure over the
// place's tracts, all in the same frame so the same block sits in the same spot in each, and below
// them a line per measure over time, each indexed to its first year. The panel lists the measures
// (add one, remove one) and says for every pair, in plain words, whether they show up in the same
// tracts, or that there is too little to tell. Nothing here says one thing causes another.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useState } from "react";
import { ink } from "@bludhaven/ui/tokens/ink";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { MeasureRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import {
  canonical,
  defOf,
  indexed,
  jumpAt,
  vsCity,
  lower,
  MAX_MEASURES,
  moved,
  pairsOf,
  loadPickable,
  refKey,
  relateQuery,
  type MeasureSeries,
  type Pair,
} from "../../lib/measures";
import { loadMeasures } from "../../lib/measuresLoad";
import { placeShapes, type Shapes } from "../../lib/placeShapes";
import { parseFocus, tractsIn } from "../../lib/stats";
import type { Nav } from "../shell/Workspace";
import { Answer, s as as } from "./Answer";
import { People } from "./People";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

// Light-dark pairs (tokens/ink): drawn on the server, right in either theme.
const P = ink;
/** One color per measure, from the palette's own hues; every line is also labeled by name and number. */
export const SERIES = [P.overlay, P.change[6]!, P.change[0]!, P.amount[5]!] as const;
const RAMP = P.count;

const rateText = (x: number) =>
  x >= 100 ? Math.round(x).toLocaleString("en-US") : x >= 10 ? x.toFixed(0) : x.toFixed(1);

/** The place, its tracts and every measure's numbers, loaded once and shared by stage and panel. */
function useMeasures(boot: Boot, places: Places | undefined, focusId: string | undefined, given: readonly MeasureRef[]) {
  const pick = useAsync(loadPickable, []).data;
  // Each dataset as the one measure it stands for here ("bedbugs" → units with bedbugs), so the maps,
  // the cards and the list always name the same thing; nothing loads until that is known.
  const refs = useMemo(() => (pick ? given.map((r) => canonical(r, pick)) : []), [pick, given.map(refKey).join(",")]);
  const focus = parseFocus(focusId, places);
  const tracts = useMemo(() => (focus && places ? [...tractsIn(focus, places)].sort() : []), [focus?.id, places]);
  const keys = refs.map(refKey).join(",");
  // The borough's tracts too, so a card can say how the pair goes across the whole borough.
  const wide = useMemo(
    () =>
      focus?.kind === "nta" && places && focus.boroughId
        ? { name: focus.borough, tracts: [...tractsIn({ kind: "borough", id: focus.boroughId }, places)] }
        : undefined,
    [focus?.id, places],
  );
  const data = useAsync(tracts.length && refs.length ? () => loadMeasures(boot, refs, tracts, wide) : null, [
    keys,
    tracts.length,
    tracts[0],
    wide?.name,
  ]).data;
  const geo = boot.datasets.geo?.tiles?.["tract-2020"];
  const shapes = useAsync(geo && focus?.bbox ? () => placeShapes(geo, focus.bbox!, new Set(tracts)) : null, [
    focus?.id,
    tracts.length,
  ]).data;
  const series = data?.map((m, i) => (m ? { m, i } : null)).filter((x): x is { m: MeasureSeries; i: number } => !!x);
  const name = focus?.name.replace(/\s*\(.*\)$/, "") ?? msg.pl2_this_place();
  return { refs, focus, name, tracts, series, missing: data ? refs.filter((_, i) => !data[i]) : [], shapes, loading: focusId ? !places || (!!focus && !data) : false };
}

/** Classes within the place: zero is the floor; the rest split into even shares of the tracts with some. */
function classer(m: MeasureSeries) {
  const vals = m.tracts
    .map((x) => x.rate)
    .filter((v): v is number => v != null && v > 0)
    .sort((a, b) => a - b);
  const n = RAMP.length - 1;
  const cuts =
    vals.length >= n ? Array.from({ length: n - 1 }, (_, i) => vals[Math.floor((vals.length * (i + 1)) / n)]!) : [];
  return (v: number | null) =>
    v == null
      ? P.noData
      : v <= 0
        ? RAMP[0]!
        : cuts.length
          ? RAMP[1 + cuts.filter((c) => v >= c).length]!
          : RAMP[Math.min(n, 4)]!;
}

function SmallMap({
  shapes,
  m,
  no,
  hot,
  setHot,
  tractName,
}: {
  shapes: Shapes;
  m: MeasureSeries;
  no: number;
  hot: string | null;
  setHot: (id: string | null) => void;
  tractName: (id: string) => string;
}) {
  const fill = useMemo(() => classer(m), [m]);
  const by = useMemo(() => new Map(m.tracts.map((x) => [x.id, x])), [m]);
  const h = hot ? by.get(hot) : undefined;
  const hereRate = avg(m.here.slice(-3)),
    cityRate = avg(m.city.slice(-3));
  const uid = `mm${no}`;
  return (
    <figure {...stylex.props(s.map)}>
      <figcaption {...stylex.props(s.mapHead)}>
        <span {...stylex.props(s.badge)} style={{ borderColor: SERIES[no - 1] }}>
          {no}
        </span>
        <span {...stylex.props(s.mapName)}>{m.def.label}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${shapes.w} ${shapes.h}`}
        role="img"
        aria-label={msg.pl2_ms_map_aria({ label: m.def.label })}
        {...stylex.props(s.svg)}
        onMouseLeave={() => setHot(null)}
      >
        <defs>
          {shapes.clips.map((c, i) => (
            <clipPath key={i} id={`${uid}c${i}`}>
              <rect x={c.x - 0.5} y={c.y - 0.5} width={c.s + 1} height={c.s + 1} />
            </clipPath>
          ))}
        </defs>
        {shapes.parts.map((p, i) => (
          <path
            key={i}
            d={p.d}
            clipPath={`url(#${uid}c${p.clip})`}
            fill={fill(by.get(p.id)?.rate ?? null)}
            stroke={P.water}
            strokeWidth={0.8}
            onMouseEnter={() => setHot(p.id)}
            onClick={() => setHot(p.id)}
          >
            <title>{by.get(p.id)?.rate != null ? msg.pl2_ms_tract_rate({ tract: tractName(p.id), rate: rateText(by.get(p.id)!.rate!), per: m.def.per }) : msg.pl2_ms_tract_few({ tract: tractName(p.id) })}</title>
          </path>
        ))}
        {hot
          ? shapes.parts
              .filter((p) => p.id === hot)
              .map((p, i) => (
                <path
                  key={`h${i}`}
                  d={p.d}
                  clipPath={`url(#${uid}c${p.clip})`}
                  fill="none"
                  stroke={P.selection}
                  strokeWidth={2}
                  pointerEvents="none"
                />
              ))
          : null}
      </svg>
      <div {...stylex.props(s.mapFoot)}>
        {/* Against the city first: the measures count per homes or per residents, so their raw rates
            don't compare with each other, but "2× the city" does (QA-98). */}
        {h ? (
          <span>
            {(([x, y]) => <>{x}<b {...stylex.props(s.big)}>{h.rate != null ? vsCity(h.rate, cityRate) || rateText(h.rate) : "–"}</b>{y}</>)(msg.pl2_ms_in_tract({ value: MARK, tract: tractName(h.id) }).split(MARK))}
          </span>
        ) : (
          <span>
            <b {...stylex.props(s.big)}>{vsCity(hereRate, cityRate) || rateText(hereRate)}</b>
          </span>
        )}
        <span {...stylex.props(s.dim)}>
          {msg.pl2_ms_rate_city({ rate: rateText(h?.rate ?? hereRate), per: m.def.per, city: rateText(cityRate) })}
        </span>
      </div>
    </figure>
  );
}

/** Stands in for the bold figure, so its sentence stays one message and splits around it. */
const MARK = "\u0001";
/** "a, b and c" in the page's language. */
const and = (xs: string[]) => new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(xs);

/** A line's end label: the measure's name, cut at a word near 20 characters. */
const short = (x: string) => (x.length <= 22 ? x : `${x.slice(0, x.lastIndexOf(" ", 21))}…`);

const avg = (xs: readonly (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
};

/** Every measure's line in the place, each starting at 100 in its first year with records. */
function Lines({ series, name }: { series: { m: MeasureSeries; i: number }[]; name: string }) {
  const ix = useMemo(() => indexed(series.map((x) => x.m)), [series]);
  if (ix.years.length < 3 || !ix.lines.length) return null;
  const W = 640,
    H = 200,
    L = 36,
    R = 150,
    T = 10,
    B = 22;
  const max = Math.max(150, ...ix.lines.flatMap((l) => l.values.filter((v): v is number => v != null))) * 1.05;
  const X = (i: number) => L + (i * (W - L - R)) / (ix.years.length - 1);
  const Y = (v: number) => T + (1 - v / max) * (H - T - B);
  const grid = [0, 100, 200, 300, 400].filter((g) => g <= max);
  const noOf = (label: string) => series.find((x) => x.m.def.label === label)!.i + 1;
  const thin = series.filter((x) => !ix.lines.some((l) => l.def === x.m.def));
  const said = ix.lines.map((l) => `${lower(l.def.label)} ${moved(l.values)}`);
  // A doubling in one year is more often a change in what gets filed than in what it counts (QA-97).
  const jumps = ix.lines.flatMap((l) => {
    const j = jumpAt(l.values, ix.years);
    return j ? [{ l, j, i: ix.years.indexOf(j.to) }] : [];
  });
  return (
    <section aria-label={msg.pl2_ms_moved_aria({ name })} {...stylex.props(s.lines)}>
      <div {...stylex.props(s.linesHead)}>
        <span {...stylex.props(s.mapName)}>{msg.pl2_ms_over_time({ name })}</span>
        <span {...stylex.props(s.dim)}>{msg.pl2_ms_index()}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={msg.pl2_ms_lines_aria({ said: said.join("; ") })}
        {...stylex.props(s.svg)}
      >
        {grid.map((g) => (
          <g key={g}>
            <path d={`M${L} ${Y(g)}H${W - R}`} stroke={g === 100 ? P.chart.rule2 : P.chart.rule} />
            <text x={L - 6} y={Y(g) + 4} textAnchor="end" fontSize={11} fill={P.chart.fg3}>
              {g}
            </text>
          </g>
        ))}
        {ix.years.map((y, i) =>
          i % Math.ceil(ix.years.length / 8) === 0 || i === ix.years.length - 1 ? (
            <text key={y} x={X(i)} y={H - 6} textAnchor="middle" fontSize={11} fill={P.chart.fg3}>
              {y}
            </text>
          ) : null,
        )}
        {ix.lines.map((l) => {
          const no = noOf(l.def.label),
            c = SERIES[no - 1]!;
          let d = "",
            prev = false;
          l.values.forEach((v, i) => {
            if (v == null) {
              prev = false;
              return;
            }
            d += `${prev ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`;
            prev = true;
          });
          const lastI = l.values
            .map((v, i) => (v == null ? -1 : i))
            .filter((i) => i >= 0)
            .pop()!;
          return (
            <g key={l.def.label}>
              <path d={d} fill="none" stroke={c} strokeWidth={2.2} />
              <circle cx={X(lastI)} cy={Y(l.values[lastI]!)} r={3} fill={c} />
              {jumps
                .filter((x) => x.l === l)
                .map((x) => (
                  <circle
                    key="jump"
                    cx={X(x.i)}
                    cy={Y(l.values[x.i]!)}
                    r={6}
                    fill="none"
                    stroke={c}
                    strokeDasharray="2 2"
                  />
                ))}
              <text
                x={X(lastI) + 8}
                y={Y(l.values[lastI]!) + 4}
                fontSize={11}
                fill={c}
              >{`${no} ${short(l.def.label)}`}</text>
            </g>
          );
        })}
      </svg>
      <p {...stylex.props(s.say)}>
        {[
          ...said.map((x, i) => msg.pl2_ms_since({ moved: `${x[0]!.toUpperCase()}${x.slice(1)}`, year: String(ix.lines[i]!.base) })),
          ...(thin.length ? [msg.pl2_ms_thin({ list: and(thin.map((x) => x.m.def.label)) })] : []),
        ].join(" ")}
      </p>
      {jumps.map(({ l, j }) => (
        <p key={l.def.label} {...stylex.props(s.say)}>
          {msg.pl2_ms_jump({ label: l.def.label, from: String(j.from), to: String(j.to) })}
        </p>
      ))}
      <p {...stylex.props(s.dim)}>
        {msg.pl2_ms_not_cause()}
      </p>
    </section>
  );
}

/** The stage while several measures are up: the small maps, then the lines. */
export function MeasureStage({
  boot,
  places,
  focusId,
  refs,
}: {
  boot: Boot;
  places: Places | undefined;
  focusId: string | undefined;
  refs: MeasureRef[];
}) {
  const v = useMeasures(boot, places, focusId, refs);
  const [hot, setHot] = useState<string | null>(null);
  const tractName = (id: string) => places?.tract[id]?.[0].replace("Census tract", msg.pl2_tract_word()) ?? id;
  return (
    <div {...stylex.props(s.stage)} aria-label={msg.pl2_ms_stage_aria({ c: refs.length, n: String(refs.length), name: v.name })}>
      {v.loading || !v.shapes ? (
        <p {...stylex.props(s.dim)}>
          {v.loading ? msg.pl2_ms_reading() : v.focus ? msg.pl2_ms_drawing() : msg.pl2_ms_pick()}
        </p>
      ) : (
        <div {...stylex.props(s.maps, (v.series?.length ?? 0) >= 4 && s.maps4)}>
          {v.series!.map(({ m, i }) => (
            <SmallMap
              key={refKey(m.def.ref)}
              shapes={v.shapes!}
              m={m}
              no={i + 1}
              hot={hot}
              setHot={setHot}
              tractName={tractName}
            />
          ))}
        </div>
      )}
      {v.series?.length ? (
        <p {...stylex.props(s.dim)}>
          {msg.pl2_ms_scale({ from: String(v.series[0]!.m.from), to: String(v.series[0]!.m.to) })}
        </p>
      ) : null}
      {v.series ? <Lines series={v.series} name={v.name} /> : null}
    </div>
  );
}

/** The dots behind one pair: each tract, one measure across, the other up. */
function PairDots({ p, i, j }: { p: Pair; i: number; j: number }) {
  const W = 300,
    H = 180,
    L = 8,
    B = 8;
  const mx = Math.max(...p.points.map((q) => q.x)) || 1,
    my = Math.max(...p.points.map((q) => q.y)) || 1;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={msg.pl2_ms_dots_aria({ n: String(p.n), a: p.a.def.label, b: p.b.def.label })}
      {...stylex.props(s.svg)}
    >
      <path d={`M${L} 4V${H - B}H${W - 4}`} fill="none" stroke={P.chart.rule2} />
      {p.points.map((q) => (
        <circle
          key={q.id}
          cx={L + (q.x / mx) * (W - L - 10)}
          cy={H - B - (q.y / my) * (H - B - 10)}
          r={3.5}
          fill={P.chart.point}
        />
      ))}
      <text x={W - 4} y={H - B - 4} textAnchor="end" fontSize={11} fill={SERIES[i]}>{`${i + 1} →`}</text>
      <text x={L + 4} y={14} fontSize={11} fill={SERIES[j]}>{`↑ ${j + 1}`}</text>
    </svg>
  );
}

/** The panel: the place, its measures, add and remove, and a card for every pair. */
const lowerFirst = (x: string) => (/^[A-Z][a-z]/.test(x) ? x[0]!.toLowerCase() + x.slice(1) : x);

/** The place's rate against the city's over the span, in words (lib/measures vsCity). */
function againstCity(m: Pick<MeasureSeries, "here" | "city" | "few" | "years" | "from">): string {
  if (m.few) return msg.pl2_ms_few();
  // The same three years as the maps and the lede, not every year since the data starts.
  let h = 0, c = 0;
  m.here.forEach((x, i) => { const y = m.city[i]; if (x != null && y != null && m.years[i]! >= m.from) { h += x; c += y; } });
  return vsCity(h, c) || msg.pl2_ms_no_city();
}

export function MeasurePanel({
  boot,
  places,
  focusId,
  refs: given,
  nav,
}: {
  boot: Boot;
  places: Places | undefined;
  focusId: string | undefined;
  refs: MeasureRef[];
  nav: Nav;
}) {
  const v = useMeasures(boot, places, focusId, given);
  const pick = useAsync(loadPickable, []).data ?? [];
  const refs = v.refs.length ? v.refs : given;
  // A link that named bare "bedbugs" settles on the measure it stands for, so the chips agree.
  const settled = v.refs.map(refKey).join(",");
  useEffect(() => {
    if (settled && settled !== given.map(refKey).join(",")) nav({ query: relateQuery(v.refs) });
  }, [settled]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const pairs = useMemo(
    () =>
      v.series
        ? pairsOf(
            v.series.map((x) => x.m),
            v.name,
          )
        : [],
    [v.series, v.name],
  );
  const keys = new Set(refs.map(refKey));
  const set = (next: MeasureRef[]) => {
    if (next.length >= 2) return nav({ query: relateQuery(next) }, { push: true });
    const one = next[0];
    nav(
      { query: undefined, layers: one ? [one.dataset, "boro"] : ["rent", "boro"], cat: one?.cat },
      { push: true },
    );
  };
  const idx = (m: MeasureSeries) => v.series!.find((x) => x.m === m)!.i;
  const linkN = pairs.filter((p) => p.kind === "link").length;
  // "No pair clearly…" over a pair tagged "Maybe" read as a contradiction.
  const maybeN = pairs.filter((p) => p.kind === "maybe").length;
  return (
    <Answer
      label={msg.pl2_ms_label({ name: v.name })}
      kick={msg.pl2_ms_kick({ c: refs.length, n: String(refs.length), name: v.name })}
      headline={
        // What was asked first: how the place does on each measure against the city (QA-169). Whether
        // they turn up in the same tracts comes below, under its own heading.
        !v.focus && !v.loading
          ? msg.pl2_ms_pick()
          : !v.series
          ? msg.pl2_ms_lining({ c: refs.length, n: String(refs.length), name: v.name })
          : v.series.length
            ? msg.pl2_ms_against({ name: v.name, items: v.series.map((x) => msg.pl2_ms_item({ label: lowerFirst(x.m.def.label), verdict: againstCity(x.m) })).join("; ") })
            : v.name
      }
      lede={[
        msg.pl2_ms_lede(),
        ...(pairs.length
          ? [
              pairs.length === 1
                ? msg.pl2_ms_pairs_one({ tag: pairs[0]!.tag })
                : linkN
                  ? msg.pl2_ms_pairs_link({ n: String(linkN), total: String(pairs.length) })
                  : maybeN
                    ? msg.pl2_ms_pairs_maybe({ n: String(maybeN), total: String(pairs.length) })
                    : msg.pl2_ms_pairs_none(),
            ]
          : []),
      ].join(" ")}
      note={
        v.missing.length
          ? msg.pl2_ms_missing({ c: v.missing.length, list: and(v.missing.map((m) => defOf(m, pick).label)) })
          : undefined
      }
    >
      <ol {...stylex.props(s.list)} aria-label={msg.pl2_ms_measures()}>
        {refs.map((r, i) => (
          <li key={refKey(r)} {...stylex.props(s.item)}>
            <span {...stylex.props(s.badge)} style={{ borderColor: SERIES[i] }}>
              {i + 1}
            </span>
            <span {...stylex.props(s.itemName)}>{defOf(r, pick).label}</span>
            <button
              type="button"
              aria-label={msg.pl2_ms_remove({ label: defOf(r, pick).label })}
              onClick={() => set(refs.filter((_, k) => k !== i))}
              {...stylex.props(s.x)}
            >
              ×
            </button>
          </li>
        ))}
      </ol>
      {refs.length < MAX_MEASURES ? (
        <div {...stylex.props(s.addWrap)}>
          <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} {...stylex.props(s.add)}>
            <span aria-hidden="true" {...stylex.props(s.plus)}>
              +
            </span>{" "}
            {msg.pl2_ms_add()}
          </button>
          {adding ? (
            <div role="group" aria-label={msg.pl2_ms_to_add()} {...stylex.props(as.next)}>
              {pick
                .filter((m) => !keys.has(refKey(m.ref)))
                .map((m) => (
                  <button
                    key={refKey(m.ref)}
                    type="button"
                    onClick={() => {
                      setAdding(false);
                      set([...refs, m.ref]);
                    }}
                    {...stylex.props(as.chip)}
                  >
                    {m.label}
                  </button>
                ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {pairs.length ? <h3 {...stylex.props(s.h3)}>{msg.pl2_ms_same_tracts()}</h3> : null}
      {pairs.map((p, k) => (
        <div key={k} {...stylex.props(s.card)}>
          <span {...stylex.props(s.pairName)}>
            {msg.pl2_ms_pair({ i: String(idx(p.a) + 1), j: String(idx(p.b) + 1), a: p.a.def.label, b: lower(p.b.def.label) })}
          </span>
          <span {...stylex.props(s.tag, p.kind === "few" && s.tagFew, p.kind === "link" && s.tagLink)}>{p.tag}</span>
          <p {...stylex.props(s.words)}>{p.words}</p>
          {p.kind !== "few" ? (
            <>
              <button
                type="button"
                aria-expanded={open === k}
                onClick={() => setOpen(open === k ? null : k)}
                {...stylex.props(s.more)}
              >
                {open === k ? msg.pl2_ms_hide() : msg.pl2_ms_see({ n: String(p.n) })}
              </button>
              {open === k ? <PairDots p={p} i={idx(p.a)} j={idx(p.b)} /> : null}
            </>
          ) : null}
        </div>
      ))}
      {/* Who lives in the place, under its measures, listed rather than behind a click. */}
      {focusId?.startsWith("nta:") ? <People boot={boot} level="nta" id={focusId.slice(4)} /> : null}
    </Answer>
  );
}

const s = stylex.create({
  stage: {
    // The stage and the legend under it: the rent legend and timeline don't describe these maps.
    gridArea: "stage-start / stage-start / lanes-end / lanes-end",
    zIndex: 2,
    minWidth: 0,
    minHeight: 0,
    overflowY: "auto",
    backgroundColor: color.void,
    paddingBlock: space.s4,
    paddingInline: space.s5,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  maps: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(auto-fit, minmax(180px, 1fr))", [media.phone]: "repeat(3, minmax(0,1fr))" },
    gap: space.s4,
  },
  maps4: {
    gridTemplateColumns: {
      default: "repeat(2, minmax(0,1fr))",
      "@media (min-width: 1500px)": "repeat(4, minmax(0,1fr))",
    },
  },
  map: { margin: 0, display: "flex", flexDirection: "column", gap: space.s2, minWidth: 0 },
  mapHead: { display: "flex", alignItems: "center", gap: space.s2, minWidth: 0 },
  mapName: { fontSize: t.md, color: color.fg, fontWeight: t.w500 },
  mapFoot: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: space.s2,
    fontSize: t.sm,
    color: color.fg2,
    flexWrap: "wrap",
  },
  big: { fontSize: t.lg, color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  svg: { display: "block", width: "100%", height: "auto", maxHeight: "46vh" },
  dim: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  say: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lh, maxWidth: "70ch" },
  lines: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    paddingTop: space.s4,
  },
  linesHead: {
    display: "flex",
    justifyContent: "space-between",
    gap: space.s3,
    flexWrap: "wrap",
    alignItems: "baseline",
  },
  badge: {
    display: "inline-grid",
    placeItems: "center",
    minWidth: layout.hit,
    height: layout.hit,
    fontSize: t.xs,
    fontWeight: t.w600,
    color: color.fg,
    borderWidth: "2px",
    borderStyle: "solid",
    borderRadius: "50%", cornerShape: "round",
    flexShrink: 0,
  },
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: space.s1 },
  item: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: layout.row,
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
  itemName: { flex: 1, fontSize: t.md, color: color.fg },
  x: {
    font: "inherit",
    fontSize: t.lg,
    lineHeight: 1,
    minWidth: layout.touch,
    minHeight: layout.touch,
    borderWidth: 0,
    cursor: "pointer",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  addWrap: { marginTop: space.s3 },
  add: {
    font: "inherit",
    fontSize: t.md,
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } },
    cursor: "pointer",
    width: "100%",
    textAlign: "start",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px",
    borderStyle: "dashed",
    borderColor: color.edge2,
    paddingBlock: space.s3,
    paddingInline: space.s3,
    minHeight: layout.touch,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  plus: { color: color.ice, fontSize: t.lg, marginInlineEnd: space.s1 },
  h3: { margin: `${space.s5} 0 ${space.s2}`, fontSize: t.md, fontWeight: t.w500, color: color.fg },
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s2,
    paddingBlock: space.s3,
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
  },
  pairName: { fontSize: t.sm, color: color.fg3 },
  tag: {
    fontSize: t.xs,
    color: color.fg2,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    paddingBlock: space.s0,
    paddingInline: space.s2,
  },
  tagFew: { color: color.fg2, borderStyle: "dashed" },
  tagLink: { color: color.ice, borderColor: color.ice },
  words: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lh, textWrap: "pretty" },
  more: {
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    cursor: "pointer",
    padding: 0,
    minHeight: layout.hit,
    backgroundColor: "transparent",
    borderWidth: 0,
    textDecoration: "underline",
    textUnderlineOffset: "3px",
  },
});
