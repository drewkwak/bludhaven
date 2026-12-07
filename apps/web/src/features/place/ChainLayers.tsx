// The layers of a stacked search (C14, ADR 0041), drawn as a stack: the areas it starts from, then
// each layer numbered with its rule and how many areas are left after it, then how many pass every
// layer and a button to add one. Tapping a layer's name sorts by it; tapping its rule changes it.
import { useMemo, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  addStep,
  count,
  dropStep,
  MAX_STEPS,
  type Chain,
  type ChainStep,
  type Keep,
  type MeasureRef,
} from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { ChainOut, StepOut } from "../../lib/chain";
import { chainLabel } from "../../lib/chainLoad";
import { lowerName } from "../../lib/lowerName";
import type { Nav } from "../shell/Workspace";
import { num } from "./Answer";
import { Plate, type PlateCls } from "./ChainPlates";
import type { Shapes } from "../../lib/placeShapes";
import { m as msg } from "../../paraglide/messages.js";

/** A step's unit: "per 10,000 residents", "count", or "median, $" for a value like rent. */
export const unitOf = (st: StepOut | undefined, value: boolean | undefined) =>
  msg.ch_unit({ norm: value === true ? "value" : (st?.norm ?? "raw") });

/** A step's rule: "40 or more", "top 10", "above the city rate", or its unit when it only adds a column. */
/** A rule's number: a count stays whole ("top 5"), a rate keeps its decimal (QA-472). */
const whole = (v: number) => (Number.isInteger(v) ? count(v) : num(v));

export function ruleOf(st: StepOut, value: boolean | undefined): string {
  if (st.keep === "show") return unitOf(st, value);
  if (value === true && (st.keep === "above" || st.keep === "below")) return msg.ch_cond_med({ keep: st.keep });
  return msg.ch_cond({ keep: st.keep, v: st.value == null ? "" : whole(st.value) });
}

/**
 * Measures published only by ZIP code, and those never by ZIP code: a stack can't hold one of each,
 * so "Add a layer" offers only the measures that join what is there (QA-417).
 */
const ZIP_ONLY = new Set(["liquor", "cannabis", "ems", "fdny"]);
const NO_ZIP = new Set(["hpd", "evictions", "dob", "affordable"]);
const joins = (chain: Chain, m: MeasureRef) => {
  const ds = chain.steps.map((s) => s.measure.dataset);
  if (ZIP_ONLY.has(m.dataset)) return !ds.some((d) => NO_ZIP.has(d));
  if (NO_ZIP.has(m.dataset)) return !ds.some((d) => ZIP_ONLY.has(d));
  return true;
};

/** What the stack needs of a run chain. */
export interface Stacked {
  out: ChainOut;
  labels: string[];
  value: boolean[];
  /** Areas the chain starts from. */
  total: number;
  one: string;
  many: string;
}

/** A layer that only adds a column says so: "shown · per 10,000 residents". */
function ruleLine(out: StepOut, value: boolean | undefined, one: string): string {
  if (out.keep === "show") return `${msg.ch_cond({ keep: "show", v: "" })} · ${unitOf(out, value)}`;
  // "Any noise" would keep every area: the layer says it kept those above the city rate instead.
  if (out.upgraded !== undefined) return msg.ch_upgraded_rule({ one, rule: ruleOf(out, value) });
  return ruleOf(out, value);
}

/** A tap on a layer's rule moves it on: above the city, below it, shown only as a column. */
const NEXT: Partial<Record<Keep, Keep>> = { above: "below", below: "show", show: "above" };
const nextKeep = (k: Keep): Keep => NEXT[k] ?? "above";

/** Layers offered under "Add a layer": the measures people stack most, each with its usual side. */
const PICKS: { measure: MeasureRef; keep: Keep }[] = [
  { measure: { dataset: "rodents" }, keep: "above" },
  { measure: { dataset: "noise311" }, keep: "above" },
  { measure: { dataset: "evictions" }, keep: "above" },
  { measure: { dataset: "hpd" }, keep: "above" },
  { measure: { dataset: "311x", cat: "heat-hot-water" }, keep: "above" },
  { measure: { dataset: "nypd" }, keep: "above" },
  { measure: { dataset: "shootings" }, keep: "above" },
  { measure: { dataset: "acs", cat: "median_household_income" }, keep: "below" },
  { measure: { dataset: "rent" }, keep: "above" },
  { measure: { dataset: "liquor", cat: "food-and-beverage-business" }, keep: "above" },
  { measure: { dataset: "trees" }, keep: "below" },
  { measure: { dataset: "collisions" }, keep: "above" },
];

const same = (a: MeasureRef, b: MeasureRef) => a.dataset === b.dataset && (a.cat ?? "") === (b.cat ?? "");
const nameOf = (m: MeasureRef) => chainLabel(m) ?? LAYER_INFO[m.dataset]?.name ?? m.dataset;

/** "11 of 180 pass every layer", or, when no layer cuts, that none narrows them yet (QA-436). */
function passLine(r: Stacked): string {
  if (r.out.steps.every((st) => st.keep === "show")) return msg.ch_no_cut({ n: count(r.out.eligible), many: r.many });
  return msg.ch_pass({ c: count(r.out.kept), n: count(r.out.eligible), many: r.many });
}

/** How an area paints on layer j's plate (-1: the start): still in, just taken out, or neither. */
function usePaint(r: Stacked | undefined) {
  const by = useMemo(
    () => new Map(r?.out.rows.map((x) => [x.id, { through: x.through, every: x.vals.every((v) => v != null) }])),
    [r],
  );
  return (j: number) =>
    (id: string): PlateCls => {
      const a = by.get(id);
      if (!a) return "off";
      if (j < 0) return a.every ? "base" : "off";
      if (a.through > j) return "lit";
      return j > 0 && a.through === j ? "gone" : "off";
    };
}

/**
 * The stack, newest layer on top: what passes every layer first, then each layer with its plate,
 * down to the areas it starts from at the base. A new layer drops onto the top.
 */
export function Layers({
  chain,
  r,
  nav,
  where,
  shapes,
}: {
  chain: Chain;
  r: Stacked | undefined;
  nav: Nav;
  where?: string;
  shapes?: Shapes | null;
}) {
  const paint = usePaint(r);
  const n = chain.steps.length;
  return (
    <section aria-label={msg.ch_layers()} {...stylex.props(l.box)}>
      {r ? <p {...stylex.props(l.pass)}>{passLine(r)}</p> : null}
      {n < MAX_STEPS ? <AddLayer chain={chain} nav={nav} /> : null}
      <ol {...stylex.props(l.list)}>
        {chain.steps
          .map((st, j) => (
            <Layer
              key={`${j}-${st.measure.dataset}-${st.measure.cat ?? ""}`}
              chain={chain}
              j={j}
              r={r}
              nav={nav}
              plate={<Plate shapes={shapes} cls={paint(j)} top={j === n - 1} up={chain.sort === j} k={j + 1} />}
            />
          ))
          .reverse()}
        <Start r={r} where={where} plate={<Plate shapes={shapes} cls={paint(-1)} top={false} up={false} k={0} />} />
      </ol>
    </section>
  );
}

/** The base of the stack: every area it starts from, less those too small for a rate (QA-420). */
function Start({ r, where, plate }: { r: Stacked | undefined; where?: string; plate: React.ReactNode }) {
  const total = r?.total ?? 0;
  const small = r ? total - r.out.eligible : 0;
  return (
    <li {...stylex.props(l.row, l.startRow)}>
      {plate}
      <span />
      <div {...stylex.props(l.main)}>
        {r ? (
          <span {...stylex.props(l.start)}>
            {where ? msg.ch_stack_in({ many: r.many, place: where }) : msg.ch_stack_all({ many: r.many })}
          </span>
        ) : null}
        {small > 0 ? (
          <span {...stylex.props(l.small)}>
            {small === 1 ? msg.ch_too_small_one() : msg.ch_too_small({ c: count(small) })}
          </span>
        ) : null}
      </div>
      <span {...stylex.props(l.n)}>{r ? count(total) : ""}</span>
      <span />
    </li>
  );
}

/** A layer's name, its run, and the share of the starting areas left after it. */
function layerOf(r: Stacked | undefined, j: number, st: ChainStep) {
  const out = r?.out.steps.at(j);
  const total = r?.total ?? 0;
  return {
    label: r?.labels.at(j) ?? nameOf(st.measure),
    out,
    value: r?.value.at(j),
    many: r?.many ?? "",
    one: r?.one ?? "",
    share: out !== undefined && total > 0 ? Math.round((out.left / total) * 100) : 0,
  };
}

function Layer({
  chain,
  j,
  r,
  nav,
  plate,
}: {
  chain: Chain;
  j: number;
  r: Stacked | undefined;
  nav: Nav;
  plate: React.ReactNode;
}) {
  const st = chain.steps[j];
  if (!st) return null;
  const { label, out, value, many, one, share } = layerOf(r, j, st);
  const swap = () => {
    const keep = nextKeep(out?.upgraded ?? st.keep);
    const step: ChainStep = { measure: st.measure, norm: st.norm, keep };
    nav({ chain: { ...chain, steps: chain.steps.map((x, i) => (i === j ? step : x)) } }, { push: true });
  };
  return (
    <li {...stylex.props(l.row)} style={{ zIndex: j + 2 }}>
      {plate}
      <span aria-hidden="true" {...stylex.props(l.num, chain.sort === j && l.on)}>
        {j + 1}
      </span>
      <div {...stylex.props(l.main)}>
        <button
          type="button"
          onClick={() => nav({ chain: { ...chain, sort: j } })}
          aria-pressed={chain.sort === j}
          title={msg.ch_sort({ label: lowerName(label) })}
          {...stylex.props(l.name)}
        >
          {label}
        </button>
        {out ? (
          <button type="button" onClick={swap} title={msg.ch_rule_change()} {...stylex.props(l.rule)}>
            {ruleLine(out, value, one)}
          </button>
        ) : null}
        <span aria-hidden="true" {...stylex.props(l.track)}>
          <span {...stylex.props(l.fill)} style={{ width: `${share}%` }} />
        </span>
      </div>
      <span {...stylex.props(l.n)} title={out ? msg.ch_left({ c: count(out.left), many }) : undefined}>
        {out ? count(out.left) : ""}
      </span>
      <button
        type="button"
        aria-label={msg.ch_remove({ label: lowerName(label) })}
        onClick={() => nav({ chain: dropStep(chain, j) }, { push: true })}
        {...stylex.props(l.x)}
      >
        ×
      </button>
    </li>
  );
}

function AddLayer({ chain, nav }: { chain: Chain; nav: Nav }) {
  const [open, setOpen] = useState(false);
  const picks = PICKS.filter((p) => !chain.steps.some((s) => same(s.measure, p.measure)) && joins(chain, p.measure));
  const add = (p: (typeof PICKS)[number]) => {
    setOpen(false);
    nav({ chain: addStep(chain, { measure: p.measure, norm: "d", keep: p.keep }) }, { push: true });
  };
  return (
    <div {...stylex.props(l.add)}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} {...stylex.props(l.addBtn)}>
        {msg.ch_add_layer()}
      </button>
      {open ? (
        <>
          <div role="group" aria-label={msg.ch_add_layer()} {...stylex.props(l.picks)}>
            {picks.map((p) => (
              <button
                key={`${p.measure.dataset}.${p.measure.cat ?? ""}`}
                type="button"
                onClick={() => add(p)}
                {...stylex.props(l.pick)}
              >
                {nameOf(p.measure)}
              </button>
            ))}
          </div>
          <p {...stylex.props(l.hint)}>{msg.ch_add_hint()}</p>
        </>
      ) : null}
    </div>
  );
}

const button = {
  font: "inherit",
  color: "inherit",
  borderWidth: 0,
  cursor: "pointer",
  textAlign: "start",
  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
} as const;

const l = stylex.create({
  box: {
    marginBottom: "12px",
    paddingBlock: "10px",
    paddingInline: "12px",
    backgroundColor: color.well,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.radiusMd,
  },
  start: { fontSize: t.sm, color: color.fg2 },
  startRow: { zIndex: 1 },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: {
    display: "grid",
    position: "relative",
    gridTemplateColumns: "auto auto 1fr auto auto",
    alignItems: "center",
    columnGap: "10px",
    minHeight: { default: "64px", [media.phone]: "54px" },
    paddingBlock: "6px",
  },
  // The layer the list sorts by: its number filled, its plate lifted.
  on: { backgroundColor: color.solid, borderColor: color.solid, color: color.onSolid },
  num: {
    display: "inline-grid",
    placeItems: "center",
    width: layout.hit,
    height: layout.hit,
    borderRadius: shape.round,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    fontSize: t.sm,
    fontWeight: t.w600,
    color: color.fg,
  },
  main: { display: "grid", rowGap: "2px", minWidth: 0 },
  // On a touch screen each control's hit area grows to 44 px (app.css). The name and the rule below it
  // grow away from each other, so a tap on the name never changes the rule (QA-502).
  name: {
    ...button,
    backgroundColor: "transparent",
    padding: 0,
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.fg,
    "::before": { insetBlockEnd: 0 },
  },
  rule: {
    ...button,
    justifySelf: "start",
    backgroundColor: "transparent",
    padding: 0,
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    textDecorationLine: "underline",
    textDecorationStyle: "dotted",
    textUnderlineOffset: "3px",
    "::before": { insetBlockStart: 0 },
  },
  track: {
    display: "block",
    height: "4px",
    marginTop: "4px",
    borderRadius: shape.round,
    backgroundColor: color.rule,
    overflow: "hidden",
  },
  fill: { display: "block", height: "100%", backgroundColor: color.fg3 },
  n: { fontSize: t.md, fontWeight: t.w600, color: color.fg, fontVariantNumeric: "tabular-nums", textAlign: "end" },
  x: {
    ...button,
    color: { default: color.fg3, ":hover": color.fg },
    backgroundColor: { default: "transparent", ":hover": color.raise },
    minWidth: layout.hit,
    minHeight: layout.hit,
    borderRadius: shape.round,
    textAlign: "center",
  },
  pass: {
    margin: 0,
    paddingBottom: "8px",
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.fg,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.edge,
  },
  add: { paddingTop: "8px", paddingBottom: "14px" },
  addBtn: {
    ...button,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    paddingBlock: "5px",
    paddingInline: "10px",
    minHeight: layout.hit,
    borderWidth: "1px",
    borderStyle: "dashed",
    borderColor: color.rule2,
    borderRadius: shape.round,
    fontSize: t.sm,
    color: color.fg,
  },
  picks: { display: "flex", flexWrap: "wrap", gap: "6px", paddingTop: "8px" },
  pick: {
    ...button,
    backgroundColor: { default: color.panel, ":hover": color.raise },
    paddingBlock: "4px",
    paddingInline: "10px",
    minHeight: layout.hit,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.round,
    fontSize: t.sm,
    color: color.fg2,
  },
  hint: { margin: 0, paddingTop: "6px", fontSize: t.sm, color: color.fg3 },
  small: { fontSize: t.sm, color: color.fg3 },
});
