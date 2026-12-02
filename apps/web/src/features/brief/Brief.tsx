// The Brief: on a cold start, what this is and a few things to type, then the nightly scan's top
// published findings (ADR 0014), each opening its data on the map, with what it does not show and
// a link to its own page.
import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { FindingCard, LayerId } from "@bludhaven/schema";
import { findingPath } from "@bludhaven/schema/finding";
import { Spark } from "../place/Spark";
import type { Nav } from "../shell/Workspace";
import { localHref } from "../../lib/i18n";

/** The command line runs these as if typed (features/search/CommandLine listens for RUN_EVENT). */
export const RUN_EVENT = "bh-run";
const INTRO_KEY = "bh-intro-hidden";
const TRY: [string, string][] = [
  ["350 5th Ave, Manhattan", "that building's records"],
  ["is 1 Stuyvesant Oval a good building to rent in?", "a report card"],
  ["rats in Bushwick", "a map, ranked"],
  ["Williamsburg vs Bushwick", "side by side"],
];
/** Shown once the Help set is published. */
const TRY_HELP: [string, string] = ["free food near Grand Central", "pantries and soup kitchens"];
const introSubs = new Set<() => void>();
const readHidden = () => { try { return localStorage.getItem(INTRO_KEY) === "1"; } catch { return false; } };

/** What this is and what to type, for a first visit; Hide keeps it away in this browser. */
function Intro({ datasets, help, alone = false }: { datasets: number; help: boolean; alone?: boolean }) {
  const hidden = useSyncExternalStore((f) => { introSubs.add(f); return () => introSubs.delete(f); }, readHidden, () => false);
  if (hidden) return null;
  return (
    <section aria-label="New here" {...stylex.props(s.intro, alone && s.alone)}>
      <div {...stylex.props(s.introK)}>
        <span>New here</span>
        <button type="button" onClick={() => { try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* storage off */ } introSubs.forEach((f) => f()); }} {...stylex.props(s.link)}>Hide</button>
      </div>
      <h2 {...stylex.props(s.introH)}>Every public record about a New York City place, on one map.</h2>
      <p {...stylex.props(s.introP)}>Rent, housing violations, 311, crime, schools and {datasets > 20 ? `${Math.floor(datasets / 10) * 10}+` : "more"} city datasets. Type a place or a question above, or try one:</p>
      <ul {...stylex.props(s.list)}>
        {(help ? [...TRY, TRY_HELP] : TRY).map(([q, what]) => (
          <li key={q} {...stylex.props(s.tryRow)}>
            <button type="button" onClick={() => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }))} {...stylex.props(s.q, s.tryQ)}>{q}</button>
            <span {...stylex.props(s.why, s.tryWhat)}>{what}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Brief({ nav, found = [], datasets = 0, help = false }: { nav: Nav; found?: FindingCard[]; datasets?: number; help?: boolean }) {
  if (!found.length) return <section {...stylex.props(s.brief)}><Intro datasets={datasets} help={help} alone /></section>;
  return (
    <section aria-label="Brief" {...stylex.props(s.brief)}>
      <Intro datasets={datasets} help={help} />
      <h2 {...stylex.props(s.h)}>Patterns we found <span {...stylex.props(s.sub)}>· checked every night against the whole city</span> <a href={localHref("/findings")} {...stylex.props(s.all)}>All findings</a></h2>
          <ul {...stylex.props(s.list)}>
            {found.map((f) => (
              <li key={f.id} {...stylex.props(s.card)}>
                <button type="button" onClick={() => nav({ layers: f.go.layers as LayerId[], focus: f.go.focus, cat: f.go.cat, q: f.text }, { push: true, fresh: true })} {...stylex.props(s.q)}>{f.text}</button>
                <div {...stylex.props(s.meta)}>
                  {f.values.length ? <Spark values={f.values} typical={f.typical} w={56} h={14} /> : null}
                  <span {...stylex.props(s.why)}>{f.caveat}</span>
                  <a href={localHref(findingPath(f.id))} {...stylex.props(s.link, s.more)}>Details</a>
                </div>
              </li>
            ))}
      </ul>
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
  card: { paddingBlock: "10px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "6px", minWidth: 0 },
  q: { width: "100%", whiteSpace: "normal", borderWidth: 0, backgroundColor: "transparent", padding: 0, textAlign: "left", fontSize: t.md, lineHeight: t.lhLede, cursor: "pointer", textWrap: "pretty",
    color: { default: color.fg, ":hover": color.ice }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  meta: { display: "flex", alignItems: "baseline", gap: "10px" },
  // Notes wrap rather than hide behind a hover: what a finding does not show is part of it.
  why: { flex: 1, minWidth: 0, fontSize: t.sm, lineHeight: t.lhLede, color: color.fg3, textWrap: "pretty", overflowWrap: "anywhere" },
  link: { borderWidth: 0, backgroundColor: "transparent", padding: 0, minHeight: layout.hit, fontSize: t.sm, cursor: "pointer", color: { default: color.fg3, ":hover": color.fg } },
  all: { marginLeft: space.s2, color: { default: color.fg3, ":hover": color.fg }, textDecoration: "none" },
  more: { display: "inline-flex", alignItems: "center", textDecoration: "none" },
  intro: { paddingBottom: "14px", marginBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  // With nothing under it, the panel's own rule closes the section.
  alone: { paddingBottom: 0, marginBottom: 0, borderBottomWidth: 0 },
  introK: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: t.sm, color: color.fg3 },
  introH: { margin: "0 0 6px", fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight, color: color.fg, textWrap: "balance" },
  introP: { margin: "0 0 10px", fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  tryRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "12px", alignItems: "baseline", paddingBlock: "7px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  tryQ: { fontSize: t.md },
  tryWhat: { flex: "none", whiteSpace: "nowrap" },
});
