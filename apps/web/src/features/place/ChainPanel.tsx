// A chain of stacked searches (C14, ADR 0041): "low-income neighborhoods with lots of rats, then HPD violations".
// Each step is a chip; the areas that pass every step are the set, listed first and the only ones
// shaded on the map. The link between the first measure and each other one is read over every area
// of the level, with a check inside each borough, and said in words that never claim a cause.
import { useEffect, useMemo, useRef, useState } from "react";
import { LAYER_INFO } from "@bludhaven/catalog";
import * as stylex from "@stylexjs/stylex";
import { count, type Chain, type ChainGrain } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import type { Boot } from "../../lib/boot";
import { runChain, shownRows, type ChainOut, type ChainRow, type Link, type StepOut } from "../../lib/chain";
import { mapDigits, scatterOf } from "../../lib/chainScatter";
import { Layers, ruleOf, unitOf } from "./ChainLayers";
import { usePlateShapes } from "./ChainPlates";
import { chainNote } from "../../lib/chainNote";
import { chainLabel, loadChain, type ChainData } from "../../lib/chainLoad";
import { useAsync, type Places } from "../../lib/data";
import { localHref } from "../../lib/i18n";
import { lowerName } from "../../lib/lowerName";
import { Body } from "../ask/Blocks";
import type { Nav } from "../shell/Workspace";
import { Answer, num, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";
import { chainFrame, scopeBox } from "../../lib/chainBox";
import { listSep } from "../../lib/andList";

/** Rows shown before "Show all". */
const SHOWN = 12;

/** The city's figure: its rate for a count, its median for a value. */
const cityOf = (v: number, value: boolean | undefined) =>
  value === true ? msg.ch_city_med({ v: num(v) }) : msg.ch_city({ v: num(v) });

interface Ready {
  grain: ChainGrain;
  out: ChainOut;
  labels: string[];
  /** Columns that are values, not counts (median rent, income). */
  value: boolean[];
  years: number[];
  one: string;
  many: string;
  /** Areas the chain starts from. */
  total: number;
  /** The level asked for, when a measure isn't published at it and the chain fell back to another. */
  asked?: string;
}

function ready(d: ChainData | undefined, sort: number, want: ChainGrain | undefined): Ready | undefined {
  if (!d?.ok) return undefined;
  const out = runChain({ grain: d.grain, areas: d.areas, steps: d.steps, sort, cityAreas: d.cityAreas });
  const asked = want !== undefined && want !== d.grain ? want : undefined;
  return {
    ...(asked ? { asked: msg.pl2_level_many({ level: asked }) } : {}),
    grain: d.grain,
    total: d.areas.length,
    out,
    labels: d.steps.map((x) => x.col.label),
    value: d.steps.map((x) => x.col.unit === "value"),
    years: d.steps.map((x) => x.col.year),
    one: msg.pl2_level_one({ level: d.grain }),
    many: msg.pl2_level_many({ level: d.grain }),
  };
}

function headlineOf(r: Ready): string | undefined {
  const { out, many, labels } = r;
  const link = out.links[0];
  const a = lowerName(labels[0] ?? "");
  if (link) {
    const kind = (j: number) => (r.value[j] === true ? "value" : "count");
    const dir = msg.ch_more_less({ dir: (link.rho ?? 0) >= 0 ? "up" : "down", kind: kind(link.step) });
    const up = msg.ch_more_less({ dir: "up", kind: kind(0) });
    return msg.ch_h_link({
      word: link.word,
      a,
      b: lowerName(labels[link.step] ?? ""),
      n: count(link.n),
      many,
      dir,
      up,
    });
  }
  return out.kept < out.eligible ? msg.ch_h_set({ k: count(out.kept), n: count(out.eligible), many }) : undefined;
}

/** The card's header: the level, and why it isn't the one asked for (demo #15). */
function kickOf(r: Ready | undefined, grain: ChainGrain): string {
  const kick = msg.ch_kick({ level: grain });
  return r?.asked ? msg.ch_kick_fell({ kick, asked: r.asked }) : kick;
}

function ledeOf(d: ChainData | undefined, r: Ready | undefined, chain: Chain): string | undefined {
  if (d === undefined) return msg.ch_reading();
  if (!d.ok) {
    if (d.why === "levels") return msg.ch_levels();
    const ds = chain.steps[d.step ?? 0]?.measure.dataset ?? "";
    return msg.ch_missing({ label: lowerName(LAYER_INFO[ds]?.name ?? ds) });
  }
  if (!r) return undefined;
  // A level the measures don't come by is said first, before any number read at another (QA-416).
  const said = r.out.steps.length === 1 ? msg.ch_level_note_one : msg.ch_level_note;
  const level = r.asked ? said({ asked: r.asked, many: r.many }) : "";
  // What a partial reading left out is said first, with the stack it opened (QA-429).
  return [chainNote(chain), level, findingOf(r)].filter(Boolean).join(" ") || undefined;
}

/** Areas left out for a base too small: "1 ZIP code … is", "12 ZIP codes … are". */
function smallLine(c: number, one: string, many: string): string {
  if (c === 1) return msg.ch_small_one({ one });
  return c ? msg.ch_small({ c: count(c), many }) : "";
}

/** None kept: the layer that emptied the stack, so the reader knows which one to change (QA-427). */
function emptyLine(r: Ready): string {
  const at = r.out.steps.findIndex((st) => st.left === 0);
  const label = r.labels[at];
  if (at < 0 || label === undefined) return msg.ch_empty({ one: r.one });
  // One layer that keeps none: every area is listed, ranked by it, rather than an empty map (QA-463).
  if (r.out.steps.length === 1) return msg.ch_empty_one({ one: r.one, n: count(r.out.eligible), many: r.many, label: lowerName(label) });
  return msg.ch_empty_at({ one: r.one, n: String(at + 1), label: lowerName(label) });
}

/** What the run found: none kept, or the link and how much more the set has. */
function findingOf(r: Ready): string {
  if (!r.out.kept) return emptyLine(r);
  const link = r.out.links[0];
  return link ? [linkLede(r, link), ratioLine(r, link)].filter(Boolean).join(" ") : "";
}

function linkLede(r: Ready, link: Link): string {
  if (link.word === "too_few") return "";
  const word = upperFirst(msg.ch_word({ word: link.word }));
  return r.out.kept < r.out.eligible
    ? msg.ch_link_lede({ word, n: count(link.n), many: r.many, k: count(r.out.kept) })
    : msg.ch_link_lede_all({ word, n: count(link.n), many: r.many });
}

/** The areas the other steps keep against the rest, on this step: "The 22 ZIP codes with … have 1.4 times…". */
function ratioLine(r: Ready, link: Link): string {
  if (link.ratio == null) return "";
  const b = lowerName(r.labels[link.step] ?? "");
  const vals = {
    n: count(r.out.eligible),
    k: count(link.of),
    ratio: link.ratio.toFixed(1),
    b,
    many: r.many,
    above: count(link.above),
  };
  const rules = r.out.steps.flatMap((st, j) => (j !== link.step && st.keep !== "show" ? [{ st, j }] : []));
  const only = rules.length === 1 ? rules[0] : undefined;
  if (!only) return msg.ch_ratio_others(vals);
  return msg.ch_ratio({ ...vals, rule: ratioRule(only.st, lowerName(r.labels[only.j] ?? ""), r.value[only.j]) });
}

/** "evictions above the city rate", "no evictions", or the label alone for "any" (QA-446). */
function ratioRule(st: Ready["out"]["steps"][number], label: string, value: boolean | undefined): string {
  if (st.keep === "none" || st.keep === "any") return msg.ch_ratio_has({ keep: st.keep, label });
  return `${label} ${ruleOf(st, value)}`;
}

function notesOf(r: Ready, boroName: (fips: string) => string): string | undefined {
  const { out, labels, one, many } = r;
  const link = out.links[0];
  const boros =
    link && link.word !== "too_few" && link.boros.length
      ? msg.ch_boros({
          list: link.boros
            .map((x) => msg.ch_boro_item({ boro: boroName(x.boro), word: msg.ch_word_short({ word: x.word }) }))
            .join(listSep()),
        })
      : "";
  const upgraded = out.steps.map((st, j) =>
    st.upgraded ? msg.ch_upgraded({ one, label: lowerName(labels[j] ?? "") }) : "",
  );
  // The same count the start line gives: every area the stack doesn't start from.
  const small = Math.max(0, r.total - out.eligible);
  const same = out.sameSource && link ? msg.ch_same({ a: labels[0] ?? "", b: lowerName(labels[link.step] ?? "") }) : "";
  return [boros, ...upgraded, smallLine(small, one, many), same].filter(Boolean).join(" ") || undefined;
}

function Rows({ r, rows, go }: { r: Ready; rows: ChainRow[]; go: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const hover = useRowHover();
  // With three or more measures the name takes its own line and the values share the width below it,
  // so no name is cut to "…" (QA-392); with one or two, values sit beside the name in narrow columns.
  const wide = r.labels.length >= 3;
  const grid = wide
    ? `repeat(${r.labels.length}, minmax(0, 1fr))`
    : `minmax(0, 1fr) repeat(${r.labels.length}, minmax(56px, 88px))`;
  const name = (row: ChainRow) => (r.grain === "zip" ? msg.pl2_zip({ id: row.id }) : row.name);
  const { out } = r;
  return (
    <>
      <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: grid }}>
        {wide ? null : <span />}
        {r.labels.map((label, j) => (
          <span
            key={j}
            {...stylex.props(s.hcol, c.end, c.wrap)}
          >{`${label} · ${unitOf(out.steps[j], r.value[j])}`}</span>
        ))}
      </div>
      <ol {...stylex.props(s.rows)}>
        {rows.slice(0, all ? undefined : SHOWN).map((row, i) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => go(row.id)}
              {...hover(row.id)}
              {...stylex.props(s.row, s.button)}
              style={{ gridTemplateColumns: grid }}
            >
              <span
                {...stylex.props(s.name, c.wrap, i === 0 && s.strong, wide && c.span)}
              >{`${i + 1}. ${name(row)}`}</span>
              {row.vals.map((v, j) => {
                const city = out.steps[j]?.city;
                return (
                  <span key={j} {...stylex.props(s.val)} title={city == null ? undefined : cityOf(city, r.value[j])}>
                    {v == null ? "–" : num(v)}
                  </span>
                );
              })}
            </button>
          </li>
        ))}
      </ol>
      {!all && rows.length > SHOWN ? (
        <button type="button" onClick={() => setAll(true)} {...stylex.props(s.more)}>
          {msg.ch_show_all({ n: count(rows.length) })}
        </button>
      ) : null}
      {out.kept > 0 && out.kept < out.eligible ? (
        <p {...stylex.props(s.n)}>{msg.ch_rest({ c: count(out.eligible - out.kept), many: r.many })}</p>
      ) : null}
    </>
  );
}

/** The map's unit line. With none kept, every area is shown ranked (QA-464): none of them "match". */
function mapUnit(r: Ready, st: StepOut, sort: number): string {
  const say = r.out.kept ? msg.ch_map_unit : msg.ch_map_unit_all;
  return say({ unit: unitOf(st, r.value[sort]), year: String(r.years[sort] ?? ""), many: r.many });
}

/** The map shades only the areas that pass every step, by the sort step's value. */
/** What the map shows when no area passes or the stack can't run: nothing shaded, never another map. */
interface Blank {
  level: ChainGrain;
  title: string;
}

function useChainMap(
  r: Ready | undefined,
  rows: ChainRow[],
  at: { sort: number; box?: Box; frame: string },
  blank: Blank | undefined,
) {
  const { sort, box, frame } = at;
  const label = r?.labels[sort];
  const st = r?.out.steps[sort];
  // An empty stack stays framed on its scope ("the Bronx"), never the whole city (QA-501).
  const framed = box ? { box, fitKey: frame } : {};
  const none = { values: {}, unit: msg.ch_map_none(), high: "", low: "", over: true };
  const empty = blank ? ({ kind: "areas", ...none, ...blank, ...framed } as const) : null;
  useAnswerMap(
    r && label && st && rows.length
      ? {
          kind: "areas",
          level: r.grain,
          values: Object.fromEntries(rows.map((row) => [row.id, row.vals[sort] ?? 0])),
          title: label,
          unit: mapUnit(r, st, sort),
          high: msg.pl_map_higher(),
          low: msg.pl_map_lower(),
          digits: mapDigits(st.norm === "raw" || r.value[sort] === true, rows.map((row) => row.vals[sort])),
          money: r.value[sort] === true,
          over: true,
          ...framed,
        }
      : empty,
    [r, sort, blank?.level, blank?.title, box?.join(), frame],
  );
}

/** Loaded with nothing to shade: the map stays on the stack, blank, never the default rent map (QA-418). */
function blankOf(d: ChainData | undefined, r: Ready | undefined, shown: number, chain: Chain): Blank | undefined {
  const first = chain.steps[0]?.measure;
  if (d === undefined || shown > 0 || !first) return undefined;
  return { level: r?.grain ?? chain.grain ?? "nta", title: r?.labels[0] ?? chainLabel(first) ?? first.dataset };
}

type Box = [number, number, number, number];

/** The scatter of the first link, once the stack has run. */
const scatterFor = (r: Ready | undefined) => (r ? scatterOf(r, r.out.links[0]) : undefined);

/** The borough a stack is scoped to, by name. */
const scopeName = (chain: Chain, places: Places | undefined) =>
  chain.scope.kind === "borough" ? places?.borough[chain.scope.id]?.[0] : undefined;

const PAGE: Record<string, string> = { zip: "/z/", nta: "/n/", tract: "/t/" };

/**
 * The area picked from the list or the map: its value on each step beside the city's, and a link to
 * its own page. The stack stays on screen around it (QA-393).
 */
function Picked({ r, id, nav }: { r: Ready; id: string; nav: Nav }) {
  const row = r.out.rows.find((x) => x.id === id);
  // A tap low in the list opens the card above it: bring the card into view (QA-407).
  const ref = useRef<HTMLElement>(null);
  // In braces: a browser where scrollIntoView returns a promise would hand React a cleanup that is
  // not a function, and closing the card would crash the view (QA-504).
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [id]);
  if (!row) return null;
  const name = r.grain === "zip" ? msg.pl2_zip({ id }) : row.name;
  return (
    <section ref={ref} {...stylex.props(c.pick)} aria-label={name}>
      <div {...stylex.props(c.pickHead)}>
        <strong {...stylex.props(s.strong)}>{name}</strong>
        <button
          type="button"
          onClick={() => nav({ sel: [] }, { push: true })}
          {...stylex.props(c.x)}
          aria-label={msg.app_close()}
        >
          ×
        </button>
      </div>
      <dl {...stylex.props(c.pickList)}>
        {r.labels.map((label, j) => {
          const st = r.out.steps[j];
          const v = row.vals[j];
          return (
            <div key={j} {...stylex.props(c.pickRow)}>
              <dt>{`${label} · ${unitOf(st, r.value[j])}`}</dt>
              <dd {...stylex.props(s.val)}>
                {v == null ? "–" : num(v)}
                {st?.city == null ? null : <span {...stylex.props(c.cond)}>{` · ${cityOf(st.city, r.value[j])}`}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
      <a href={localHref(`${PAGE[r.grain] ?? "/n/"}${id}`)} {...stylex.props(s.more)}>
        {msg.ch_open({ name })}
      </a>
    </section>
  );
}

export function ChainPanel({
  chain,
  boot,
  places,
  nav,
  sel,
}: {
  chain: Chain;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  /** The area picked, as the URL's sel writes it ("zip:10002"). */
  sel?: string;
}) {
  const d = useAsync(
    async () => (places ? loadChain(boot, chain, places) : undefined),
    [JSON.stringify(chain.steps), chain.grain, JSON.stringify(chain.scope), !!places],
  ).data;
  // Once per load and sort: the map effect keys on it, and a new object each render would repaint forever.
  // Inside a neighborhood the areas are its tracts by design: no level was refused there.
  const want = chain.scope.kind === "nta" ? undefined : chain.grain;
  const r = useMemo(() => ready(d, chain.sort, want), [d, chain.sort, want]);
  const rows = r ? shownRows(r.out, chain.sort) : [];
  const blank = blankOf(d, r, rows.length, chain);
  const box = scopeBox(chain, places);
  const grain = r?.grain ?? "nta";
  const { view, frame } = chainFrame({ chain, box, places, ready: r, grain, sel });
  useChainMap(r, rows, { sort: chain.sort, box: view, frame }, blank);
  const shapes = usePlateShapes(boot, r?.out, box);
  // A row selects its area and keeps the chain: the map stays on the stack and the area's own page opens below.
  const go = (id: string) => nav({ sel: [`${grain}:${id}`], level: grain }, { push: true });
  const scatter = scatterFor(r);
  const lede = ledeOf(d, r, chain);
  return (
    <Answer
      label={msg.ch_label()}
      kick={kickOf(r, grain)}
      note={r ? notesOf(r, (f) => places?.borough[f]?.[0] ?? f) : undefined}
    >
      {/* The steps first: on a phone the sheet's first view shows what was asked, then the finding. */}
      <Layers chain={chain} r={r} nav={nav} where={scopeName(chain, places)} shapes={shapes} />
      {r ? <h2 {...stylex.props(s.headline)}>{headlineOf(r)}</h2> : null}
      {lede ? <p {...stylex.props(s.lede)}>{lede}</p> : null}
      {r && sel?.startsWith(`${r.grain}:`) ? <Picked r={r} id={sel.slice(r.grain.length + 1)} nav={nav} /> : null}
      {scatter ? <Body data={scatter} onHover={() => undefined} onPick={go} /> : null}
      {r && rows.length ? <Rows r={r} rows={rows} go={go} /> : null}
    </Answer>
  );
}

const c = stylex.create({
  chips: { display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px" },
  chip: {
    display: "inline-flex",
    alignItems: "stretch",
    fontSize: t.sm,
    color: color.fg2,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.round,
    cornerShape: "round",
    overflow: "hidden",
    minHeight: layout.hit,
  },
  on: { borderColor: color.ice, color: color.fg },
  chipText: {
    font: "inherit",
    color: "inherit",
    borderWidth: 0,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    cursor: "pointer",
    paddingBlock: "5px",
    paddingInlineStart: "10px",
    paddingInlineEnd: "4px",
    textAlign: "start",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  cond: { color: color.fg3 },
  x: {
    font: "inherit",
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    borderWidth: 0,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    cursor: "pointer",
    paddingInline: "8px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  end: { textAlign: "end" },
  wrap: { whiteSpace: "normal", overflow: "visible", textWrap: "balance" },
  span: { gridColumn: "1 / -1" },
  pick: {
    marginBottom: "12px",
    paddingBlock: "8px",
    paddingInline: "10px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.ice,
    borderRadius: shape.radius,
  },
  pickHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" },
  pickList: { margin: 0, display: "grid", rowGap: "4px", fontSize: t.sm, color: color.fg2 },
  pickRow: { display: "flex", justifyContent: "space-between", gap: "10px", margin: 0 },
});
