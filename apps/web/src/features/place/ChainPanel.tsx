// A chain of stacked searches (C14, ADR 0041): "ZIP codes with 40+ bars, then noise complaints".
// Each step is a chip; the areas that pass every step are the set, listed first and the only ones
// shaded on the map. The link between the first measure and each other one is read over every area
// of the level, with a check inside each borough, and said in words that never claim a cause.
import { useEffect, useMemo, useRef, useState } from "react";
import { LAYER_INFO } from "@bludhaven/catalog";
import * as stylex from "@stylexjs/stylex";
import { count, dropStep, type Chain, type ChainGrain } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import type { ScatterData } from "../../lib/answer";
import type { Boot } from "../../lib/boot";
import { runChain, type ChainOut, type ChainRow, type Link, type StepOut } from "../../lib/chain";
import { loadChain, type ChainData } from "../../lib/chainLoad";
import { useAsync, type Places } from "../../lib/data";
import { localHref } from "../../lib/i18n";
import { lowerName } from "../../lib/lowerName";
import { percentRanks } from "../../lib/relate";
import { Body } from "../ask/Blocks";
import type { Nav } from "../shell/Workspace";
import { Answer, num, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";

/** Rows shown before "Show all". */
const SHOWN = 12;

/** A step's unit: "per 10,000 residents", "count", or "median, $" for a value like rent. */
const unitOf = (st: StepOut | undefined, value: boolean | undefined) =>
  msg.ch_unit({ norm: value === true ? "value" : (st?.norm ?? "raw") });

/** The city's figure: its rate for a count, its median for a value. */
const cityOf = (v: number, value: boolean | undefined) =>
  value === true ? msg.ch_city_med({ v: num(v) }) : msg.ch_city({ v: num(v) });

/** A step's rule in a chip: "40 or more", "top 10", or its unit when it only adds a column. */
function ruleOf(st: StepOut, value: boolean | undefined): string {
  if (st.keep === "show") return unitOf(st, value);
  if (value === true && (st.keep === "above" || st.keep === "below")) return msg.ch_cond_med({ keep: st.keep });
  return msg.ch_cond({ keep: st.keep, v: st.value == null ? "" : num(st.value) });
}

interface Ready {
  grain: ChainGrain;
  out: ChainOut;
  labels: string[];
  /** Columns that are values, not counts (median rent, income). */
  value: boolean[];
  years: number[];
  one: string;
  many: string;
}

function ready(d: ChainData | undefined, sort: number): Ready | undefined {
  if (!d?.ok) return undefined;
  const out = runChain({ grain: d.grain, areas: d.areas, steps: d.steps, sort });
  return {
    grain: d.grain,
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

function ledeOf(d: ChainData | undefined, r: Ready | undefined, chain: Chain): string | undefined {
  if (d === undefined) return msg.ch_reading();
  if (!d.ok) {
    if (d.why === "levels") return msg.ch_levels();
    const ds = chain.steps[d.step ?? 0]?.measure.dataset ?? "";
    return msg.ch_missing({ label: lowerName(LAYER_INFO[ds]?.name ?? ds) });
  }
  if (!r) return undefined;
  if (!r.out.kept) return msg.ch_empty({ one: r.one });
  const link = r.out.links[0];
  if (!link) return undefined;
  return [linkLede(r, link), ratioLine(r, link)].filter(Boolean).join(" ") || undefined;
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
  const vals = { k: count(link.of), ratio: link.ratio.toFixed(1), b, many: r.many, above: count(link.above) };
  const rules = r.out.steps.flatMap((st, j) => (j !== link.step && st.keep !== "show" ? [{ st, j }] : []));
  const only = rules.length === 1 ? rules[0] : undefined;
  if (!only) return msg.ch_ratio_others(vals);
  return msg.ch_ratio({ ...vals, rule: `${lowerName(r.labels[only.j] ?? "")} ${ruleOf(only.st, r.value[only.j])}` });
}

function notesOf(r: Ready, boroName: (fips: string) => string): string | undefined {
  const { out, labels, one, many } = r;
  const link = out.links[0];
  const boros =
    link && link.word !== "too_few" && link.boros.length
      ? msg.ch_boros({
          list: link.boros
            .map((x) => msg.ch_boro_item({ boro: boroName(x.boro), word: msg.ch_word_short({ word: x.word }) }))
            .join(", "),
        })
      : "";
  const upgraded = out.steps.map((st, j) =>
    st.upgraded ? msg.ch_upgraded({ one, label: lowerName(labels[j] ?? "") }) : "",
  );
  const small = Math.max(0, ...out.steps.map((st) => st.small));
  const same = out.sameSource && link ? msg.ch_same({ a: labels[0] ?? "", b: lowerName(labels[link.step] ?? "") }) : "";
  return (
    [boros, ...upgraded, small ? msg.ch_small({ c: count(small), many }) : "", same].filter(Boolean).join(" ") ||
    undefined
  );
}

/** The first measure against a later one, every area placed by its rank on both. */
function scatterOf(r: Ready, link: Link | undefined): ScatterData | undefined {
  if (!link || link.word === "too_few") return undefined;
  const pts = r.out.rows.flatMap((row) => {
    const x = row.vals[0],
      y = row.vals[link.step];
    return x == null || y == null ? [] : [{ row, x, y }];
  });
  const xs = percentRanks(pts.map((p) => p.x)),
    ys = percentRanks(pts.map((p) => p.y));
  return {
    kind: "scatter",
    level: r.grain,
    rho: link.rho,
    yLabel: lowerName(r.labels[link.step] ?? ""),
    xLabel: lowerName(r.labels[0] ?? ""),
    yUnit: "count",
    xUnit: "count",
    link: upperFirst(msg.ch_word({ word: link.word })),
    points: pts.map((p, i) => ({
      id: p.row.id,
      name: p.row.name,
      x: xs[i] ?? 0,
      y: ys[i] ?? 0,
      a: Math.round(p.y * 10) / 10,
      b: Math.round(p.x * 10) / 10,
    })),
  };
}

function Chips({ chain, r, nav }: { chain: Chain; r: Ready | undefined; nav: Nav }) {
  return (
    <div role="group" aria-label={msg.ch_label()} {...stylex.props(c.chips)}>
      {chain.steps.map((st, j) => {
        const label = r?.labels[j] ?? LAYER_INFO[st.measure.dataset]?.name ?? st.measure.dataset;
        const out = r?.out.steps[j];
        const value = r?.value[j];
        return (
          <span key={j} {...stylex.props(c.chip, chain.sort === j && c.on)}>
            <button
              type="button"
              onClick={() => nav({ chain: { ...chain, sort: j } })}
              aria-pressed={chain.sort === j}
              title={msg.ch_sort({ label: lowerName(label) })}
              {...stylex.props(c.chipText)}
            >
              <span>{label}</span>
              {out ? <span {...stylex.props(c.cond)}>{` · ${ruleOf(out, value)}`}</span> : null}
            </button>
            <button
              type="button"
              aria-label={msg.ch_remove({ label: lowerName(label) })}
              onClick={() => nav({ chain: dropStep(chain, j) }, { push: true })}
              {...stylex.props(c.x)}
            >
              ×
            </button>
          </span>
        );
      })}
    </div>
  );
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
      {out.kept < out.eligible ? (
        <p {...stylex.props(s.n)}>{msg.ch_rest({ c: count(out.eligible - out.kept), many: r.many })}</p>
      ) : null}
    </>
  );
}

/** The map shades only the areas that pass every step, by the sort step's value. */
function useChainMap(r: Ready | undefined, rows: ChainRow[], sort: number) {
  const label = r?.labels[sort];
  const st = r?.out.steps[sort];
  useAnswerMap(
    r && label && st && rows.length
      ? {
          kind: "areas",
          level: r.grain,
          values: Object.fromEntries(rows.map((row) => [row.id, row.vals[sort] ?? 0])),
          title: label,
          unit: msg.ch_map_unit({
            unit: unitOf(st, r.value[sort]),
            year: String(r.years[sort] ?? ""),
            many: r.many,
          }),
          high: msg.pl_map_higher(),
          low: msg.pl_map_lower(),
          // Counts are whole; rates keep a decimal.
          digits: st.norm === "raw" || r.value[sort] === true ? 0 : 1,
          over: true,
        }
      : null,
    [r, sort],
  );
}

const PAGE: Record<string, string> = { zip: "/z/", nta: "/n/", tract: "/t/" };

/**
 * The area picked from the list or the map: its value on each step beside the city's, and a link to
 * its own page. The stack stays on screen around it (QA-393).
 */
function Picked({ r, id, nav }: { r: Ready; id: string; nav: Nav }) {
  const row = r.out.rows.find((x) => x.id === id);
  // A tap low in the list opens the card above it: bring the card into view (QA-407).
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), [id]);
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
  const r = useMemo(() => ready(d, chain.sort), [d, chain.sort]);
  const rows = r ? r.out.rows.filter((row) => row.kept && row.vals[chain.sort] != null) : [];
  useChainMap(r, rows, chain.sort);
  const grain = r?.grain ?? "nta";
  // A row selects its area and keeps the chain: the map stays on the stack and the area's own page opens below.
  const go = (id: string) => nav({ sel: [`${grain}:${id}`], level: grain }, { push: true });
  const scatter = r ? scatterOf(r, r.out.links[0]) : undefined;
  const lede = ledeOf(d, r, chain);
  return (
    <Answer
      label={msg.ch_label()}
      kick={msg.ch_kick({ level: grain })}
      note={r ? notesOf(r, (f) => places?.borough[f]?.[0] ?? f) : undefined}
    >
      {/* The steps first: on a phone the sheet's first view shows what was asked, then the finding. */}
      <Chips chain={chain} r={r} nav={nav} />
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
    backgroundColor: { default: "transparent", ":hover": color.raise },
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
    color: { default: color.fg3, ":hover": color.fg },
    borderWidth: 0,
    backgroundColor: { default: "transparent", ":hover": color.raise },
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
