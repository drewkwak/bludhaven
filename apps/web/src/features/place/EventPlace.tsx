// When the map shows a dataset (restaurant inspection violations, HPD violations, ...) and one place
// is selected, its panel leads with that dataset, not rent: the count here this year against the
// typical place, the change on the year before tested against chance, where the place stands among
// every place of its kind, the count over time against the typical place nearby and citywide, and
// the categories behind it against the city's mix. Rent follows lower down as context.
import * as stylex from "@stylexjs/stylex";
import { useContext } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, NO_VALUE, pct } from "@bludhaven/schema";
import type { PlaceLots } from "@bludhaven/schema/building";
import { DATASET_INDEX, LAYER_INFO } from "@bludhaven/catalog";
import { TrendChart } from "@bludhaven/charts";
import {
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
  useDetails,
  type Places,
} from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { loadAcs } from "../../lib/rates";
import { perFor, perThousand, rateText, type Per } from "../../lib/per";
import { countChange, type EventFrame } from "../../lib/eventFrame";
import { trend, tractsIn } from "../../lib/stats";
import type { Nav } from "../shell/Workspace";
import { BootContext, type EventHeadline } from "../timeline/events";
import { ratioText } from "../dossier/format";
import { stand } from "../dossier/stand";
import { StandRow } from "../dossier/Standing";
import { Restaurants } from "./Restaurants";

const NONE = "\u0000";
const OF = { tract: "tracts", nta: "neighborhoods", zip: "ZIP codes" } as const;
const ONE = { tract: "tract", nta: "neighborhood", zip: "ZIP code" } as const;
/** Categories read from their own cubes: the largest few, so a 16-way split doesn't load 16 files. */
const MAX_CATS = 4;

/** `level` is the selected place's kind; it may be coarser than the level the map colors. */
export function EventPlace({
  ev,
  id,
  level,
  places,
  nav,
}: {
  ev: EventFrame;
  id: string;
  level: "tract" | "nta" | "zip";
  places: Places | undefined;
  nav: Nav;
}) {
  const boot = useContext(BootContext);
  const details = useDetails();
  const name = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  const lower = /^[A-Z]{2,}/.test(name)
    ? name
    : name.charAt(0).toLowerCase() + name.slice(1);
  const lvl = level;
  const nta = lvl === "tract" ? places?.tract[id]?.[1] : undefined;
  const ntaName = nta ? places?.nta[nta]?.[0] : undefined;

  const st = useAsync(
    boot
      ? async () => {
          const [m, acs] = await Promise.all([
            loadManifest(boot.root, boot.datasets, ev.dataset),
            boot.root.datasets.acs ? loadAcs(boot).catch(() => null) : null,
          ]);
          const head = m?.cubes[`${ev.dataset}.${lvl}.2020`];
          if (!m || !head) return null;
          const key = `${ev.dataset}.${lvl}.2020${ev.cat ? `.${ev.cat}` : ""}`;
          const entry = m.cubes[key] ?? head;
          const [ids, cube] = await Promise.all([
            loadIds(entry.ids),
            loadCube(entry.series.nominal!),
          ]);
          const i = ids.indexOf(id);
          if (i < 0) return null;
          const k = entry.scale ?? 1;
          const near =
            lvl === "tract" && nta && places
              ? tractsIn({ kind: "nta", id: nta }, places)
              : lvl === "nta"
                ? new Set(ids.filter((x) => x.slice(0, 2) === id.slice(0, 2)))
                : new Set<string>();
          const tr = trend(cube, ids, near, NONE);
          const years = cube.years.map((y) => y.year);
          const own = cube.years.map((y) =>
            y.value[i] === NO_VALUE ? 0 : y.value[i]! * k,
          );
          const cur = cube.years.find((y) => y.year === ev.year);
          const all: number[] = [];
          if (cur)
            for (const x of cur.value) if (x !== NO_VALUE) all.push(x * k);
          const here = cur
            ? cur.value[i] === NO_VALUE
              ? 0
              : cur.value[i]! * k
            : null;
          const hb = (
            m.headline as { cubeBreaks?: Record<string, number[]> } | undefined
          )?.cubeBreaks?.[key];
          const breaks = hb ?? (lvl === ev.level ? [...ev.frame.breaks] : []);
          // The mix behind the count: each category here against the city's share, for the frame's year.
          const h = m.headline as unknown as
            | (EventHeadline & { cityByCategory?: Record<string, number[]> })
            | undefined;
          const hy = h?.city.years.indexOf(ev.year) ?? -1;
          const cats = ev.cat
            ? []
            : [...ev.categories]
                .sort((a, b) => b.total - a.total)
                .slice(0, MAX_CATS);
          const mix = await Promise.all(
            cats.map(async (c) => {
              const ce = m.cubes[`${ev.dataset}.${lvl}.2020.${c.key}`];
              if (!ce) return null;
              const cc = await loadCube(ce.series.nominal!);
              const yr = cc.years.find((y) => y.year === ev.year);
              const here =
                yr && yr.value[i] !== NO_VALUE
                  ? yr.value[i]! * (ce.scale ?? 1)
                  : 0;
              const city =
                hy >= 0 ? (h?.cityByCategory?.[c.key]?.[hy] ?? null) : null;
              return { key: c.key, label: c.label, here, city };
            }),
          );
          // Leading years with nothing here and nothing in the typical place are cut: a source that keeps
          // only recent records would otherwise open the chart with a long flat zero.
          let f = 0;
          while (f < years.length - 2 && !own[f] && !tr.city[f]) f++;
          return {
            here,
            all,
            breaks,
            years: years.slice(f),
            own: own.slice(f),
            near: tr.area.slice(f).map((v) => (v == null ? null : v * k)),
            city: tr.city.slice(f).map((v) => (v == null ? null : v * k)),
            mix: mix.filter((x): x is NonNullable<typeof x> => !!x),
            cityTotal: hy >= 0 ? (h?.city.values[hy] ?? null) : null,
            rate:
              acs && here != null
                ? perThousand(
                    acs,
                    lvl,
                    id,
                    here,
                    ev.cat
                      ? null
                      : hy >= 0
                        ? (h?.city.values[hy] ?? null)
                        : null,
                    perOf(m.measure?.denominator, ev.dataset),
                  )
                : null,
          };
        }
      : null,
    [ev.dataset, ev.cat, ev.year, lvl, id, nta],
  ).data;

  const v = st?.here ?? null;
  const sd =
    st && v != null && st.all.length
      ? stand("count", st.all, v, null, st.breaks)
      : null;
  const yi = st ? st.years.indexOf(ev.year) : -1;
  const prev = st && yi > 0 ? st.own[yi - 1]! : null;
  const typical = st && yi >= 0 ? (st.city[yi] ?? null) : null;
  const rt = v != null ? ratioText(v, typical) : null;
  const ch = v != null && prev != null ? countChange(prev, v) : null;
  const partial = ev.partial === ev.year;
  const what = ev.catLabel ? `${lower} (${ev.catLabel.toLowerCase()})` : lower;

  return (
    <div {...stylex.props(s.blk, s.lead)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.title)}>
          {name}
          {ev.catLabel ? ` · ${ev.catLabel}` : ""}
        </span>
        <span>{ev.period}</span>
      </h3>
      <p {...stylex.props(s.lede)}>
        {v == null ? (
          <>
            No {what} recorded here in {ev.period}.
          </>
        ) : (
          <>
            <b {...stylex.props(s.b)}>{count(v)}</b> {what}{" "}
            {partial ? `so far in ${ev.year}` : `in ${ev.year}`}
            {rt && rt !== "same" && rt !== "none" ? (
              <>
                , <b {...stylex.props(s.b)}>{rt}</b> the typical {ONE[lvl]}
              </>
            ) : rt === "same" ? (
              <>, about the same as the typical {ONE[lvl]}</>
            ) : null}
            {ch && !partial ? (
              <>
                .{" "}
                {prev === v ? (
                  `The same as in ${ev.year - 1}.`
                ) : (
                  <>
                    {Number.isFinite(ch.pct)
                      ? `${ch.pct >= 0 ? "Up" : "Down"} ${pct(Math.abs(ch.pct), 0).replace(/^[+−-]/, "")} on ${ev.year - 1}`
                      : `Up from none in ${ev.year - 1}`}
                    {ch.clear
                      ? ", more than chance alone would give."
                      : ", within what chance alone would give."}
                  </>
                )}
              </>
            ) : (
              "."
            )}
            {st?.rate ? (
              <>
                {" "}
                That is <b {...stylex.props(s.b)}>
                  {rateText(st.rate.here)}
                </b>{" "}
                per 1,000 {st.rate.per}
                {st.rate.city != null ? (
                  <>, against {rateText(st.rate.city)} citywide</>
                ) : null}
                .
              </>
            ) : null}
          </>
        )}
      </p>
      {sd ? (
        <div {...stylex.props(s.stand)}>
          <StandRow
            s={sd}
            stack
            hideValue
            name={`This ${ONE[lvl]}`}
            of={OF[lvl]}
            title={`Among ${count(sd.of)} ${OF[lvl]}`}
          />
        </div>
      ) : null}
      {st ? (
        <>
          <TrendChart
            years={st.years}
            height={130}
            series={[
              {
                key: "h",
                label: `This ${ONE[lvl]}`,
                values: st.own,
                style: "solid",
                strong: true,
              },
              ...(st.near.some((x) => x != null) && lvl !== "zip"
                ? [
                    {
                      key: "n",
                      label:
                        lvl === "tract"
                          ? ntaName && ntaName.length <= 22
                            ? ntaName
                            : "Neighborhood"
                          : "Borough",
                      values: st.near,
                      style: "dashed" as const,
                    },
                  ]
                : []),
              { key: "c", label: "City", values: st.city, style: "dotted" },
            ]}
            current={ev.year}
            format={(x) => count(Math.round(x))}
            onPick={(y) => nav({ year: y })}
            summary={`${name} in this ${ONE[lvl]} by year, against the typical ${ONE[lvl]}${lvl === "tract" ? " in its neighborhood and" : ""} in the city.`}
          />
          <p {...stylex.props(s.mth)}>
            The other lines are the typical {ONE[lvl]}: the median{" "}
            {lvl === "tract"
              ? "tract in the neighborhood and in the city"
              : lvl === "nta"
                ? "neighborhood in the borough and in the city"
                : "ZIP code in the city"}
            .{ev.partial ? ` ${ev.partial} is to date.` : ""}
          </p>
          {st.mix.length && v ? (
            <table {...stylex.props(s.table)}>
              <thead>
                <tr>
                  <th {...stylex.props(s.th)}>Of these</th>
                  <th {...stylex.props(s.th, s.num)}>Here</th>
                  <th {...stylex.props(s.th, s.num)}>Share</th>
                  <th {...stylex.props(s.th, s.num)}>City</th>
                </tr>
              </thead>
              <tbody>
                {st.mix.map((c) => {
                  const share = v ? (c.here / v) * 100 : 0;
                  const city =
                    c.city != null && st.cityTotal
                      ? (c.city / st.cityTotal) * 100
                      : null;
                  return (
                    <tr key={c.key} {...stylex.props(s.ruled)}>
                      <td {...stylex.props(s.td)}>
                        <button
                          type="button"
                          onClick={() => nav({ cat: c.key }, { push: true })}
                          {...stylex.props(s.cat)}
                        >
                          {c.label}
                        </button>
                        <i aria-hidden="true" {...stylex.props(s.bar)}>
                          <i
                            {...stylex.props(s.barIn)}
                            style={{ width: `${Math.min(100, share)}%` }}
                          />
                          {city != null ? (
                            <i
                              {...stylex.props(s.barCity)}
                              style={{ left: `${Math.min(100, city)}%` }}
                            />
                          ) : null}
                        </i>
                      </td>
                      <td {...stylex.props(s.td, s.num)}>{count(c.here)}</td>
                      <td {...stylex.props(s.td, s.num, s.strong)}>
                        {Math.round(share)}%
                      </td>
                      <td {...stylex.props(s.td, s.num)}>
                        {city != null ? `${Math.round(city)}%` : "–"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
          {st.mix.length && v ? (
            <p {...stylex.props(s.mth)}>
              The bar is each kind's share here; the tick is its share citywide.
              Click one to map it alone.
            </p>
          ) : null}
        </>
      ) : (
        <div {...stylex.props(s.sk)} />
      )}
      {details?.[ev.dataset]?.notes ? (
        <p {...stylex.props(s.mth)}>{details[ev.dataset]!.notes}</p>
      ) : null}
      {GRADED[ev.dataset] ? (
        <Grades
          dataset={GRADED[ev.dataset]!}
          id={id}
          level={lvl}
          year={ev.year}
        />
      ) : null}
      {ev.dataset === "restaurants" ? (
        <Restaurants id={id} level={lvl} places={places} />
      ) : null}
      {BUILDING_RECORDS.has(ev.dataset) && lvl !== "nta" ? (
        <Buildings id={id} level={lvl} hpd={ev.dataset === "hpd"} />
      ) : null}
    </div>
  );
}

/** Which denominator a dataset's rate uses: the measure's own (C11), else homes for housing records. */
function perOf(den: string | undefined, dataset: string): Per {
  if (den === "homes" || den === "residents") return den;
  return perFor(DATASET_INDEX.find((d) => d.id === dataset)?.domain ?? "");
}

/** Datasets filed against a building: their panel names the buildings behind the count. */
const BUILDING_RECORDS = new Set([
  "hpd",
  "hpdcomplaints",
  "litigations",
  "evictions",
  "dobviol",
  "dobcomplaints",
  "ecb",
  "dob",
  "dobfilings",
  "dobbispermits",
  "dobbisjobs",
  "cofo",
  "sales",
]);
const BUILDINGS_SHOWN = 8;

/**
 * The buildings behind a count, by name and address, each linking to its building page: for HPD
 * violations the ones with the most in the last 36 months, otherwise the busiest by every record
 * the building pages draw. Addresses are public records; owners are never named here.
 */
function Buildings({
  id,
  level,
  hpd,
}: {
  id: string;
  level: "tract" | "zip";
  hpd: boolean;
}) {
  const boot = useContext(BootContext);
  const st = useAsync(
    boot && boot.root.datasets.buildings
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, "buildings");
          const dir = m?.files?.places;
          if (!dir) return null;
          return pubJson<PlaceLots>(`${dir}${level}/${id}.json`).catch(
            () => null,
          );
        }
      : null,
    [id, level],
  ).data;
  if (!st?.top.length) return null;
  const k = hpd ? 3 : 4;
  const rows = [...st.top]
    .filter((r) => r[k] > 0)
    .sort((a, b) => b[k] - a[k])
    .slice(0, BUILDINGS_SHOWN);
  if (!rows.length) return null;
  const top = rows[0]![k];
  return (
    <div {...stylex.props(s.grades)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.title)}>
          {hpd ? "Buildings with the most HPD violations" : "Busiest buildings"}
        </span>
        <span>last 36 months</span>
      </h3>
      <table {...stylex.props(s.table, s.tableTight)}>
        <tbody>
          {rows.map((r, n) => (
            <tr key={r[0]} {...stylex.props(n > 0 && s.ruled)}>
              <td {...stylex.props(s.td)}>
                <a href={`/b/${r[0]}`} {...stylex.props(s.bldg)}>
                  {r[1] ?? `Lot ${r[0]}`}
                </a>
                <span {...stylex.props(s.units)}>
                  {r[2] ? `${count(r[2])} homes` : ""}
                </span>
                <i aria-hidden="true" {...stylex.props(s.bar)}>
                  <i
                    {...stylex.props(s.barIn)}
                    style={{ width: `${(r[k] / top) * 100}%` }}
                  />
                </i>
              </td>
              <td {...stylex.props(s.td, s.num, s.strong)}>{count(r[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p {...stylex.props(s.mth)}>
        {hpd
          ? "HPD violations"
          : "Every record on a building's page (violations, complaints, filings, sales, evictions, cases, 311)"}{" "}
        filed against each building here in the last 36 months. Open one for its
        full history.
      </p>
    </div>
  );
}

/** Datasets whose question is about food safety: their panel also shows the posted letter grades. */
const GRADED: Record<string, string> = { restaurants: "grades" };

/**
 * Letter grades posted here against the city's: the share graded A (the plain food safety rating),
 * then A, B, C and pending as one bar for here and one for the city. Grades start in 2024, so a
 * year before that reads the first year with grades.
 */
function Grades({
  dataset,
  id,
  level,
  year,
}: {
  dataset: string;
  id: string;
  level: "tract" | "nta" | "zip";
  year: number;
}) {
  const boot = useContext(BootContext);
  const st = useAsync(
    boot && boot.root.datasets[dataset]
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, dataset);
          const h = m?.headline as unknown as
            | (EventHeadline & {
                categories?: { key: string; label: string }[];
                cityByCategory?: Record<string, number[]>;
              })
            | undefined;
          const head = m?.cubes[`${dataset}.${level}.2020`];
          if (!m || !h?.categories?.length || !head) return null;
          const full = h.city.years.filter((y) => y !== h.partialYear);
          const yr = full.includes(year)
            ? year
            : (full.find((y) => y >= year) ?? full[full.length - 1]);
          if (yr == null) return null;
          const hy = h.city.years.indexOf(yr);
          const ids = await loadIds(head.ids);
          const i = ids.indexOf(id);
          if (i < 0) return null;
          const rows = await Promise.all(
            h.categories.map(async (c) => {
              const ce = m.cubes[`${dataset}.${level}.2020.${c.key}`];
              const cube = ce ? await loadCube(ce.series.nominal!) : undefined;
              const y = cube?.years.find((x) => x.year === yr);
              const here =
                y && y.value[i] !== NO_VALUE
                  ? y.value[i]! * (ce!.scale ?? 1)
                  : 0;
              return {
                key: c.key,
                label: c.label,
                here,
                city: h.cityByCategory?.[c.key]?.[hy] ?? 0,
              };
            }),
          );
          return { year: yr, rows };
        }
      : null,
    [dataset, id, level, year],
  ).data;
  if (!st) return null;
  const total = st.rows.reduce((a, r) => a + r.here, 0);
  const cityTotal = st.rows.reduce((a, r) => a + r.city, 0);
  const isA = (r: { key: string; label: string }) =>
    r.label === "A" || r.key.toLowerCase() === "a";
  const a = st.rows.find(isA);
  const shareA = a && total ? (a.here / total) * 100 : null;
  const cityA = a && cityTotal ? (a.city / cityTotal) * 100 : null;
  // Fewer than this many graded inspections and a share says little: give the counts instead.
  const thin = total < 10;
  const bar = (vals: number[], sum: number) => (
    <i aria-hidden="true" {...stylex.props(s.stack)}>
      {vals.map((v, k) =>
        sum ? (
          <i
            key={k}
            {...stylex.props(s.seg)}
            style={{
              width: `${(v / sum) * 100}%`,
              opacity: SEG_OPACITY[Math.min(k, SEG_OPACITY.length - 1)],
            }}
          />
        ) : null,
      )}
    </i>
  );
  return (
    <div {...stylex.props(s.grades)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.title)}>Letter grades</span>
        <span>{st.year}</span>
      </h3>
      <p {...stylex.props(s.gradeLede)}>
        {total === 0 ? (
          <>No grades were posted here in {st.year}.</>
        ) : thin ? (
          <>
            {st.rows
              .filter((r) => r.here)
              .map((r) => `${count(r.here)} ${r.label}`)
              .join(", ")}
            : too few graded inspections in {st.year} for a share to mean much.
          </>
        ) : (
          <>
            <b {...stylex.props(s.b)}>{Math.round(shareA ?? 0)}%</b> of{" "}
            {count(total)} graded inspections here got an A
            {cityA != null ? (
              <>
                , against <b {...stylex.props(s.b)}>{Math.round(cityA)}%</b>{" "}
                citywide
              </>
            ) : null}
            .
          </>
        )}
      </p>
      {total ? (
        <div {...stylex.props(s.gradeBars)}>
          <span {...stylex.props(s.gk)}>Here</span>
          {bar(
            st.rows.map((r) => r.here),
            total,
          )}
          <span {...stylex.props(s.gk)}>City</span>
          {bar(
            st.rows.map((r) => r.city),
            cityTotal,
          )}
        </div>
      ) : null}
      <p {...stylex.props(s.mth)}>
        {st.rows.map((r, k) => (
          <span key={r.key} {...stylex.props(s.legendItem)}>
            <i
              {...stylex.props(s.legendSw)}
              style={{
                opacity: SEG_OPACITY[Math.min(k, SEG_OPACITY.length - 1)],
              }}
            />
            {r.label}
          </span>
        ))}
      </p>
    </div>
  );
}

/** One ink at falling strengths, so the grade bar reads A to pending without a new color. */
const SEG_OPACITY = [0.95, 0.6, 0.38, 0.22, 0.14];

const s = stylex.create({
  tableTight: { marginTop: "4px" },
  bldg: {
    color: { default: color.fg, ":hover": color.ice },
    textDecoration: "none",
  },
  units: { marginLeft: "8px", fontSize: t.sm, color: color.fg3 },
  grades: {
    marginTop: "16px",
    paddingTop: "14px",
    borderTop: `1px solid ${color.rule}`,
  },
  gradeLede: {
    marginTop: 0,
    marginBottom: "10px",
    fontSize: t.md,
    lineHeight: t.lh,
    color: color.fg2,
  },
  gradeBars: {
    display: "grid",
    gridTemplateColumns: "40px minmax(0, 1fr)",
    alignItems: "center",
    rowGap: "6px",
  },
  gk: { fontSize: t.sm, color: color.fg3 },
  stack: {
    display: "flex",
    height: "8px",
    backgroundColor: color.rule,
    gap: "1px",
  },
  seg: { display: "block", height: "100%", backgroundColor: color.fg },
  legendItem: {
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
    marginRight: "12px",
  },
  legendSw: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    backgroundColor: color.fg,
  },
  blk: {
    paddingTop: "14px",
    paddingInline: "20px",
    paddingBottom: "14px",
    borderBottom: `1px solid ${color.rule}`,
  },
  lead: { backgroundColor: color.raise },
  h3: {
    marginTop: 0,
    marginBottom: "6px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
    gap: "12px",
  },
  title: { color: color.fg2 },
  lede: {
    marginTop: 0,
    marginBottom: "12px",
    fontSize: t.lg,
    lineHeight: t.lhLede,
    color: color.fg2,
  },
  b: {
    color: color.fg,
    fontWeight: t.w500,
    fontVariantNumeric: "tabular-nums",
  },
  stand: { marginBottom: "14px" },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
  sk: { height: "170px", backgroundColor: color.panel },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    marginTop: "14px",
    fontSize: t.md,
  },
  th: {
    textAlign: "left",
    fontWeight: t.w400,
    fontSize: t.sm,
    color: color.fg3,
    paddingBottom: "6px",
  },
  num: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    paddingLeft: "10px",
    whiteSpace: "nowrap",
  },
  strong: { color: color.fg },
  td: { paddingBlock: "6px", color: color.fg2, verticalAlign: "top" },
  ruled: { borderTop: `1px solid ${color.rule}` },
  cat: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    textAlign: "left",
    fontSize: "inherit",
    color: { default: color.fg2, ":hover": color.fg },
    cursor: "pointer",
  },
  bar: {
    position: "relative",
    display: "block",
    height: "3px",
    marginTop: "5px",
    backgroundColor: color.rule,
  },
  barIn: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: color.fg2,
  },
  barCity: {
    position: "absolute",
    top: "-3px",
    bottom: "-3px",
    width: "1px",
    backgroundColor: color.fg,
  },
});
