// A menu section of short choices (years) as a grid of tiles: the choice in force is solid, the one
// under the pointer or the keys is lit. Keys and picking stay with the menu that holds it (LensBar Menu).
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Item } from "./LensBar";

/** Tiles in a row; up and down in the menu move this many. */
export const GRID_COLS = 4;

/** `first`: the menu-wide index of the first tile, for the lit one. */
export function Tiles({
  items,
  first,
  active,
  setActive,
  pick,
}: {
  items: Item[];
  first: number;
  active: number;
  setActive: (i: number) => void;
  pick: (it: Item) => void;
}) {
  return (
    <div {...stylex.props(s.grid)}>
      {items.map((it, i) => (
        <button
          key={it.key}
          type="button"
          role="menuitemradio"
          aria-checked={!!it.on}
          tabIndex={-1}
          onMouseEnter={() => setActive(first + i)}
          onClick={() => pick(it)}
          {...stylex.props(s.tile, first + i === active && s.lit, it.on === true && s.on)}
        >
          <span {...stylex.props(s.label)}>{it.label}</span>
          {it.sub == null ? null : <span {...stylex.props(s.sub, it.on === true && s.subOn)}>{it.sub}</span>}
        </button>
      ))}
    </div>
  );
}

const s = stylex.create({
  grid: { display: "grid", gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)`, gap: space.s1, padding: space.s1 },
  tile: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    minHeight: space.s8,
    paddingBlock: space.s1,
    borderWidth: 0,
    borderRadius: shape.radiusSm,
    backgroundColor: "transparent",
    color: color.fg2,
    fontSize: t.md,
    fontVariantNumeric: "tabular-nums",
    cursor: "pointer",
    outline: "none",
    transitionProperty: "background-color, color, transform",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    transform: { default: null, ":active": `scale(${motion.pressScale})` },
  },
  lit: { backgroundColor: color.select, color: color.fg },
  on: { backgroundColor: color.solid, color: color.onSolid, fontWeight: t.w500 },
  label: { lineHeight: 1.2 },
  sub: { fontSize: t.xs, color: color.fg3, lineHeight: 1.2 },
  subOn: { color: color.onSolid, opacity: 0.8 },
});
