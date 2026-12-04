// The Brief: on a cold start, what this is and a few things to type, then the nightly scan's top
// published findings (ADR 0014), each opening its data on the map, with what it does not show and
// a link to its own page.
import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";
import { GlideGroup } from "@bludhaven/ui";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { FindingCard, LayerId } from "@bludhaven/schema";
import { findingPath } from "@bludhaven/schema/finding";
import { Spark } from "../place/Spark";
import type { Nav } from "../shell/Workspace";
import { localHref } from "../../lib/i18n";
import { FILL_EVENT } from "../../lib/searchNote";
import { m } from "../../paraglide/messages.js";

/** The command line runs these as if typed (features/search/CommandLine listens for RUN_EVENT). */
export const RUN_EVENT = "bh-run";
const INTRO_KEY = "bh-intro-hidden";
/**
 * What to try: the question sent (English, which the search reads), the words shown for it, and what
 * it gives. In English the shown words are the question itself.
 */
type Try = { q: string; label: () => string; what: () => string };
const TRY: Try[] = [
  { q: "350 5th Ave, Manhattan", label: m.side_brief_try_building, what: m.side_brief_try_building_what },
  { q: "is 1 Stuyvesant Oval a good building to rent in?", label: m.side_brief_try_rent, what: m.side_brief_try_rent_what },
  { q: "rats in Bushwick", label: m.side_brief_try_rats, what: m.side_brief_try_rats_what },
  { q: "Williamsburg vs Bushwick", label: m.side_brief_try_vs, what: m.side_brief_try_vs_what },
];
/** Shown once the Help set is published. */
const TRY_HELP: Try = { q: "free food near Grand Central", label: m.side_brief_try_help, what: m.side_brief_try_help_what };
const introSubs = new Set<() => void>();
const readHidden = () => { try { return localStorage.getItem(INTRO_KEY) === "1"; } catch { return false; } };

/** What this is and what to type, for a first visit; Hide keeps it away in this browser. */
function Intro({ datasets, help, alone = false }: { datasets: number; help: boolean; alone?: boolean }) {
  const hidden = useSyncExternalStore((f) => { introSubs.add(f); return () => introSubs.delete(f); }, readHidden, () => false);
  if (hidden) return null;
  return (
    <section aria-label={m.side_brief_new()} {...stylex.props(s.intro, alone && s.alone)}>
      <div {...stylex.props(s.introK)}>
        <span>{m.side_brief_new()}</span>
        <button type="button" onClick={() => { try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* storage off */ } introSubs.forEach((f) => f()); }} {...stylex.props(s.link)}>{m.side_hide()}</button>
      </div>
      <h2 {...stylex.props(s.introH)}>{m.side_brief_head()}</h2>
      <p {...stylex.props(s.introP)}>
        {datasets > 20 ? m.side_brief_intro_n({ n: Math.floor(datasets / 10) * 10 }) : m.side_brief_intro_more()}
      </p>
      <GlideGroup as="ul" sx={[s.list, s.rows]}>
        {(help ? [...TRY, TRY_HELP] : TRY).map(({ q, label, what }) => (
          <li key={q} {...stylex.props(s.tryRow)}>
            <button type="button" onClick={() => dispatchEvent(new CustomEvent(FILL_EVENT, { detail: q }))} {...stylex.props(s.q, s.tryQ)}>{label()}</button>
            <span {...stylex.props(s.why, s.tryWhat)}>{what()}</span>
          </li>
        ))}
      </GlideGroup>
    </section>
  );
}

export function Brief({ nav, found = [], datasets = 0, help = false }: { nav: Nav; found?: FindingCard[]; datasets?: number; help?: boolean }) {
  if (!found.length) return <section {...stylex.props(s.brief)}><Intro datasets={datasets} help={help} alone /></section>;
  return (
    <section aria-label={m.side_brief_label()} {...stylex.props(s.brief)}>
      <Intro datasets={datasets} help={help} />
      <h2 {...stylex.props(s.h)}>{m.side_brief_patterns()} <span {...stylex.props(s.sub)}>{m.side_brief_checked()}</span> <a href={localHref("/findings")} {...stylex.props(s.all)}>{m.side_find_all()}</a></h2>
          <GlideGroup as="ul" sx={[s.list, s.rows]}>
            {found.map((f) => (
              <li key={f.id} {...stylex.props(s.card)}>
                <button type="button" onClick={() => nav({ layers: f.go.layers as LayerId[], focus: f.go.focus, cat: f.go.cat, q: f.text }, { push: true, fresh: true })} {...stylex.props(s.q)}>{f.text}</button>
                <div {...stylex.props(s.meta)}>
                  {f.values.length ? <Spark values={f.values} typical={f.typical} w={56} h={14} /> : null}
                  <span {...stylex.props(s.why)}>{f.caveat}</span>
                  <a href={localHref(findingPath(f.id))} {...stylex.props(s.link, s.more)}>{m.side_brief_details()}</a>
                </div>
              </li>
            ))}
      </GlideGroup>
    </section>
  );
}

const s = stylex.create({
  brief: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "6px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h: { margin: "0 0 8px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  sub: { color: color.fg3 },
  // One column that never grows past the panel: a long caveat once made the column, and so the
  // whole dossier, wider than the window.
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)" },
  // Rows sit on the panel's text edge; the shared hover highlight reaches 10 px past them.
  rows: { gap: "2px", marginInline: "-10px" },
  card: { position: "relative", paddingBlock: "10px", paddingInline: "10px", borderRadius: shape.radius, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "6px", minWidth: 0 },
  q: { width: "100%", whiteSpace: "normal", borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: t.md, lineHeight: t.lhLede, cursor: "pointer", textWrap: "pretty",
    color: color.fg, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  meta: { display: "flex", alignItems: "baseline", gap: "10px" },
  // Notes wrap rather than hide behind a hover: what a finding does not show is part of it.
  why: { flex: 1, minWidth: 0, fontSize: t.sm, lineHeight: t.lhLede, color: color.fg3, textWrap: "pretty", overflowWrap: "anywhere" },
  link: { borderWidth: 0, backgroundColor: "transparent", padding: 0, minHeight: layout.hit, fontSize: t.sm, cursor: "pointer", color: { default: color.fg3, ":hover": color.fg } },
  all: { marginLeft: space.s2, color: { default: color.fg3, ":hover": color.fg }, textDecoration: "none" },
  more: { display: "inline-flex", alignItems: "center", textDecoration: "none" },
  intro: { paddingBottom: "12px", marginBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  // With nothing under it, the panel's own rule closes the section.
  alone: { paddingBottom: 0, marginBottom: 0, borderBottomWidth: 0 },
  introK: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: t.sm, color: color.fg3 },
  introH: { margin: "0 0 6px", fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight, color: color.fg, textWrap: "balance" },
  introP: { margin: "0 0 10px", fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  tryRow: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "12px", alignItems: "baseline", paddingBlock: "8px", paddingInline: "10px", borderRadius: shape.radius },
  tryQ: { fontSize: t.md },
  tryWhat: { flex: "none", whiteSpace: "nowrap" },
});
