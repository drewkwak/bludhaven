// The Lens bar: Measure · Where · When + stacked steps as editable chip menus over URL state.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { LAYER_RE, RELATIONS, span, WHERE_CMPS, type MeasureRef, type Relation, type Step, type ViewSearch } from "@bludhaven/schema";
import { HELP_KINDS, type HelpKind } from "@bludhaven/schema/help";
import { CATALOG, DATASETS, domainOfId, indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Places } from "../../lib/data";
import { placeList } from "../../lib/placeNames";
import { helpOn, streetAlone, withOverlay } from "../../lib/overlays";
import { helpKind } from "../../lib/helpWords";
import { setHelpKinds } from "../help/kinds";
import { whereLabel } from "../../lib/sets";
import type { EventFrame } from "../../lib/eventFrame";
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { lowerName } from "../../lib/lowerName";
import { addressesIn } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { measuresOf } from "../../lib/profileRef";
import { defOf, loadPickable, refKey, relateQuery } from "../../lib/measures";
import { mark311 } from "../../lib/pill311";
import { m } from "../../paraglide/messages.js";
import { intlLocale } from "../../lib/i18n";
import { upperFirst } from "../../lib/titleCase";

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
const HELP_SUB: Record<HelpKind, () => string> = {
  food: m.app_lens_help_food, health: m.app_lens_help_health, shelter: m.app_lens_help_shelter,
  benefits: m.app_lens_help_benefits, wifi: m.app_lens_help_wifi, pets: m.app_lens_help_pets,
  legal: m.app_lens_help_legal, restrooms: m.app_lens_help_restrooms,
};
const NOT_LAYER: Record<string, () => string> = { buildings: m.app_lens_building_records };
const BORO_NAME = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const LEVEL_WORD: Record<string, () => string> = { tract: m.app_lens_level_tract, nta: m.app_lens_level_nta, zip: m.app_lens_level_zip };
const REL_WORD: Record<Relation, () => string> = { around: m.app_lens_rel_around, inside: m.app_lens_rel_inside, outside: m.app_lens_rel_outside, compare: m.app_lens_rel_compare };
const BOROUGHS: [string, string][] = [["36061", "Manhattan"], ["36047", "Brooklyn"], ["36081", "Queens"], ["36005", "Bronx"], ["36085", "Staten Island"]];

export interface Item { key: string; label: string; sub?: string; on?: boolean; overlay?: boolean; run: () => void }
export interface Section { title?: string; items: Item[] }

export function LensBar({ search, r, nav, places, live, ev, inputRef, here, drawn }: {
  search: ViewSearch; r: Resolved; nav: Nav; places: Places | undefined; live: string[]; ev?: EventFrame;
  inputRef: React.RefObject<HTMLInputElement | null>; here?: { ref: string; label: string }; drawn?: string;
}) {
  const go = (p: Partial<ViewSearch>) => nav(p, { push: true });
  const primary = !search.layers.includes("rent") ? search.layers.find((l) => LAYER_INFO[l]?.overlay) : undefined;
  const overlay = search.layers.find((l) => LAYER_INFO[l]?.overlay && l !== primary);
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const datasets = useMemo(
    () => live.filter((id) => LAYER_RE.test(id) && LAYER_INFO[id]?.overlay).sort((a, b) => LAYER_INFO[a]!.name.localeCompare(LAYER_INFO[b]!.name)),
    [live],
  );

  const measureSections = (f: string): Section[] => {
    const fl = f.toLowerCase();
    const hit = (v: string) => !fl || v.toLowerCase().includes(fl);
    const out: Section[] = [];
    if (primary && ev?.categories.length && !f)
      out.push({
        title: m.app_lens_kind({ name: LAYER_INFO[primary]!.name }),
        items: [
          { key: "all", label: m.app_lens_all_kinds(), on: !search.cat, run: () => go({ cat: undefined }) },
          ...ev.categories.slice(0, 12).map((c) => ({ key: c.key, label: c.label, on: search.cat === c.key, run: () => go({ cat: c.key }) })),
        ],
      });
    const rent: Item[] = [
      { key: "amount", label: m.app_lens_rent_amount(), sub: m.app_lens_rent_amount_sub(), on: !primary && r.lens === "amount", run: () => go({ layers: ["rent", "boro"], lens: "amount", cat: undefined }) },
      { key: "change", label: m.app_lens_rent_change(), sub: m.app_lens_rent_change_sub(), on: !primary && r.lens === "change", run: () => go({ layers: ["rent", "boro"], lens: "change", cat: undefined }) },
    ].filter((x) => hit(x.label));
    if (rent.length) out.push({ title: m.app_lens_rent(), items: rent });
    if (live.includes("asp") && (hit("street cleaning") || hit("parking") || hit("alternate side") || hit(m.app_lens_asp())))
      out.push({ title: m.app_lens_live(), items: [{ key: "asp", label: m.app_lens_asp(), sub: m.app_lens_asp_sub(), on: search.layers.includes("asp"), run: () => go({ layers: ["asp", "boro"], cat: undefined, steps: [], year: undefined, from: undefined, rank: undefined }) }] });
    if (hit("subway map") || hit(m.app_map_subway_label()))
      out.push({ title: m.app_lens_transit(), items: [{ key: "subwaymap", label: m.app_map_subway_label(), sub: m.app_lens_subway_sub(), on: search.layers.includes("subwaymap"), overlay: true, run: () => go({ layers: search.layers.includes("subwaymap") ? search.layers.filter((l) => l !== "subwaymap") : [...search.layers, "subwaymap"] }) }] });
    if (live.includes("help") || live.includes("restrooms")) {
      const on = helpOn(search.layers);
      const items: Item[] = [];
      if (hit("free help") || hit(m.app_map_help()))
        items.push({ key: "help", label: m.app_map_help(), sub: m.app_lens_help_sub(), on, overlay: true, run: () => { setHelpKinds(HELP_KINDS.map((_, i) => i)); go(on ? {} : withOverlay(search, "help")); } });
      if (f) HELP_KINDS.forEach((kind, i) => {
        if (HELP_WORDS[kind].some((w) => hit(w) || w.includes(fl)))
          items.push({ key: `help:${kind}`, label: m.app_lens_help_kind({ kind: helpKind(kind).toLowerCase() }), sub: HELP_SUB[kind](), on, overlay: true, run: () => { setHelpKinds([i]); go(on ? {} : withOverlay(search, "help")); } });
      });
      if (items.length) out.push({ title: m.app_biz_places(), items });
    }
    const item = (id: string): Item => ({ key: id, label: LAYER_INFO[id]!.name, on: primary === id, run: () => go({ layers: [id, "boro"], cat: DATASETS[id]?.cat, steps: [], year: undefined, from: undefined, rank: undefined }) });
    const old = (id: string) => !!indexEntry(id)?.archived;
    const named = (id: string) => hit(LAYER_INFO[id]!.name) || (!!LAYER_INFO[id]!.official && hit(LAYER_INFO[id]!.official));
    const curated = (id: string) => (indexEntry(id)?.tier ?? 1) === 1 || primary === id;
    for (const d of CATALOG) {
      const items = datasets.filter((id) => domainOfId(id) === d.domain && !old(id) && (f ? named(id) : curated(id))).map(item);
      if (items.length) out.push({ title: d.name, items });
    }
    if (!f) {
      const more = datasets.filter((id) => !curated(id)).length;
      if (more) out.push({ title: m.app_lens_more({ count: more, n: more.toLocaleString(intlLocale()) }), items: [] });
    }
    const stale = f ? datasets.filter((id) => old(id) && named(id)).map((id) => ({ ...item(id), sub: m.app_lens_not_updated() })) : [];
    if (stale.length) out.push({ title: m.app_lens_stale(), items: stale });
    return out;
  };

  const sel = search.sel[0];
  const [wholeNames, setWholeNames] = useState<string>();
  const selKey = search.sel.join();
  useEffect(() => {
    const ids = search.sel.filter((x) => x.startsWith("nta:")).map((x) => x.slice(4));
    if (!search.q || !places || ids.length < 2 || ids.length !== search.sel.length) return setWholeNames(undefined);
    let liveFlag = true;
    void import("../../lib/parse").then(({ wholeOf }) => { if (liveFlag) setWholeNames(wholeOf(search.q!, places, ids)?.map((g) => g.name).join(" vs ")); });
    return () => { liveFlag = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.q, selKey, places]);

  const nameOf = (x: string) => {
    const [kind, id] = x.split(":") as [string, string];
    const tr = places?.tract[id];
    return tr ? tr[0].replace("Census tract", "Tract") : places?.nta[id]?.[0] ?? (kind === "zip" ? m.app_zip_named({ zip: id }) : id);
  };
  const focusName = (() => {
    if (search.sel.length > 1) return wholeNames ?? placeList(search.sel.map(nameOf));
    if (sel) {
      const [kind, id] = sel.split(":") as [string, string];
      const tr = places?.tract[id];
      if (tr) return `${tr[0].replace("Census tract", "Tract")}, ${places?.nta[tr[1]]?.[0] ?? tr[2]}`;
      return kind === "nycha" ? m.app_a_nycha_development() : places?.nta[id]?.[0] ?? (kind === "zip" ? m.app_zip_named({ zip: id }) : id);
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
      out.push({
        title: m.app_lens_city(),
        items: [
          { key: "city", label: m.app_lens_all_boroughs(), on: !search.focus && !sel, run: () => go({ focus: undefined, sel: [] }) },
          ...BOROUGHS.map(([id, name]) => ({ key: id, label: name, on: search.focus === `borough:${id}`, run: () => go({ focus: `borough:${id}`, sel: [], level: "tract" }) })),
        ],
      });
      if (!search.focus && !sel)
        out.push({
          title: m.app_lens_draw_by(),
          items: (["tract", "nta", "zip"] as const).filter((l) => r.info.level === l || r.lens === "amount" || l === "tract")
            .map((l) => ({ key: l, label: LEVEL_WORD[l]!(), on: r.info.level === l, run: () => go({ level: l }) })),
        });
    }
    if (f.trim().length >= 2 && places) {
      const q = f.toLowerCase();
      const seen = new Map<string, string[]>();
      for (const [id, [name]] of Object.entries(places.nta)) {
        if (!name.toLowerCase().includes(q) || (/park|cemetery|airport/i.test(name) && !q.includes("park"))) continue;
        const base = name.replace(/\s*\(.*\)$/, "");
        seen.set(base, [...(seen.get(base) ?? []), id]);
      }
      out.push({
        title: m.app_lens_neighborhoods(),
        items: [...seen.entries()].slice(0, 10).map(([name, ids]) => {
          const key = ids.sort().join("+");
          return { key, label: name, sub: places.nta[ids[0]!]?.[1], on: search.focus === `nta:${key}`, run: () => go({ focus: `nta:${key}`, sel: [], level: "tract" }) };
        }),
      });
    }
    return out;
  };

  const whenSections = (): Section[] => {
    if (primary && ev) return [{ title: m.app_lens_year(), items: [...ev.years].reverse().map((y) => ({ key: String(y), label: y === ev.partial ? m.app_lens_so_far({ year: String(y) }) : String(y), on: ev.year === y, run: () => go({ year: y }) })) }];
    if (r.lens === "change")
      return [
        { title: m.app_lens_since(), items: r.info.baselines.map((y) => ({ key: String(y), label: per(y), on: r.from === y, run: () => go({ from: y }) })) },
        { title: m.app_lens_to(), items: [...r.info.years].reverse().filter((y) => y - r.from >= 5).map((y) => ({ key: `to${y}`, label: per(y), on: r.year === y, run: () => go({ year: y }) })) },
      ];
    return [{ title: m.app_lens_year(), items: [...r.info.years].reverse().map((y) => ({ key: String(y), label: per(y), on: r.year === y, run: () => go({ year: y }) })) }];
  };

  const asked = search.query && !primary ? [...new Set(search.query.measures.flatMap((x) => ("dataset" in x ? [x.dataset.split(".")[0]!] : [])))] : [];
  const askedLabel = drawn && asked.length ? lowerName(drawn) : asked.some((d) => d !== "rent") ? asked.slice(0, 3).map((d) => lowerName(LAYER_INFO[d]?.name ?? NOT_LAYER[d]?.() ?? d)).join(" + ") : undefined;
  const lotE = search.query?.entities.length === 1 && search.query.entities[0]!.kind === "lot" ? search.query.entities[0]!.id : undefined;
  const typed = lotE ? addressesIn(search.q ?? "", 1)[0] : undefined;
  const handed = lotE && here?.ref === `bbl:${lotE}` && here.label ? here.label : undefined;
  const lotName = lotE ? `${typed ? addressWords(typed) : handed ?? m.app_one_building()}, ${BORO_NAME[+lotE[0]!] ?? "NYC"}` : undefined;
  const verdict = search.query?.measures.some((x) => "dataset" in x && x.dataset === "buildings" && x.cat === "verdict");
  const street = !primary && !search.steps.length ? streetAlone(search.layers) : undefined;
  const several = street ? undefined : measuresOf(search.query);
  const measureLabel = street ?? (several ? m.app_lens_side_by_side({ n: String(several.length) })
    : search.net ? m.app_lens_landlord_lots() : askedLabel ? askedLabel
    : primary ? `${lowerName(LAYER_INFO[primary]?.name ?? primary)}${ev?.catLabel ? ` · ${lowerName(ev.catLabel)}` : ""}`
    : r.lens === "change" ? (r.basis === "nominal" ? m.app_lens_change_nominal() : m.app_lens_change_real()) : m.app_lens_median_rent());
  const whenLabel = street ? m.app_lens_right_now() : search.net && !search.query ? m.app_lens_latest_registrations()
    : several ? m.app_last_three_years() : verdict ? m.app_lens_last_3_years()
    : primary || askedLabel ? (ev?.period ?? m.app_lens_latest_year())
    : r.lens === "change" ? m.app_lens_from_to({ from: per(r.from), to: per(r.year) }) : per(r.year);
  const rankLabel = search.rank ? (search.rank === "top" ? m.app_lens_highest_first().toLowerCase() : m.app_lens_lowest_first().toLowerCase()) : undefined;

  if (search.chain)
    return (
      <div {...stylex.props(s.bar)} role="group" aria-label={m.app_lens_label()}>
        <Chip k={m.app_chip_measure()} label={m.ch_lens()} sections={() => []} clear={() => go({ chain: undefined, sel: [] })} />
      </div>
    );
  return (
    <div {...stylex.props(s.bar, several && s.barWrap)} role="group" aria-label={m.app_lens_label()}>
      {several ? <StackChips refs={several} nav={nav} /> : (
        <Chip k={m.app_chip_measure()} label={measureLabel} sections={measureSections} filter={m.app_lens_find_dataset()}
          clear={primary || street || r.lens !== "change" || search.cat ? () => go({ layers: ["rent", "boro"], lens: "change", cat: undefined }) : undefined} />
      )}
      {overlay && !primary ? <Chip k={m.app_chip_with()} label={lowerName(LAYER_INFO[overlay]!.name)} sections={() => []} clear={() => go({ layers: ["rent", "boro"] })} /> : null}
      {search.steps.map((st, i) => <StepChip key={i} i={i} step={st} steps={search.steps} go={go} />)}
      {several ? null : (
        <Chip k={m.app_chip_where()} give
          label={focusName ?? lotName ?? (search.net && !search.query ? m.app_lens_where_lots() : undefined) ?? (street ? ((search.z?.zoom ?? 0) >= 13 ? m.app_lens_this_view() : m.app_lens_all_boroughs().toLowerCase()) : undefined) ?? m.app_lens_all_boroughs_by({ level: LEVEL_WORD[ev?.level ?? r.info.level]?.() ?? ev?.level ?? r.info.level })}
          sections={whereSections} filter={m.app_lens_type_neighborhood()}
          clear={focusName ? () => go({ focus: undefined, sel: [] }) : lotName ? () => go({ query: undefined, q: undefined }) : undefined} />
      )}
      {several ? null : <Chip k={m.app_chip_when()} keep label={whenLabel} sections={whenSections} clear={search.year || search.from ? () => go({ year: undefined, from: undefined }) : undefined} />}
      {rankLabel ? (
        <Chip k={m.app_chip_rank()} label={rankLabel} clear={() => go({ rank: undefined })}
          sections={() => [{ items: [
            { key: "top", label: m.app_lens_highest_first(), on: search.rank === "top", run: () => go({ rank: "top" }) },
            { key: "bottom", label: m.app_lens_lowest_first(), on: search.rank === "bottom", run: () => go({ rank: "bottom" }) },
          ] }]} />
      ) : null}
      {!search.q && !primary && !search.focus && !sel ? (
        <button type="button" onClick={() => inputRef.current?.focus()} {...stylex.props(s.hint)}>{m.app_lens_or_ask()}</button>
      ) : null}
    </div>
  );
}

function StepChip({ i, step, steps, go }: { i: number; step: Step; steps: Step[]; go: (p: Partial<ViewSearch>) => void }) {
  if (step.kind === "set")
    return <Chip k={i ? m.app_chip_then() : m.app_chip_set()} label={m.app_nycha_developments()} sections={() => []} clear={() => go({ steps: steps.slice(0, i) })} />;
  if (step.kind === "where") {
    const name = step.dataset === "rent" ? "rent" : LAYER_INFO[step.dataset]?.name ?? step.dataset;
    const cmps = WHERE_CMPS.filter((c) => step.dataset !== "rent" || (c !== "any" && c !== "none"));
    return (
      <Chip k={m.app_chip_areas()} label={whereLabel(step, name)} clear={() => go({ steps: steps.filter((_, j) => j !== i) })}
        sections={() => [{ title: m.app_lens_which_tracts(), items: cmps.map((cmp) => {
          const l = whereLabel({ ...step, cmp }, name);
          return { key: cmp, label: l[0]!.toUpperCase() + l.slice(1), on: step.cmp === cmp, run: () => go({ steps: steps.map((x, j) => (j === i ? { ...step, cmp } : x)) }) };
        }) }]} />
    );
  }
  return (
    <Chip k={m.app_chip_tracts()} label={REL_WORD[step.rel]()} clear={() => go({ steps: steps.slice(0, i) })}
      sections={() => [{ title: m.app_lens_which_tracts(), items: RELATIONS.map((rel) => ({ key: rel, label: upperFirst(REL_WORD[rel]()), on: step.rel === rel, run: () => go({ steps: steps.map((x, j) => (j === i && x.kind === "measure" ? { ...x, rel } : x)) }) })) }]} />
  );
}

export function StackChips({ refs, nav }: { refs: MeasureRef[]; nav: Nav }) {
  const [pick, setPick] = useState<Awaited<ReturnType<typeof loadPickable>>>([]);
  useEffect(() => { void loadPickable().then(setPick, () => {}); }, []);
  const off = (i: number) => {
    const next = refs.filter((_, j) => j !== i);
    if (next.length >= 2) return nav({ query: relateQuery(next) }, { push: true });
    nav({ query: undefined, layers: [next[0]!.dataset, "boro"], cat: next[0]!.cat }, { push: true });
  };
  return (
    <>
      {refs.map((r, i) => (
        <Chip key={refKey(r)} k={String(i + 1)} label={defOf(r, pick).label} sections={() => []} clearLabel={m.app_lens_remove({ name: defOf(r, pick).label })} clear={() => off(i)} />
      ))}
      <button type="button" onClick={() => nav({}, { push: true, fresh: true })} {...stylex.props(s.over)}>{m.app_start_over()}</button>
    </>
  );
}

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
      {clear ? <button type="button" aria-label={clearLabel ?? m.app_lens_reset({ chip: k.toLowerCase() })} onClick={clear} {...stylex.props(s.x)}>×</button> : null}
      {open && btn.current ? <Menu anchor={btn.current} sections={sections} filter={filter} onClose={() => { setOpen(false); btn.current?.focus(); }} /> : null}
    </span>
  );
}

export function Menu({ anchor, sections, filter, onClose, title }: {
  anchor: HTMLElement | { x: number; y: number }; sections: (f: string) => Section[]; filter?: string; onClose: () => void; title?: string;
}) {
  const [f, setF] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const secs = sections(f);
  const flat = secs.flatMap((x) => x.items);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if ("x" in anchor) {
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
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); onClose(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
        else if (e.key === "Enter") { e.preventDefault(); pick(flat[active]); }
      }}>
      {title ? <div {...stylex.props(s.title)}>{title}</div> : null}
      {filter ? <input ref={input} value={f} onChange={(e) => setF(e.target.value)} placeholder={filter} aria-label={filter} {...stylex.props(s.filter)} /> : null}
      <div {...stylex.props(s.scroll)}>
        {secs.map((sec, si) => (
          <div key={sec.title ?? si} role="group" aria-label={sec.title}>
            {sec.title ? <div {...stylex.props(s.sec)}>{sec.title}</div> : null}
            {sec.items.map((it) => {
              const idx = ++n;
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
        {!flat.length ? <div {...stylex.props(s.none)}>{f ? m.app_lens_nothing_matches() : m.app_lens_nothing_here()}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

const pop = stylex.keyframes({ from: { opacity: 0, transform: `translateY(-4px) scale(${motion.popScale})` }, to: { opacity: 1, transform: "none" } });
const LENS_NO_HINT = "@container lens (max-width: 839.98px)"; // tokens-allow: one bar's breakpoint.

const s = stylex.create({
  bar: { display: "flex", alignItems: "center", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, gap: "6px", overflow: { default: "hidden", [media.phone]: "visible" }, minHeight: { default: space.s8, [media.phone]: layout.hit }, marginTop: { default: 0, [media.phone]: "2px" }, paddingLeft: { default: "32px", [media.noHover]: 0 }, fontSize: t.sm, containerType: { default: "inline-size", [media.phone]: "normal" }, containerName: "lens" },
  barWrap: { flexWrap: { default: "nowrap", [media.phone]: "wrap" }, overflow: { default: "hidden", [media.phone]: "visible" }, rowGap: "4px", paddingBlock: "2px" },
  chip: { display: "inline-flex", alignItems: "center", flex: "0 1 auto", minWidth: 0, height: "22px", borderWidth: { default: "1px", [media.phone]: 0 }, borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.round, cornerShape: "round", paddingLeft: "9px", paddingRight: "4px", gap: "5px", backgroundColor: color.raise },
  keep: { flexShrink: 0 },
  give: { flexShrink: 6 },
  k: { color: color.fg3, flexShrink: 0 },
  v: { borderWidth: 0, backgroundColor: "transparent", padding: 0, paddingBlock: { default: 0, [media.noHover]: `calc((${layout.touch} - 1lh) / 2)` }, marginBlock: { default: 0, [media.noHover]: `calc((1lh - ${layout.touch}) / 2)` }, color: color.fg, fontSize: t.sm, maxWidth: "30ch", minWidth: "6ch", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  vMenu: { cursor: "pointer", "::after": { content: '" ▾"', color: color.fg3 } },
  vOpen: { color: color.ice },
  x: { flexShrink: 0, borderWidth: 0, backgroundColor: "transparent", padding: 0, width: "18px", height: "20px", color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  over: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: { default: color.fg3, ":hover": color.fg }, fontSize: t.sm, cursor: "pointer", flex: "none", textDecoration: "underline", textUnderlineOffset: "3px", minHeight: "22px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  hint: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg3, fontSize: t.sm, cursor: "text", flex: "none", display: { default: "block", [LENS_NO_HINT]: "none", [media.phone]: "none" } },
  menu: { position: "fixed", zIndex: 60, width: "320px", backgroundColor: color.glass, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur, borderRadius: shape.radiusMd, borderWidth: "1px", borderStyle: "solid", borderColor: color.glassRule, boxShadow: depth.float, overflow: "hidden", display: "grid", transformOrigin: "top left", animationName: pop, animationDuration: motion.tooltip, animationTimingFunction: motion.easeOut },
  filter: { borderWidth: 0, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: "transparent", color: color.fg, fontSize: t.md, padding: "10px 12px", outline: "none", "::placeholder": { color: color.fg3 } },
  scroll: { maxHeight: "min(60vh, 440px)", overflowY: "auto", padding: "4px" },
  title: { fontSize: t.md, color: color.fg, fontWeight: t.w500, paddingInline: "12px", paddingTop: "10px", paddingBottom: "6px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  sec: { fontSize: t.xs, color: color.fg3, paddingInline: "12px", paddingTop: "8px", paddingBottom: "2px" },
  item: { display: "flex", alignItems: "center", gap: "8px", width: "100%", borderWidth: 0, backgroundColor: "transparent", textAlign: "left", cursor: "pointer", paddingInline: "8px", minHeight: "28px", borderRadius: shape.radiusSm, fontSize: t.md, color: color.fg2, outline: "none" },
  itemOn: { backgroundColor: color.select, color: color.fg },
  dot: { width: "5px", height: "5px", flex: "none", backgroundColor: "transparent" },
  dotOn: { backgroundColor: color.ice },
  il: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  isub: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  none: { padding: "10px 12px", fontSize: t.sm, color: color.fg3 },
});
