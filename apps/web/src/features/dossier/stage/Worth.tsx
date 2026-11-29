// Worth knowing (ADR 0018) on a dossier page: after the page's own answers, up to three things about
// the place nobody asked for, from its nightly standouts file (trimmed on the server). The same
// sentences as the map's panel, worded on the server so no standouts code reaches the browser; here each one is a link that opens the map of that measure with the
// place selected, where the records behind the count are.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { worthHref } from "../links";
import type { Worth as W } from "../types";
import { laneHref } from "../links";

const KIND = { tract: "tract", nta: "neighborhood", zip: "ZIP code" } as const;
const NOTE = "Counts are records, not conditions: more inspections can mean more attention.";

export function Worth({ w, name, lead, id = "worth" }: { w: W | null | undefined; name: string; lead?: string; id?: string }) {
  if (!w || (!w.items.length && !w.also)) return null;
  return (
    <section aria-labelledby={id} {...stylex.props(s.box)}>
      <h2 id={id} {...stylex.props(s.h)}><span {...stylex.props(s.t)}>Worth knowing</span><span>{name}</span></h2>
      {lead ? <p {...stylex.props(s.lead)}>{lead}</p> : null}
      <ul {...stylex.props(s.list)}>
        {w.items.map((x) => (
          <li key={x.m}>
            <a href={w.level === "lot" ? laneHref(w.id, x.m) : worthHref(w.level, w.id, x.m)} {...stylex.props(s.item)}>
              <span {...stylex.props(s.text)}>{x.text}</span>
              <span {...stylex.props(s.facts)}>{x.facts}</span>
            </a>
          </li>
        ))}
      </ul>
      {w.also ? <p {...stylex.props(s.facts)}>Also found here: {w.also}</p> : null}
      <p {...stylex.props(s.note)}>
        {w.level === "lot" ? `Compared per home with buildings in the same borough with about as many homes, built in the same era. ${NOTE}` : `Compared with every ${KIND[w.level]} in its borough, per home. Homes here are the Census Bureau's count of housing units (ACS), which runs higher than the tax lot file's count of apartments. ${NOTE}`}
      </p>
    </section>
  );
}

const s = stylex.create({
  box: { paddingTop: "12px", paddingBottom: "14px", paddingInline: "24px", borderTop: `1px solid ${color.rule}`, display: "grid", rowGap: "6px" },
  h: { margin: 0, display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  t: { color: color.fg, fontWeight: t.w500 },
  lead: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  item: { display: "grid", rowGap: "2px", paddingBlock: "8px", minHeight: layout.hit, textDecoration: "none", color: color.fg,
    borderTop: `1px solid ${color.rule}`, ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  text: { fontSize: t.md, lineHeight: t.lh, textWrap: "pretty", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  facts: { margin: 0, fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  note: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
