// The Brief (interaction model v4, flow 1): on a cold start, the largest real changes in the data,
// each written as a question with its number computed here from the published headlines. One click
// opens the question; Follow keeps it at the top next time (stored in this browser only).
// Below them, Found: the nightly scan's top published findings (ADR 0014), each opening its data
// on the map, with what it does not show and a link to its own page.
import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { pct, type DatasetManifest, type FindingCard, type LayerId, type ViewSearch } from "@bludhaven/schema";
import { findingPath } from "@bludhaven/schema/finding";
import { LAYER_INFO } from "@bludhaven/catalog";
import { PINNED, useEventLanes } from "../timeline/events";
import { Spark } from "../place/Spark";
import type { Nav } from "../shell/Workspace";

interface Card { id: string; q: string; why: string; values: (number | null)[]; go: Partial<ViewSearch> }

const FOLLOW_KEY = "bh-follow";
const subs = new Set<() => void>();
let follows: string[] | null = null;
const readFollows = (): string[] => (follows ??= typeof localStorage === "undefined" ? [] : (JSON.parse(localStorage.getItem(FOLLOW_KEY) ?? "[]") as string[]));
function toggleFollow(id: string) {
  const cur = readFollows();
  follows = cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur];
  try { localStorage.setItem(FOLLOW_KEY, JSON.stringify(follows)); } catch { /* storage off */ }
  subs.forEach((f) => f());
}
const EMPTY: string[] = [];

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
function Intro({ datasets, help }: { datasets: number; help: boolean }) {
  const hidden = useSyncExternalStore((f) => { introSubs.add(f); return () => introSubs.delete(f); }, readHidden, () => false);
  if (hidden) return null;
  return (
    <section aria-label="New here" {...stylex.props(s.intro)}>
      <div {...stylex.props(s.introK)}>
        <span>New here</span>
        <button type="button" onClick={() => { try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* storage off */ } introSubs.forEach((f) => f()); }} {...stylex.props(s.follow)}>Hide</button>
      </div>
      <p {...stylex.props(s.introH)}>Every public record about a New York City place, on one map.</p>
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

export function Brief({ nav, rent, found = [], datasets = 0, help = false }: { nav: Nav; rent: DatasetManifest; found?: FindingCard[]; datasets?: number; help?: boolean }) {
  const followed = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, readFollows, () => EMPTY);
  const lanes = useEventLanes({ layers: [] } as unknown as ViewSearch, undefined, undefined, PINNED);
  const cards: (Card & { size: number })[] = [];
  const h = rent.headline as { medianChange?: number; baseline?: number; latest?: number } | undefined;
  if (h?.medianChange != null && h.baseline && h.latest) {
    const per = (y: number) => rent.cubes["acs5.tract.2020"]?.periods[y] ?? String(y);
    cards.push({ id: "rent-rise", size: 1000, q: `Rent in the typical tract ${h.medianChange >= 0 ? "rose" : "fell"} ${pct(Math.abs(h.medianChange)).replace("+", "")} after inflation since ${per(h.baseline)}. Where did it rise fastest?`,
      why: "Median gross rent, ACS 5-year", values: [], go: { layers: ["rent", "boro"], lens: "change", rank: "top", focus: undefined, sel: [] } });
  }
  for (const l of lanes) {
    // The last full year against the one before; partial years never count as a change.
    const ys = l.years.map((y, i) => [y, l.values[i]] as const).filter(([y, v]) => v != null && y !== l.partialYear);
    const [y1, v1] = ys[ys.length - 1] ?? [];
    const [, v0] = ys[ys.length - 2] ?? [];
    if (!y1 || !v1 || !v0 || v0 < 50) continue;
    const c = (v1 / v0 - 1) * 100;
    if (Math.abs(c) < 8) continue;
    const name = LAYER_INFO[l.id]?.name ?? l.name;
    cards.push({ id: `${l.id}-${y1}`, size: Math.abs(c), q: `${name} ${c > 0 ? "rose" : "fell"} ${pct(Math.abs(c), 0).replace("+", "")} in ${y1}. Where ${c > 0 ? "are there the most" : "are there still the most"}?`,
      why: `${name}, citywide by year`, values: l.values.slice(-12), go: { layers: [l.id, "boro"], rank: "top", year: y1, focus: undefined, sel: [], cat: undefined } });
  }
  cards.sort((a, b) => Number(followed.includes(b.id)) - Number(followed.includes(a.id)) || b.size - a.size);
  const shown = cards.slice(0, 3);
  if (!shown.length && !found.length) return <section {...stylex.props(s.brief)}><Intro datasets={datasets} help={help} /></section>;
  return (
    <section aria-label="Brief" {...stylex.props(s.brief)}>
      <Intro datasets={datasets} help={help} />
      <h2 {...stylex.props(s.h)}>What changed lately <span {...stylex.props(s.sub)}>· the biggest moves in the city's data</span></h2>
      <ul {...stylex.props(s.list)}>
        {shown.map((c) => (
          <li key={c.id} {...stylex.props(s.card)}>
            <button type="button" onClick={() => nav({ ...c.go, q: c.q }, { push: true, fresh: true })} {...stylex.props(s.q)}>{c.q}</button>
            <div {...stylex.props(s.meta)}>
              {c.values.length ? <Spark values={c.values} w={56} h={14} /> : null}
              <span {...stylex.props(s.why)}>{c.why}</span>
              <button type="button" aria-pressed={followed.includes(c.id)} onClick={() => toggleFollow(c.id)} {...stylex.props(s.follow, followed.includes(c.id) && s.on)}>
                {followed.includes(c.id) ? "Following" : "Follow"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {found.length ? (
        <>
          <h2 {...stylex.props(s.h, s.h2)}>Patterns we found <span {...stylex.props(s.sub)}>· checked every night against the whole city</span> <a href="/findings" {...stylex.props(s.all)}>All findings</a></h2>
          <ul {...stylex.props(s.list)}>
            {found.map((f) => (
              <li key={f.id} {...stylex.props(s.card)}>
                <button type="button" onClick={() => nav({ layers: f.go.layers as LayerId[], focus: f.go.focus, cat: f.go.cat, q: f.text }, { push: true, fresh: true })} {...stylex.props(s.q)}>{f.text}</button>
                <div {...stylex.props(s.meta)}>
                  {f.values.length ? <Spark values={f.values} typical={f.typical} w={56} h={14} /> : null}
                  <span {...stylex.props(s.why)}>{f.caveat}</span>
                  <a href={findingPath(f.id)} {...stylex.props(s.follow, s.more)}>Details</a>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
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
  follow: { borderWidth: 0, backgroundColor: "transparent", padding: 0, minHeight: layout.hit, fontSize: t.sm, cursor: "pointer", color: { default: color.fg3, ":hover": color.fg } },
  on: { color: color.ice },
  h2: { marginTop: space.s3 },
  all: { marginLeft: space.s2, color: { default: color.fg3, ":hover": color.fg }, textDecoration: "none" },
  more: { display: "inline-flex", alignItems: "center", textDecoration: "none" },
  intro: { paddingBottom: "14px", marginBottom: "12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  introK: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: t.sm, color: color.fg3 },
  introH: { margin: "0 0 6px", fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight, color: color.fg, textWrap: "balance" },
  introP: { margin: "0 0 10px", fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  tryRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: "12px", alignItems: "baseline", paddingBlock: "7px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  tryQ: { fontSize: t.md },
  tryWhat: { flex: "none", whiteSpace: "nowrap" },
});
