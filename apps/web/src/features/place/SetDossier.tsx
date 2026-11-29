// Dossiers for stacked questions about a named set (NYCHA developments): the set itself, a measure
// around / inside / away from it compared with the rest of the city, and one development.
import * as stylex from "@stylexjs/stylex";
import { useMemo, useState } from "react";
import { Histogram, Segmented, TrendChart } from "@bludhaven/charts";
import {
  count,
  pct,
  span,
  usd,
  type DatasetManifest,
  type Step,
  type ViewSearch,
} from "@bludhaven/schema";
import { loadCube, loadIds, useAsync, type Places } from "../../lib/data";
import {
  AROUND_M,
  INSIDE_SHARE,
  OUTSIDE_M,
  tractsFor,
  type SetFile,
} from "../../lib/sets";
import { median, trend } from "../../lib/stats";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { d } from "./Focus";
import type { Linked } from "./Focus";

const BORO: Record<string, string> = {
  Manhattan: "36061",
  Bronx: "36005",
  Brooklyn: "36047",
  Queens: "36081",
  "Staten Island": "36085",
};

/** "NYCHA developments": what the set is, by borough, and NYCHA's own rents beside the market's. */
export function SetOnly({
  set,
  rent,
  r,
  fr,
  nav,
  onSelect,
}: {
  set: SetFile;
  rent: DatasetManifest;
  r: Resolved;
  fr: Frame;
  nav: Nav;
  onSelect: (id: string) => void;
}) {
  const items = Object.entries(set.items);
  const byBoro = new Map<
    string,
    { n: number; apts: number; pop: number; rents: number[]; w: number[] }
  >();
  for (const [, it] of items) {
    const b =
      byBoro.get(it[1]) ??
      byBoro
        .set(it[1], { n: 0, apts: 0, pop: 0, rents: [], w: [] })
        .get(it[1])!;
    b.n++;
    b.apts += it[2] ?? 0;
    b.pop += it[3] ?? 0;
    if (it[4] != null && it[2]) {
      b.rents.push(it[4]);
      b.w.push(it[2]);
    }
  }
  const apts = items.reduce((a, [, it]) => a + (it[2] ?? 0), 0);
  const pop = items.reduce((a, [, it]) => a + (it[3] ?? 0), 0);
  const wavg = (vs: number[], ws: number[]) =>
    vs.reduce((a, v, i) => a + v * ws[i]!, 0) /
    Math.max(
      1,
      ws.reduce((a, b) => a + b, 0),
    );
  const allR = items.filter(([, it]) => it[4] != null && it[2]);
  const nychaRent = wavg(
    allR.map(([, it]) => it[4]!),
    allR.map(([, it]) => it[2]!),
  );
  const cityTypical = median(
    fr.areas.map((a) => a.value).filter((v): v is number => v != null),
  );
  const around = tractsFor(set, "around", fr.ids);
  const aroundTypical = median(
    fr.ids
      .map((id, i) => (around.has(id) ? fr.areas[i]!.value : null))
      .filter((v): v is number => v != null),
  );
  const [sort, setSort] = useState<"apts" | "rent" | "name">("apts");
  const list = [...items].sort((a, b) =>
    sort === "name"
      ? a[1][0].localeCompare(b[1][0])
      : sort === "rent"
        ? (b[1][4] ?? -1) - (a[1][4] ?? -1)
        : (b[1][2] ?? 0) - (a[1][2] ?? 0),
  );
  const per = span(r.year);
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}>
          <span>Set</span>
          <span {...stylex.props(d.id)}>
            NYCHA Development Data Book, {set.as_of}
          </span>
        </div>
        <h2 {...stylex.props(d.h2)}>NYCHA developments</h2>
        <div {...stylex.props(d.where)}>
          {items.length} mapped developments · {count(apts)} apartments ·{" "}
          {count(pop)} people
        </div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        <li {...stylex.props(d.tk)}>
          NYCHA tenants pay {usd(nychaRent)} a month on average (rent tied to
          income, apartment-weighted), against{" "}
          {cityTypical ? usd(cityTypical) : "–"} for the city's typical tract (
          {per}
          {r.basis === "nominal" ? "" : `, ${rent.base_year} dollars`}).
        </li>
        {set.book ? (
          <li {...stylex.props(d.tk)}>
            The Data Book lists {set.book.n} developments with{" "}
            {count(set.book.apts)} apartments; {count(set.book.apts - apts)} of
            those apartments are in developments NYCHA's map has no shape for,
            so they are not on the map.
          </li>
        ) : null}
        {aroundTypical ? (
          <li {...stylex.props(d.tk)}>
            The typical tract within {AROUND_M} m of a development pays{" "}
            {usd(aroundTypical)}. Ask "rent around it" to map those tracts and
            compare them.
          </li>
        ) : null}
      </ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>By borough</span>
          <span>apartments · NYCHA avg rent</span>
        </h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {[...byBoro.entries()]
              .sort((a, b) => b[1].apts - a[1].apts)
              .map(([b, x], i) => (
                <tr key={b} {...stylex.props(i > 0 && d.ruled)}>
                  <td {...stylex.props(d.td)}>
                    {b}
                    <div {...stylex.props(d.muted)}>{x.n} developments</div>
                  </td>
                  <td {...stylex.props(d.td, d.v)}>{count(x.apts)}</td>
                  <td {...stylex.props(d.td, d.v)}>
                    {x.rents.length ? usd(wavg(x.rents, x.w)) : "–"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>Developments</span>
          <Segmented
            label="Sort"
            value={sort}
            onChange={setSort}
            options={[
              ["apts", "Largest"],
              ["rent", "Rent"],
              ["name", "A–Z"],
            ]}
          />
        </h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {list.slice(0, 30).map(([id, it], i) => (
              <tr
                key={id}
                tabIndex={0}
                {...stylex.props(d.go, i > 0 && d.ruled)}
                onClick={() => onSelect(`nycha:${id}`)}
                onKeyDown={(e) => e.key === "Enter" && onSelect(`nycha:${id}`)}
              >
                <td {...stylex.props(d.td)}>
                  {title(it[0])}
                  <div {...stylex.props(d.muted)}>
                    {it[1]}
                    {it[5] ? `, built ${it[5]}` : ""}
                  </div>
                </td>
                <td {...stylex.props(d.td, d.v)}>
                  {it[2] != null ? count(it[2]) : "–"}
                </td>
                <td {...stylex.props(d.td, d.v)}>
                  {it[4] != null ? usd(it[4]) : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p {...stylex.props(d.note)}>
          Apartments and NYCHA's average gross rent from the Data Book; shapes
          from NYCHA's development map. Click one, or a shape on the map, for
          its dossier. {items.length > 30 ? `Top 30 of ${items.length}.` : ""}
        </p>
      </div>
      <div {...stylex.props(d.blk)}>
        <button
          type="button"
          {...stylex.props(d.inline)}
          onClick={() =>
            nav(
              {
                steps: [
                  { kind: "set", set: "nycha" },
                  { kind: "measure", measure: "rent", rel: "around", ref: 0 },
                ],
                q: "rent around nycha",
              },
              { push: true },
            )
          }
        >
          Next: rent around these developments
        </button>
      </div>
    </div>
  );
}

/** "Rent around NYCHA": the related tracts against NYCHA tracts, tracts away from NYCHA, and the city. */
export function SetMeasure({
  set,
  step,
  steps,
  r,
  fr,
  nav,
  linked,
}: {
  set: SetFile;
  step: Extract<Step, { kind: "measure" }>;
  steps: Step[];
  rent: DatasetManifest;
  r: Resolved;
  fr: Frame;
  places: Places;
  search: ViewSearch;
  nav: Nav;
  onSelect: (id: string) => void;
  linked: Linked;
}) {
  const amount = r.lens === "amount";
  const fmt = (v: number) => (amount ? usd(v) : pct(v, 0));
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const groups = useMemo(
    () => ({
      around: tractsFor(set, "around", fr.ids),
      inside: tractsFor(set, "inside", fr.ids),
      outside: tractsFor(set, "outside", fr.ids),
    }),
    [set, fr],
  );
  const main = step.rel === "compare" ? groups.around : groups[step.rel];
  const metric = (ids: Set<string>) =>
    fr.ids
      .map((id, i) =>
        ids.has(id)
          ? amount
            ? fr.areas[i]!.value
            : fr.areas[i]!.change
          : null,
      )
      .filter((v): v is number => v != null);
  const vals = {
    around: metric(groups.around),
    inside: metric(groups.inside),
    outside: metric(groups.outside),
  };
  const city = fr.areas
    .map((a) => (amount ? a.value : a.change))
    .filter((v): v is number => v != null);
  const med = {
    around: median(vals.around),
    inside: median(vals.inside),
    outside: median(vals.outside),
    city: median(city),
  };
  const mainVals = step.rel === "compare" ? vals.around : vals[step.rel];
  const mainMed = median(mainVals);

  const series = useAsync(async () => {
    const [ids, cube] = await Promise.all([
      loadIds(r.info.entry.ids),
      loadCube(r.info.entry.series[r.basis]!),
    ]);
    const a = trend(cube, ids, groups.around, "");
    const o = trend(cube, ids, groups.outside, "");
    return { years: a.years, around: a.area, outside: o.area, city: a.city };
  }, [r.basis, groups]).data;

  const byBoro = Object.entries(BORO).map(([name, fips]) => {
    const inB = (ids: Set<string>) =>
      new Set([...ids].filter((id) => id.startsWith(fips)));
    return {
      name,
      around: median(metric(inB(groups.around))),
      outside: median(metric(inB(groups.outside))),
      n: inB(groups.around).size,
    };
  });
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const lit = (b: [number, number] | null) =>
    b
      ? new Set(
          fr.ids.filter(
            (id, i) =>
              main.has(id) &&
              ((amount ? fr.areas[i]!.value : fr.areas[i]!.change) ?? NaN) >=
                b[0] &&
              ((amount ? fr.areas[i]!.value : fr.areas[i]!.change) ?? NaN) <
                b[1],
          ),
        )
      : null;
  const label =
    step.rel === "inside"
      ? "NYCHA tracts"
      : step.rel === "outside"
        ? `Tracts over ${OUTSIDE_M} m from NYCHA`
        : `Tracts within ${AROUND_M} m of NYCHA`;
  /** "3% less than", "about the same as", "+4.2 points against". */
  const diff = (a: number | null, b: number | null) => {
    if (a == null || b == null) return "unlike";
    if (!amount)
      return `${a - b >= 0 ? "+" : "\u2212"}${Math.abs(a - b).toFixed(1)} points against`;
    const p = (a / b - 1) * 100;
    if (Math.abs(p) < 1.5) return "about the same as";
    return `${Math.abs(p).toFixed(0)}% ${p > 0 ? "more than" : "less than"}`;
  };
  const rows: [string, number | null, number][] = [
    [`Within ${AROUND_M} m of NYCHA`, med.around, groups.around.size],
    ["Mostly NYCHA land", med.inside, groups.inside.size],
    [`Over ${OUTSIDE_M} m away`, med.outside, groups.outside.size],
    ["Whole city", med.city, city.length],
  ];
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}>
          <span>
            Step {steps.length}: {amount ? "rent" : "rent change"}{" "}
            {step.rel === "compare" ? "around vs away from" : step.rel} step{" "}
            {step.ref + 1}
          </span>
          <span {...stylex.props(d.id)}>{main.size} tracts</span>
        </div>
        <h2 {...stylex.props(d.h2)}>
          {amount ? "Rent" : "Rent change"}{" "}
          {step.rel === "inside"
            ? "in NYCHA tracts"
            : step.rel === "outside"
              ? "away from NYCHA"
              : "around NYCHA"}
        </h2>
        <div {...stylex.props(d.where)}>
          {label} · {per(r.year)}
        </div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {mainMed != null && med.city != null ? (
          <li {...stylex.props(d.tk)}>
            The typical tract{" "}
            {step.rel === "inside"
              ? "that is mostly NYCHA land"
              : step.rel === "outside"
                ? `over ${OUTSIDE_M} m from any development`
                : `within ${AROUND_M} m of a development`}{" "}
            {amount ? "pays" : "changed"} {fmt(mainMed)}
            {amount ? " a month" : " after inflation"},{" "}
            {diff(mainMed, med.city)} the city's typical tract.
          </li>
        ) : null}
        {step.rel !== "outside" && med.around != null && med.outside != null ? (
          <li {...stylex.props(d.tk)}>
            Tracts near NYCHA {amount ? "pay" : "changed"}{" "}
            {diff(med.around, med.outside)} tracts more than {OUTSIDE_M} m away
            ({fmt(med.outside)}).
          </li>
        ) : null}
        <li {...stylex.props(d.tk)}>
          Tracts that are mostly NYCHA land measure NYCHA's own income-based
          rents, so they are kept apart from "around".
        </li>
      </ul>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>Typical tract, by distance from NYCHA</span>
          <span>{per(r.year)}</span>
        </h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {rows.map(([name, v, n], i) => {
              const max = Math.max(...rows.map((x) => x[1] ?? 0));
              return (
                <tr key={name} {...stylex.props(i > 0 && d.ruled)}>
                  <td {...stylex.props(d.td)}>
                    {name}
                    <div {...stylex.props(d.muted)}>{count(n)} tracts</div>
                  </td>
                  <td {...stylex.props(d.td, d.barCell)}>
                    <span
                      {...stylex.props(d.bar, i === 0 && d.barOn)}
                      style={{
                        width: `${v != null && max ? Math.max(2, (Math.abs(v) / Math.abs(max)) * 100) : 0}%`,
                      }}
                    />
                  </td>
                  <td {...stylex.props(d.td, d.v)}>
                    {v != null ? fmt(v) : "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>Typical tract's rent over time</span>
          <Segmented
            label="Dollars"
            value={r.basis === "nominal" ? "nominal" : "real"}
            onChange={(v) => nav({ dollars: v }, { push: true })}
            options={[
              ["real", "After inflation"],
              ["nominal", "Nominal"],
            ]}
          />
        </h3>
        {series ? (
          <TrendChart
            years={series.years}
            format={(v) => usd(v)}
            current={r.year}
            gaps={[[2000, 2009]]}
            onPick={(y) => nav({ year: y })}
            series={[
              {
                key: "a",
                label: `Within ${AROUND_M} m`,
                values: series.around,
                style: "solid",
                strong: true,
              },
              {
                key: "o",
                label: `Over ${OUTSIDE_M} m`,
                values: series.outside,
                style: "dashed",
              },
              { key: "c", label: "City", values: series.city, style: "dotted" },
            ]}
            summary="Typical tract's median gross rent near NYCHA, away from NYCHA, and citywide."
          />
        ) : (
          <div {...stylex.props(d.sk)} />
        )}
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>By borough</span>
          <span>near · away</span>
        </h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {byBoro.map((b, i) => (
              <tr key={b.name} {...stylex.props(i > 0 && d.ruled)}>
                <td {...stylex.props(d.td)}>
                  {b.name}
                  <div {...stylex.props(d.muted)}>{b.n} tracts near NYCHA</div>
                </td>
                <td {...stylex.props(d.td, d.v)}>
                  {b.around != null ? fmt(b.around) : "–"}
                </td>
                <td {...stylex.props(d.td, d.v, d.muted)}>
                  {b.outside != null ? fmt(b.outside) : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>Across these tracts</span>
          <span>outlines: whole city</span>
        </h3>
        <Histogram
          values={mainVals}
          cityValues={city}
          breaks={fr.breaks}
          format={fmt}
          brush={brush}
          onBrush={(b) => {
            setBrush(b);
            linked.setHighlight(lit(b));
          }}
          summary={`${mainVals.length} tracts`}
        />
        <p {...stylex.props(d.note)}>
          Drag across the bars to outline those tracts on the map.
        </p>
      </div>
      <p {...stylex.props(d.note, d.pad)}>
        Method: a tract is "mostly NYCHA" when at least {INSIDE_SHARE * 100}% of
        its land is a development; "within {AROUND_M} m" is every other tract
        whose edge is that close to one; "away" is over {OUTSIDE_M} m. Distances
        are measured between shapes in New York State Plane feet. Typical tract
        means the median of tract medians.
      </p>
      <div {...stylex.props(d.blk)}>
        <span {...stylex.props(d.muted)}>Try next: </span>
        {(["inside", "outside", "compare"] as const)
          .filter((x) => x !== step.rel)
          .map((x) => (
            <button
              key={x}
              type="button"
              {...stylex.props(d.inline, d.gapR)}
              onClick={() =>
                nav(
                  {
                    steps: [
                      ...steps.slice(0, step.ref + 1),
                      {
                        kind: "measure",
                        measure: "rent",
                        rel: x,
                        ref: step.ref,
                      },
                    ],
                  },
                  { push: true },
                )
              }
            >
              {x === "inside"
                ? "rent inside NYCHA"
                : x === "outside"
                  ? "rent away from NYCHA"
                  : "compare near and away"}
            </button>
          ))}
      </div>
    </div>
  );
}

/** One development: its facts and the market around it. */
export function DevDossier({
  id,
  set,
  fr,
  places,
  r,
  onSelect,
}: {
  id: string;
  set: SetFile;
  fr: Frame;
  places: Places;
  r: Resolved;
  onSelect: (id: string) => void;
}) {
  const it = set.items[id];
  if (!it) return null;
  const near = fr.ids
    .map((tid, i) => ({ tid, t: set.tracts[tid], a: fr.areas[i]! }))
    .filter((x) => x.t && x.t[2] === id && x.t[1] <= AROUND_M);
  const nearVals = near
    .filter((x) => x.t![0] < INSIDE_SHARE && x.a.value != null)
    .map((x) => x.a.value!);
  const m = median(nearVals);
  return (
    <div>
      <div {...stylex.props(d.dh)}>
        <div {...stylex.props(d.ty)}>
          <span>NYCHA development</span>
          <span {...stylex.props(d.id)}>TDS {id}</span>
        </div>
        <h2 {...stylex.props(d.h2)}>{title(it[0])}</h2>
        <div {...stylex.props(d.where)}>
          {it[1]}
          {it[5] ? ` · built ${it[5]}` : ""}
        </div>
      </div>
      <ul {...stylex.props(d.takeaways)}>
        {it[4] != null ? (
          <li {...stylex.props(d.tk)}>
            Tenants here pay {usd(it[4])} a month on average, set by income.
          </li>
        ) : null}
        {m != null ? (
          <li {...stylex.props(d.tk)}>
            The typical tract within {AROUND_M} m pays {usd(m)} ({span(r.year)})
            {it[4] != null ? `, ${usd(m - it[4])} more` : ""}.
          </li>
        ) : null}
      </ul>
      <div {...stylex.props(d.blk)}>
        <table {...stylex.props(d.table)}>
          <tbody>
            <tr>
              <td {...stylex.props(d.td)}>Apartments</td>
              <td {...stylex.props(d.td, d.v)}>
                {it[2] != null ? count(it[2]) : "–"}
              </td>
            </tr>
            <tr {...stylex.props(d.ruled)}>
              <td {...stylex.props(d.td)}>Residents</td>
              <td {...stylex.props(d.td, d.v)}>
                {it[3] != null ? count(it[3]) : "–"}
              </td>
            </tr>
            <tr {...stylex.props(d.ruled)}>
              <td {...stylex.props(d.td)}>NYCHA average gross rent</td>
              <td {...stylex.props(d.td, d.v)}>
                {it[4] != null ? usd(it[4]) : "–"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div {...stylex.props(d.blk)}>
        <h3 {...stylex.props(d.h3)}>
          <span>Tracts nearest to it</span>
          <span>rent, {span(r.year)}</span>
        </h3>
        <table {...stylex.props(d.table)}>
          <tbody>
            {near
              .sort((a, b) => a.t![1] - b.t![1])
              .slice(0, 12)
              .map((x, i) => (
                <tr
                  key={x.tid}
                  tabIndex={0}
                  {...stylex.props(d.go, i > 0 && d.ruled)}
                  onClick={() => onSelect(x.tid)}
                  onKeyDown={(e) => e.key === "Enter" && onSelect(x.tid)}
                >
                  <td {...stylex.props(d.td)}>
                    {places.tract[x.tid]?.[0].replace(
                      "Census tract",
                      "Tract",
                    ) ?? x.tid}
                    <div {...stylex.props(d.muted)}>
                      {x.t![0] >= INSIDE_SHARE
                        ? "mostly NYCHA land"
                        : x.t![1] === 0
                          ? "touches it"
                          : `${x.t![1]} m away`}
                    </div>
                  </td>
                  <td {...stylex.props(d.td, d.v)}>
                    {x.a.value != null ? usd(x.a.value, x.a.moe) : "–"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SMALL = new Set(["of", "and", "the", "at", "on", "in"]);
/** "GOMPERS" -> "Gompers", "1010 EAST 178TH STREET" -> "1010 East 178th Street". */
export function title(s: string) {
  return s
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) =>
      i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join("")
    .replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n, x) => n + x.toLowerCase());
}
