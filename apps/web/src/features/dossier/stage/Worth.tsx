import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { laneHref, worthHref } from "../links";
import type { Worth as W } from "../types";
import { localHref } from "../../../lib/i18n";
import { m } from "../../../paraglide/messages.js";

export function Worth({ w, name, lead, id = "worth" }: { w: W | null | undefined; name: string; lead?: string; id?: string }) {
  if (!w || (!w.items.length && !w.also)) return null;
  return (
    <section aria-labelledby={id} {...stylex.props(s.worthBox)}>
      <h2 id={id} {...stylex.props(s.h)}><span {...stylex.props(s.h2L)}>{m.bld_worth()}</span><span>{name}</span></h2>
      {lead ? <p {...stylex.props(s.lead)}>{lead}</p> : null}
      <ul {...stylex.props(s.wList)}>
        {w.items.map((x) => (
          <li key={x.m}>
            <a href={localHref(w.level === "lot" ? laneHref(w.id, x.m) : worthHref(w.level, w.id, x.m))} {...stylex.props(s.wItem)}>
              <span {...stylex.props(s.wText)}>{x.text}</span>
              <span {...stylex.props(s.wFacts)}>{x.facts}</span>
            </a>
          </li>
        ))}
      </ul>
      {w.also ? <p {...stylex.props(s.wFacts)}>{m.bld_worth_also({ list: w.also })}</p> : null}
      <p {...stylex.props(s.wNote)}>
        {w.level === "lot" ? m.bld_worth_note_lot() : w.level === "tract" ? m.bld_worth_note_tract() : w.level === "nta" ? m.bld_worth_note_nta() : m.bld_worth_note_zip()}
      </p>
    </section>
  );
}

const s = stylex.create({
  h: { margin: 0, display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  h2L: { color: color.fg, fontWeight: t.w500 },
  worthBox: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, display: "grid", rowGap: "6px" },
  lead: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  wList: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  wItem: { display: "grid", rowGap: "2px", paddingBlock: "8px", minHeight: layout.hit, textDecoration: "none", color: color.fg, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  wText: { fontSize: t.md, lineHeight: t.lh, textWrap: "pretty", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  wFacts: { margin: 0, fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  wNote: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
