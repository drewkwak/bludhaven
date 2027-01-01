// "+ Add a layer" under the stack: a toggle that opens the measures people stack most (ChainLayers).
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { addStep, type Chain, type Keep, type MeasureRef } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Nav } from "../shell/Workspace";
import { LAYER_INFO } from "@bludhaven/catalog";
import { chainLabel } from "../../lib/chainLoad";
import { m as msg } from "../../paraglide/messages.js";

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
  { measure: { dataset: "trees" }, keep: "below" },
  { measure: { dataset: "collisions" }, keep: "above" },
];

const same = (a: MeasureRef, b: MeasureRef) => a.dataset === b.dataset && (a.cat ?? "") === (b.cat ?? "");
export const nameOf = (m: MeasureRef) => chainLabel(m) ?? LAYER_INFO[m.dataset]?.name ?? m.dataset;

export const button = {
  font: "inherit",
  color: "inherit",
  borderWidth: 0,
  cursor: "pointer",
  textAlign: "start",
  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
} as const;

export function AddLayer({ chain, nav }: { chain: Chain; nav: Nav }) {
  const [open, setOpen] = useState(false);
  const picks = PICKS.filter((p) => !chain.steps.some((s) => same(s.measure, p.measure)) && joins(chain, p.measure));
  const add = (p: (typeof PICKS)[number]) => {
    setOpen(false);
    nav({ chain: addStep(chain, { measure: p.measure, norm: "d", keep: p.keep }) }, { push: true });
  };
  return (
    <div {...stylex.props(l.add)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        {...stylex.props(l.addBtn, open && l.addOpen)}
      >
        {msg.ch_add_layer()}
        {/* The chevron says the button opens a list, and turns over while it is open. */}
        <svg viewBox="0 0 10 6" aria-hidden="true" {...stylex.props(l.chev, open && l.chevOpen)}>
          <path
            d="M1 1l4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open ? (
        <div {...stylex.props(l.tray)}>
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
        </div>
      ) : null}
    </div>
  );
}

const l = stylex.create({
  add: { paddingTop: "8px", paddingBottom: "14px" },
  addBtn: {
    ...button,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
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
  // Open: the button reads as pressed, and the list sits in a tray under it.
  addOpen: {
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.raise } },
  },
  chev: {
    display: "inline-block",
    width: "0.7em",
    height: "0.45em",
    marginInlineStart: "8px",
    verticalAlign: "middle",
    transitionProperty: "transform",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
  },
  chevOpen: { transform: "rotate(180deg)" },
  tray: {
    marginTop: "8px",
    padding: "8px",
    backgroundColor: color.well,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.radiusMd,
  },
  picks: { display: "flex", flexWrap: "wrap", gap: "6px" },
  pick: {
    ...button,
    backgroundColor: { default: color.panel, [media.hover]: { default: color.panel, ":hover": color.raise } },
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
});
