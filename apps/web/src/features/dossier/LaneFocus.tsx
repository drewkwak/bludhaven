// What a clicked count was, over the building page's strip (BuildingPage, #lane-<key>).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { StripLane } from "./EventStrip";
import { monthLong, monthShort } from "./format";

/**
 * What a clicked count was: the lane's total in the last twelve months, the months it fell in, newest
 * first, and the way back. Records are counted per month in the building files, so the months are as
 * close to "which ones" as this page gets; open HPD violations are listed by name under Still open.
 */
export default function LaneFocus({
  lane,
  c,
  end,
  openHere,
}: {
  lane: StripLane;
  c: Map<number, number> | null;
  end: number;
  openHere: boolean;
}) {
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
    </section>
  );
}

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
});
