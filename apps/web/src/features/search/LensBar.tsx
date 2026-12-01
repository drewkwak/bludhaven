// The Lens bar (interaction model v4): the question as chips that read like a sentence,
// Measure · Where · When, plus the stacked steps. Every chip is a menu that edits URL state directly,
// so a wrong reading is fixed with two clicks and no retyping. Typing and Ask produce the same chips.
import { placeList } from "../../lib/placeNames";
import * as stylex from "@stylexjs/stylex";
import { helpOn, streetAlone, withOverlay } from "../../lib/overlays";
import { HELP_KINDS, HELP_LABEL, type HelpKind } from "@bludhaven/schema/help";
import { setHelpKinds } from "../help/kinds";

/** Words that name each kind of free help in the Measure menu's search. */
const HELP_WORDS: Record<HelpKind, string[]> = {
  food: ["food", "pantry", "soup kitchen", "meal"],
  health: ["health", "clinic", "testing", "condom"],
  shelter: ["shelter", "drop-in", "homeless", "warming", "cooling"],
  benefits: ["benefits", "snap", "food stamps", "medicaid", "cash assistance"],
  wifi: ["wifi", "wi-fi", "internet", "library", "linknyc", "charging"],
  pets: ["pet", "vet", "spay", "neuter", "rabies"],
  legal: ["legal", "lawyer", "domestic violence"],
  restrooms: ["restroom", "bathroom", "toilet"],
};
const HELP_SUB: Record<HelpKind, string> = {
  food: "Pantries, soup kitchens, older adult meals",
  health: "Hospitals, clinics",
  shelter: "Drop-in centers",
  benefits: "SNAP, cash assistance, Medicaid",
  wifi: "Libraries, LinkNYC",
  pets: "Low-cost vet clinics",
  legal: "Family Justice Centers",
  restrooms: "Open now, hours, access",
};
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { LAYER_RE, span, RELATIONS, WHERE_CMPS, type LayerId, type Relation, type Step, type ViewSearch } from "@bludhaven/schema";
import { CATALOG, DATASETS, domainOfId, indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Places } from "../../lib/data";
import { whereLabel } from "../../lib/sets";
import type { EventFrame } from "../../lib/eventFrame";
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { lowerName } from "../../lib/lowerName";
import { addressesIn } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { measuresOf } from "../../lib/profileRef";
import { defOf, loadPickable, refKey, relateQuery } from "../../lib/measures";
import type { MeasureRef } from "@bludhaven/schema";
import { mark311 } from "../../lib/pill311";

/** Measures that aren't map layers, as the Measure chip names them. */
const NOT_LAYER: Record<string, string> = { buildings: "building records" };
const BORO_NAME = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const LEVEL_WORD: Record<string, string> = { tract: "census tracts", nta: "neighborhoods", zip: "ZIP codes" };
const REL_WORD: Record<Relation, string> = { around: "within 400 m of", inside: "inside", outside: "over 800 m from", compare: "near vs away from" };
const BOROUGHS: [string, string][] = [["36061", "Manhattan"], ["36047", "Brooklyn"], ["36081", "Queens"], ["36005", "Bronx"], ["36085", "Staten Island"]];

/** `overlay`: drawn over the measure rather than replacing it (the subway map), so it is a checkbox, not one of the radio choices. */
export interface Item { key: string; label: string; sub?: string; on?: boolean; overlay?: boolean; run: () => void }
export interface Section { title?: string; items: Item[] }

export function LensBar({ search, r, nav, places, live, ev, inputRef, here, drawn }: {
  search: ViewSearch; r: Resolved; nav: Nav; places: Places | undefined; live: string[]; ev?: EventFrame;
  inputRef: React.RefObject<HTMLInputElement | null>;
  /** The page a question was handed from (lib/handoff): its building's name, when the query is about it. */
  here?: { ref: string; label: string };
  /** The title of what a panel answer drew on the map: the Measure chip says it, not the dataset's name (QA-89). */
  drawn?: string;
}) {
  const go = (p: Partial<ViewSearch>) => nav(p, { push: true });
  const primary = !search.layers.includes("rent") ? search.layers.find((l) => LAYER_INFO[l]?.overlay) : undefined;
  const overlay = search.layers.find((l) => LAYER_INFO[l]?.overlay && l !== primary);
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);

  // Measure: rent (level or change), or any mapped dataset, grouped by domain.
  const datasets = useMemo(() => live.filter((id) => LAYER_RE.test(id) && LAYER_INFO[id]?.overlay).sort((a, b) => LAYER_INFO[a]!.name.localeCompare(LAYER_INFO[b]!.name)), [live]);
  const measureSections = (f: string): Section[] => {
    const m = (s: string) => !f || s.toLowerCase().includes(f.toLowerCase());
    const out: Section[] = [];
    if (primary && ev?.categories.length && !f)
      out.push({ title: `${LAYER_INFO[primary]!.name}: kind`, items: [{ key: "all", label: "All kinds", on: !search.cat, run: () => go({ cat: undefined }) },
        ...ev.categories.slice(0, 12).map((c) => ({ key: c.key, label: c.label, on: search.cat === c.key, run: () => go({ cat: c.key }) }))] });
    const rent: Item[] = [
      { key: "amount", label: "Rent: how much", sub: "Median gross rent", on: !primary && r.lens === "amount", run: () => go({ layers: ["rent", "boro"], lens: "amount", cat: undefined }) },
      { key: "change", label: "Rent: how it changed", sub: "After inflation", on: !primary && r.lens === "change", run: () => go({ layers: ["rent", "boro"], lens: "change", cat: undefined }) },
    ].filter((x) => m(x.label));
    if (rent.length) out.push({ title: "Rent", items: rent });
    // NYC DOT's live cameras: not a dataset with years, so its own heading.
    const liveItems: Item[] = [];
    if (m("live traffic cameras"))
      liveItems.push({ key: "trafficcams", label: "Live traffic cameras", sub: "NYC DOT", on: liveCams,
        run: () => go({ layers: ["trafficcams", "boro"], cat: undefined, steps: [], year: undefined, from: undefined, rank: undefined }) });
    // Street cleaning (ADR 0033): every curb colored for right now.
    if (live.includes("asp") && (m("street cleaning") || m("parking") || m("alternate side")))
      liveItems.push({ key: "asp", label: "Street cleaning: can I park here?", sub: "DOT signs", on: search.layers.includes("asp"),
        run: () => go({ layers: ["asp", "boro"], cat: undefined, steps: [], year: undefined, from: undefined, rank: undefined }) });
    if (liveItems.length) out.push({ title: "Live", items: liveItems });
    // The subway map: an overlay on whatever is shown, so it toggles rather than replacing the measure.
    if (m("subway map"))
      out.push({ title: "Transit", items: [{ key: "subwaymap", label: "Subway map", sub: "Lines, stations and next trains", on: search.layers.includes("subwaymap"), overlay: true,
        run: () => go({ layers: search.layers.includes("subwaymap") ? search.layers.filter((l) => l !== "subwaymap") : [...search.layers, "subwaymap"] }) }] });
    // Free help: an overlay too. Every kind, or one kind by its words ("food", "wifi", "restroom").
    if (live.includes("help") || live.includes("restrooms")) {
      const on = helpOn(search.layers);
      const items: Item[] = [];
      if (m("free help")) items.push({ key: "help", label: "Free help", sub: "Food, health, shelter, benefits, Wi-Fi, restrooms", on, overlay: true,
        run: () => { setHelpKinds(HELP_KINDS.map((_, i) => i)); go(on ? {} : withOverlay(search, "help")); } });
      if (f) HELP_KINDS.forEach((kind, i) => {
        if (!HELP_WORDS[kind].some((w) => m(w) || w.includes(f.toLowerCase()))) return;
        items.push({ key: `help:${kind}`, label: `Free help: ${HELP_LABEL[kind].toLowerCase()}`, sub: HELP_SUB[kind], on, overlay: true,
          run: () => { setHelpKinds([i]); go(on ? {} : withOverlay(search, "help")); } });
      });
      if (items.length) out.push({ title: "Places", items });
    }
    // Datasets nobody updates any more (2018 poll sites) sit last, under their own heading, so a
    // stale snapshot is only ever opened on purpose.
    // Another measure is another question: its own latest year, no carried-over ranking.
    const item = (id: string): Item => ({ key: id, label: LAYER_INFO[id]!.name, on: primary === id,
      run: () => go({ layers: [id, "boro"], cat: DATASETS[id]?.cat, steps: [], year: undefined, from: undefined, rank: undefined }) });
    const old = (id: string) => !!indexEntry(id)?.archived;
    // Typing matches the title or the publisher's name, so "DOB" still finds building violations.
    const named = (id: string) => m(LAYER_INFO[id]!.name) || (!!LAYER_INFO[id]!.official && m(LAYER_INFO[id]!.official!));
    // Unfiltered, the menu lists the curated datasets (tier 1: the ones a resident asks about);
    // typing searches every published one, so nothing is hidden, only not pushed at people.
    const curated = (id: string) => (indexEntry(id)?.tier ?? 1) === 1 || primary === id;
    for (const d of CATALOG) {
      const items = datasets.filter((id) => domainOfId(id) === d.domain && !old(id) && (f ? named(id) : curated(id))).map(item);
      if (items.length) out.push({ title: d.name, items });
    }
    if (!f) {
      const more = datasets.filter((id) => !curated(id)).length;
      if (more) out.push({ title: `Type above to search ${more.toLocaleString("en-US")} more datasets`, items: [] });
    }
    const stale = f ? datasets.filter((id) => old(id) && named(id)).map((id) => ({ ...item(id), sub: "not updated" })) : [];
    if (stale.length) out.push({ title: "No longer updated", items: stale });
    return out;
  };

  // Where: the city, a borough, or any neighborhood by name; or the map's level when citywide.
  const sel = search.sel[0];
  // Neighborhoods compared by name read as typed ("Astoria vs Harlem"), not as their NTA parts.
  const [wholeNames, setWholeNames] = useState<string>();
  const selKey = search.sel.join();
  useEffect(() => {
    const q = search.q;
    const ids = search.sel.filter((x) => x.startsWith("nta:")).map((x) => x.slice(4));
    if (!q || !places || ids.length < 2 || ids.length !== search.sel.length) return setWholeNames(undefined);
    let live = true;
    void import("../../lib/parse").then(({ wholeOf }) => {
      if (live) setWholeNames(wholeOf(q, places, ids)?.map((g) => g.name).join(" vs "));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the selection's text is its identity
  }, [search.q, selKey, places]);
  const nameOf = (x: string) => {
    const [kind, id] = x.split(":") as [string, string];
    const tr = places?.tract[id];
    if (tr) return tr[0].replace("Census tract", "Tract");
    return places?.nta[id]?.[0] ?? (kind === "zip" ? `ZIP ${id}` : id);
  };
  const focusName = (() => {
    if (search.sel.length > 1) return wholeNames ?? placeList(search.sel.map(nameOf));
    if (sel) {
      const [kind, id] = sel.split(":") as [string, string];
      const tr = places?.tract[id];
      if (tr) return `${tr[0].replace("Census tract", "Tract")}, ${places?.nta[tr[1]]?.[0] ?? tr[2]}`;
      if (kind === "nycha") return "a NYCHA development";
      return places?.nta[id]?.[0] ?? (kind === "zip" ? `ZIP ${id}` : id);
    }
    if (search.focus && places) {
      const [kind, id] = search.focus.split(":") as [string, string];
      if (kind === "borough") return places.borough[id]?.[0] ?? id;
      const names = id.split("+").map((x) => places.nta[x]?.[0] ?? x);
      return names.length > 1 ? names[0]!.replace(/\s*\(.*\)$/, "") : names[0]!;
    }
    return undefined;
  })();
  const whereSections = (f: string): Section[] => {
    const out: Section[] = [];
    if (!f) {
      out.push({ title: "City", items: [{ key: "city", label: "All five boroughs", on: !search.focus && !sel, run: () => go({ focus: undefined, sel: [] }) },
        ...BOROUGHS.map(([id, name]) => ({ key: id, label: name, on: search.focus === `borough:${id}`, run: () => go({ focus: `borough:${id}`, sel: [], level: "tract" }) }))] });
      if (!search.focus && !sel)
        out.push({ title: "Draw by", items: (["tract", "nta", "zip"] as const).filter((l) => r.info.level === l || (r.lens === "amount" || l === "tract"))
          .map((l) => ({ key: l, label: LEVEL_WORD[l]!, on: r.info.level === l, run: () => go({ level: l }) })) });
    }
    if (f.trim().length >= 2 && places) {
      const q = f.toLowerCase();
      const seen = new Map<string, string[]>();
      for (const [id, [name]] of Object.entries(places.nta)) {
        const base = name.replace(/\s*\(.*\)$/, "");
        if (!name.toLowerCase().includes(q) || /park|cemetery|airport/i.test(name) && !q.includes("park")) continue;
        seen.set(base, [...(seen.get(base) ?? []), id]);
      }
      const items = [...seen.entries()].slice(0, 10).map(([name, ids]) => {
        const key = ids.sort().join("+");
        return { key, label: name, sub: places.nta[ids[0]!]?.[1], on: search.focus === `nta:${key}`, run: () => go({ focus: `nta:${key}`, sel: [], level: "tract" }) };
      });
      out.push({ title: "Neighborhoods", items: items.length ? items : [] });
    }
    return out;
  };

  // When: one year (or a span for ACS), or a baseline for change.
  const whenSections = (): Section[] => {
    if (primary && ev) return [{ title: "Year", items: [...ev.years].reverse().map((y) => ({ key: String(y), label: y === ev.partial ? `${y} so far` : String(y), on: ev.year === y, run: () => go({ year: y }) })) }];
    if (r.lens === "change")
      return [{ title: "Since", items: r.info.baselines.map((y) => ({ key: String(y), label: per(y), on: r.from === y, run: () => go({ from: y }) })) },
        { title: "To", items: [...r.info.years].reverse().filter((y) => y - r.from >= 5).map((y) => ({ key: `to${y}`, label: per(y), on: r.year === y, run: () => go({ year: y }) })) }];
    return [{ title: "Year", items: [...r.info.years].reverse().map((y) => ({ key: String(y), label: per(y), on: r.year === y, run: () => go({ year: y }) })) }];
  };

  // A panel answer whose measures aren't the map's layer ("safest neighborhood": felonies, shootings,
  // pedestrians hurt) names its own measures, so the chips never claim rent under it.
  const asked = search.query && !primary ? [...new Set(search.query.measures.flatMap((m) => ("dataset" in m ? [m.dataset.split(".")[0]!] : [])))] : [];
  const askedLabel = drawn && asked.length ? lowerName(drawn) : asked.some((d) => d !== "rent") ? asked.slice(0, 3).map((d) => lowerName(LAYER_INFO[d as keyof typeof LAYER_INFO]?.name ?? NOT_LAYER[d] ?? d)).join(" + ") : undefined;
  // A building answer (the verdict, its heat or rat record) is about one lot: the chips name it (QA-86).
  const lotE = search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot" ? search.query.entities[0]!.id : undefined;
  const typed = lotE ? addressesIn(search.q ?? "", 1)[0] : undefined;
  // Named as typed, else as the building page it was asked from, else plainly.
  const handed = lotE && here?.ref === `bbl:${lotE}` && here.label ? here.label : undefined;
  const lotName = lotE ? `${typed ? addressWords(typed) : handed ?? "one building"}, ${BORO_NAME[+lotE[0]!] ?? "NYC"}` : undefined;
  const verdict = search.query?.measures.some((m) => "dataset" in m && m.dataset === "buildings" && m.cat === "verdict");
  // Several measures side by side (ADR 0028): the chip names them all; reset goes back to the first.
  // Street-level overlays on with no measure under them: the chips name those, not the uncolored rent
  // (QA-137, QA-302). Zoomed in to a few blocks, the map view is the place.
  const street = !primary && !search.steps.length ? streetAlone(search.layers) : undefined;
  const several = street ? undefined : measuresOf(search.query);
  const liveCams = street === "live traffic cameras";
  const measureLabel = street ?? (several
    ? // A count, not names: the measures' own names live in the panel (the presets aren't in the first
      // view), and a dataset's generic name ("bedbug reports") would disagree with them (QA-99).
      `${several.length} side by side`
    : search.net ? "a landlord's lots" : askedLabel ? askedLabel : primary
    ? `${lowerName(LAYER_INFO[primary]?.name ?? primary)}${ev?.catLabel ? ` · ${lowerName(ev.catLabel)}` : ""}`
    : r.lens === "change" ? `rent change ${r.basis === "nominal" ? "in nominal dollars" : "after inflation"}` : "median gross rent");
  const whenLabel = street ? "right now" : search.net && !search.query ? "latest registrations" : several ? "last three full years" : verdict ? "last 3 years" : primary || askedLabel ? (ev?.period ?? "latest full year") : r.lens === "change" ? `${per(r.from)} to ${per(r.year)}` : per(r.year);
  const rankLabel = search.rank ? (search.rank === "top" ? "highest first" : "lowest first") : undefined;

  return (
    <div {...stylex.props(s.bar, several && s.barWrap)} role="group" aria-label="The question, as chips">
      {several ? <StackChips refs={several} nav={nav} />
        : <Chip k="Measure" label={measureLabel} sections={measureSections} filter="Find a dataset"
        clear={primary || street || r.lens !== "change" || search.cat ? () => go({ layers: ["rent", "boro"], lens: "change", cat: undefined }) : undefined} />}
      {overlay && !primary ? <Chip k="With" label={lowerName(LAYER_INFO[overlay]!.name)} sections={() => []} clear={() => go({ layers: ["rent", "boro"] })} /> : null}
      {search.steps.map((st, i) => <StepChip key={i} i={i} step={st} steps={search.steps} go={go} />)}
      {/* Side by side, the place is in the map caption and the panel's title; one row of chips is all the header holds (QA-272). */}
      {several ? null : <Chip k="Where" give label={focusName ?? lotName ?? (search.net && !search.query ? "where its lots are" : undefined) ?? (street ? ((search.z?.zoom ?? 0) >= 13 ? "this map view" : "all five boroughs") : undefined) ?? `all five boroughs, by ${LEVEL_WORD[ev?.level ?? r.info.level] ?? ev?.level ?? r.info.level}`} sections={whereSections} filter="Type a neighborhood"
        clear={focusName ? () => go({ focus: undefined, sel: [] }) : lotName ? () => go({ query: undefined, q: undefined }) : undefined} />}
      {/* Side by side the years are fixed, and the panel's lede names them. */}
      {several ? null : <Chip k="When" keep label={whenLabel} sections={whenSections} clear={search.year || search.from ? () => go({ year: undefined, from: undefined }) : undefined} />}
      {rankLabel ? <Chip k="Rank" label={rankLabel} sections={() => [{ items: [
        { key: "top", label: "Highest first", on: search.rank === "top", run: () => go({ rank: "top" }) },
        { key: "bottom", label: "Lowest first", on: search.rank === "bottom", run: () => go({ rank: "bottom" }) }] }]} clear={() => go({ rank: undefined })} /> : null}
      {!search.q && !primary && !search.focus && !sel ? (
        <button type="button" onClick={() => inputRef.current?.focus()} {...stylex.props(s.hint)}>or ask in your own words</button>
      ) : null}
    </div>
  );
}

function StepChip({ i, step, steps, go }: { i: number; step: Step; steps: Step[]; go: (p: Partial<ViewSearch>) => void }) {
  if (step.kind === "set")
    return <Chip k={i ? "Then" : "Set"} label="NYCHA developments" sections={() => []} clear={() => go({ steps: steps.slice(0, i) })} />;
  if (step.kind === "where") {
    const name = step.dataset === "rent" ? "rent" : LAYER_INFO[step.dataset]?.name ?? step.dataset;
    const cmps = WHERE_CMPS.filter((c) => step.dataset !== "rent" || (c !== "any" && c !== "none"));
    return (
      <Chip k="Areas" label={whereLabel(step, name)}
        sections={() => [{ title: "Which tracts", items: cmps.map((cmp) => {
          const l = whereLabel({ ...step, cmp }, name);
          return { key: cmp, label: l[0]!.toUpperCase() + l.slice(1), on: step.cmp === cmp, run: () => go({ steps: steps.map((x, j) => (j === i ? { ...step, cmp } : x)) }) };
        }) }]}
        clear={() => go({ steps: steps.filter((_, j) => j !== i) })} />
    );
  }
  return (
    <Chip k="Tracts" label={`${REL_WORD[step.rel]} NYCHA`}
      sections={() => [{ title: "Which tracts", items: RELATIONS.map((rel) => ({ key: rel, label: REL_WORD[rel][0]!.toUpperCase() + REL_WORD[rel].slice(1) + " NYCHA", on: step.rel === rel,
        run: () => go({ steps: steps.map((x, j) => (j === i && x.kind === "measure" ? { ...x, rel } : x)) }) })) }]}
      clear={() => go({ steps: steps.slice(0, i) })} />
  );
}

/**
 * Stacked searches as numbered chips (lib/stack): each one's × takes that search off, and Start over
 * clears them all. The place stays in its own Where chip.
 */
export function StackChips({ refs, nav }: { refs: MeasureRef[]; nav: Nav }) {
  // The measures' own names come with the presets, read on demand; the dataset's name until then.
  const [pick, setPick] = useState<Awaited<ReturnType<typeof loadPickable>>>([]);
  useEffect(() => { void loadPickable().then(setPick, () => {}); }, []);
  const off = (i: number) => {
    const next = refs.filter((_, j) => j !== i);
    if (next.length >= 2) return nav({ query: relateQuery(next) }, { push: true });
    nav({ query: undefined, layers: [next[0]!.dataset as LayerId, "boro"], cat: next[0]!.cat }, { push: true });
  };
  return (
    <>
      {refs.map((r, i) => (
        <Chip key={refKey(r)} k={String(i + 1)} label={defOf(r, pick).label} sections={() => []} clearLabel={`Remove ${defOf(r, pick).label}`} clear={() => off(i)} />
      ))}
      <button type="button" onClick={() => nav({}, { push: true, fresh: true })} {...stylex.props(s.over)}>Start over</button>
    </>
  );
}

/** One chip: a key word, the value as a button that opens its menu, and a remove ×. */
function Chip({ k, label, sections, filter, clear, clearLabel, keep, give }: {
  k: string; label: ReactNode; sections: (filter: string) => Section[]; filter?: string; clear?: () => void; clearLabel?: string; keep?: boolean; give?: boolean;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const has = sections("").some((x) => x.items.length) || !!filter;
  return (
    <span {...stylex.props(s.chip, keep && s.keep, give && s.give)}>
      <span {...stylex.props(s.k)}>{k}</span>
      <button ref={btn} type="button" aria-haspopup={has ? "menu" : undefined} aria-expanded={open}
        onClick={() => has && setOpen((o) => !o)} {...stylex.props(s.v, has && s.vMenu, open && s.vOpen)}>{mark311(label)}</button>
      {clear ? <button type="button" aria-label={clearLabel ?? `Reset ${k.toLowerCase()}`} onClick={clear} {...stylex.props(s.x)}>×</button> : null}
      {open && btn.current ? <Menu anchor={btn.current} sections={sections} filter={filter} onClose={() => { setOpen(false); btn.current?.focus(); }} /> : null}
    </span>
  );
}

/** A menu under an element, or at a point (the Around menu). */
export function Menu({ anchor, sections, filter, onClose, title }: { anchor: HTMLElement | { x: number; y: number }; sections: (f: string) => Section[]; filter?: string; onClose: () => void; title?: string }) {
  const [f, setF] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const secs = sections(f);
  const flat = secs.flatMap((x) => x.items);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if ("x" in anchor) {
      // The menu can grow as its counts load, so leave room for its full height (title, filter, list).
      setPos({ left: Math.max(8, Math.min(anchor.x, innerWidth - 330)), top: Math.max(8, Math.min(anchor.y, innerHeight - Math.min(innerHeight * 0.6, 440) - 100)) });
      return;
    }
    const b = anchor.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(b.left - 12, innerWidth - 340)), top: b.bottom + 6 });
  }, [anchor]);
  useEffect(() => {
    (input.current ?? box.current?.querySelector<HTMLElement>("[role='menuitemradio'][aria-checked='true'],[role='menuitemradio']"))?.focus();
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !("contains" in anchor && anchor.contains(e.target as Node))) onClose(); };
    addEventListener("mousedown", down);
    return () => removeEventListener("mousedown", down);
  }, []);
  useEffect(() => setActive(0), [f]);
  const pick = (it: Item | undefined) => { if (it) { it.run(); onClose(); } };
  let n = -1;
  return createPortal(
    <div ref={box} role="menu" {...stylex.props(s.menu)} style={{ left: pos.left, top: pos.top }}
      onKeyDown={(e) => {
        // Keys stay in the menu: Escape closes it, not the focused place behind it.
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); onClose(); }
        if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); }
        if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
        if (e.key === "Enter") { e.preventDefault(); pick(flat[active]); }
      }}>
      {title ? <div {...stylex.props(s.title)}>{title}</div> : null}
      {filter ? <input ref={input} value={f} onChange={(e) => setF(e.target.value)} placeholder={filter} aria-label={filter} {...stylex.props(s.filter)} /> : null}
      <div {...stylex.props(s.scroll)}>
        {secs.map((sec, si) => (
          <div key={sec.title ?? si} role="group" aria-label={sec.title}>
            {sec.title ? <div {...stylex.props(s.sec)}>{sec.title}</div> : null}
            {sec.items.map((it) => {
              n++;
              const idx = n;
              return (
                <button key={it.key} type="button" role={it.overlay ? "menuitemcheckbox" : "menuitemradio"} aria-checked={!!it.on} tabIndex={-1}
                  onMouseEnter={() => setActive(idx)} onClick={() => pick(it)} {...stylex.props(s.item, idx === active && s.itemOn)}>
                  <span {...stylex.props(s.dot, it.on && s.dotOn)} aria-hidden="true" />
                  <span {...stylex.props(s.il)}>{mark311(it.label)}</span>
                  {it.sub ? <span {...stylex.props(s.isub)}>{it.sub}</span> : null}
                </button>
              );
            })}
          </div>
        ))}
        {!flat.length ? <div {...stylex.props(s.none)}>{f ? "Nothing matches" : "Nothing to change here"}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

const pop = stylex.keyframes({ from: { opacity: 0, transform: `translateY(-4px) scale(${motion.popScale})` }, to: { opacity: 1, transform: "none" } });

// The bar's own width below which the "or ask in your own words" hint gives way to the chips. tokens-allow: one bar's breakpoint.
const LENS_NO_HINT = "@container lens (max-width: 839.98px)";

const s = stylex.create({
  // When the chips don't fit, the long values (a place's name, "all five boroughs, by …") shorten
  // with an ellipsis, the hint drops out, and the When chip keeps its full text.
  bar: { display: "flex", alignItems: "center", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, gap: "6px", overflow: { default: "hidden", [media.phone]: "visible" },
    minHeight: layout.hit, marginTop: "2px", paddingLeft: { default: "32px", [media.noHover]: 0 }, fontSize: t.sm, containerType: { default: "inline-size", [media.phone]: "normal" },
    containerName: "lens" },
  // Stacked searches take more room than one row: the chips wrap instead of cutting Where to "W" (QA-155).
  barWrap: { flexWrap: { default: "nowrap", [media.phone]: "wrap" }, overflow: { default: "hidden", [media.phone]: "visible" }, rowGap: "4px", paddingBlock: "2px" },
  chip: { display: "inline-flex", alignItems: "center", flex: "0 1 auto", minWidth: 0, height: "22px", borderWidth: { default: "1px", [media.phone]: 0 }, borderStyle: "solid", borderColor: color.rule2, paddingLeft: "7px", paddingRight: "2px", gap: "5px",
    backgroundColor: color.panel },
  keep: { flexShrink: 0 },
  give: { flexShrink: 6 },
  k: { color: color.fg3, flexShrink: 0 },
  // Its ellipsis needs overflow: hidden, which also clips the touch hit area app.css adds; on a touch
  // screen the button is itself a thumb tall instead, the padding taken back by negative margins so
  // the row keeps its height.
  v: { borderWidth: 0, backgroundColor: "transparent", padding: 0,
    paddingBlock: { default: 0, [media.noHover]: `calc((${layout.touch} - 1lh) / 2)` }, marginBlock: { default: 0, [media.noHover]: `calc((1lh - ${layout.touch}) / 2)` }, color: color.fg, fontSize: t.sm, maxWidth: "22ch", minWidth: "6ch", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  vMenu: { cursor: "pointer", "::after": { content: '" ▾"', color: color.fg3 } },
  vOpen: { color: color.ice },
  x: { flexShrink: 0, borderWidth: 0, backgroundColor: "transparent", padding: 0, width: "18px", height: "20px", color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  over: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: { default: color.fg3, ":hover": color.fg }, fontSize: t.sm, cursor: "pointer", flex: "none",
    textDecoration: "underline", textUnderlineOffset: "3px", minHeight: "22px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  hint: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg3, fontSize: t.sm, cursor: "text", flex: "none", // On a phone the search box itself says "or ask"; the hint would take a row from the map.
    display: { default: "block", [LENS_NO_HINT]: "none", [media.phone]: "none" } },
  menu: { position: "fixed", zIndex: 60, width: "320px", backgroundColor: color.panel, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, display: "grid",
    transformOrigin: "top left", animationName: pop, animationDuration: motion.tooltip, animationTimingFunction: motion.easeOut },
  filter: { borderWidth: 0, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: "transparent", color: color.fg, fontSize: t.md, padding: "10px 12px", outline: "none",
    "::placeholder": { color: color.fg3 } },
  scroll: { maxHeight: "min(60vh, 440px)", overflowY: "auto", paddingBlock: "4px" },
  title: { fontSize: t.md, color: color.fg, fontWeight: t.w500, paddingInline: "12px", paddingTop: "10px", paddingBottom: "6px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  sec: { fontSize: t.xs, color: color.fg3, paddingInline: "12px", paddingTop: "8px", paddingBottom: "2px" },
  item: { display: "flex", alignItems: "center", gap: "8px", width: "100%", borderWidth: 0, backgroundColor: "transparent", textAlign: "left", cursor: "pointer",
    paddingInline: "12px", minHeight: "28px", fontSize: t.md, color: color.fg2, outline: "none" },
  itemOn: { backgroundColor: color.raise, color: color.fg },
  dot: { width: "5px", height: "5px", flex: "none", backgroundColor: "transparent" },
  dotOn: { backgroundColor: color.ice },
  il: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  isub: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  none: { padding: "10px 12px", fontSize: t.sm, color: color.fg3 },
});
