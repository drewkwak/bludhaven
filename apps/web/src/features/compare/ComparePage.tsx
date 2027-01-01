// /compare: two places as two dossiers around a map of their tracts. Each dossier opens with what
// stands out about its place in plain sentences, then the measures that really differ, each with a
// mark for the better and the worse; ties fold away under one line. The map in the middle carries
// the verdict, and under it the buildings' own records month by month. Every row links to the
// records behind it. Nothing animates on load; links answer hover with a quick fade.
import * as stylex from "@stylexjs/stylex";
import { themedSvg, useThemePick } from "../../lib/theme";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { Logo } from "../brand/Logo";
import { Workspace } from "../dossier/stage/Workspace";
import { askedNames, namesParam } from "../../lib/asked";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { count, usd } from "@bludhaven/schema/format";
import { SlideGroup } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { lotOfBin } from "../../routes/compare";
import { highlights, outcome, sectionMark, tournament, type Highlight, type Mark } from "./digest";
import { femaOf, femaText, floodLede, safer, stormOf, stormText, type Flood } from "./flood";
import { acsRentCap } from "../place/pumsRent";
import { periodYear } from "./extras";
import { entityStr, MAX_ENTITIES, type EntityRef } from "./grammar";
import type { CompareEntity, CompareRow, CompareView, SchoolInfo } from "./data.server";
import type { CompareMap } from "./map.server";
import type { FloodKind } from "@bludhaven/schema/floodmap";
import { walkMinutes } from "../../lib/subway";
import { BackButton } from "../shell/BackButton";
import { Share } from "../share/Share";
import { localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { m as msg } from "../../paraglide/messages.js";
import { andList, sameOwner } from "../owners/words";
import { groupTitle, lowerFirst, measureLabel, presetTitle } from "./words";
import { openPage } from "../../lib/instantLinks";
import { clauseSep, fullStop } from "../../lib/andList";

const LETTERS = ["A", "B", "C", "D"];
const REGISTRY = "https://criminaljustice.ny.gov/sex-offender-registry-search";

const rate = (v: number) => (v >= 100 ? count(v) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v === 0 ? "0" : v.toFixed(2));
/** A compare link: the entities, the addresses asked for (lib/asked), and the preset when not the default. */
const compareHref = (es: EntityRef[], names: (string | undefined)[], m: string) => {
  const n = namesParam(names);
  return `/compare?${new URLSearchParams({ e: es.map(entityStr).join(","), ...(n ? { n } : {}), ...(m && m !== "home" ? { m } : {}) })}`;
};
const KIND: Record<string, () => string> = { lot: msg.side_cmp_kind_lot, tract: msg.side_cmp_kind_tract, nta: msg.side_cmp_kind_nta, zip: msg.side_cmp_kind_zip };

/** Walking minutes the way the building page counts them (lib/subway: 80 m a minute, a quarter added
 * for streets that don't run straight), so the two pages agree (Nov 30: 3 min here, 4 there). */
const minutes = walkMinutes;
/** Two spellings of one owner ("EXAMPLE OWNER LLC" and "Example Owner, L.L.C."), as the building page reads them. */
const AROUND = [
  { key: "station", label: msg.side_cmp_around_station, call: msg.side_cmp_call_station, walk: msg.side_cmp_walk_station },
  { key: "park", label: msg.side_cmp_around_park, call: msg.side_cmp_call_park, walk: msg.side_cmp_walk_park },
  { key: "largePark", label: msg.side_cmp_around_large_park, call: msg.side_cmp_call_large_park, walk: msg.side_cmp_walk_large_park },
] as const;
type AroundKey = (typeof AROUND)[number]["key"];
const FLOOD = [
  { key: "fema", label: msg.side_cmp_flood_fema, rank: femaOf, text: (f: Flood) => femaText(f.fema, f.sandy) },
  { key: "storm", label: msg.side_cmp_flood_storm, rank: stormOf, text: (f: Flood) => stormText(f.storm, f.sandy) },
] as const;
const LEVEL = { es: msg.side_cmp_level_es, ms: msg.side_cmp_level_ms, hs: msg.side_cmp_level_hs } as const;
const ZONE = { es: msg.side_cmp_zone_es, ms: msg.side_cmp_zone_ms, hs: msg.side_cmp_zone_hs } as const;

/** The pair being compared: the first place and one other. Rows and places are cut down to those two. */
interface Pair { es: CompareEntity[]; idx: [number, number]; groups: { title: string; rows: CompareRow[] }[] }
function pairOf(v: CompareView, other: number, first = 0): Pair {
  const idx: [number, number] = [first, other];
  const es = v.entities.length >= 2 ? idx.map((i) => v.entities[i]!) : v.entities;
  const cut = (r: CompareRow): CompareRow => ({ def: r.def, cells: v.entities.length >= 2 ? idx.map((i) => r.cells[i] ?? null) : r.cells });
  return { es, idx, groups: v.groups.map((g) => ({ title: g.title, rows: g.rows.map(cut) })) };
}

/** Every home at once, for the month-by-month strip. */
const pairAll = (v: CompareView): Pair => ({ es: v.entities, idx: [0, 1], groups: v.groups });

const dist = (x: CompareEntity | undefined, k: AroundKey) => x?.near?.[k]?.m ?? null;
/** A distance gap counts when it is at least 150 m and a third of the longer walk. */
function closer(es: CompareEntity[], k: AroundKey): number | null {
  if (es.length !== 2) return null;
  const a = dist(es[0], k), b = dist(es[1], k);
  if (a == null || b == null) return null;
  return Math.abs(a - b) >= 150 && Math.abs(a - b) >= Math.max(a, b) / 3 ? (a < b ? 0 : 1) : null;
}
const floodWin = (es: CompareEntity[], f: (typeof FLOOD)[number]) => (es.length === 2 ? safer(es[0]!.near?.flood ?? null, es[1]!.near?.flood ?? null, f.rank) : null);

/** Every call between the two, as {section, label, who}: measures, walks and flood. */
function calls(p: Pair) {
  const out: { section: string; label: string; who: number }[] = [];
  for (const g of p.groups) for (const r of g.rows) { const o = outcome(r); if (o.win != null) out.push({ section: g.title, label: measureLabel(r.def), who: o.win }); }
  for (const r of AROUND) { const w = closer(p.es, r.key); if (w != null) out.push({ section: "Getting around", label: r.call(), who: w }); }
  for (const f of FLOOD) { const w = floodWin(p.es, f); if (w != null) out.push({ section: "Flood risk", label: lowerFirst(f.label()), who: w }); }
  return out;
}

/** Three or more homes: every pair scored the way the two-home verdict scores one (digest.ts tournament). */
const roundRobin = (v: CompareView) =>
  tournament(v.entities.length, (i, j) => { const cs = calls(pairOf(v, j, i)); const a = cs.filter((c) => c.who === 0).length; return { a, b: cs.length - a }; });
const markOf = (cs: { who: number }[]): Mark => {
  const a = cs.filter((c) => c.who === 0).length, b = cs.length - a;
  if (!cs.length) return { kind: "even" };
  if (a && b && Math.abs(a - b) <= 1) return { kind: "mixed" };
  return { kind: "lean", who: a > b ? 0 : 1, wins: Math.max(a, b), of: a + b };
};

/** What stands out for place i of the pair, as sentences that name the other place by its letter. */
function standsOut(p: Pair, i: number, letters: string[]): Highlight[] {
  const rows = p.groups.flatMap((g) => g.rows);
  const hs = highlights(rows, letters, i, { worse: 9, better: 9 });
  const j = 1 - i;
  for (const r of AROUND) {
    const w = closer(p.es, r.key);
    if (w == null) continue;
    const a = dist(p.es[i], r.key)!, b = dist(p.es[j], r.key)!;
    hs.push({ tone: w === i ? "better" : "worse", text: r.walk({ a: minutes(a), b: minutes(b), other: letters[j]! }), href: null, weight: Math.max(a, b) / Math.max(40, Math.min(a, b)) });
  }
  for (const f of FLOOD) {
    const w = floodWin(p.es, f);
    if (w == null) continue;
    const mine = f.text(p.es[i]!.near!.flood!).head, theirs = f.text(p.es[j]!.near!.flood!).head;
    hs.push({ tone: w === i ? "better" : "worse", text: msg.side_cmp_flood_vs({ mine, other: letters[j]!, theirs: lowerFirst(theirs) }), href: null, weight: 50 });
  }
  const pick = (tone: Highlight["tone"], n: number) => hs.filter((h) => h.tone === tone).sort((x, y) => y.weight - x.weight).slice(0, n);
  return [...pick("worse", 3), ...pick("better", 2)];
}

/** The part of the page a question from Ask asked about, answered first. */
export type CompareAt = "schools" | "flood" | "noise" | "safety";
/** What the heading says the page leads with (QA-209). */
const AT_TITLE: Record<CompareAt, () => string> = { schools: msg.side_cmp_at_schools, flood: msg.side_cmp_at_flood, noise: msg.side_cmp_at_noise, safety: msg.side_cmp_at_safety };
/** A question about noise or safety opens the page led by the section holding its rows (QA-201). */
const AT_ROWS: Partial<Record<CompareAt, RegExp>> = { noise: /nois/i, safety: /crime|felon|shooting|assault|robber|safety/i };
const ledBy = (groups: Pair["groups"], at?: CompareAt) => {
  const re = at ? AT_ROWS[at] : undefined;
  const g = re ? groups.find((x) => x.rows.some((r) => re.test(r.def.label))) : undefined;
  // Its asked rows first: "311 noise complaints" before the crashes in Streets.
  return g ? { g, lead: { ...g, rows: [...g.rows.filter((r) => re!.test(r.def.label)), ...g.rows.filter((r) => !re!.test(r.def.label))] } } : undefined;
};

export function ComparePage({ v, e, m, at }: { v: CompareView | null; e: string; m: string; at?: CompareAt }) {
  const entities = v?.entities ?? [];
  const refs = entities.map((x) => x.ref);
  // The newest home is the one just added, so it is the one compared first.
  const [other, setOther] = useState(Math.max(1, entities.length - 1));
  const vs = Math.min(other, Math.max(1, entities.length - 1));
  const p = v && entities.length ? pairOf(v, vs) : null;
  const two = !!p && p.es.length === 2;
  const letters = two ? [LETTERS[0]!, LETTERS[vs]!] : ["A"];
  const names = askedNames(entities);
  const remove = (i: number) => compareHref(refs.filter((_, j) => j !== i), names.filter((_, j) => j !== i), m);
  // Asked-for homes the city's files don't have (or a link that names none), said plainly instead of an empty box.
  const gone = !!v?.notFound?.length || (!!e && !entities.length);
  const title = entities.length >= 2 ? msg.side_cmp_title({ names: entities.map((x) => x.title).join(msg.side_cmp_title_join()) }) : entities.length ? (at ? `${entities[0]!.title}: ${AT_TITLE[at]()}` : entities[0]!.title) : msg.side_cmp_title_none();

  return (
    <Workspace
      layout="pair" midFirst={entities.length === 1 && !at}
      header={
        <header {...stylex.props(s.top)}>
          <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
          <div {...stylex.props(s.cmd)}>
            <h1 {...stylex.props(s.q)}>{title}</h1>
            <div {...stylex.props(s.chips)}>
              <span>{msg.side_cmp_lens()} <b {...stylex.props(s.chipB)}>{v ? presetTitle(v.preset) : msg.side_cmp_preset_home()}</b></span>
              {v?.lotWindow ? <><i aria-hidden="true" {...stylex.props(s.slash)}>/</i><span>{msg.side_cmp_buildings()} <b {...stylex.props(s.chipB)}>{v.lotWindow}</b></span></> : null}
              <i aria-hidden="true" {...stylex.props(s.slash)}>/</i><span>{msg.side_cmp_areas()} <b {...stylex.props(s.chipB)}>{msg.side_cmp_areas_v()}</b></span>
            </div>
          </div>
          {/* "← Back" as on every other page (QA-217): on a phone this page has no drawer to close. */}
          <nav aria-label={msg.side_cmp_nav()} {...stylex.props(s.topNav)}>
            <BackButton />
            <ThemeSwitch />
            <a href={localHref("/")} {...stylex.props(s.topLink)}>{msg.side_cmp_search()}</a>
          </nav>
        </header>
      }
      leftLabel={p?.es[0]?.title ?? msg.side_cmp_first_home()}
      left={<>
          {p ? <Dossier p={p} i={0} letters={letters} lotMonths={v!.lotMonths} remove={remove(0)} at={at} />
            : <div {...stylex.props(s.addPanel)}>{gone ? <Gone gone={v?.notFound ?? []} raw={e} /> : null}<AddHome refs={refs} names={names} m={m} />{gone ? null : <p {...stylex.props(s.p)}>{msg.side_cmp_pick_two()}</p>}</div>}
      </>}
      midLabel={msg.side_cmp_map_verdict()}
      mid={<>
          <MapStage v={v} p={p} letters={letters} two={two} pick={setOther}
            bar={entities.length >= 1 && !(entities.length === 1 && at) ? <HomesBar es={entities} remove={remove} add={entities.length < MAX_ENTITIES ? <AddHome refs={refs} names={names} m={m} compact focus /> : null} /> : null} />
          {two && p ? <Strip p={entities.length > 2 ? pairAll(v!) : p} letters={entities.length > 2 ? LETTERS.slice(0, entities.length) : letters} months={v!.lotMonths} to={v!.lotTo ?? null} /> : null}
      </>}
      rightLabel={two ? p.es[1]!.title : entities.length ? msg.side_cmp_with_another() : msg.side_cmp_add_home()}
      // An answer led by one part of a home (at=flood, schools, noise, safety) is not a comparison: no
      // second-home column (QA-208). "Compare with another home" stays on the building's own page.
      // One home: the box to add the second sits in the bar over the map, on the first screen of a phone too.
      right={entities.length === 1 && !gone ? null : <>
          {gone && entities.length >= 1 ? <div {...stylex.props(s.addPanel)}><Gone gone={v!.notFound} /></div> : null}
          {entities.length > 2 ? (
            <SlideGroup role="tablist" aria-label={msg.side_cmp_tabs()} sx={s.tabs}>
              {entities.slice(1).map((x, k) => (
                <button key={x.key} role="tab" type="button" aria-selected={vs === k + 1} onClick={() => setOther(k + 1)} {...stylex.props(s.tab, vs === k + 1 && s.tabOn)}>
                  <Letter l={LETTERS[k + 1]!} ghost={vs !== k + 1} /> {x.title}
                </button>
              ))}
            </SlideGroup>
          ) : null}
          {two && p ? <Dossier p={p} i={1} letters={letters} lotMonths={v!.lotMonths} remove={remove(vs)} at={at} />
            : entities.length ? <div {...stylex.props(s.addPanel)}><AddHome refs={refs} names={names} m={m} /><p {...stylex.props(s.p)}>{msg.side_cmp_add_second()}</p></div>
            // One address box at a time: the second opens once the first is picked.
            : <div {...stylex.props(s.addPanel)}><p {...stylex.props(s.p)}><Letter l="B" ghost /> {msg.side_cmp_second_home()}</p></div>}
      </>}
    />
  );
}

const FLOOD_KEY: Record<FloodKind, () => string> = {
  rain: msg.side_flood_key_rain, rain_deep: msg.side_flood_key_rain_deep, x500: msg.side_flood_key_x500, a100: msg.side_flood_key_a100, sandy: msg.side_flood_key_sandy,
};
/** What the flood map's colors mean, under the map (a key over it would hide the shapes it explains). */
function FloodKey({ flood }: { flood: NonNullable<CompareMap["flood"]> }) {
  return (
    <div role="group" aria-label={msg.side_flood_key()} {...stylex.props(s.fkey)}>
      {flood.kinds.length ? flood.kinds.map((k) => (
        <span key={k.kind} {...stylex.props(s.fkeyItem)}>
          <svg aria-hidden="true" viewBox="0 0 12 12" {...stylex.props(s.fkeySw)}>
            {k.hatch ? (
              <g fill={k.fill}>{[-12, -6, 0, 6, 12].map((x) => <path key={x} d={`M${x} 12l12-12h2l-12 12z`} />)}</g>
            ) : <rect width="12" height="12" fill={k.fill} />}
          </svg>
          {FLOOD_KEY[k.kind]()}
        </span>
      )) : <span>{msg.side_flood_key_none()}</span>}
      {flood.asOf ? <span {...stylex.props(s.fkeySrc)}>{msg.side_flood_key_src({ fema: flood.asOf.fema.slice(0, 4), sandy: flood.asOf.sandy.slice(0, 4), storm: flood.asOf.storm.slice(0, 4) })}</span> : null}
    </div>
  );
}

/** The homes a link asked for that the city's files don't have, named, with what to do instead. */
function Gone({ gone, raw }: { gone: { title: string; why: string }[]; raw?: string }) {
  return (
    <div role="status" {...stylex.props(s.gone)}>
      <b {...stylex.props(s.goneH)}>{gone.length ? msg.side_cmp_gone_named({ names: andList(gone.map((x) => x.title)) }) : msg.side_cmp_gone_one()}</b>
      <p {...stylex.props(s.p)}>
        {gone.length ? gone.map((x) => x.why).filter((w, i, a) => w && a.indexOf(w) === i).join(" ") : raw ? msg.side_cmp_gone_raw({ raw: raw.slice(0, 40) }) : msg.side_cmp_gone_nothing()}
        {" "}{gone.length ? msg.side_cmp_gone_search_left() : msg.side_cmp_gone_search()}
      </p>
    </div>
  );
}

/** The homes compared, each with a plain way out, and one button to add another (Nov 30: the add box sat
 * at the foot of B's dossier, and Remove was small grey text). Above the map, never over it. */
function HomesBar({ es, remove, add }: { es: CompareEntity[]; remove: (i: number) => string; add: ReactNode }) {
  // With one home the page is waiting for the second, so its box is open.
  const [adding, setAdding] = useState(es.length === 1);
  return (
    <div role="group" aria-label={msg.side_cmp_bar()} {...stylex.props(s.bar)}>
      <span {...stylex.props(s.barT)}>{msg.side_cmp_comparing()}</span>
      {es.map((x, k) => (
        <span key={x.key} {...stylex.props(s.chip)}>
          <Letter l={LETTERS[k]!} />
          <a href={localHref(x.href)} {...stylex.props(s.chipA)}>{x.title}</a>
          <a href={localHref(remove(k))} aria-label={msg.side_cmp_remove_named({ name: x.title })} title={msg.side_cmp_remove_named({ name: x.title })} {...stylex.props(s.chipX)}>×</a>
        </span>
      ))}
      {add && !adding ? <button type="button" onClick={() => setAdding(true)} {...stylex.props(s.addBtn)}>{msg.side_cmp_add_btn()}</button> : null}
      {/* The link carries the homes, and its preview card names them (apps/og compareCard). */}
      {es.length >= 2 ? <Share title={es.map((x) => x.title).join(" vs ")} text={msg.side_cmp_share_text({ names: es.map((x) => x.title).join(msg.side_cmp_title_join()) })} label={msg.side_cmp_share()} style={s.shareBtn} /> : null}
      {add && adding ? <div {...stylex.props(s.barAdd)}>{add}</div> : null}
    </div>
  );
}

const Letter = ({ l, ghost = false }: { l: string; ghost?: boolean }) => <span aria-hidden="true" {...stylex.props(s.letter, ghost && s.letterGhost)}>{l}</span>;

/** A sentence with its numbers set in weight: the worse ones in the warning color. */
function Sentence({ text, tone }: { text: string; tone: Highlight["tone"] }) {
  const parts = text.split(/(\d[\d,.]*(?:%| times| veces)?)/);
  // Units ("12 months", "per 1,000 homes") are not findings, so they stay plain; neither are names with numbers in them ("311 noise complaints").
  const unit = (i: number) =>
    /^ (?:months?|mes(?:es)?)\b/.test(parts[i + 1] ?? "") || /(?:per|por cada) $/.test(parts[i - 1] ?? "") || parts[i] === "311";
  return <>{parts.map((x, i) => (i % 2 && !unit(i) ? <b key={i} {...stylex.props(s.n, tone === "worse" && s.nBad)}>{x}</b> : <span key={i}>{x}</span>))}. </>;
}

function Dossier({ p, i, letters, lotMonths, remove, at }: { p: Pair; i: number; letters: string[]; lotMonths: string[]; remove: string; at?: CompareAt }) {
  const x = p.es[i]!;
  const two = p.es.length === 2;
  const other = two ? p.es[1 - i] : undefined;
  const facts = x.lot ? [x.lot.homes != null ? msg.side_cmp_homes({ n: x.lot.homes, count: count(x.lot.homes) }) : null, x.lot.year ? msg.side_cmp_built({ year: x.lot.year }) : null, x.lot.kind?.toLowerCase()].filter(Boolean).join(clauseSep()) : null;
  const hs = two ? standsOut(p, i, letters) : [];
  const led = ledBy(p.groups, at);
  const lead = led?.lead;
  return (
    <div {...stylex.props(s.dos)}>
      <div {...stylex.props(s.hd)}>
        <div {...stylex.props(s.hdRow)}>
          {/* One home alone (an answer from the search box, QA-208): no letter and no Remove, which read as deleting what was asked. */}
          <span {...stylex.props(s.hdKind)}>{p.es.length > 1 ? <Letter l={letters[i]!} /> : null}{KIND[x.ref.kind]?.() ?? msg.side_cmp_kind_place()}</span>
          {p.es.length > 1 ? <a href={localHref(remove)} aria-label={msg.side_cmp_remove_named({ name: x.title })} {...stylex.props(s.remove)}>{msg.side_cmp_remove()}</a> : null}
        </div>
        <a href={localHref(x.href)} {...stylex.props(s.title)}>{x.title}</a>
        {x.listed ? <div {...stylex.props(s.where)}>{x.asked ? `${x.asked} · ` : ""}{x.ref.kind === "lot" ? msg.side_cmp_listed_lot() : msg.side_cmp_listed_area()} {x.listed}</div> : null}
        <div {...stylex.props(s.where)}>{x.where}</div>
        {x.missing ? <div {...stylex.props(s.warn)}>{x.missing}</div> : null}
      </div>
      {at === "schools" ? (x.near ? <Schools x={x} /> : <NotRead label={msg.side_cmp_school_zones()} text={msg.side_cmp_unread_schools()} />) : null}
      {at === "flood" ? (x.near?.flood ? <FloodFirst x={x} /> : <NotRead label={msg.side_cmp_sec_flood()} text={msg.side_cmp_unread_flood()} />) : null}
      {lead ? <DosSection g={lead} i={i} two={two} lotMonths={lotMonths} /> : null}
      {facts || hs.length ? (
        <p {...stylex.props(s.lede)}>
          {facts ? <>{facts.charAt(0).toUpperCase() + facts.slice(1)}{fullStop()} </> : null}
          {hs.map((h) => <Sentence key={h.text} text={h.text} tone={h.tone} />)}
          {two && !hs.length ? msg.side_cmp_nothing_apart({ other: letters[1 - i]! }) : null}
        </p>
      ) : null}
      {p.groups.filter((g) => g !== led?.g).map((g) => <DosSection key={g.title} g={g} i={i} two={two} lotMonths={lotMonths} />)}
      {x.near ? <WhereItSits p={p} i={i} schools={at !== "schools"} flood={at !== "flood"} /> : null}
      <dl {...stylex.props(s.facts)}>
        {x.lot?.network || x.lot?.owner || x.lot?.ownerHidden ? (
          <div><dt {...stylex.props(s.dt)}>{msg.side_cmp_owner()}</dt><dd {...stylex.props(s.dd)}>
            {/* The owner of record, as on the building page; the group's own name read as a second owner (Nov 30). */}
            {x.lot.owner ? <>{x.lot.owner}{x.lot.network && !sameOwner(x.lot.owner, x.lot.network.name) ? <span {...stylex.props(s.soft)}><Rich parts={msg.side_cmp_owner_part.parts({ n: x.lot.network.lots, count: count(x.lot.network.lots) })} tags={{ a: (c) => <a href={localHref(`/o/${x.lot!.network!.id}`)} {...stylex.props(s.a)}>{c}</a> }} /></span> : null}</>
              : x.lot.network ? <><a href={localHref(`/o/${x.lot.network.id}`)} {...stylex.props(s.a)}>{x.lot.network.name}</a><span {...stylex.props(s.soft)}>{msg.side_cmp_owner_group({ n: x.lot.network.lots, count: count(x.lot.network.lots) })}</span></>
              : <span {...stylex.props(s.soft)}>{msg.side_cmp_owner_small()}</span>}
          </dd></div>
        ) : null}
        {x.district ? (
          <div><dt {...stylex.props(s.dt)}>{msg.side_cmp_district_rent({ year: x.district.year })}</dt>
            <dd {...stylex.props(s.dd)}>{msg.side_cmp_a_month({ usd: usd(x.district.v) })}{x.district.m != null ? <span {...stylex.props(s.soft)}> ± {usd(x.district.m)}</span> : null}
              <span {...stylex.props(s.soft, s.block)}>
                {x.district.city != null
                  ? (x.district.recent ? msg.side_cmp_district_recent_city : msg.side_cmp_district_all_city)({ city: usd(x.district.city) })
                  : x.district.recent ? msg.side_cmp_district_recent() : msg.side_cmp_district_all()}
                {other?.district?.puma === x.district.puma ? ` ${msg.side_cmp_same_district({ other: letters[1 - i]! })}` : ""} {msg.side_cmp_district_source()}
              </span></dd></div>
        ) : null}
        {x.rent ? (
          <div><dt {...stylex.props(s.dt)}>{x.rent.level === "nta" ? msg.side_cmp_rent_nta() : x.rent.level === "zip" ? msg.side_cmp_rent_zip() : msg.side_cmp_rent_tract()}</dt>
            <dd {...stylex.props(s.dd)}>{x.rent.top ? `${usd(acsRentCap(periodYear(x.rent.period)))}+` : usd(x.rent.v, x.rent.m)}<span {...stylex.props(s.soft)}>{!x.rent.top && x.rent.pctile != null ? ` · ${msg.side_cmp_pctile({ n: Math.min(99, Math.max(1, Math.round(x.rent.pctile))) })}` : ""} · {x.rent.period}</span>
              {x.rent.top ? <span {...stylex.props(s.soft, s.block)}>{msg.side_cmp_top_bracket()}</span> : null}</dd></div>
        ) : null}
        {x.zip ? (
          <div><dt {...stylex.props(s.dt)}>{msg.side_cmp_registry()}</dt>
            <dd {...stylex.props(s.dd)}><Rich message={msg.side_cmp_registry_v} inputs={{ zip: x.zip }} tags={{
              a: (c) => <a href={localHref(REGISTRY)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.a)}>{c}</a>,
              soft: (c) => <span {...stylex.props(s.soft)}>{c}</span>,
            }} /></dd></div>
        ) : null}
      </dl>
      {x.worth ? <Worth w={x.worth} lead={worthLead(p, i, letters)} /> : null}
    </div>
  );
}

const SCOPE = { building: msg.side_cmp_scope_building, tract: msg.side_cmp_scope_tract, nta: msg.side_cmp_scope_nta } as const;
/** The caveat naming a home's scope: "B’s tract stands out against it". */
const CAVEAT = { building: msg.side_cmp_caveat_building, tract: msg.side_cmp_caveat_tract, nta: msg.side_cmp_caveat_nta } as const;

/** Which home the asked-for measures favor, when one clearly does (two homes only). */
function leader(p: Pair): number | null {
  if (p.es.length !== 2) return null;
  const cs = calls(p), a = cs.filter((c) => c.who === 0).length, b = cs.length - a;
  return a === b ? null : a > b ? 0 : 1;
}

/**
 * The line that ties Worth knowing to the answer: a home that wins on what was asked but has a
 * standout against it says so plainly; otherwise it is what else is true of the place.
 */
function worthLead(p: Pair, i: number, letters: string[]) {
  const w = p.es[i]!.worth!;
  const bad = w.items.some((x) => x.bad);
  if (leader(p) === i) return bad ? msg.side_cmp_lead_win_bad({ letter: letters[i]! }) : msg.side_cmp_lead_win({ letter: letters[i]! });
  return bad ? msg.side_cmp_lead_bad() : msg.side_cmp_lead();
}

/**
 * Worth knowing (ADR 0018, ADR 0020): what stands out about the building against buildings like it,
 * and about its tract against its borough, that the comparison didn't ask about. Strongest first,
 * by the standouts' own score; the strongest one against the home always shows. Each opens its records.
 */
function Worth({ w, lead }: { w: NonNullable<CompareEntity["worth"]>; lead: string }) {
  const scopes = new Set(w.items.map((x) => x.scope));
  return (
    <aside aria-label={msg.side_cmp_worth_about({ name: w.name })} {...stylex.props(s.worth)}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{msg.side_cmp_worth()}</h2></div>
      <p {...stylex.props(s.worthLead)}>{lead}</p>
      <ul {...stylex.props(s.worthList)}>
        {w.items.map((x) => (
          <li key={`${x.scope}${x.m}`}><a href={localHref(x.href)} {...stylex.props(s.worthItem)}>
            <span {...stylex.props(s.worthText)}><span {...stylex.props(s.worthScope, x.bad && s.nBad)}>{SCOPE[x.scope]()}{x.bad ? msg.side_cmp_against_it() : ""}</span>{x.text}</span>
            <span {...stylex.props(s.worthFacts)}>{x.facts}</span>
          </a></li>
        ))}
      </ul>
      {w.also ? <p {...stylex.props(s.worthFacts)}>{msg.side_cmp_also_found({ also: w.also })}</p> : null}
      <p {...stylex.props(s.worthFacts)}>
        {scopes.has("building") ? `${msg.side_cmp_worth_building()} ` : ""}
        {scopes.has("tract") || scopes.has("nta") ? `${w.level === "tract" ? msg.side_cmp_worth_tract() : msg.side_cmp_worth_nta()} ` : ""}
        {msg.side_cmp_worth_note()}
      </p>
    </aside>
  );
}

/** A section of a dossier: the rows that differ open, the rest folded under one line. */
function DosSection({ g, i, two, lotMonths }: { g: { title: string; rows: CompareRow[] }; i: number; two: boolean; lotMonths: string[] }) {
  const open = g.rows.filter((r) => !two || outcome(r).differs);
  const folded = two ? g.rows.filter((r) => !outcome(r).differs) : [];
  const c0 = g.rows.map((r) => r.cells[i]).find((c) => c);
  const busy = g.rows.map((r) => r.cells[i]?.busy).find((b) => b);
  const unit = !c0
    ? ""
    : c0.grain === "lot"
      ? msg.side_cmp_last_12()
      : c0.per != null
        ? (c0.denom === "homes" ? msg.side_cmp_per_homes : msg.side_cmp_per_residents)({ area: c0.area.name })
        : busy
          ? msg.side_cmp_busy({ area: c0.area.name, n: count(Math.round(busy)) })
          : c0.area.name;
  return (
    <section {...stylex.props(s.sec)} aria-label={groupTitle(g.title)}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{groupTitle(g.title)}</h2><span {...stylex.props(s.secUnit)}>{unit}</span></div>
      {open.map((r) => <DosRow key={r.def.id} r={r} i={i} lotMonths={lotMonths} lotHead={c0?.grain === "lot"} />)}
      {two && !open.length ? <div {...stylex.props(s.quiet)}>{msg.side_cmp_no_gap()}</div> : null}
      {folded.length ? (
        <details {...stylex.props(s.fold)}>
          <summary {...stylex.props(s.foldSum)}>{msg.side_cmp_folded({ n: folded.length, count: folded.length })}</summary>
          {folded.map((r) => <DosRow key={r.def.id} r={r} i={i} lotMonths={lotMonths} lotHead={c0?.grain === "lot"} />)}
        </details>
      ) : null}
    </section>
  );
}

function DosRow({ r, i, lotMonths, lotHead = false }: { r: CompareRow; i: number; lotMonths: string[]; lotHead?: boolean }) {
  const c = r.cells[i];
  const o = outcome(r);
  const tone = o.win == null ? null : o.win === i ? "better" : "worse";
  const val = !c ? "–" : c.grain === "lot" || c.per == null ? (c.v != null ? count(c.v) : "–") : rate(c.per);
  const tip = c ? (c.grain === "lot" ? msg.side_cmp_tip_lot({ v: c.v ?? 0, window: c.window }) : msg.side_cmp_tip_area({ v: c.v != null ? count(c.v) : "–", area: c.area.name, window: c.window })) : undefined;
  const label = measureLabel(r.def);
  return (
    <a href={localHref(c?.href ?? undefined)} title={tip} {...stylex.props(s.row)}>
      <span {...stylex.props(s.rowLabel)}>{label}
        {/* An area rate under "The building · last 12 months" says so: 204 heat problems read as this building's (Nov 30). */}
        {lotHead && c && c.grain !== "lot" ? <span {...stylex.props(s.rowScope)}>{c.per == null ? c.area.name : (c.denom === "homes" ? msg.side_cmp_row_per_homes : msg.side_cmp_row_per_residents)({ area: c.area.name })}</span> : null}</span>
      <span {...stylex.props(s.rowVal, tone === "worse" && s.nBad)}>{val}</span>
      <span {...stylex.props(s.rowAux)}>
        {c?.months ? <Spark v={c.months} bad={tone === "worse"} label={msg.side_cmp_by_month({ label, from: lotMonths[0] ?? "", to: lotMonths[11] ?? "" })} />
          : c?.pctile != null ? msg.side_cmp_pctile({ n: Math.min(99, Math.max(1, Math.round(c.pctile))) }) : ""}
      </span>
      <i role={tone ? "img" : undefined} aria-label={tone ? (tone === "better" ? msg.side_cmp_better() : msg.side_cmp_worse()) : undefined} {...stylex.props(s.sq, tone === "better" && s.sqGood, tone === "worse" && s.sqBad)} />
    </a>
  );
}

function Spark({ v, bad, label }: { v: number[]; bad: boolean; label: string }) {
  const m = Math.max(1, ...v);
  const pts = v.map((x, k) => `${((k * 64) / (v.length - 1)).toFixed(1)},${(17 - (x / m) * 15).toFixed(1)}`).join(" ");
  return <svg viewBox="0 0 64 18" role="img" aria-label={label} {...stylex.props(s.spark, bad && s.nBad)}><polyline fill="none" stroke="currentColor" strokeWidth="1.3" points={pts} /></svg>;
}

const prof = (v: number) => v.toFixed(2).replace(/0$/, "");
const share = (v: number) => `${Math.round(v * 100)}%`;
/** Zoned schools, walks and flood risk for one place, each marked when it clearly differs from the other. */
function WhereItSits({ p, i, schools = true, flood = true }: { p: Pair; i: number; schools?: boolean; flood?: boolean }) {
  const x = p.es[i]!;
  const tone = (w: number | null) => (w == null ? null : w === i ? "better" : "worse");
  const rows: { label: string; body: ReactNode; tone: "better" | "worse" | null }[] = [];
  if (schools) for (const lv of ["es", "ms", "hs"] as const) {
    const z = x.near!.schools.find((y) => y.level === lv);
    const sc = z?.info[0];
    rows.push({ label: ZONE[lv](), tone: null, body: !z || !z.dbns.length ? <span {...stylex.props(s.soft)}>{z?.remark ?? msg.side_cmp_no_zoned()}</span>
      : sc ? <SchoolText sc={sc} hs={lv === "hs"} more={z.dbns.length - 1} /> : <>{z.dbns.join(", ")}</> });
  }
  for (const r of AROUND) {
    const n = x.near![r.key];
    rows.push({ label: r.label(), tone: tone(closer(p.es, r.key)), body: n ? <>{msg.side_cmp_min_walk({ n: minutes(n.m) })}<span {...stylex.props(s.soft)}> · {n.name}{"routes" in n && n.routes ? ` (${n.routes})` : ""}</span></> : <span {...stylex.props(s.soft)}>{msg.side_cmp_none_5km()}</span> });
  }
  if (flood && x.near!.flood) for (const f of FLOOD) {
    const tx = f.text(x.near!.flood);
    rows.push({ label: f.label(), tone: tone(floodWin(p.es, f)), body: <>{tx.head}<span {...stylex.props(s.subLine)}>{tx.sub}</span></> });
  }
  return (
    <section {...stylex.props(s.sec)} aria-label={msg.side_cmp_where()}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{msg.side_cmp_where()}</h2><span {...stylex.props(s.secUnit)}>{msg.side_cmp_where_unit()}</span></div>
      {rows.map((r) => (
        <div key={r.label} {...stylex.props(s.row, s.rowText)}>
          <span {...stylex.props(s.rowLabel)}>{r.label}</span>
          <span {...stylex.props(s.rowBody, r.tone === "worse" && s.nBad)}>{r.body}</span>
          <i role={r.tone ? "img" : undefined} aria-label={r.tone ? (r.tone === "better" ? msg.side_cmp_better() : msg.side_cmp_worse()) : undefined} {...stylex.props(s.sq, r.tone === "better" && s.sqGood, r.tone === "worse" && s.sqBad)} />
        </div>
      ))}
    </section>
  );
}

/** The part a question asked about, when it couldn't be read: said where the answer would be, not left out. */
const NotRead = ({ label, text }: { label: string; text: string }) => (
  <section {...stylex.props(s.sec)} aria-label={label}>
    <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{label}</h2></div>
    <p {...stylex.props(s.lede, s.ledeTight)}>{text}</p>
  </section>
);

/** A flood question, answered first (QA-88): FEMA's zone and the city's rainfall maps, in a sentence and a row each. */
function FloodFirst({ x }: { x: CompareEntity }) {
  const rows = FLOOD.map((f) => ({ label: f.label(), tx: f.text(x.near!.flood!) }));
  return (
    <section {...stylex.props(s.sec)} aria-label={msg.side_cmp_sec_flood()}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{msg.side_cmp_sec_flood()}</h2><span {...stylex.props(s.secUnit)}>{msg.side_cmp_flood_unit()}</span></div>
      <p {...stylex.props(s.lede, s.ledeTight)}>{floodLede(x.near!.flood!)}</p>
      {rows.map((r) => (
        <div key={r.label} {...stylex.props(s.row, s.rowText)}>
          <span {...stylex.props(s.rowLabel)}>{r.label}</span>
          <span {...stylex.props(s.rowBody)}>{r.tx.head}<span {...stylex.props(s.subLine)}>{r.tx.sub}</span></span>
          <i aria-hidden="true" {...stylex.props(s.sq)} />
        </div>
      ))}
    </section>
  );
}

/**
 * A school-zone question, answered first: the zoned schools by name with their walk and DOE's
 * School Quality Report results against similar schools, then the nearest schools it isn't zoned
 * for. Zones are the DOE's for this school year; high school is by application, so its zone is rare.
 */
function Schools({ x }: { x: CompareEntity }) {
  const zs = x.near!.schools;
  const named = zs.filter((z) => z.info[0]).map((z) => {
    const sc = z.info[0]!;
    const level = LEVEL[z.level]().toLowerCase();
    return sc.dist != null ? msg.side_cmp_school_named_walk({ name: sc.name, level, n: minutes(sc.dist) }) : msg.side_cmp_school_named({ name: sc.name, level });
  });
  return (
    <section {...stylex.props(s.sec)} aria-label={msg.side_cmp_school_zones()}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{msg.side_cmp_school_zones()}</h2><span {...stylex.props(s.secUnit)}>{x.near!.asOf ? msg.side_cmp_doe_zones_year({ year: x.near!.asOf.slice(0, 4) }) : msg.side_cmp_doe_zones()}</span></div>
      <p {...stylex.props(s.lede, s.ledeTight)}>
        {named.length ? msg.side_cmp_zoned_for({ list: andList(named) }) : msg.side_cmp_no_zone()}
        {!zs.find((z) => z.level === "hs")?.dbns.length ? ` ${msg.side_cmp_hs_note()}` : null}
      </p>
      {zs.map((z) => (
        <div key={z.level}>
          <div {...stylex.props(s.row, s.rowText)}>
            <span {...stylex.props(s.rowLabel)}>{ZONE[z.level]()}</span>
            <span {...stylex.props(s.rowBody)}>{!z.dbns.length ? <span {...stylex.props(s.soft)}>{z.remark ?? msg.side_cmp_no_zoned()}</span>
              : z.info[0] ? <SchoolText sc={z.info[0]} hs={z.level === "hs"} more={z.dbns.length - 1} /> : <>{z.dbns.join(", ")}</>}</span>
            <i aria-hidden="true" {...stylex.props(s.sq)} />
          </div>
          {z.nearby?.length ? (
            <div {...stylex.props(s.row, s.rowText)}>
              <span {...stylex.props(s.rowLabel, s.soft)}>{msg.side_cmp_nearby()}</span>
              <span {...stylex.props(s.rowBody)}>{z.nearby.map((sc) => <span key={sc.dbn} {...stylex.props(s.block)}><SchoolText sc={sc} hs={z.level === "hs"} more={0} /></span>)}</span>
              <i aria-hidden="true" {...stylex.props(s.sq)} />
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}

function SchoolText({ sc, hs, more }: { sc: SchoolInfo; hs: boolean; more: number }) {
  const m = hs ? ([[msg.side_cmp_grad(), sc.m.grad_4yr, share]] as const) : ([[msg.side_cmp_ela(), sc.m.ela, prof], [msg.side_cmp_math(), sc.m.math, prof]] as const);
  const shown = m.filter((q) => q[1]);
  return (
    <>
      {sc.name}{more > 0 ? <span {...stylex.props(s.soft)}>{msg.side_cmp_and_more({ n: more })}</span> : null}{sc.dist != null ? <span {...stylex.props(s.soft)}> · {msg.side_cmp_min_walk({ n: minutes(sc.dist) })}</span> : null}
      {shown.length ? <span {...stylex.props(s.subLine)}>{shown.map(([l, v, f]) => (v![1] != null ? msg.side_cmp_score_similar({ label: l, v: f(v![0]), w: f(v![1]) }) : msg.side_cmp_score({ label: l, v: f(v![0]) }))).join(" · ")}</span> : null}
    </>
  );
}

/** The homes compared, the verdict, and the map of their tracts with the places pinned. The verdict sits
 * above the map, never over it (Nov 30: on a phone and a 1024 px laptop the card hid the pins). */
function MapStage({ v, p, letters, two, pick, bar }: { v: CompareView | null; p: Pair | null; letters: string[]; two: boolean; pick: (k: number) => void; bar: ReactNode }) {
  const themePick = useThemePick();
  const rr = v && v.entities.length > 2 ? roundRobin(v) : null;
  const map = v?.map;
  const cs = two && p ? calls(p) : [];
  const sections = two && p ? [...p.groups.map((g) => g.title), ...(p.es.some((x) => x.near) ? ["Getting around"] : []), ...(p.es.some((x) => x.near?.flood) ? ["Flood risk"] : [])] : [];
  const a = cs.filter((c) => c.who === 0), b = cs.filter((c) => c.who === 1);
  const lead = b.length > a.length ? 1 : 0;
  const win = lead ? b : a, lose = lead ? a : b;
  // Counted the way the verdict below counts: measures, walks and flood maps, so "22 too close to
  // call" never sits over "better on 2 of the 2" (QA-301).
  const both = (f: (x: CompareEntity) => unknown) => !!p && p.es.length === 2 && p.es.every((x) => f(x) != null);
  const extra = AROUND.filter((r) => both((x) => dist(x, r.key))).length + (both((x) => x.near?.flood) ? FLOOD.length : 0);
  const total = p ? p.groups.reduce((n, g) => n + g.rows.length, 0) + extra : 0;
  const folded = Math.max(0, total - cs.length);
  return (
    <div {...stylex.props(s.mapCol)}>
      {bar}
      {two && p ? (
        <div {...stylex.props(s.verdict)}>
          {rr ? <AllHomes v={v!} rr={rr} shown={p.idx[1]} pick={pick} /> : null}
          <div {...stylex.props(s.vk, !!rr && s.vkPair)}><span>{rr ? <Rich message={msg.side_cmp_letters} inputs={{}} tags={{ a: () => <Letter l={letters[0]!} />, b: () => <Letter l={letters[1]!} /> }} /> : msg.side_cmp_verdict()}</span><span>{msg.side_cmp_counts({ total, folded })}</span></div>
          <p {...stylex.props(s.vp, !!rr && s.vpPair)}>
            {!cs.length ? msg.side_cmp_none_apart() : <>
              <Rich message={msg.side_cmp_reads_better} inputs={{ title: p.es[lead]!.title, win: win.length, n: cs.length }}
                tags={{ letter: () => <Letter l={letters[lead]!} />, b: (c) => <b {...stylex.props(s.vb)}>{c}</b> }} />
              {lose.length ? <>{" "}<Rich
                parts={(lose.length > 3 ? msg.side_cmp_ahead_more : msg.side_cmp_ahead).parts({ title: p.es[1 - lead]!.title, list: andList(lose.slice(0, 3).map((c) => lowerFirst(c.label))), n: lose.length - 3 })}
                tags={{ letter: () => <Letter l={letters[1 - lead]!} /> }} /></> : null}
            </>}
          </p>
          {/* A renter's lens on a place nobody lives in (an office tower) says so, rather than "The building: Even" (QA-301). */}
          {p.es.map((x, i) => x.lot && x.lot.homes === 0 ? (
            <p key={x.key} {...stylex.props(s.noHomes)}><Rich
              parts={x.lot.kind ? msg.side_cmp_no_homes_kind.parts({ title: x.title, kind: lowerFirst(x.lot.kind) }) : msg.side_cmp_no_homes.parts({ title: x.title })}
              tags={{ letter: () => <Letter l={letters[i]!} /> }} /></p>
          ) : null)}
          {(() => {
            // A winner with a standout against it says so here, not only at the end of its dossier.
            const bad = cs.length && win.length > lose.length ? p.es[lead]!.worth?.items.find((x) => x.bad) : undefined;
            return bad ? <p {...stylex.props(s.vCaveat)}><Rich message={CAVEAT[bad.scope]} inputs={{ text: bad.text }} tags={{ letter: () => <Letter l={letters[lead]!} /> }} /></p> : null;
          })()}
          {/* With three or more homes the section marks stay in the dossiers, so the card leaves the pins in view. */}
          {rr ? null : <div {...stylex.props(s.tally)} style={{ ["--n" as string]: sections.length }}>
            {sections.map((title) => {
              const mk = title === "Getting around" || title === "Flood risk" ? markOf(cs.filter((c) => c.section === title)) : sectionMark(p.groups.find((g) => g.title === title)!.rows, 2);
              return (
                <div key={title} {...stylex.props(s.tallyCell)}>
                  <span {...stylex.props(s.tallyT)}>{groupTitle(title)}</span>
                  <b {...stylex.props(s.tallyB)}>{mk.kind === "lean" ? <Rich message={msg.side_cmp_tally} inputs={{ wins: mk.wins, of: mk.of }} tags={{ letter: () => <Letter l={letters[mk.who]!} /> }} /> : mk.kind === "mixed" ? msg.side_cmp_mixed() : msg.side_cmp_even()}</b>
                </div>
              );
            })}
          </div>}
        </div>
      ) : null}
      <div {...stylex.props(s.stage, !map && s.stageEmpty)}>
      {map ? (
        <div {...stylex.props(s.mapFit)} style={{ ["--mw" as string]: map.w, ["--mh" as string]: map.h }}>
          {/* An image, not inner HTML: the page enforces Trusted Types, which refuses markup set
              from script, so a compare page opened in place (not loaded) drew nothing but an error. */}
          <img alt="" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(themedSvg(map.svg, themePick))}`} {...stylex.props(s.mapSvg)} />
          {v.entities.map((x, k) => {
            const pin = map.pins[k];
            if (!pin || !p || p.idx.includes(k) || v.entities.length < 3) return null;
            return (
              <a key={x.key} href={localHref(x.href)} {...stylex.props(s.pin, s.pinGhost)} style={{ left: `${(pin[0] / map.w) * 100}%`, top: `${(pin[1] / map.h) * 100}%` }}>
                <span {...stylex.props(s.pinDot, s.pinDotGhost)}>{LETTERS[k]}</span>
              </a>
            );
          })}
          {p?.es.map((x, i) => {
            const pin = map.pins[p.idx[i] ?? i];
            if (!pin) return null;
            return (
              <a key={x.key} href={localHref(x.href)} {...stylex.props(s.pin)} style={{ left: `${(pin[0] / map.w) * 100}%`, top: `${(pin[1] / map.h) * 100}%` }}>
                <span {...stylex.props(s.pinDot)}>{letters[i]}</span>
                <span {...stylex.props(s.pinLabel)}>{x.title}</span>
              </a>
            );
          })}
        </div>
      ) : <div {...stylex.props(s.noMap)}>{p ? msg.side_cmp_no_map() : ""}</div>}
      </div>
      {map?.flood ? <FloodKey flood={map.flood} /> : null}
      {/* Under the map, not on it: over the map it covered a pin's name (QA-301). */}
      {(() => {
        // The pair shown, not always A and B: with three homes, A to C is its own distance.
        const d = map && two && p ? (map.apart?.[p.idx[1]] ?? (p.idx[1] === 1 ? map.meters : null)) : null;
        return d != null ? <div {...stylex.props(s.scale)}>{msg.side_cmp_apart({ a: letters[0]!, b: letters[1]!, d: d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m` })}</div> : null;
      })()}
    </div>
  );
}

/** The verdict across three or more homes: who reads better than whom, each pair one click away. */
function AllHomes({ v, rr, shown, pick }: { v: CompareView; rr: ReturnType<typeof roundRobin>; shown: number; pick: (k: number) => void }) {
  const n = v.entities.length;
  const name = (k: number) => <><Letter l={LETTERS[k]!} /> {v.entities[k]!.title}</>;
  return (
    <div {...stylex.props(s.all)}>
      <div {...stylex.props(s.vk)}><span>{msg.side_cmp_all_verdict({ n })}</span><span>{msg.side_cmp_each_pair()}</span></div>
      <p {...stylex.props(s.vp)}>
        {rr.best != null ? <Rich message={n === 3 ? msg.side_cmp_best_both : msg.side_cmp_best_each} inputs={{}} tags={{ name: () => name(rr.best!) }} />
          : <>{msg.side_cmp_no_best()}{rr.beats.some((b) => b.length) ? ` ${msg.side_cmp_beats_end({ list: andList(rr.beats.flatMap((b, k) => (b.length ? [msg.side_cmp_beats({ a: LETTERS[k]!, list: andList(b.map((x) => LETTERS[x]!)) })] : []))) })}` : ""}</>}
      </p>
      <ul {...stylex.props(s.pairs)}>
        {rr.pairs.map((x) => {
          const on = x.i === 0 && x.j === shown;
          const label = <><Letter l={LETTERS[x.i]!} ghost={x.win !== x.i} /> {msg.side_cmp_vs()} <Letter l={LETTERS[x.j]!} ghost={x.win !== x.j} /> <span {...stylex.props(s.soft)}>{x.win == null ? (x.of ? msg.side_cmp_pair_even() : msg.side_cmp_pair_none()) : msg.side_cmp_pair_win({ w: LETTERS[x.win]!, by: x.by, of: x.of })}</span></>;
          return (
            <li key={`${x.i}${x.j}`}>
              {x.i === 0 ? <button type="button" aria-pressed={on} onClick={() => pick(x.j)} {...stylex.props(s.pairB, on && s.pairOn)}>{label}</button> : <span {...stylex.props(s.pairS)}>{label}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The buildings' own records month by month, one pair of rows per measure that has any. */
function Strip({ p, letters, months, to }: { p: Pair; letters: string[]; months: string[]; to: string | null }) {
  const rows = p.groups.flatMap((g) => g.rows).filter((r) => r.cells.every((c) => c?.months) && r.cells.some((c) => c!.months!.some((n) => n > 0))).slice(0, 4);
  if (!rows.length || !months.length) return null;
  return (
    <div {...stylex.props(s.strip)}>
      <div {...stylex.props(s.stripHead)}><span><b {...stylex.props(s.vb)}>{msg.side_cmp_month_by_month()}</b> {msg.side_cmp_own_records({ from: months[0] ?? "", to: to ?? "" })}</span><span>{msg.side_cmp_cell_key()}</span></div>
      {rows.map((r) => {
        const m = Math.max(1, ...r.cells.flatMap((c) => c!.months!));
        return r.cells.map((c, k) => (
          <a key={`${r.def.id}${k}`} href={localHref(c!.href ?? undefined)} {...stylex.props(s.lane)}>
            <span {...stylex.props(s.laneName)}>{k === 0 ? measureLabel(r.def) : ""}</span>
            <span {...stylex.props(s.cells)}>{c!.months!.map((n, j) => <i key={j} title={`${months[j]}: ${n}`} {...stylex.props(s.cell, n > 0 && s.cellOn)} style={n > 0 ? { opacity: 0.3 + (0.7 * n) / m } : undefined} />)}</span>
            <span {...stylex.props(s.laneSum)}><Letter l={letters[k]!} /> {count(c!.v ?? 0)}</span>
          </a>
        ));
      })}
      <div {...stylex.props(s.lane, s.laneMonths)}><span /><span {...stylex.props(s.cells)}>{months.map((mo, j) => <span key={j} {...stylex.props(s.mo)}>{mo.charAt(0)}</span>)}</span><span /></div>
    </div>
  );
}

interface Hit {
  id: number;
  label: string;
  bin: string | null;
  tract: string | null;
}

/** Address typeahead from our own index; a pick becomes a lot through the BIN, or the tract when there is no BIN. */
function AddHome({
  refs,
  names,
  m,
  compact = false,
  focus = false,
}: {
  refs: EntityRef[];
  names: (string | undefined)[];
  m: string;
  compact?: boolean;
  /** Opened by a click on "Add a home": the cursor goes straight to the box. */
  focus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (q.trim().length < 4) return setHits([]);
    const ctl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/v1/search?v=3&q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) =>
          r.ok ? (r.json() as Promise<{ data: Hit[] }>) : { data: [] },
        )
        .then((j) => {
          setHits(j.data ?? []);
          setActive(0);
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q]);
  const pick = async (h: Hit) => {
    setBusy(true);
    const bbl = h.bin
      ? await lotOfBin({ data: h.bin }).catch(() => null)
      : null;
    const ref: EntityRef | null = bbl
      ? { kind: "lot", id: bbl }
      : h.tract
        ? { kind: "tract", id: h.tract }
        : null;
    setBusy(false);
    if (!ref) return;
    setQ("");
    setHits([]);
    const keep = refs.map((x, i) => [x, names[i]] as const).filter(([x]) => entityStr(x) !== entityStr(ref));
    const es = [...keep, [ref, h.label] as const].slice(0, MAX_ENTITIES);
    // In place, with the loaded page kept: the new comparison's data is all that is fetched.
    openPage(compareHref(es.map(([x]) => x), es.map(([, n]) => n), m));
  };
  return (
    <div {...stylex.props(s.add, compact && s.addCompact)}>
      {compact ? null : (
        <div {...stylex.props(s.letter, s.letterGhost, s.letterStart)} aria-hidden="true">
          {LETTERS[refs.length]}
        </div>
      )}
      <label {...stylex.props(s.addLabel)} htmlFor={compact ? "add-c" : "add"}>
        {compact
          ? msg.side_cmp_add_letter({ letter: LETTERS[refs.length] ?? "" })
          : refs.length
            ? msg.side_cmp_compare_with()
            : msg.side_cmp_first_address()}
      </label>
      <input
        id={compact ? "add-c" : "add"}
        ref={input}
        value={q}
        autoComplete="off"
        spellCheck={false}
        placeholder={msg.side_cmp_placeholder()}
        aria-expanded={hits.length > 0}
        aria-controls={compact ? "add-c-list" : "add-list"}
        role="combobox"
        aria-activedescendant={
          hits[active] ? `hit-${hits[active].id}` : undefined
        }
        onChange={(ev) => setQ(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowDown") {
            ev.preventDefault();
            setActive((a) => Math.min(hits.length - 1, a + 1));
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (ev.key === "Enter" && hits[active]) {
            ev.preventDefault();
            void pick(hits[active]);
          } else if (ev.key === "Escape") setHits([]);
        }}
        {...stylex.props(s.input)}
      />
      {busy ? <div {...stylex.props(s.dim)}>{msg.side_cmp_finding()}</div> : null}
      {hits.length ? (
        <ul
          role="listbox"
          id={compact ? "add-c-list" : "add-list"}
          {...stylex.props(s.hits)}
        >
          {hits.map((h, i) => (
            <li
              key={h.id}
              id={`hit-${h.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(ev) => {
                ev.preventDefault();
                void pick(h);
              }}
              onMouseEnter={() => setActive(i)}
              {...stylex.props(s.hit, i === active && s.hitOn)}
            >
              {h.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// Legibility: readable text is fg or fg2 at t.md or larger; fg3 is kept for rules and quiet marks.

// Legibility: readable text is fg or fg2 at t.md or larger; fg3 is kept for quiet marks.
const s = stylex.create({
  // On a phone: the name and the way out on one row, the question under them, nothing off the right edge.
  // Rows packed to the top on a phone: stretched, the logo's row grew to half the bar and dropped the
  // theme switch and Search under the logo's line.
  top: { display: "grid", gridTemplateColumns: { default: `${layout.dossier} minmax(0, 1fr) auto`, [media.phone]: "minmax(0, 1fr) auto" }, alignItems: "stretch",
    alignContent: { default: null, [media.phone]: "start" }, backgroundColor: color.window },
  // The logo at layout.logoInset from the window's top and left, as on every page.
  brand: { display: "flex", alignItems: "flex-start", gap: "10px", paddingInline: layout.logoInset, paddingTop: layout.logoTop, minHeight: layout.touch, fontWeight: t.w600, fontSize: t.lg, color: color.fg, textDecoration: "none" },
  cmd: { display: "grid", alignContent: "center", gap: "4px", paddingInline: { default: "24px", [media.phone]: "16px" }, paddingBlockEnd: { default: 0, [media.phone]: "10px" }, minWidth: 0, gridColumn: { default: null, [media.phone]: "1 / -1" }, gridRow: { default: null, [media.phone]: 2 } },
  // On a phone the title wraps: "Compare Empire State Building and Stuyvesant…" hid the second home's name.
  q: { margin: 0, fontSize: t.lg, fontWeight: t.w500, whiteSpace: { default: "nowrap", [media.phone]: "normal" }, overflow: "hidden", textOverflow: "ellipsis" },
  // On a phone the lens line wraps instead of being cut mid-word at the edge (QA re-test 57).
  chips: { display: "flex", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, gap: { default: "10px", [media.phone]: "2px 10px" }, fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap", overflow: "hidden" },
  chipB: { fontWeight: t.w400, color: color.fg2 },
  slash: { fontStyle: "normal", color: color.rule2, display: { default: null, [media.phone]: "none" } },
  topNav: { display: "flex", alignItems: "center", gap: "16px", marginInline: { default: "20px", [media.phone]: "16px" } },
  topLink: { alignSelf: "center", display: "inline-flex", alignItems: "center", minHeight: "32px", paddingInline: "12px", borderRadius: shape.round, cornerShape: "round", color: color.fg, textDecoration: "none", fontSize: t.md,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: color.well, [media.hover]: { default: color.well, ":hover": color.raise } }, boxShadow: depth.lift },

  addPanel: { padding: "22px", display: "grid", gap: "14px" },
  tabs: { display: "flex", gap: "2px", padding: "8px 12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, overflowX: "auto", scrollbarWidth: "none" },
  tab: { display: "flex", alignItems: "center", gap: "8px", paddingBlock: "5px", paddingInline: "11px", borderWidth: 0, borderRadius: shape.round, cornerShape: "round", backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, fontFamily: t.family, fontSize: t.sm, whiteSpace: "nowrap", cursor: "pointer",  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  // The chosen tab's fill is SlideGroup's mark, which travels between the tabs.
  tabOn: { color: color.fg, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": "transparent" } } },

  dos: { display: "flex", flexDirection: "column" },
  hd: { padding: "20px 22px 18px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  hdRow: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  hdKind: { display: "flex", alignItems: "center", gap: "10px", fontSize: t.sm, color: color.fg2 },
  rowScope: { display: "block", fontSize: t.sm, color: color.fg3 },
  remove: { fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "none",  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  title: { display: "block", marginTop: "12px", fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, lineHeight: t.lhTight, color: color.fg, textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
    textDecorationColor: { default: null, [media.hover]: { default: null, ":hover": color.rule2 } }, textUnderlineOffset: { default: null, [media.hover]: { default: null, ":hover": "4px" } } },
  where: { marginTop: "4px", color: color.fg2 },
  warn: { marginTop: "6px", color: color.danger },
  gone: { display: "grid", gap: "6px", paddingBottom: "14px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  goneH: { fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  lede: { margin: 0, padding: "16px 22px 18px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, textWrap: "pretty" },
  n: { color: color.fg, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  nBad: { color: color.danger },
  soft: { color: color.fg2 },

  sec: { padding: "14px 22px 6px" },
  secHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px", marginBottom: "2px" },
  h2: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg2 },
  secUnit: { fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  row: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto 64px 10px", alignItems: "center", columnGap: "12px", minHeight: "34px", paddingBlock: "4px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, color: color.fg, textDecoration: "none", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } }, transitionProperty: "background-color, scale", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  rowText: { gridTemplateColumns: "92px minmax(0, 1fr) 10px", alignItems: "start", paddingBlock: "8px", backgroundColor: "transparent" },
  rowLabel: { fontSize: t.md, color: color.fg, minWidth: 0 },
  rowVal: { fontSize: t.md, fontWeight: t.w600, fontVariantNumeric: "tabular-nums", textAlign: "right" },
  rowAux: { fontSize: t.sm, color: color.fg3, textAlign: "right", fontVariantNumeric: "tabular-nums", display: "flex", justifyContent: "flex-end" },
  rowBody: { fontSize: t.md, color: color.fg, minWidth: 0 },
  subLine: { display: "block", fontSize: t.sm, color: color.fg2, marginTop: "2px" },
  sq: { width: "8px", height: "8px", justifySelf: "end", boxSizing: "border-box" },
  sqGood: { borderWidth: "1.5px", borderStyle: "solid", borderColor: color.fg },
  sqBad: { backgroundColor: color.danger },
  spark: { width: "64px", height: "18px", color: color.fg2, display: "block" },
  quiet: { paddingBlock: "10px", color: color.fg2, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  fold: { borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  foldSum: { cursor: "pointer", paddingBlock: "9px", fontSize: t.sm, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },

  facts: { margin: 0, marginTop: "10px", padding: "14px 22px 24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, display: "grid", gap: "12px" },
  dt: { fontSize: t.sm, color: color.fg3 },
  dd: { margin: 0, marginTop: "2px", fontSize: t.md, color: color.fg },
  a: { color: color.fg, textDecoration: "underline", textDecorationColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": color.fg2 } }, textUnderlineOffset: "3px" },
  p: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lhLede },
  ledeTight: { paddingInline: 0, paddingTop: "8px", paddingBottom: "12px", fontSize: t.md },
  block: { display: "block", marginTop: "2px", fontSize: t.sm, lineHeight: t.lh },
  worth: { padding: "14px 22px 24px", display: "grid", rowGap: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  worthLead: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lh },
  worthList: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  worthItem: { display: "grid", rowGap: "2px", paddingBlock: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, textDecoration: "none", color: color.fg, minHeight: layout.hit,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } }, transitionProperty: "background-color, scale", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  worthScope: { display: "block", fontSize: t.sm, color: color.fg3, marginBottom: "2px" },
  vCaveat: { margin: 0, marginTop: "8px", paddingTop: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, fontSize: t.md, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  worthText: { fontSize: t.md, lineHeight: t.lh, textWrap: "pretty" },
  worthFacts: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh, fontVariantNumeric: "tabular-nums" },

  letter: { display: "inline-grid", placeItems: "center", minWidth: "20px", height: "20px", paddingInline: "3px", boxSizing: "border-box", fontSize: t.sm,
    fontWeight: t.w600, lineHeight: 1, color: color.panel, backgroundColor: color.fg, verticalAlign: "-3px", flexShrink: 0 },
  letterGhost: { color: color.fg, backgroundColor: "transparent", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2 },

  stage: { position: "relative", overflow: "hidden", containerType: "size", flexGrow: 1, flexShrink: 0, minHeight: { default: "240px", [media.narrow]: "320px", [media.phone]: "280px" } },
  // No homes picked yet, so no map: on a phone the address box comes first instead of an empty dark box.
  stageEmpty: { minHeight: { default: "240px", [media.narrow]: "320px", [media.phone]: 0 }, flexGrow: { default: 1, [media.phone]: 0 } },
  mapFit: { position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)",
    width: "max(100cqw, calc(100cqh * var(--mw) / var(--mh)))", height: "max(100cqh, calc(100cqw * var(--mh) / var(--mw)))" },
  mapSvg: { position: "absolute", inset: 0, display: "block", width: "100%", height: "100%" },
  noMap: { position: "absolute", inset: 0, display: "grid", placeItems: "center", color: color.fg3 },
  pin: { position: "absolute", transform: "translate(-50%, -50%)", display: "grid", justifyItems: "center", gap: "6px", textDecoration: "none", color: color.fg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  pinDot: { display: "grid", placeItems: "center", width: "28px", height: "28px", borderRadius: "999px", cornerShape: "round", backgroundColor: color.fg, color: color.panel, fontWeight: t.w600, fontSize: t.md,
    boxShadow: `0 0 0 4px ${color.void}` },
  pinGhost: { opacity: { default: 0.75, [media.hover]: { default: 0.75, ":hover": 1 } } },
  pinDotGhost: { width: "22px", height: "22px", fontSize: t.sm, backgroundColor: color.void, color: color.fg, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.fg2 },
  pinLabel: { position: "absolute", top: "34px", whiteSpace: "nowrap", fontSize: t.sm, fontWeight: t.w500, color: color.fg, backgroundColor: color.instrument, paddingInline: "6px", paddingBlock: "2px" },
  // A column, not a grid of fixed rows: the bar and the verdict are absent on some pages (one home, or an
  // answer led by its flood maps), and a fixed "auto auto 1fr" then put the map in an auto row, a third of the pane.
  fkey: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: "16px", rowGap: "6px", fontSize: t.sm, color: color.fg2, backgroundColor: color.panel,
    paddingInline: { default: "20px", [media.phone]: "16px" }, paddingBlock: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  fkeyItem: { display: "inline-flex", alignItems: "center", gap: "8px" },
  fkeySw: { display: "inline-block", width: "14px", height: "14px", flexShrink: 0 },
  fkeySrc: { color: color.fg3, marginInlineStart: "auto" },
  mapCol: { display: "flex", flexDirection: "column", minHeight: 0 },
  verdict: { backgroundColor: color.instrument, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, padding: { default: "14px 20px 12px", [media.phone]: "14px 16px 12px" } },
  bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", padding: { default: "10px 20px", [media.phone]: "10px 16px" }, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.panel },
  barT: { fontSize: t.sm, color: color.fg3, marginInlineEnd: "2px" },
  chip: { display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "32px", paddingInlineStart: "6px", borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, backgroundColor: color.well, overflow: "hidden", maxWidth: "100%", minWidth: 0 },
  chipA: { fontSize: t.sm, color: color.fg, textDecoration: "none", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  chipX: { display: "grid", placeItems: "center", alignSelf: "stretch", minWidth: "32px", fontSize: t.lg, lineHeight: 1, color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "none", borderInlineStartWidth: "1px", borderInlineStartStyle: "solid", borderInlineStartColor: color.rule2,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.instrument } },  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  addBtn: { appearance: "none", font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: "32px", paddingInline: "12px",
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "dashed", borderColor: color.edge2, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  barAdd: { flexBasis: "100%", maxWidth: "28rem" },
  shareBtn: { appearance: "none", font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: "32px", paddingInline: "12px", marginInlineStart: "auto",
    borderRadius: shape.round, cornerShape: "round", borderWidth: 1, borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: color.well, [media.hover]: { default: color.well, ":hover": color.raise } }, boxShadow: depth.lift, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  all: { paddingBottom: "10px", marginBottom: "10px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  vkPair: { marginTop: "2px" },
  // With three or more homes the pair under the ranking reads smaller, so the card leaves the pins in view.
  vpPair: { fontSize: t.md, marginBottom: "10px" },
  pairs: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "6px" },
  pairB: { appearance: "none", font: "inherit", fontSize: t.sm, color: color.fg2, cursor: "pointer", borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } }, paddingBlock: "3px", paddingInline: "8px", display: "inline-flex", alignItems: "center", gap: "4px",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  pairOn: { boxShadow: depth.lift, backgroundColor: color.select, color: color.fg, borderColor: color.edge2 },
  pairS: { fontSize: t.sm, color: color.fg2, paddingBlock: "3px", paddingInline: "8px", display: "inline-flex", alignItems: "center", gap: "4px" },
  vk: { display: "flex", justifyContent: "space-between", gap: "12px", fontSize: t.sm, color: color.fg3 },
  vp: { margin: 0, marginTop: "8px", marginBottom: "14px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg, textWrap: "pretty" },
  vb: { fontWeight: t.w600, color: color.fg },
  // Three to a row on a phone: six sections in one row ran "2 of 2" into "Even" (Nov 30).
  tally: { display: "grid", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule2, paddingTop: "10px", columnGap: "12px", rowGap: "10px",
    gridTemplateColumns: { default: "repeat(var(--n), minmax(0, 1fr))", [media.phone]: "repeat(3, minmax(0, 1fr))" } },
  tallyCell: { display: "grid", gap: "4px", minWidth: 0 },
  tallyT: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  tallyB: { fontSize: t.md, fontWeight: t.w500, color: color.fg, display: "flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap" },
  noHomes: { margin: 0, marginTop: "8px", fontSize: t.sm, color: color.fg2, lineHeight: t.lh, textWrap: "pretty" },
  scale: { display: "flex", alignItems: "center", gap: "14px", fontSize: t.sm, color: color.fg2, paddingInline: { default: "20px", [media.phone]: "16px" }, paddingBlock: "6px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: color.panel },

  strip: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: color.panel, paddingBlock: "10px 8px" },
  stripHead: { display: "flex", justifyContent: "space-between", gap: "16px", paddingInline: "20px", paddingBottom: "6px", fontSize: t.sm, color: color.fg2 },
  lane: { display: "grid", gridTemplateColumns: "180px minmax(0, 1fr) 64px", alignItems: "center", columnGap: "12px", paddingInline: "20px", minHeight: "24px", textDecoration: "none", color: color.fg },
  laneName: { fontSize: t.sm, color: color.fg2, lineHeight: t.lhTight },
  cells: { display: "grid", gridTemplateColumns: "repeat(12, minmax(0, 1fr))", gap: "3px", height: "14px" },
  cell: { display: "block", backgroundColor: color.rule },
  cellOn: { backgroundColor: color.danger },
  laneSum: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "6px", fontSize: t.sm, fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  laneMonths: { height: "18px" },
  mo: { fontSize: t.xs, color: color.fg3, textAlign: "center" },

  dim: { color: color.fg2 },
  add: { position: "relative", display: "grid", gap: "8px", alignContent: "start" },
  addCompact: { gap: "6px" },
  // A grid child stretches across the column; the letter is a badge, as wide as its letter.
  letterStart: { justifySelf: "start" },
  addLabel: { fontSize: t.md, color: color.fg2 },
  input: { width: "100%", boxSizing: "border-box", height: layout.row, paddingInline: "12px", backgroundColor: color.well, color: color.fg, fontSize: t.lg,
    fontFamily: t.family, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  hits: { position: "absolute", top: "100%", left: 0, right: 0, zIndex: 4, listStyle: "none", margin: 0, marginTop: "4px", padding: "4px 0",
    backgroundColor: color.raise, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2 },
  hit: { paddingBlock: "8px", paddingInline: "12px", cursor: "pointer", color: color.fg2, fontSize: t.md, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  hitOn: { backgroundColor: color.rule, color: color.fg },
});
