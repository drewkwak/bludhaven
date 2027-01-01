// The Brief: on a cold start, what this is and a few things to type.
import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";
import { GlideGroup } from "@bludhaven/ui";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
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
function Intro({ datasets, help }: { datasets: number; help: boolean }) {
  const hidden = useSyncExternalStore((f) => { introSubs.add(f); return () => introSubs.delete(f); }, readHidden, () => false);
  if (hidden) return null;
  return (
    <section aria-label={m.side_brief_new()}>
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

export function Brief({ datasets = 0, help = false }: { datasets?: number; help?: boolean }) {
  return <section {...stylex.props(s.brief)}><Intro datasets={datasets} help={help} /></section>;
}

const s = stylex.create({
  brief: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "6px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  // One column that never grows past the panel.
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)" },
  // Rows sit on the panel's text edge; the shared hover highlight reaches 10 px past them.
  rows: { gap: "2px", marginInline: "-10px" },
  q: { width: "100%", whiteSpace: "normal", borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: t.md, lineHeight: t.lhLede, cursor: "pointer", textWrap: "pretty",
    color: color.fg, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  why: { flex: 1, minWidth: 0, fontSize: t.sm, lineHeight: t.lhLede, color: color.fg3, textWrap: "pretty", overflowWrap: "anywhere" },
  link: { borderWidth: 0, backgroundColor: "transparent", padding: 0, minHeight: layout.hit, fontSize: t.sm, cursor: "pointer", color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } } },
  introK: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: t.sm, color: color.fg3 },
  introH: { margin: "0 0 6px", fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight, color: color.fg, textWrap: "balance" },
  introP: { margin: "0 0 10px", fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  tryRow: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "12px", alignItems: "baseline", paddingBlock: "8px", paddingInline: "10px", borderRadius: shape.radius },
  tryQ: { fontSize: t.md },
  tryWhat: { flex: "none", whiteSpace: "nowrap" },
});
