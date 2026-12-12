import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { count, usd } from "@bludhaven/schema/format";
import { monthIndex } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { monthLong, monthShort } from "./format";
import { rich, slot } from "./Page";
import { laneRecords, RECORD_LANES, type LaneRecords } from "./lotRecords";
import type { StripLane } from "./EventStrip";
import { sentenceCase } from "../../lib/lowerName";
import { intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const SHOWN = 8;
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(intlLocale(), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const recMonth = (d: string) => monthIndex(Number(d.slice(0, 4)), Number(d.slice(5, 7)));

export default function LaneFocus({ bbl, lane, c, end, openHere }: { bbl: string; lane: StripLane; c: Map<number, number> | null; end: number; openHere: boolean }) {
  const [recs, setRecs] = useState<LaneRecords | null | undefined>(RECORD_LANES.has(lane.key) ? undefined : null);
  const [all, setAll] = useState(false), [back, setBack] = useState(false);
  useEffect(() => {
    let live = true;
    setAll(false);
    if (!RECORD_LANES.has(lane.key)) return setRecs(null);
    setRecs(undefined);
    laneRecords(bbl, c ? `${lane.key}:C` : lane.key).then((r) => live && setRecs(r ?? null), () => live && setRecs(null));
    return () => { live = false; };
  }, [bbl, lane.key, !!c]);
  useEffect(() => { try { setBack(new URL(document.referrer).origin === location.origin && history.length > 1); } catch { setBack(false); } }, []);

  const cells = c ?? lane.cells, months: [number, number][] = [];
  for (let mo = end; mo > end - 12; mo--) { const x = cells.get(mo) ?? 0; if (x) months.push([mo, x]); }
  const total12 = months.reduce((a, [, x]) => a + x, 0), label = c ? m.bld_focus_class_c() : lane.label;
  return (
    <section {...stylex.props(s.focus)} aria-label={m.bld_focus_aria({ label })}>
      <div {...stylex.props(s.focusK)}>
        <span>{m.bld_focus()}</span>
        <span {...stylex.props(s.focusLinks)}>
          {back ? <button type="button" onClick={() => history.back()} {...stylex.props(s.focusA)}>← {m.bld_back()}</button> : null}
          <a href="#strip" onClick={(e) => { e.preventDefault(); history.replaceState(null, "", location.pathname + location.search); dispatchEvent(new HashChangeEvent("hashchange")); }} {...stylex.props(s.focusA)}>{m.bld_focus_all()}</a>
        </span>
      </div>
      <p {...stylex.props(s.focusP)}>
        {rich((lane.total != null && !c ? m.bld_focus_line_total : m.bld_focus_line)({ head: slot(0), month: monthLong(end), total: count(lane.total ?? 0) }), <b {...stylex.props(s.focusB)}>{label}: {count(total12)}</b>)}
        {openHere ? <> {rich(m.bld_focus_open({ link: slot(0) }), <a href="#still-open" {...stylex.props(s.focusA)}>{m.bld_still_open()}</a>)}</> : null}
      </p>
      {months.length ? (
        <ol {...stylex.props(s.focusMonths)} aria-label={m.bld_focus_months()}>
          {months.map(([mo, x]) => <li key={mo} {...stylex.props(s.focusMonth)}><span>{monthShort(mo)}</span><b {...stylex.props(s.focusB)}>{count(x)}</b></li>)}
        </ol>
      ) : null}
      {recs?.rows.length ? (
        <>
          <ol {...stylex.props(s.recs)} aria-label={m.bld_focus_newest({ label })}>
            {(all ? recs.rows : recs.rows.slice(0, SHOWN)).map((raw, i) => {
              const detail = sentenceCase(raw.detail), type = sentenceCase(raw.type), status = sentenceCase(raw.status);
              return (
                <li key={`${raw.id ?? ""}-${raw.date}-${i}`} {...stylex.props(s.rec)}>
                  <span {...stylex.props(s.recDate)}>{fmtDay(raw.date)}</span>
                  <span {...stylex.props(s.recBody)}>
                    {detail ?? type ?? m.bld_focus_record()}{raw.amount != null ? <> · {usd(raw.amount)}</> : null}
                    <span {...stylex.props(s.recDim)}>{[detail && type ? (lane.key === "hpdviol" ? m.bld_class_other({ c: type }) : type) : null, status, raw.apt ? m.bld_where_apt({ apt: raw.apt }) : null, raw.id ? `#${raw.id}` : null].filter(Boolean).join(" · ")}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <p {...stylex.props(s.recFoot)}>
            {recs.rows.length > SHOWN && !all ? <button type="button" onClick={() => setAll(true)} {...stylex.props(s.focusA)}>{m.bld_focus_show_all({ n: count(recs.rows.length) })}</button> : null}
            <span>{recs.total > recs.rows.length ? m.bld_focus_newest_of({ n: count(recs.rows.length), total: count(recs.total), month: monthLong(recMonth(recs.from)) }) : m.bld_focus_all_since({ count: recs.total, n: count(recs.total), month: monthLong(recMonth(recs.from)) })}</span>
          </p>
        </>
      ) : recs ? <p {...stylex.props(s.recFoot)}>{m.bld_focus_none({ month: monthLong(recMonth(recs.from)) })}</p>
        : recs === undefined ? <p {...stylex.props(s.recFoot)}>{m.bld_focus_reading()}</p> : null}
    </section>
  );
}

const s = stylex.create({
  focus: { marginBottom: "14px", paddingBlock: "12px", paddingInline: "14px", backgroundColor: color.raise },
  focusK: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  focusLinks: { display: "flex", gap: "16px" },
  focusA: { appearance: "none", borderWidth: 0, backgroundColor: "transparent", padding: 0, font: "inherit", cursor: "pointer", color: { default: color.fg2, ":hover": color.fg }, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: "none", ":focus-visible": `1px solid ${color.ice}` } },
  focusP: { marginTop: "6px", marginBottom: 0, fontSize: t.md, lineHeight: 1.5, color: color.fg2 },
  focusB: { color: color.fg, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  focusMonths: { listStyle: "none", margin: 0, marginTop: "10px", padding: 0, display: "flex", flexWrap: "wrap", columnGap: "18px", rowGap: "4px", fontSize: t.sm, color: color.fg3 },
  focusMonth: { display: "inline-flex", gap: "6px", fontVariantNumeric: "tabular-nums" },
  recs: { listStyle: "none", margin: 0, marginTop: "12px", padding: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  rec: { display: "grid", gridTemplateColumns: "96px minmax(0,1fr)", gap: "12px", paddingBlock: "7px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, fontSize: t.sm, lineHeight: 1.45 },
  recDate: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  recBody: { color: color.fg, display: "flex", flexDirection: "column", gap: "2px", overflowWrap: "anywhere" },
  recDim: { color: color.fg3, fontSize: t.xs },
  recFoot: { display: "flex", gap: "16px", alignItems: "baseline", flexWrap: "wrap", marginTop: "8px", marginBottom: 0, fontSize: t.xs, color: color.fg3 },
});
