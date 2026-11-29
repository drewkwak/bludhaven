// The restaurants behind a restaurant-inspection count, by name: the ones failing right now (closed
// by the Health Department, a latest grade of C, or a latest score of 28 or more), worst first.
// Restaurants are businesses and their inspections are public records, so they are named; nobody's
// personal name is. Open a row for its latest inspection and the violations cited.
import * as stylex from "@stylexjs/stylex";
import { useContext, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { BootContext } from "../timeline/events";
import {
  day,
  FAIL,
  failing,
  joinPath,
  titleCase,
  toRestaurant,
  worstFirst,
  type RestaurantsIndex,
} from "./failing";

const SHOWN = 6;

export function Restaurants({
  id,
  level,
  places,
}: {
  id: string;
  level: "tract" | "nta" | "zip";
  places: Places | undefined;
}) {
  const boot = useContext(BootContext);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const nta =
    level === "tract"
      ? places?.tract[id]?.[1]
      : level === "nta"
        ? id
        : undefined;
  const st = useAsync(
    boot && boot.root.datasets.restaurants
      ? async () => {
          const m = await loadManifest(boot.root, boot.datasets, "restaurants");
          const f = m?.files;
          if (!f?.index || !f.nta) return null;
          const index = await pubJson<RestaurantsIndex>(f.index);
          const shards =
            level === "zip" ? (index.zip_ntas?.[id] ?? []) : nta ? [nta] : [];
          if (!shards.length) return null;
          const rows = (
            await Promise.all(
              shards.map((n) =>
                pubJson<unknown[][]>(joinPath(f.nta!, `${n}.json`)).catch(
                  () => [],
                ),
              ),
            )
          ).flat();
          const col = (k: string) =>
            (index.fields as readonly string[]).indexOf(k);
          const key =
            level === "tract"
              ? col("tract")
              : level === "zip"
                ? col("zip")
                : col("nta");
          const here = rows
            .filter((r) => String(r[key]) === id)
            .map((r) => toRestaurant(r, index.fields));
          return { here, violations: index.violations ?? {} };
        }
      : null,
    [id, level, nta],
  ).data;
  if (!st) return null;
  const bad = failing(st.here).sort(worstFirst);
  const total = st.here.length;
  const shown = all ? bad : bad.slice(0, SHOWN);
  return (
    <div {...stylex.props(s.wrap)}>
      <h3 {...stylex.props(s.h3)}>
        <span {...stylex.props(s.title)}>Failing restaurants</span>
        <span>latest inspection</span>
      </h3>
      <p {...stylex.props(s.lede)}>
        {bad.length ? (
          <>
            <b {...stylex.props(s.b)}>{count(bad.length)}</b> of {count(total)}{" "}
            restaurants here are failing on their latest inspection.
          </>
        ) : (
          <>
            None of the {count(total)} restaurants here is failing on its latest
            inspection.
          </>
        )}
      </p>
      {shown.length ? (
        <ul {...stylex.props(s.list)}>
          {shown.map((r, n) => {
            const isOpen = open === r.camis;
            return (
              <li key={r.camis} {...stylex.props(n > 0 && s.ruled)}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : r.camis)}
                  {...stylex.props(s.row)}
                >
                  <span
                    {...stylex.props(
                      s.mark,
                      r.failed & FAIL.closed
                        ? s.markClosed
                        : r.grade
                          ? null
                          : s.markNone,
                    )}
                  >
                    {r.failed & FAIL.closed ? "✕" : (r.grade ?? "–")}
                  </span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name)}>{titleCase(r.name)}</span>
                    <span {...stylex.props(s.sub)}>
                      {[r.address && titleCase(r.address), r.cuisine]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span {...stylex.props(s.score)}>
                    {r.failed & FAIL.closed ? (
                      <span {...stylex.props(s.closed)}>Closed</span>
                    ) : r.score != null ? (
                      <>
                        {r.score}
                        <span {...stylex.props(s.pts)}> pts</span>
                      </>
                    ) : null}
                  </span>
                </button>
                {isOpen ? (
                  <div {...stylex.props(s.detail)}>
                    <p {...stylex.props(s.dl)}>
                      Inspected {day(r.inspected)}
                      {r.score != null ? <>, scored {r.score}</> : null}
                      {r.critical ? <>, {count(r.critical)} critical</> : null}.
                      {r.last_closed ? (
                        <>
                          {" "}
                          Last closed by the Health Department{" "}
                          {day(r.last_closed)}.
                        </>
                      ) : null}
                      {r.grade && r.graded ? (
                        <>
                          {" "}
                          Grade {r.grade} posted {day(r.graded)}.
                        </>
                      ) : null}
                    </p>
                    {r.codes.length ? (
                      <ul {...stylex.props(s.codes)}>
                        {r.codes.map((c) => (
                          <li key={c} {...stylex.props(s.code)}>
                            <span {...stylex.props(s.cc)}>{c}</span>
                            {st.violations[c] ?? ""}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {bad.length > SHOWN ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          {...stylex.props(s.more)}
        >
          {all ? "Show fewer" : `Show all ${count(bad.length)}`}
        </button>
      ) : null}
      <p {...stylex.props(s.mth)}>
        Failing means closed by the Health Department, a latest grade of C, or a
        latest score of 28 or more (lower scores are better; under 14 is an A).
        Open one for its violations.
      </p>
    </div>
  );
}

const s = stylex.create({
  wrap: {
    marginTop: "16px",
    paddingTop: "14px",
    borderTop: `1px solid ${color.rule}`,
  },
  h3: {
    display: "flex",
    justifyContent: "space-between",
    marginTop: 0,
    marginBottom: "8px",
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg3,
  },
  title: { color: color.fg2 },
  lede: {
    marginTop: 0,
    marginBottom: "8px",
    fontSize: t.md,
    lineHeight: t.lh,
    color: color.fg2,
  },
  b: {
    color: color.fg,
    fontWeight: t.w500,
    fontVariantNumeric: "tabular-nums",
  },
  list: { listStyle: "none", margin: 0, padding: 0 },
  ruled: { borderTop: `1px solid ${color.rule}` },
  row: {
    display: "grid",
    gridTemplateColumns: "22px minmax(0, 1fr) auto",
    alignItems: "baseline",
    columnGap: "10px",
    width: "100%",
    paddingBlock: "7px",
    paddingInline: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    textAlign: "left",
    fontFamily: "inherit",
    fontSize: "inherit",
    color: { default: color.fg2, ":hover": color.fg },
    cursor: "pointer",
  },
  mark: {
    fontSize: t.sm,
    fontWeight: t.w500,
    color: color.fg,
    textAlign: "center",
    fontVariantNumeric: "tabular-nums",
  },
  markClosed: { color: color.danger },
  markNone: { color: color.fg3 },
  who: { display: "flex", flexDirection: "column", minWidth: 0 },
  name: {
    fontSize: t.md,
    color: color.fg,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  sub: {
    fontSize: t.sm,
    color: color.fg3,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  score: {
    fontSize: t.md,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  pts: { fontSize: t.sm, color: color.fg3 },
  closed: { fontSize: t.sm, color: color.danger },
  detail: { paddingLeft: "32px", paddingBottom: "8px" },
  dl: {
    marginTop: 0,
    marginBottom: "6px",
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  codes: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    rowGap: "4px",
  },
  code: {
    display: "grid",
    gridTemplateColumns: "34px minmax(0, 1fr)",
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg3,
  },
  cc: { color: color.fg2, fontVariantNumeric: "tabular-nums" },
  more: {
    marginTop: "6px",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    fontFamily: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.ice },
    cursor: "pointer",
  },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
});
