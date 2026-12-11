// The rows of the birthplace answer (features/place/Birthplace): the place asked about, the
// neighborhoods with the most people born in a country, countries with their shares, and the city
// year by year. Each row is a name, a second line, a count and its rail.
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { railScale, type RailScale } from "../../lib/rail";
import {
  shareMoe,
  sureness,
  type BirthplaceSet,
  type BirthRow,
  type CountryRow,
  type Hood,
} from "../../lib/birthplace";
import { Rail, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

export const COLS = "minmax(0,1fr) 112px";
export const pc = (x: number) => (x > 0 && x < 1 ? "<1" : String(Math.round(x)));
export const joinSub = (parts: string[]) => parts.filter(Boolean).join(" · ");

export function H3({ left, right }: { left: string; right?: string }) {
  return (
    <h3 {...stylex.props(st.h3)}>
      <span>{left}</span>
      {right === undefined ? null : <span>{right}</span>}
    </h3>
  );
}

/** The place asked about: its count and share, or that there are too few to measure. */
export function HereRow({ row, ci, name }: { row: BirthRow; ci: number; name: string }) {
  const v = row.c[ci];
  const n = v?.[0],
    pop = row.pop[0];
  const ok = v !== undefined && n != null && sureness(v) !== "thin" && pop != null && pop > 0;
  const sub = ok
    ? msg.bp_here_value({ pct: pc((n / pop) * 100), moe: String(Math.max(1, Math.round(shareMoe(v, row.pop) ?? 0))) })
    : msg.bp_here_thin();
  return (
    <>
      <H3 left={msg.bp_here({ place: name })} />
      <ol {...stylex.props(s.rows, st.gap)}>
        <li {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
          <span {...stylex.props(s.who)}>
            <span {...stylex.props(s.name, s.strong)}>{name}</span>
            <span {...stylex.props(s.sub)}>{sub}</span>
          </span>
          <span {...stylex.props(s.val, s.strong)}>{ok ? count(n) : "–"}</span>
        </li>
      </ol>
    </>
  );
}

export function HoodRows({
  set,
  hoods,
  scale,
  title,
  hoodName,
  pick,
}: {
  set: BirthplaceSet;
  hoods: Hood[];
  scale: RailScale;
  title: string;
  hoodName: (id: string) => string;
  pick: (id: string) => void;
}) {
  if (!hoods.length) return null;
  const was = (h: Hood) =>
    h.was !== undefined && set.earlier ? msg.bp_row_then({ n: count(h.was), years: set.earlier.years }) : "";
  return (
    <>
      <H3 left={title} right={set.years} />
      <ol {...stylex.props(s.rows, st.gap)}>
        {hoods.map((h, k) => (
          <li key={h.id}>
            <button
              type="button"
              onClick={() => pick(h.id)}
              {...stylex.props(s.row, s.button)}
              style={{ gridTemplateColumns: COLS }}
            >
              <Cells
                name={hoodName(h.id)}
                sub={joinSub([
                  msg.bp_row_pct({ pct: pc(h.pct) }),
                  h.sure === "rough" ? msg.bp_row_rough() : "",
                  was(h),
                ])}
                n={h.n}
                scale={scale}
                top={k === 0}
              />
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

/** A row's name and second line, its count and its rail. */
export function Cells({
  name,
  sub,
  n,
  scale,
  top,
}: {
  name: string;
  sub: ReactNode;
  n: number;
  scale: RailScale;
  top: boolean;
}) {
  return (
    <>
      <span {...stylex.props(s.who)}>
        <span {...stylex.props(s.name, top && s.strong)}>{name}</span>
        <span {...stylex.props(s.sub)}>{sub}</span>
      </span>
      <span {...stylex.props(s.cell)}>
        <span {...stylex.props(s.val, top && s.strong)}>{count(n)}</span>
        <Rail scale={scale} value={n} strong={top} title={`${name} ${count(n)}`} />
      </span>
    </>
  );
}

/** A country row: a button that asks where people born there live, when the search can read the country. */
export function CountryItem({
  name,
  sub,
  n,
  scale,
  top,
  go,
}: {
  name: string;
  sub: string;
  n: number;
  scale: RailScale;
  top: boolean;
  go?: () => void;
}) {
  const cells = <Cells name={name} sub={sub} n={n} scale={scale} top={top} />;
  return (
    <li>
      {go ? (
        <button type="button" onClick={go} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
          {cells}
        </button>
      ) : (
        <span {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
          {cells}
        </span>
      )}
    </li>
  );
}

/** A country row's second line: its share (here and citywide), how sure, and its 2015–2019 count when clearly different. */
export function countrySub(set: BirthplaceSet, c: CountryRow, cityPct: number | undefined): string {
  return joinSub([
    cityPct === undefined
      ? msg.bp_row_share({ pct: pc(c.pct) })
      : msg.bp_row_share_city({ pct: pc(c.pct), city: pc(cityPct) }),
    c.sure === "rough" ? msg.bp_row_rough() : "",
    c.was !== undefined && set.earlier ? msg.bp_row_then({ n: count(c.was), years: set.earlier.years }) : "",
  ]);
}

/** The city's count every few years, 1-year estimates, newest first. */
export function Years({ rows }: { rows: { year: number; n: number }[] }) {
  const first = rows[0]?.year,
    last = rows.at(-1)?.year;
  if (rows.length < 2 || first === undefined || last === undefined) return null;
  const shown = rows
    .filter((r) => r.year === last || r.year === first || r.year % 5 === 0 || r.year === 2019)
    .reverse();
  const scale = railScale(rows.map((r) => r.n));
  return (
    <>
      <H3 left={msg.bp_by_year()} right={msg.bp_by_year_unit()} />
      <ol {...stylex.props(s.rows)}>
        {shown.map((r) => (
          <li key={r.year} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
            <span {...stylex.props(s.name)}>{r.year}</span>
            <span {...stylex.props(s.cell)}>
              <span {...stylex.props(s.val)}>{count(r.n)}</span>
              <Rail scale={scale} value={r.n} title={`${r.year} ${count(r.n)}`} />
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

export const st = stylex.create({
  h3: {
    margin: "10px 0 4px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
    columnGap: "8px",
  },
  gap: { marginBottom: "6px" },
});
