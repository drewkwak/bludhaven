// The side panel for a selected neighborhood or ZIP code, below its lede: where it stands among
// every place of its kind on the map's own key, its rent over time with the margin band against its
// typical tract and the city's, and (neighborhoods) its counts across datasets
// against the median neighborhood. Everything comes from files the map already loaded or the lanes
// load on demand. Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { useMemo } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import {
  count,
  NO_VALUE,
  usd,
  type CubeEntry,
  type ViewSearch,
} from "@bludhaven/schema";
import { TrendChart } from "@bludhaven/charts";
import { loadCube, loadIds, useAsync, type Places } from "../../lib/data";
import { trend, tractsIn } from "../../lib/stats";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { useEventLanes } from "../timeline/events";
import { ratioText } from "../dossier/format";
import { stand } from "../dossier/stand";
import { StandRow } from "../dossier/Standing";
import { Spark } from "./Spark";

const PINNED_ONLY = { layers: [], sel: [] } as unknown as ViewSearch;
const NONE = "\u0000";

export function AreaDetail({
  r,
  fr,
  places,
  id,
  selIndex,
  nav,
  period,
  fromPeriod,
  baseYear,
  tractEntry,
}: {
  r: Resolved;
  fr: Frame;
  places: Places | undefined;
  id: string;
  selIndex: number;
  nav: Nav;
  tractEntry?: CubeEntry;
  period: string;
  fromPeriod: string;
  baseYear?: number;
}) {
  const nta = r.info.level === "nta";
  const of = nta ? "neighborhoods" : "ZIP codes";
  const nm = nta ? places?.nta[id]?.[0] : undefined;
  const name =
    nm && nm.length <= 16 ? nm : nta ? "This neighborhood" : "This ZIP";
  const a = fr.areas[selIndex]!;

  // The strip for what the map shows: the amount, or the change since the baseline.
  const st = useMemo(() => {
    if (r.lens === "change") {
      if (a.change == null) return null;
      const all = fr.areas.flatMap((x) => (x.change == null ? [] : [x.change]));
      return stand(
        "change",
        all,
        a.change,
        a.changeMoe,
        fr.breaks,
        false,
        a.clear,
      );
    }
    if (a.value == null) return null;
    const all = fr.areas.flatMap((x) => (x.value == null ? [] : [x.value]));
    return stand("amount", all, a.value, a.moe, fr.breaks, a.top);
  }, [fr, a, r.lens]);

  return (
    <>
      {st ? (
        <div {...stylex.props(s.blk)}>
          <h3 {...stylex.props(s.h3)}>
            <span>Where it stands</span>
            <span>
              among {count(st.of)} {of}
            </span>
          </h3>
          <StandRow
            s={st}
            stack
            name={name}
            of={of}
            title={
              st.kind === "amount"
                ? `Median rent, ${period}`
                : `Change since ${fromPeriod}, after inflation`
            }
          />
        </div>
      ) : null}
      <AreaTrend
        r={r}
        id={id}
        nav={nav}
        places={places}
        tractEntry={tractEntry}
        baseYear={baseYear}
      />
      {nta && places ? (
        <AreaCounts id={id} places={places} year={r.year} />
      ) : null}
    </>
  );
}

/**
 * This place's rent path and margin against the typical place of its kind. Neighborhood medians
 * start with 2016–20, so a neighborhood also gets its typical tract and the city's, which go back to
 * 2005–09: the long view, on the same dollars.
 */
function AreaTrend({
  r,
  id,
  nav,
  places,
  tractEntry,
  baseYear,
}: {
  r: Resolved;
  id: string;
  nav: Nav;
  places?: Places;
  tractEntry?: CubeEntry;
  baseYear?: number;
}) {
  const nta = r.info.level === "nta";
  const long = nta && places && tractEntry ? tractEntry : undefined;
  const st = useAsync(async () => {
    const [ids, cube, tIds, tCube] = await Promise.all([
      loadIds(r.info.entry.ids),
      loadCube(r.info.entry.series[r.basis]!),
      long ? loadIds(long.ids) : undefined,
      long?.series[r.basis] ? loadCube(long.series[r.basis]!) : undefined,
    ]);
    const i = ids.indexOf(id);
    if (i < 0) return null;
    const own = new Map(
      cube.years.map((y) => [
        y.year,
        y.value[i] === NO_VALUE
          ? null
          : ([y.value[i]!, y.moe[i] === NO_VALUE ? null : y.moe[i]!] as const),
      ]),
    );
    if (tIds && tCube && places) {
      const tr = trend(
        tCube,
        tIds,
        tractsIn({ kind: "nta", id }, places),
        NONE,
      );
      const keep = tr.years
        .map((y, k) => (y >= 2009 ? k : -1))
        .filter((k) => k >= 0);
      const years = keep.map((k) => tr.years[k]!);
      return {
        years,
        v: years.map((y) => own.get(y)?.[0] ?? null),
        m: years.map((y) => own.get(y)?.[1] ?? null),
        area: keep.map((k) => tr.area[k] ?? null),
        city: keep.map((k) => tr.city[k] ?? null),
        long: true,
      };
    }
    const tr = trend(cube, ids, new Set(), NONE);
    return {
      years: tr.years,
      v: tr.years.map((y) => own.get(y)?.[0] ?? null),
      m: tr.years.map((y) => own.get(y)?.[1] ?? null),
      area: null,
      city: tr.city,
      long: false,
    };
  }, [id, r.basis, r.info.entry.ids, long?.ids]).data;
  if (st === undefined)
    return (
      <div {...stylex.props(s.blk)}>
        <div {...stylex.props(s.sk)} />
      </div>
    );
  if (!st) return null;
  const kind = nta ? "neighborhood" : "ZIP code";
  const period = (y: number) =>
    (long?.periods[y] ?? r.info.entry.periods[y] ?? String(y)).replace(
      "-",
      "–",
    );
  return (
    <div {...stylex.props(s.blk)}>
      <h3 {...stylex.props(s.h3)}>
        <span>Rent over time</span>
        <span>
          {r.basis === "nominal"
            ? "nominal dollars"
            : `${baseYear ?? ""} dollars`}
        </span>
      </h3>
      <TrendChart
        years={st.years}
        series={[
          {
            key: "a",
            label: nta ? "This neighborhood" : "This ZIP",
            values: st.v,
            style: "solid",
            strong: true,
          },
          ...(st.area
            ? [
                {
                  key: "t",
                  label: "Its typical tract",
                  values: st.area,
                  style: "dashed" as const,
                },
              ]
            : []),
          { key: "c", label: "City", values: st.city, style: "dotted" },
        ]}
        band={{
          lo: st.v.map((v, i) =>
            v != null && st.m[i] != null ? v - st.m[i]! : null,
          ),
          hi: st.v.map((v, i) =>
            v != null && st.m[i] != null ? v + st.m[i]! : null,
          ),
          label: "90% margin",
        }}
        current={r.year}
        baseline={r.lens === "change" ? r.from : undefined}
        format={(v) => usd(v)}
        onPick={(y) => nav({ year: y })}
        summary={
          st.long
            ? `Median gross rent in this neighborhood by year with its margin of error, the median of its tracts, and the city's typical tract.`
            : `Median gross rent in this ZIP code by year with its margin of error, against the typical ZIP code in the city.`
        }
      />
      <p {...stylex.props(s.mth)}>
        {st.long
          ? `The solid line is the neighborhood's own median, published from ${period(st.years[st.v.findIndex((v) => v != null)] ?? r.year)}. Dashed is its typical tract and dotted the city's, back to ${period(st.years[0] ?? r.year)}.`
          : `The dotted line is the typical ${kind}, the median of all of them.`}{" "}
        Click to move the map's year.
      </p>
    </div>
  );
}

/** Counts summed over the neighborhood's tracts, each against the median neighborhood that year. */
function AreaCounts({
  id,
  places,
  year,
}: {
  id: string;
  places: Places;
  year: number;
}) {
  const inside = useMemo(
    () => tractsIn({ kind: "nta", id }, places),
    [id, places],
  );
  const peers = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(places.tract).map(([tid, x]) => [tid, x[1]]),
      ),
    [places],
  );
  const events = useEventLanes(
    PINNED_ONLY,
    undefined,
    inside,
    undefined,
    peers,
  );
  if (!events.length) return null;
  return (
    <div {...stylex.props(s.blk)}>
      <h3 {...stylex.props(s.h3)}>
        <span>Across datasets</span>
        <span>counts {year}</span>
      </h3>
      <table {...stylex.props(s.table)}>
        <tbody>
          {events.map((e, n) => {
            const j = e.years.indexOf(year);
            const x = j >= 0 ? (e.values[j] ?? null) : null;
            const ty = j >= 0 ? (e.typical?.[j] ?? null) : null;
            const rt = ratioText(x, ty);
            const shown = rt ? Number.parseFloat(rt) : Number.NaN;
            return (
              <tr key={e.id} {...stylex.props(n > 0 && s.ruled)}>
                <td {...stylex.props(s.td)}>{e.name}</td>
                <td {...stylex.props(s.td, s.v)}>
                  {x != null ? count(x) : "–"}
                </td>
                <td
                  {...stylex.props(
                    s.td,
                    s.ratio,
                    (shown >= 2 || shown <= 0.5) && s.ratioOn,
                  )}
                  title={
                    ty != null
                      ? `Typical neighborhood: ${count(Math.round(ty))}`
                      : undefined
                  }
                >
                  {rt ?? ""}
                </td>
                <td {...stylex.props(s.td, s.sp)}>
                  <Spark values={e.values} typical={e.typical} at={j} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p {...stylex.props(s.mth)}>
        Summed over the neighborhood's tracts. × is the count against the median
        neighborhood the same year, which is also the dotted line; 2× or more,
        or half or less, is brighter. Bigger neighborhoods count more.
      </p>
    </div>
  );
}

const s = stylex.create({
  blk: {
    paddingTop: "14px",
    paddingInline: "20px",
    paddingBottom: "12px",
    borderBottom: `1px solid ${color.rule}`,
  },
  h3: {
    marginTop: 0,
    marginBottom: "10px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
  },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
  sk: { height: "170px", backgroundColor: color.raise },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "inherit",
    color: "inherit",
  },
  td: {
    paddingBlock: "6px",
    paddingInline: 0,
    textAlign: "left",
    fontWeight: t.w400,
    verticalAlign: "middle",
    color: color.fg2,
  },
  ruled: { borderTop: `1px solid ${color.rule}` },
  v: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    paddingLeft: "12px",
    color: color.fg,
  },
  ratio: {
    width: "40px",
    paddingLeft: "6px",
    fontSize: t.sm,
    color: color.fg3,
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  ratioOn: { color: color.fg2 },
  sp: { width: "64px", paddingLeft: "12px" },
});
