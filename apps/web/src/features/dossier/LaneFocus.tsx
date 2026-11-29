// What a clicked count was, over the building page's strip (BuildingPage, #lane-<key>).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { count, usd } from "@bludhaven/schema/format";
import { monthIndex } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { StripLane } from "./EventStrip";
import { monthLong, monthShort } from "./format";
import { lowerName } from "../../lib/lowerName";
import { laneRecords, RECORD_LANES, type LaneRecords } from "./lotRecords";

const SHOWN = 8;
/** City tables often write in capitals: "HEAT/HOT WATER" reads as "Heat/hot water", acronyms kept. */
const tidy = (x: string | null) => {
  if (!x || x !== x.toUpperCase() || !/[A-Z]{3}/.test(x)) return x;
  const l = lowerName(x);
  return l.charAt(0).toUpperCase() + l.slice(1);
};
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * What a clicked count was: the lane's total in the last twelve months, the months it fell in, newest
 * first, the records themselves by name when the lotrecords set is published, and the way back.
 */
export default function LaneFocus({
  bbl,
  lane,
  c,
  end,
  openHere,
}: {
  bbl: string;
  lane: StripLane;
  c: Map<number, number> | null;
  end: number;
  openHere: boolean;
}) {
  const [recs, setRecs] = useState<LaneRecords | null | undefined>(RECORD_LANES.has(lane.key) ? undefined : null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    setAll(false);
    if (!RECORD_LANES.has(lane.key)) return setRecs(null);
    setRecs(undefined);
    laneRecords(bbl, c ? `${lane.key}:C` : lane.key).then((r) => live && setRecs(r ?? null), () => live && setRecs(null));
    return () => { live = false; };
  }, [bbl, lane.key, !!c]);
  const cells = c ?? lane.cells;
  const months: [number, number][] = [];
  for (let m = end; m > end - 12; m--) {
    const n = cells.get(m) ?? 0;
    if (n) months.push([m, n]);
  }
  const n = months.reduce((a, [, x]) => a + x, 0);
  const label = c ? "Immediately hazardous HPD violations (class C)" : lane.label;
  const [back, setBack] = useState(false);
  useEffect(() => {
    try {
      setBack(new URL(document.referrer).origin === location.origin && history.length > 1);
    } catch {
      setBack(false);
    }
  }, []);
  return (
    <section {...stylex.props(s.focus)} aria-label={`What you clicked: ${label}`}>
      <div {...stylex.props(s.focusK)}>
        <span>What you clicked</span>
        <span {...stylex.props(s.focusLinks)}>
          {back ? (
            <button type="button" onClick={() => history.back()} {...stylex.props(s.focusA)}>
              ← Back
            </button>
          ) : null}
          <a
            href="#strip"
            onClick={(e) => {
              e.preventDefault();
              history.replaceState(null, "", location.pathname + location.search);
              dispatchEvent(new HashChangeEvent("hashchange"));
            }}
            {...stylex.props(s.focusA)}
          >
            Show every record type
          </a>
        </span>
      </div>
      <p {...stylex.props(s.focusP)}>
        <b {...stylex.props(s.focusB)}>
          {label}: {count(n)}
        </b>{" "}
        at this building in the twelve months to {monthLong(end)}
        {lane.total != null && !c ? <>, {count(lane.total)} since 2010</> : null}.
        {openHere ? (
          <>
            {" "}
            The ones still open are listed by name under{" "}
            <a href="#still-open" {...stylex.props(s.focusA)}>
              Still open
            </a>
            .
          </>
        ) : null}
      </p>
      {months.length ? (
        <ol {...stylex.props(s.focusMonths)} aria-label="By month, newest first">
          {months.map(([m, x]) => (
            <li key={m} {...stylex.props(s.focusMonth)}>
              <span>{monthShort(m)}</span>
              <b {...stylex.props(s.focusB)}>{count(x)}</b>
            </li>
          ))}
        </ol>
      ) : null}
      {recs?.rows.length ? (
        <>
          <ol {...stylex.props(s.recs)} aria-label={`${label}, newest first`}>
            {(all ? recs.rows : recs.rows.slice(0, SHOWN)).map((raw) => ({ ...raw, detail: tidy(raw.detail), type: tidy(raw.type), status: tidy(raw.status) })).map((r, i) => (
              <li key={`${r.id ?? ""}-${r.date}-${i}`} {...stylex.props(s.rec)}>
                <span {...stylex.props(s.recDate)}>{day(r.date)}</span>
                <span {...stylex.props(s.recBody)}>
                  {r.detail ?? r.type ?? "Record"}
                  {r.amount != null ? <> · {usd(r.amount)}</> : null}
                  <span {...stylex.props(s.recDim)}>
                    {[r.detail && r.type ? (lane.key === "hpdviol" ? `Class ${r.type}` : r.type) : null, r.status, r.apt ? `Apartment ${r.apt}` : null, r.id ? `#${r.id}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <p {...stylex.props(s.recFoot)}>
            {recs.rows.length > SHOWN && !all ? (
              <button type="button" onClick={() => setAll(true)} {...stylex.props(s.focusA)}>Show all {count(recs.rows.length)}</button>
            ) : null}
            <span>
              {recs.total > recs.rows.length ? `The newest ${count(recs.rows.length)} of ${count(recs.total)}` : `All ${count(recs.total)}`} since {monthLong(monthOf(recs.from))}, from NYC Open Data.
            </span>
          </p>
        </>
      ) : recs ? (
        <p {...stylex.props(s.recFoot)}>No named records on file since {monthLong(monthOf(recs.from))}.</p>
      ) : recs === undefined ? (
        <p {...stylex.props(s.recFoot)}>Reading the records…</p>
      ) : null}
    </section>
  );
}

/** "2024-01-01" as the strip's month index. */
const monthOf = (d: string) => monthIndex(Number(d.slice(0, 4)), Number(d.slice(5, 7)));

const s = stylex.create({
  focus: {
    marginBottom: "14px",
    paddingBlock: "12px",
    paddingInline: "14px",
    backgroundColor: color.raise,
    borderLeft: `2px solid ${color.ice}`,
  },
  focusK: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  focusLinks: { display: "flex", gap: "16px" },
  focusA: {
    appearance: "none",
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    font: "inherit",
    cursor: "pointer",
    color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` },
  },
  focusP: { marginTop: "6px", marginBottom: 0, fontSize: t.md, lineHeight: 1.5, color: color.fg2 },
  focusB: { color: color.fg, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  focusMonths: {
    listStyle: "none",
    margin: 0,
    marginTop: "10px",
    padding: 0,
    display: "flex",
    flexWrap: "wrap",
    columnGap: "18px",
    rowGap: "4px",
    fontSize: t.sm,
    color: color.fg3,
  },
  focusMonth: { display: "inline-flex", gap: "6px", fontVariantNumeric: "tabular-nums" },
  recs: { listStyle: "none", margin: 0, marginTop: "12px", padding: 0, borderTop: `1px solid ${color.rule}` },
  rec: { display: "grid", gridTemplateColumns: "96px minmax(0,1fr)", gap: "12px", paddingBlock: "7px", borderBottom: `1px solid ${color.rule}`, fontSize: t.sm, lineHeight: 1.45 },
  recDate: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  recBody: { color: color.fg, display: "flex", flexDirection: "column", gap: "2px", overflowWrap: "anywhere" },
  recDim: { color: color.fg3, fontSize: t.xs },
  recFoot: { display: "flex", gap: "16px", alignItems: "baseline", flexWrap: "wrap", marginTop: "8px", marginBottom: 0, fontSize: t.xs, color: color.fg3 },
});
