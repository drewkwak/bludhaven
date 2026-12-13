// Rent-stabilized units on one lot by tax bill year: one column per year, with a thin line at the
// lot's homes today so "all of them" and "a few" read at a glance. The key above names the year under
// the pointer or keyboard cursor; with none, the latest. A missing year is a gap, not a zero. Nothing animates.
import * as stylex from "@stylexjs/stylex";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { scrub as scrubOf } from "../../lib/scrub";
import { m } from "../../paraglide/messages.js";
import { rich, slot } from "./i18n";

const H = 64;

export function Stabilized({ years, homes }: { years: { year: number; units: number }[]; homes: number | null }) {
  const [cur, setCur] = useState<number | null>(null);
  const y0 = years[0]!.year, y1 = years[years.length - 1]!.year;
  const by = new Map(years.map((y) => [y.year, y.units]));
  const max = Math.max(1, homes ?? 0, ...years.map((y) => y.units));
  const span = y1 - y0 + 1;
  const at = cur ?? y1;
  const v = by.get(at);
  const move = (e: PointerEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    setCur(Math.min(y1, Math.max(y0, y0 + Math.floor(((e.clientX - b.left) / b.width) * span))));
  };
  const scrub = scrubOf(move, () => setCur(null));
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") setCur(Math.max(y0, at - 1));
    else if (e.key === "ArrowRight") setCur(Math.min(y1, at + 1));
    else if (e.key === "Home") setCur(y0);
    else if (e.key === "End") setCur(y1);
    else if (e.key === "Escape") setCur(null);
    else return;
    e.preventDefault();
  };
  return (
    <figure {...stylex.props(s.fig)}>
      <div {...stylex.props(s.key)} aria-live="polite">
        <span {...stylex.props(s.when)}>{m.bld_stab_key_bill({ year: at })}</span>
        <span>{v != null ? homes && v >= homes
          ? <>{rich(m.bld_stab_key_all({ all: slot(0) }), <b {...stylex.props(s.val)}>{m.bld_stab_key_all_n({ n: count(homes) })}</b>)}{v > homes ? <span {...stylex.props(s.dim)}> {m.bld_stab_key_lists({ n: count(v) })}</span> : null}</>
          : <>{rich(m.bld_stab_key_some({ n: slot(0) }), <b {...stylex.props(s.val)}>{count(v)}</b>)}{homes ? <span {...stylex.props(s.dim)}> {m.bld_stab_key_of({ n: count(homes) })}</span> : null}</>
          : <span {...stylex.props(s.dim)}>{m.bld_stab_key_none()}</span>}</span>
      </div>
      <div {...stylex.props(s.plot)}>
        {homes ? <i {...stylex.props(s.homes)} style={{ bottom: `${(homes / max) * 100}%` }} aria-hidden="true" /> : null}
        {Array.from({ length: span }, (_, i) => {
          const yr = y0 + i, u = by.get(yr);
          return (
            <span key={yr} {...stylex.props(s.col)} aria-hidden="true">
              {u != null ? <i {...stylex.props(s.bar, yr === at && s.barOn, u === 0 && s.zero)} style={{ height: u ? `${Math.max(3, (u / max) * 100)}%` : undefined }} /> : null}
            </span>
          );
        })}
        <div {...stylex.props(s.hit)} tabIndex={0} role="slider" aria-label={m.bld_stab_slider()}
          aria-valuemin={y0} aria-valuemax={y1} aria-valuenow={at}
          aria-valuetext={`${at}: ${v != null ? m.bld_stab_units({ count: v, n: v }) : m.bld_stab_key_none()}`}
          {...scrub} onKeyDown={key} onBlur={() => setCur(null)} />
      </div>
      <div {...stylex.props(s.axis)} aria-hidden="true"><span>{y0}</span><span>{y1}</span></div>
    </figure>
  );
}

const s = stylex.create({
  fig: { margin: 0 },
  key: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "16px", minHeight: "22px", marginBottom: "8px", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  when: { color: color.fg, fontWeight: t.w500 },
  val: { color: color.fg, fontWeight: t.w500 },
  dim: { color: color.fg3 },
  plot: { position: "relative", display: "flex", alignItems: "flex-end", gap: "2px", height: `${H}px`, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  col: { flex: 1, height: "100%", display: "flex", alignItems: "flex-end" },
  bar: { display: "block", width: "100%", backgroundColor: color.fg3 },
  barOn: { backgroundColor: color.fg },
  zero: { height: "1px", backgroundColor: color.fg3 },
  homes: { position: "absolute", left: 0, right: 0, height: 0, borderTopWidth: "1px", borderTopStyle: "dashed", borderTopColor: color.fg3, pointerEvents: "none" },
  hit: { position: "absolute", inset: 0, cursor: "crosshair", touchAction: "pan-y", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "4px" },
  axis: { display: "flex", justifyContent: "space-between", marginTop: "4px", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
});
