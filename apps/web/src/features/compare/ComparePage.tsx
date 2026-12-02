// /compare: two places as two dossiers around a map of their tracts. Each dossier opens with what
// stands out about its place in plain sentences, then the measures that really differ, each with a
// mark for the better and the worse; ties fold away under one line. The map in the middle carries
// the verdict, and under it the buildings' own records month by month. Every row links to the
// records behind it. Nothing animates on load; links answer hover with a quick fade.
import * as stylex from "@stylexjs/stylex";
import { Logo } from "../brand/Logo";
import { Workspace } from "../dossier/stage/Workspace";
import { pageLoad } from "../../lib/pageLoad";
import { askedNames, namesParam } from "../../lib/asked";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { count, usd } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { lotOfBin } from "../../routes/compare";
import { ordinal } from "../dossier/stand";
import { highlights, outcome, sectionMark, tournament, type Highlight, type Mark } from "./digest";
import { femaOf, femaText, floodLede, safer, stormOf, stormText, type Flood } from "./flood";
import { acsRentCap } from "../place/pumsRent";
import { periodYear } from "./extras";
import { entityStr, MAX_ENTITIES, type EntityRef } from "./grammar";
import type { CompareEntity, CompareRow, CompareView, SchoolInfo } from "./data.server";
import { lowerName } from "../../lib/lowerName";
import { walkMinutes } from "../../lib/subway";
import { BackButton } from "../shell/BackButton";
import { Share } from "../findings/Share";
import { localHref } from "../../lib/i18n";

const LETTERS = ["A", "B", "C", "D"];
const REGISTRY = "https://criminaljustice.ny.gov/sex-offender-registry-search";

const rate = (v: number) => (v >= 100 ? count(v) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v === 0 ? "0" : v.toFixed(2));
/** A compare link: the entities, the addresses asked for (lib/asked), and the preset when not the default. */
const compareHref = (es: EntityRef[], names: (string | undefined)[], m: string) => {
  const n = namesParam(names);
  return `/compare?${new URLSearchParams({ e: es.map(entityStr).join(","), ...(n ? { n } : {}), ...(m && m !== "home" ? { m } : {}) })}`;
};
const lowerFirst = (x: string) => (/^[A-Z0-9]{2,}/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));
const andList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const KIND = { lot: "Building", tract: "Census tract", nta: "Neighborhood", zip: "ZIP code" } as const;

/** Walking minutes the way the building page counts them (lib/subway: 80 m a minute, a quarter added
 * for streets that don't run straight), so the two pages agree (Nov 30: 3 min here, 4 there). */
const minutes = walkMinutes;
/** Two spellings of one owner ("EXAMPLE OWNER LLC" and "Example Owner, L.L.C."), as the building page reads them. */
const sameOwner = (a: string, b: string) => {
  const k = (x: string) => x.toUpperCase().replace(/[^A-Z0-9]+/g, " ").replace(/\b(L ?L ?C|INC|CORP|CO|LP|LTD)\b/g, "").trim();
  return k(a) === k(b);
};
const AROUND = [
  { key: "station", label: "Subway", short: "The nearest subway entrance" },
  { key: "park", label: "Park", short: "The nearest park" },
  { key: "largePark", label: "Large park", short: "The nearest large park" },
] as const;
type AroundKey = (typeof AROUND)[number]["key"];
const FLOOD = [
  { key: "fema", label: "FEMA flood zone", rank: femaOf, text: (f: Flood) => femaText(f.fema, f.sandy) },
  { key: "storm", label: "Rainfall flooding", rank: stormOf, text: (f: Flood) => stormText(f.storm, f.sandy) },
] as const;
const LEVEL = { es: "Elementary", ms: "Middle", hs: "High school" } as const;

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
  for (const g of p.groups) for (const r of g.rows) { const o = outcome(r); if (o.win != null) out.push({ section: g.title, label: r.def.label, who: o.win }); }
  for (const r of AROUND) { const w = closer(p.es, r.key); if (w != null) out.push({ section: "Getting around", label: `walk to the ${lowerName(r.label)}`, who: w }); }
  for (const f of FLOOD) { const w = floodWin(p.es, f); if (w != null) out.push({ section: "Flood risk", label: lowerName(f.label), who: w }); }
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
    hs.push({ tone: w === i ? "better" : "worse", text: `${minutes(a)} min walk to ${lowerFirst(r.short)}, against ${minutes(b)} min from ${letters[j]}`, href: null, weight: Math.max(a, b) / Math.max(40, Math.min(a, b)) });
  }
  for (const f of FLOOD) {
    const w = floodWin(p.es, f);
    if (w == null) continue;
    const mine = f.text(p.es[i]!.near!.flood!).head, theirs = f.text(p.es[j]!.near!.flood!).head;
    hs.push({ tone: w === i ? "better" : "worse", text: `${mine}; ${letters[j]}: ${lowerFirst(theirs)}`, href: null, weight: 50 });
  }
  const pick = (tone: Highlight["tone"], n: number) => hs.filter((h) => h.tone === tone).sort((x, y) => y.weight - x.weight).slice(0, n);
  return [...pick("worse", 3), ...pick("better", 2)];
}

/** The part of the page a question from Ask asked about, answered first. */
export type CompareAt = "schools" | "flood" | "noise" | "safety";
/** What the heading says the page leads with (QA-209). */
const AT_TITLE: Record<CompareAt, string> = { schools: "school zones", flood: "flood risk", noise: "noise", safety: "safety" };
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
  const title = entities.length >= 2 ? `Compare ${entities.map((x) => x.title).join(" and ")}` : entities.length ? (at ? `${entities[0]!.title}: ${AT_TITLE[at]}` : entities[0]!.title) : "Compare two homes";

  return (
    <Workspace
      layout="pair" midFirst={entities.length === 1 && !at}
      header={
        <header {...stylex.props(s.top)}>
          <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
          <div {...stylex.props(s.cmd)}>
            <h1 {...stylex.props(s.q)}>{title}</h1>
            <div {...stylex.props(s.chips)}>
              <span>Lens <b {...stylex.props(s.chipB)}>{v?.preset.title ?? "Choosing a home"}</b></span>
              {v?.lotWindow ? <><i aria-hidden="true" {...stylex.props(s.slash)}>/</i><span>Buildings <b {...stylex.props(s.chipB)}>{v.lotWindow}</b></span></> : null}
              <i aria-hidden="true" {...stylex.props(s.slash)}>/</i><span>Areas <b {...stylex.props(s.chipB)}>their tracts, latest full year</b></span>
            </div>
          </div>
          {/* "← Back" as on every other page (QA-217): on a phone this page has no drawer to close. */}
          <nav aria-label="This page" {...stylex.props(s.topNav)}>
            <BackButton />
            <a href={localHref("/")} {...stylex.props(s.topLink)}>Search the city</a>
          </nav>
        </header>
      }
      leftLabel={p?.es[0]?.title ?? "First home"}
      left={<>
          {p ? <Dossier p={p} i={0} letters={letters} lotMonths={v!.lotMonths} remove={remove(0)} at={at} />
            : <div {...stylex.props(s.addPanel)}>{gone ? <Gone gone={v?.notFound ?? []} raw={e} /> : null}<AddHome refs={refs} names={names} m={m} />{gone ? null : <p {...stylex.props(s.p)}>Pick two addresses to compare every city record, side by side.</p>}</div>}
      </>}
      midLabel="Map and verdict"
      mid={<>
          <MapStage v={v} p={p} letters={letters} two={two} pick={setOther}
            bar={entities.length >= 1 && !(entities.length === 1 && at) ? <HomesBar es={entities} remove={remove} add={entities.length < MAX_ENTITIES ? <AddHome refs={refs} names={names} m={m} compact focus /> : null} /> : null} />
          {two && p ? <Strip p={entities.length > 2 ? pairAll(v!) : p} letters={entities.length > 2 ? LETTERS.slice(0, entities.length) : letters} months={v!.lotMonths} window={v!.lotWindow} /> : null}
      </>}
      rightLabel={two ? p!.es[1]!.title : entities.length ? "Compare with another home" : "Add a home"}
      // An answer led by one part of a home (at=flood, schools, noise, safety) is not a comparison: no
      // second-home column (QA-208). "Compare with another home" stays on the building's own page.
      // One home: the box to add the second sits in the bar over the map, on the first screen of a phone too.
      right={entities.length === 1 && !gone ? null : <>
          {gone && entities.length >= 1 ? <div {...stylex.props(s.addPanel)}><Gone gone={v!.notFound} /></div> : null}
          {entities.length > 2 ? (
            <div role="tablist" aria-label="Compare A with" {...stylex.props(s.tabs)}>
              {entities.slice(1).map((x, k) => (
                <button key={x.key} role="tab" type="button" aria-selected={vs === k + 1} onClick={() => setOther(k + 1)} {...stylex.props(s.tab, vs === k + 1 && s.tabOn)}>
                  <Letter l={LETTERS[k + 1]!} ghost={vs !== k + 1} /> {x.title}
                </button>
              ))}
            </div>
          ) : null}
          {two && p ? <Dossier p={p} i={1} letters={letters} lotMonths={v!.lotMonths} remove={remove(vs)} at={at} />
            : entities.length ? <div {...stylex.props(s.addPanel)}><AddHome refs={refs} names={names} m={m} /><p {...stylex.props(s.p)}>Add a second address to compare.</p></div>
            // One address box at a time: the second opens once the first is picked.
            : <div {...stylex.props(s.addPanel)}><p {...stylex.props(s.p)}><Letter l="B" ghost /> Second home.</p></div>}
      </>}
    />
  );
}

/** The homes a link asked for that the city's files don't have, named, with what to do instead. */
function Gone({ gone, raw }: { gone: { title: string; why: string }[]; raw?: string }) {
  return (
    <div role="status" {...stylex.props(s.gone)}>
      <b {...stylex.props(s.goneH)}>{gone.length ? `Couldn't find ${andList(gone.map((x) => x.title))}` : "Couldn't find that home"}</b>
      <p {...stylex.props(s.p)}>
        {gone.length ? gone.map((x) => x.why).filter((w, i, a) => w && a.indexOf(w) === i).join(" ") : `The link names ${raw ? `“${raw.slice(0, 40)}”` : "nothing"}, which isn't a tax lot, tract or neighborhood the city lists.`}
        {" "}Search for the address instead{gone.length ? "; it was left out of the comparison" : ""}.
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
    <div role="group" aria-label="Homes compared" {...stylex.props(s.bar)}>
      <span {...stylex.props(s.barT)}>Comparing</span>
      {es.map((x, k) => (
        <span key={x.key} {...stylex.props(s.chip)}>
          <Letter l={LETTERS[k]!} />
          <a href={localHref(x.href)} {...stylex.props(s.chipA)}>{x.title}</a>
          <a href={localHref(remove(k))} aria-label={`Remove ${x.title}`} title={`Remove ${x.title}`} {...stylex.props(s.chipX)}>×</a>
        </span>
      ))}
      {add && !adding ? <button type="button" onClick={() => setAdding(true)} {...stylex.props(s.addBtn)}>+ Add a home</button> : null}
      {/* The link carries the homes, and its preview card names them (apps/og compareCard). */}
      {es.length >= 2 ? <Share title={es.map((x) => x.title).join(" vs ")} text={`${es.map((x) => x.title).join(" and ")}, side by side from the city's records.`} label="Share" style={s.shareBtn} /> : null}
      {add && adding ? <div {...stylex.props(s.barAdd)}>{add}</div> : null}
    </div>
  );
}

const Letter = ({ l, ghost = false }: { l: string; ghost?: boolean }) => <span aria-hidden="true" {...stylex.props(s.letter, ghost && s.letterGhost)}>{l}</span>;

/** A sentence with its numbers set in weight: the worse ones in the warning color. */
function Sentence({ text, tone }: { text: string; tone: Highlight["tone"] }) {
  const parts = text.split(/(\d[\d,.]*(?:%| times)?)/);
  // Units ("12 months", "per 1,000 homes") are not findings, so they stay plain; neither are names with numbers in them ("311 noise complaints").
  const unit = (i: number) => /^ months?\b/.test(parts[i + 1] ?? "") || (parts[i - 1] ?? "").endsWith("per ") || parts[i] === "311";
  return <>{parts.map((x, i) => (i % 2 && !unit(i) ? <b key={i} {...stylex.props(s.n, tone === "worse" && s.nBad)}>{x}</b> : <span key={i}>{x}</span>))}. </>;
}

function Dossier({ p, i, letters, lotMonths, remove, at }: { p: Pair; i: number; letters: string[]; lotMonths: string[]; remove: string; at?: CompareAt }) {
  const x = p.es[i]!;
  const two = p.es.length === 2;
  const other = two ? p.es[1 - i] : undefined;
  const facts = x.lot ? [x.lot.homes != null ? `${count(x.lot.homes)} ${x.lot.homes === 1 ? "home" : "homes"}` : null, x.lot.year ? `built ${x.lot.year}` : null, x.lot.kind?.toLowerCase()].filter(Boolean).join(", ") : null;
  const hs = two ? standsOut(p, i, letters) : [];
  const led = ledBy(p.groups, at);
  const lead = led?.lead;
  return (
    <div {...stylex.props(s.dos)}>
      <div {...stylex.props(s.hd)}>
        <div {...stylex.props(s.hdRow)}>
          {/* One home alone (an answer from the search box, QA-208): no letter and no Remove, which read as deleting what was asked. */}
          <span {...stylex.props(s.hdKind)}>{p.es.length > 1 ? <Letter l={letters[i]!} /> : null}{KIND[x.ref.kind as keyof typeof KIND] ?? "Place"}</span>
          {p.es.length > 1 ? <a href={localHref(remove)} aria-label={`Remove ${x.title}`} {...stylex.props(s.remove)}>Remove</a> : null}
        </div>
        <a href={localHref(x.href)} {...stylex.props(s.title)}>{x.title}</a>
        {x.listed ? <div {...stylex.props(s.where)}>{x.ref.kind === "lot" ? "Tax lot listed as" : "Shown for"} {x.listed}</div> : null}
        <div {...stylex.props(s.where)}>{x.where}</div>
        {x.missing ? <div {...stylex.props(s.warn)}>{x.missing}</div> : null}
      </div>
      {at === "schools" ? (x.near ? <Schools x={x} /> : <NotRead label="School zones" text="The DOE's school zones couldn't be read for this address just now. Its building page has the rest." />) : null}
      {at === "flood" ? (x.near?.flood ? <FloodFirst x={x} /> : <NotRead label="Flood risk" text="The flood maps couldn't be read for this address just now. Its building page has the rest." />) : null}
      {lead ? <DosSection g={lead} i={i} two={two} lotMonths={lotMonths} /> : null}
      {facts || hs.length ? (
        <p {...stylex.props(s.lede)}>
          {facts ? <>{facts.charAt(0).toUpperCase() + facts.slice(1)}. </> : null}
          {hs.map((h) => <Sentence key={h.text} text={h.text} tone={h.tone} />)}
          {two && !hs.length ? <>Nothing sets it apart from {letters[1 - i]}: every gap is within chance.</> : null}
        </p>
      ) : null}
      {p.groups.filter((g) => g !== led?.g).map((g) => <DosSection key={g.title} g={g} i={i} two={two} lotMonths={lotMonths} />)}
      {x.near ? <WhereItSits p={p} i={i} schools={at !== "schools"} flood={at !== "flood"} /> : null}
      <dl {...stylex.props(s.facts)}>
        {x.lot?.network || x.lot?.owner || x.lot?.ownerHidden ? (
          <div><dt {...stylex.props(s.dt)}>Owner</dt><dd {...stylex.props(s.dd)}>
            {/* The owner of record, as on the building page; the group's own name read as a second owner (Nov 30). */}
            {x.lot.owner ? <>{x.lot.owner}{x.lot.network && !sameOwner(x.lot.owner, x.lot.network.name) ? <span {...stylex.props(s.soft)}>, part of a <a href={localHref(`/o/${x.lot.network.id}`)} {...stylex.props(s.a)}>landlord group of {count(x.lot.network.lots)} buildings</a></span> : null}</>
              : x.lot.network ? <><a href={localHref(`/o/${x.lot.network.id}`)} {...stylex.props(s.a)}>{x.lot.network.name}</a><span {...stylex.props(s.soft)}>, a landlord group of {count(x.lot.network.lots)} buildings</span></>
              : <span {...stylex.props(s.soft)}>Not shown for small homes</span>}
          </dd></div>
        ) : null}
        {x.district ? (
          <div><dt {...stylex.props(s.dt)}>Rent in its community district, {x.district.year}</dt>
            <dd {...stylex.props(s.dd)}>{usd(x.district.v)} a month{x.district.m != null ? <span {...stylex.props(s.soft)}> ± {usd(x.district.m)}</span> : null}
              <span {...stylex.props(s.soft, s.block)}>{x.district.recent ? "Median for renters who moved in within two years" : "Median for all renters"}{x.district.city != null ? `, against ${usd(x.district.city)} citywide` : ""}.{other?.district?.puma === x.district.puma ? ` Same district as ${letters[1 - i]}.` : ""} Rent plus utilities, from ACS microdata, with no cap.</span></dd></div>
        ) : null}
        {x.rent ? (
          <div><dt {...stylex.props(s.dt)}>Median rent in the {x.rent.level === "nta" ? "neighborhood" : x.rent.level === "zip" ? "ZIP" : "tract"}</dt>
            <dd {...stylex.props(s.dd)}>{x.rent.top ? `${usd(acsRentCap(periodYear(x.rent.period)))}+` : usd(x.rent.v, x.rent.m)}<span {...stylex.props(s.soft)}>{!x.rent.top && x.rent.pctile != null ? ` · ${ordinal(Math.min(99, Math.max(1, x.rent.pctile)))} percentile` : ""} · {x.rent.period}</span>
              {x.rent.top ? <span {...stylex.props(s.soft, s.block)}>The survey's top bracket: the published figures stop there, so the costliest tracts tie.</span> : null}</dd></div>
        ) : null}
        {x.zip ? (
          <div><dt {...stylex.props(s.dt)}>Sex offender registry</dt>
            <dd {...stylex.props(s.dd)}><a href={localHref(REGISTRY)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.a)}>Search ZIP {x.zip} on the state's site</a><span {...stylex.props(s.soft)}>. The law limits passing it on, so it isn't copied here.</span></dd></div>
        ) : null}
      </dl>
      {x.worth ? <Worth w={x.worth} lead={worthLead(p, i, letters)} /> : null}
    </div>
  );
}

const SCOPE = { building: "The building", tract: "Its tract", nta: "Its neighborhood" } as const;
/** The scope after a home's letter: "B’s tract". */
const OWN = { building: "building", tract: "tract", nta: "neighborhood" } as const;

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
  if (leader(p) === i) return bad ? `${letters[i]} reads better on what you asked, but not on everything. Beyond the comparison:` : `${letters[i]} reads better on what you asked. Also true of it:`;
  return bad ? "Beyond the comparison, what stands out against it:" : "Beyond the comparison, what else is true of it:";
}

/**
 * Worth knowing (ADR 0018, ADR 0020): what stands out about the building against buildings like it,
 * and about its tract against its borough, that the comparison didn't ask about. Strongest first,
 * by the standouts' own score; the strongest one against the home always shows. Each opens its records.
 */
function Worth({ w, lead }: { w: NonNullable<CompareEntity["worth"]>; lead: string }) {
  const scopes = new Set(w.items.map((x) => x.scope));
  return (
    <aside aria-label={`Worth knowing about ${w.name}`} {...stylex.props(s.worth)}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>Worth knowing</h2></div>
      <p {...stylex.props(s.worthLead)}>{lead}</p>
      <ul {...stylex.props(s.worthList)}>
        {w.items.map((x) => (
          <li key={`${x.scope}${x.m}`}><a href={localHref(x.href)} {...stylex.props(s.worthItem)}>
            <span {...stylex.props(s.worthText)}><span {...stylex.props(s.worthScope, x.bad && s.nBad)}>{SCOPE[x.scope]}{x.bad ? ", against it" : ""}</span>{x.text}</span>
            <span {...stylex.props(s.worthFacts)}>{x.facts}</span>
          </a></li>
        ))}
      </ul>
      {w.also ? <p {...stylex.props(s.worthFacts)}>Also found here: {w.also}</p> : null}
      <p {...stylex.props(s.worthFacts)}>
        {scopes.has("building") ? "The building against buildings of its size and age in its borough. " : ""}
        {scopes.has("tract") || scopes.has("nta") ? `The ${w.level === "tract" ? "tract" : "neighborhood"} against every one in its borough. ` : ""}
        Per home. Counts are records, not conditions: more inspections can mean more attention.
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
      ? "last 12 months"
      : c0.per != null
        ? `per 1,000 ${c0.denom}, ${c0.area.name}`
        : busy
          ? `${c0.area.name}: about ${count(Math.round(busy))} jobs for every resident, so counts, not rates per resident`
          : c0.area.name;
  return (
    <section {...stylex.props(s.sec)} aria-label={g.title}>
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>{g.title}</h2><span {...stylex.props(s.secUnit)}>{unit}</span></div>
      {open.map((r) => <DosRow key={r.def.id} r={r} i={i} lotMonths={lotMonths} lotHead={c0?.grain === "lot"} />)}
      {two && !open.length ? <div {...stylex.props(s.quiet)}>No clear difference here.</div> : null}
      {folded.length ? (
        <details {...stylex.props(s.fold)}>
          <summary {...stylex.props(s.foldSum)}>{folded.length} more, too close to call or shared</summary>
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
  const tip = c ? (c.grain === "lot" ? `${c.v ?? 0} in the ${c.window}` : `${c.v != null ? count(c.v) : "–"} in ${c.area.name}, ${c.window}`) : undefined;
  return (
    <a href={localHref(c?.href ?? undefined)} title={tip} {...stylex.props(s.row)}>
      <span {...stylex.props(s.rowLabel)}>{r.def.label}
        {/* An area rate under "The building · last 12 months" says so: 204 heat problems read as this building's (Nov 30). */}
        {lotHead && c && c.grain !== "lot" ? <span {...stylex.props(s.rowScope)}>{c.per != null ? `per 1,000 ${c.denom}, ` : ""}{c.area.name}</span> : null}</span>
      <span {...stylex.props(s.rowVal, tone === "worse" && s.nBad)}>{val}</span>
      <span {...stylex.props(s.rowAux)}>
        {c?.months ? <Spark v={c.months} bad={tone === "worse"} label={`${r.def.label} by month, ${lotMonths[0] ?? ""} to ${lotMonths[11] ?? ""}`} />
          : c?.pctile != null ? `${ordinal(Math.min(99, Math.max(1, c.pctile)))} percentile` : ""}
      </span>
      <i aria-label={tone ? (tone === "better" ? "Better" : "Worse") : undefined} {...stylex.props(s.sq, tone === "better" && s.sqGood, tone === "worse" && s.sqBad)} />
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
    rows.push({ label: `${LEVEL[lv]} zone`, tone: null, body: !z || !z.dbns.length ? <span {...stylex.props(s.soft)}>{z?.remark ?? "No zoned school"}</span>
      : sc ? <SchoolText sc={sc} hs={lv === "hs"} more={z.dbns.length - 1} /> : <>{z.dbns.join(", ")}</> });
  }
  for (const r of AROUND) {
    const n = x.near![r.key];
    rows.push({ label: r.label, tone: tone(closer(p.es, r.key)), body: n ? <>{minutes(n.m)} min walk<span {...stylex.props(s.soft)}> · {n.name}{"routes" in n && n.routes ? ` (${n.routes})` : ""}</span></> : <span {...stylex.props(s.soft)}>None within 5 km</span> });
  }
  if (flood && x.near!.flood) for (const f of FLOOD) {
    const tx = f.text(x.near!.flood);
    rows.push({ label: f.label, tone: tone(floodWin(p.es, f)), body: <>{tx.head}<span {...stylex.props(s.subLine)}>{tx.sub}</span></> });
  }
  return (
    <section {...stylex.props(s.sec)} aria-label="Where it sits">
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>Where it sits</h2><span {...stylex.props(s.secUnit)}>DOE zones, walks, flood maps</span></div>
      {rows.map((r) => (
        <div key={r.label} {...stylex.props(s.row, s.rowText)}>
          <span {...stylex.props(s.rowLabel)}>{r.label}</span>
          <span {...stylex.props(s.rowBody, r.tone === "worse" && s.nBad)}>{r.body}</span>
          <i aria-label={r.tone ? (r.tone === "better" ? "Better" : "Worse") : undefined} {...stylex.props(s.sq, r.tone === "better" && s.sqGood, r.tone === "worse" && s.sqBad)} />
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
  const rows = FLOOD.map((f) => ({ label: f.label, tx: f.text(x.near!.flood!) }));
  return (
    <section {...stylex.props(s.sec)} aria-label="Flood risk">
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>Flood risk</h2><span {...stylex.props(s.secUnit)}>FEMA and city flood maps</span></div>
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
  const named = zs.filter((z) => z.info[0]).map((z) => `${z.info[0]!.name} (${LEVEL[z.level].toLowerCase()}${z.info[0]!.dist != null ? `, ${minutes(z.info[0]!.dist)} min walk` : ""})`);
  return (
    <section {...stylex.props(s.sec)} aria-label="School zones">
      <div {...stylex.props(s.secHead)}><h2 {...stylex.props(s.h2)}>School zones</h2><span {...stylex.props(s.secUnit)}>DOE zones{x.near!.asOf ? `, ${x.near!.asOf.slice(0, 4)}` : ""}</span></div>
      <p {...stylex.props(s.lede, s.ledeTight)}>
        {named.length ? <>Zoned for {named.join(", ").replace(/, ([^,]*)$/, named.length > 1 ? " and $1" : ", $1")}.</> : <>This address isn't in a school zone on the DOE's map.</>}
        {!zs.find((z) => z.level === "hs")?.dbns.length ? <> High school is by application across the city, so most addresses have no zoned high school.</> : null}
      </p>
      {zs.map((z) => (
        <div key={z.level}>
          <div {...stylex.props(s.row, s.rowText)}>
            <span {...stylex.props(s.rowLabel)}>{LEVEL[z.level]} zone</span>
            <span {...stylex.props(s.rowBody)}>{!z.dbns.length ? <span {...stylex.props(s.soft)}>{z.remark ?? "No zoned school"}</span>
              : z.info[0] ? <SchoolText sc={z.info[0]} hs={z.level === "hs"} more={z.dbns.length - 1} /> : <>{z.dbns.join(", ")}</>}</span>
            <i aria-hidden="true" {...stylex.props(s.sq)} />
          </div>
          {z.nearby?.length ? (
            <div {...stylex.props(s.row, s.rowText)}>
              <span {...stylex.props(s.rowLabel, s.soft)}>Nearby, not zoned</span>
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
  const m = hs ? ([["4-year graduation", sc.m.grad_4yr, share]] as const) : ([["ELA", sc.m.ela, prof], ["math", sc.m.math, prof]] as const);
  const shown = m.filter((q) => q[1]);
  return (
    <>
      {sc.name}{more > 0 ? <span {...stylex.props(s.soft)}> and {more} more</span> : null}{sc.dist != null ? <span {...stylex.props(s.soft)}> · {minutes(sc.dist)} min walk</span> : null}
      {shown.length ? <span {...stylex.props(s.subLine)}>{shown.map(([l, v, f]) => `${l} ${f(v![0])}${v![1] != null ? ` (similar schools ${f(v![1])})` : ""}`).join(" · ")}</span> : null}
    </>
  );
}

/** The homes compared, the verdict, and the map of their tracts with the places pinned. The verdict sits
 * above the map, never over it (Nov 30: on a phone and a 1024 px laptop the card hid the pins). */
function MapStage({ v, p, letters, two, pick, bar }: { v: CompareView | null; p: Pair | null; letters: string[]; two: boolean; pick: (k: number) => void; bar: ReactNode }) {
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
          <div {...stylex.props(s.vk, !!rr && s.vkPair)}><span>{rr ? <><Letter l={letters[0]!} /> against <Letter l={letters[1]!} /></> : "Verdict"}</span><span>{total} measures · {folded} too close to call or shared</span></div>
          <p {...stylex.props(s.vp, !!rr && s.vpPair)}>
            {!cs.length ? <>No measure clearly separates them.</> : <>
              <Letter l={letters[lead]!} /> {p.es[lead]!.title} reads better on <b {...stylex.props(s.vb)}>{win.length} of the {cs.length}</b> measures that clearly differ.
              {lose.length ? <> <Letter l={letters[1 - lead]!} /> {p.es[1 - lead]!.title} is ahead on {andList(lose.slice(0, 3).map((c) => lowerFirst(c.label)))}{lose.length > 3 ? ` and ${lose.length - 3} more` : ""}.</> : null}
            </>}
          </p>
          {/* A renter's lens on a place nobody lives in (an office tower) says so, rather than "The building: Even" (QA-301). */}
          {p.es.map((x, i) => x.lot && x.lot.homes === 0 ? (
            <p key={x.key} {...stylex.props(s.noHomes)}><Letter l={letters[i]!} /> {x.title} has no homes in the city's records{x.lot.kind ? ` (${lowerFirst(x.lot.kind)})` : ""}, so a renter's comparison fits it poorly.</p>
          ) : null)}
          {(() => {
            // A winner with a standout against it says so here, not only at the end of its dossier.
            const bad = cs.length && win.length > lose.length ? p.es[lead]!.worth?.items.find((x) => x.bad) : undefined;
            return bad ? <p {...stylex.props(s.vCaveat)}>But beyond what you asked, <Letter l={letters[lead]!} />’s {OWN[bad.scope]} stands out against it. {bad.text}</p> : null;
          })()}
          {/* With three or more homes the section marks stay in the dossiers, so the card leaves the pins in view. */}
          {rr ? null : <div {...stylex.props(s.tally)} style={{ ["--n" as string]: sections.length }}>
            {sections.map((title) => {
              const mk = title === "Getting around" || title === "Flood risk" ? markOf(cs.filter((c) => c.section === title)) : sectionMark(p.groups.find((g) => g.title === title)!.rows, 2);
              return (
                <div key={title} {...stylex.props(s.tallyCell)}>
                  <span {...stylex.props(s.tallyT)}>{title}</span>
                  <b {...stylex.props(s.tallyB)}>{mk.kind === "lean" ? <><Letter l={letters[mk.who]!} /> {mk.wins} of {mk.of}</> : mk.kind === "mixed" ? "Mixed" : "Even"}</b>
                </div>
              );
            })}
          </div>}
        </div>
      ) : null}
      <div {...stylex.props(s.stage)}>
      {map ? (
        <div {...stylex.props(s.mapFit)} style={{ ["--mw" as string]: map.w, ["--mh" as string]: map.h }}>
          <div {...stylex.props(s.mapSvg)} dangerouslySetInnerHTML={{ __html: map.svg }} />
          {v!.entities.map((x, k) => {
            const pin = map.pins[k];
            if (!pin || !p || p.idx.includes(k) || v!.entities.length < 3) return null;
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
      ) : <div {...stylex.props(s.noMap)}>{p ? "No map for these places yet." : ""}</div>}
      </div>
      {/* Under the map, not on it: over the map it covered a pin's name (QA-301). */}
      {(() => {
        // The pair shown, not always A and B: with three homes, A to C is its own distance.
        const d = map && two && p ? (map.apart?.[p.idx[1]] ?? (p.idx[1] === 1 ? map.meters : null)) : null;
        return d != null ? <div {...stylex.props(s.scale)}>{letters[0]} to {letters[1]} · {d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`} in a straight line</div> : null;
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
      <div {...stylex.props(s.vk)}><span>Verdict, all {n} homes</span><span>each pair on the measures that clearly differ</span></div>
      <p {...stylex.props(s.vp)}>
        {rr.best != null ? <>{name(rr.best)} reads better than {n === 3 ? "both" : "each of the"} others.</>
          : <>No home reads better than every other. {andList(rr.beats.flatMap((b, k) => (b.length ? [`${LETTERS[k]} beats ${andList(b.map((x) => LETTERS[x]!))}`] : [])))}{rr.beats.some((b) => b.length) ? "." : ""}</>}
      </p>
      <ul {...stylex.props(s.pairs)}>
        {rr.pairs.map((x) => {
          const on = x.i === 0 && x.j === shown;
          const label = <><Letter l={LETTERS[x.i]!} ghost={x.win !== x.i} /> vs <Letter l={LETTERS[x.j]!} ghost={x.win !== x.j} /> <span {...stylex.props(s.soft)}>{x.win == null ? (x.of ? "even" : "no clear gap") : `${LETTERS[x.win]} on ${x.by} of ${x.of}`}</span></>;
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
function Strip({ p, letters, months, window }: { p: Pair; letters: string[]; months: string[]; window: string | null }) {
  const rows = p.groups.flatMap((g) => g.rows).filter((r) => r.cells.every((c) => c?.months) && r.cells.some((c) => c!.months!.some((n) => n > 0))).slice(0, 4);
  if (!rows.length || !months.length) return null;
  return (
    <div {...stylex.props(s.strip)}>
      <div {...stylex.props(s.stripHead)}><span><b {...stylex.props(s.vb)}>Month by month</b> · the buildings' own records, {window?.replace("12 months to", `${months[0]} to`)}</span><span>Each cell is a month; brighter is more</span></div>
      {rows.map((r) => {
        const m = Math.max(1, ...r.cells.flatMap((c) => c!.months!));
        return r.cells.map((c, k) => (
          <a key={`${r.def.id}${k}`} href={localHref(c!.href ?? undefined)} {...stylex.props(s.lane)}>
            <span {...stylex.props(s.laneName)}>{k === 0 ? r.def.label : ""}</span>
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
    // A full load, not a client route change: /compare is server-rendered, and swapping it in on the
    // client trips the Trusted Types policy (lib/pageLoad).
    pageLoad(compareHref(es.map(([x]) => x), es.map(([, n]) => n), m));
  };
  return (
    <div {...stylex.props(s.add, compact && s.addCompact)}>
      {compact ? null : (
        <div {...stylex.props(s.letter, s.letterGhost)} aria-hidden="true">
          {LETTERS[refs.length]}
        </div>
      )}
      <label {...stylex.props(s.addLabel)} htmlFor={compact ? "add-c" : "add"}>
        {compact
          ? `Add home ${LETTERS[refs.length] ?? ""}`
          : refs.length
            ? "Compare with"
            : "First address"}
      </label>
      <input
        id={compact ? "add-c" : "add"}
        ref={input}
        value={q}
        autoComplete="off"
        spellCheck={false}
        placeholder="An address, like 350 5th Ave"
        aria-expanded={hits.length > 0}
        aria-controls={compact ? "add-c-list" : "add-list"}
        role="combobox"
        aria-activedescendant={
          hits[active] ? `hit-${hits[active]!.id}` : undefined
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
            void pick(hits[active]!);
          } else if (ev.key === "Escape") setHits([]);
        }}
        {...stylex.props(s.input)}
      />
      {busy ? <div {...stylex.props(s.dim)}>Finding the building…</div> : null}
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
  top: { display: "grid", gridTemplateColumns: { default: `${layout.dossier} minmax(0, 1fr) auto`, [media.phone]: "minmax(0, 1fr) auto" }, alignItems: "stretch", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.panel },
  brand: { display: "flex", alignItems: "center", gap: "10px", paddingInline: "16px", minHeight: layout.touch, fontWeight: t.w600, fontSize: t.lg, color: color.fg, textDecoration: "none", borderRightWidth: { default: "1px", [media.phone]: 0 }, borderRightStyle: "solid", borderRightColor: color.rule },
  cmd: { display: "grid", alignContent: "center", gap: "4px", paddingInline: { default: "24px", [media.phone]: "16px" }, paddingBlockEnd: { default: 0, [media.phone]: "10px" }, minWidth: 0, gridColumn: { default: null, [media.phone]: "1 / -1" }, gridRow: { default: null, [media.phone]: 2 } },
  q: { margin: 0, fontSize: t.lg, fontWeight: t.w500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  // On a phone the lens line wraps instead of being cut mid-word at the edge (QA re-test 57).
  chips: { display: "flex", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, gap: { default: "10px", [media.phone]: "2px 10px" }, fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap", overflow: "hidden" },
  chipB: { fontWeight: t.w400, color: color.fg2 },
  slash: { fontStyle: "normal", color: color.rule2, display: { default: null, [media.phone]: "none" } },
  topNav: { display: "flex", alignItems: "center", gap: "16px", marginInline: { default: "20px", [media.phone]: "16px" } },
  topLink: { alignSelf: "center", color: color.fg2, textDecoration: "none", fontSize: t.md, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, ":hover": { color: color.fg } },

  addPanel: { padding: "22px", display: "grid", gap: "14px" },
  tabs: { display: "flex", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, overflowX: "auto" },
  tab: { display: "flex", alignItems: "center", gap: "8px", paddingBlock: "10px", paddingInline: "14px", border: 0, borderBottomWidth: "2px", borderBottomStyle: "solid", borderBottomColor: "transparent", backgroundColor: "transparent",
    color: color.fg2, fontFamily: t.family, fontSize: t.sm, whiteSpace: "nowrap", cursor: "pointer", ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  tabOn: { color: color.fg, borderBottomColor: color.fg },

  dos: { display: "flex", flexDirection: "column" },
  hd: { padding: "20px 22px 18px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  hdRow: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  hdKind: { display: "flex", alignItems: "center", gap: "10px", fontSize: t.sm, color: color.fg2 },
  rowScope: { display: "block", fontSize: t.sm, color: color.fg3 },
  remove: { fontSize: t.sm, color: color.fg2, textDecoration: "none", ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  title: { display: "block", marginTop: "12px", fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, lineHeight: t.lhTight, color: color.fg, textDecoration: "none",
    ":hover": { textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "4px" } },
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
    backgroundColor: { default: "transparent", ":hover": color.raise }, transitionProperty: "background-color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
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
  foldSum: { cursor: "pointer", paddingBlock: "9px", fontSize: t.sm, color: color.fg2, ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },

  facts: { margin: 0, marginTop: "10px", padding: "14px 22px 24px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, display: "grid", gap: "12px" },
  dt: { fontSize: t.sm, color: color.fg3 },
  dd: { margin: 0, marginTop: "2px", fontSize: t.md, color: color.fg },
  a: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { textDecorationColor: color.fg2 } },
  p: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lhLede },
  ledeTight: { paddingInline: 0, paddingTop: "8px", paddingBottom: "12px", fontSize: t.md },
  block: { display: "block", marginTop: "2px", fontSize: t.sm, lineHeight: t.lh },
  worth: { padding: "14px 22px 24px", display: "grid", rowGap: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  worthLead: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lh },
  worthList: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  worthItem: { display: "grid", rowGap: "2px", paddingBlock: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, textDecoration: "none", color: color.fg, minHeight: layout.hit,
    backgroundColor: { default: "transparent", ":hover": color.raise }, transitionProperty: "background-color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  worthScope: { display: "block", fontSize: t.sm, color: color.fg3, marginBottom: "2px" },
  vCaveat: { margin: 0, marginTop: "8px", paddingTop: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, fontSize: t.md, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  worthText: { fontSize: t.md, lineHeight: t.lh, textWrap: "pretty" },
  worthFacts: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh, fontVariantNumeric: "tabular-nums" },

  letter: { display: "inline-grid", placeItems: "center", minWidth: "20px", height: "20px", paddingInline: "3px", boxSizing: "border-box", fontSize: t.sm,
    fontWeight: t.w600, lineHeight: 1, color: color.panel, backgroundColor: color.fg, verticalAlign: "-3px", flexShrink: 0 },
  letterGhost: { color: color.fg, backgroundColor: "transparent", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2 },

  stage: { position: "relative", overflow: "hidden", containerType: "size", minHeight: { default: "240px", [media.narrow]: "320px", [media.phone]: "280px" } },
  mapFit: { position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)",
    width: "max(100cqw, calc(100cqh * var(--mw) / var(--mh)))", height: "max(100cqh, calc(100cqw * var(--mh) / var(--mw)))" },
  mapSvg: { position: "absolute", inset: 0, display: "block" },
  noMap: { position: "absolute", inset: 0, display: "grid", placeItems: "center", color: color.fg3 },
  pin: { position: "absolute", transform: "translate(-50%, -50%)", display: "grid", justifyItems: "center", gap: "6px", textDecoration: "none", color: color.fg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  pinDot: { display: "grid", placeItems: "center", width: "28px", height: "28px", borderRadius: "999px", backgroundColor: color.fg, color: color.panel, fontWeight: t.w600, fontSize: t.md,
    boxShadow: `0 0 0 4px ${color.void}` },
  pinGhost: { opacity: { default: 0.75, ":hover": 1 } },
  pinDotGhost: { width: "22px", height: "22px", fontSize: t.sm, backgroundColor: color.void, color: color.fg, borderWidth: "1px", borderStyle: "solid", borderColor: color.fg2 },
  pinLabel: { position: "absolute", top: "34px", whiteSpace: "nowrap", fontSize: t.sm, fontWeight: t.w500, color: color.fg, backgroundColor: color.instrument, paddingInline: "6px", paddingBlock: "2px" },
  mapCol: { display: "grid", gridTemplateRows: "auto auto 1fr" },
  verdict: { backgroundColor: color.instrument, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, padding: { default: "14px 20px 12px", [media.phone]: "14px 16px 12px" } },
  bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px", padding: { default: "10px 20px", [media.phone]: "10px 16px" }, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.panel },
  barT: { fontSize: t.sm, color: color.fg3, marginInlineEnd: "2px" },
  chip: { display: "inline-flex", alignItems: "center", gap: "6px", minHeight: "32px", paddingInlineStart: "6px", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: color.raise, maxWidth: "100%", minWidth: 0 },
  chipA: { fontSize: t.sm, color: color.fg, textDecoration: "none", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  chipX: { display: "grid", placeItems: "center", alignSelf: "stretch", minWidth: "32px", fontSize: t.lg, lineHeight: 1, color: color.fg2, textDecoration: "none", borderInlineStartWidth: "1px", borderInlineStartStyle: "solid", borderInlineStartColor: color.rule2,
    backgroundColor: { default: "transparent", ":hover": color.instrument }, ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  addBtn: { appearance: "none", font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: "32px", paddingInline: "12px",
    borderWidth: "1px", borderStyle: "dashed", borderColor: color.fg3, backgroundColor: { default: "transparent", ":hover": color.raise }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  barAdd: { flexBasis: "100%", maxWidth: "28rem" },
  shareBtn: { appearance: "none", font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: "32px", paddingInline: "12px", marginInlineStart: "auto",
    borderWidth: 1, borderStyle: "solid", borderColor: color.rule2, backgroundColor: { default: color.raise, ":hover": color.instrument }, outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  all: { paddingBottom: "10px", marginBottom: "10px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  vkPair: { marginTop: "2px" },
  // With three or more homes the pair under the ranking reads smaller, so the card leaves the pins in view.
  vpPair: { fontSize: t.md, marginBottom: "10px" },
  pairs: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: "6px" },
  pairB: { appearance: "none", font: "inherit", fontSize: t.sm, color: color.fg2, cursor: "pointer", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    backgroundColor: { default: "transparent", ":hover": color.raise }, paddingBlock: "3px", paddingInline: "8px", display: "inline-flex", alignItems: "center", gap: "4px",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` } },
  pairOn: { backgroundColor: color.raise, color: color.fg, borderColor: color.fg3 },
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
  addLabel: { fontSize: t.md, color: color.fg2 },
  input: { width: "100%", boxSizing: "border-box", height: layout.row, paddingInline: "12px", backgroundColor: color.raise, color: color.fg, fontSize: t.lg,
    fontFamily: t.family, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  hits: { position: "absolute", top: "100%", left: 0, right: 0, zIndex: 4, listStyle: "none", margin: 0, marginTop: "4px", padding: "4px 0",
    backgroundColor: color.raise, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2 },
  hit: { paddingBlock: "8px", paddingInline: "12px", cursor: "pointer", color: color.fg2, fontSize: t.md, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  hitOn: { backgroundColor: color.rule, color: color.fg },
});
