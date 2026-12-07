// The stack's plates: one small tilted map of every area per layer, stacked so a stacked search
// reads as layers laid on each other. A plate lights the areas still in the set after its layer and
// marks the ones that layer took out; the start plate shows every area the stack begins from. The
// shapes come from the same tiles the map draws (lib/placeShapes), so no file is added.
import { useId, useMemo } from "react";
import * as stylex from "@stylexjs/stylex";
import { ink } from "@bludhaven/ui/tokens/ink";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import type { ChainGrain } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { useAsync } from "../../lib/data";
import { placeShapes, type Shapes } from "../../lib/placeShapes";

/** How an area paints on one plate. */
export type PlateCls = "lit" | "gone" | "base" | "off";

type Box = [number, number, number, number];

const TILES: Record<ChainGrain, string> = { zip: "zip-2020", nta: "nta-2020", tract: "tract-2020" };

const boxOf = (b: readonly number[] | undefined): Box | undefined => {
  const [w, so, e, n] = b ?? [];
  return w === undefined || so === undefined || e === undefined || n === undefined ? undefined : [w, so, e, n];
};

/** The areas' outlines at the stack's level, over its borough or the city. */
export function usePlateShapes(boot: Boot, out: { grain: ChainGrain; rows: { id: string }[] } | undefined, box?: Box) {
  const grain = out?.grain;
  const ids = useMemo(() => out?.rows.map((x) => x.id) ?? [], [out]);
  const tiles = grain ? boot.datasets.geo?.tiles?.[TILES[grain]] : undefined;
  const at = box ?? boxOf(tiles?.bounds);
  return useAsync(tiles && at && ids.length ? () => placeShapes(tiles, at, new Set(ids), 200) : null, [
    grain,
    ids.length,
    at?.join(),
  ]).data;
}

/** Each tile's areas joined into one path per paint: four paths a plate, however many areas. */
function pathsOf(shapes: Shapes, cls: (id: string) => PlateCls) {
  const by = shapes.clips.map(() => ({ lit: "", gone: "", base: "", off: "" }));
  for (const p of shapes.parts) {
    const c = by[p.clip];
    if (c) c[cls(p.id)] += p.d;
  }
  return by;
}

export function Plate({
  shapes,
  cls,
  top,
  up,
  k,
}: {
  shapes: Shapes | null | undefined;
  cls: (id: string) => PlateCls;
  /** The newest layer: what the map shows. */
  top: boolean;
  /** The layer the list sorts by sits a little higher. */
  up: boolean;
  /** Its place from the base, for the drop-in's stagger. */
  k: number;
}) {
  const uid = useId().replace(/:/g, "");
  const side = Math.max(shapes?.w ?? 200, shapes?.h ?? 200);
  return (
    <span aria-hidden="true" {...stylex.props(p.cell)}>
      <span {...stylex.props(p.plate)} style={{ animationDelay: `calc(${k} * 3 * ${motion.stagger})` }}>
        <span {...stylex.props(p.lift, up && p.up)}>
          <span {...stylex.props(p.slab, p.slab2, top && p.slabTop)} />
          <span {...stylex.props(p.slab, p.slab1, top && p.slabTop)} />
          <span {...stylex.props(p.face, top && p.faceTop)}>
            {shapes ? (
              <svg viewBox={`0 0 ${side} ${side}`} {...stylex.props(p.svg)}>
                <defs>
                  {shapes.clips.map((c, i) => (
                    <clipPath key={i} id={`${uid}c${i}`}>
                      <rect x={c.x} y={c.y} width={c.s} height={c.s} />
                    </clipPath>
                  ))}
                </defs>
                {pathsOf(shapes, cls).map((c, i) => (
                  <g key={i} clipPath={`url(#${uid}c${i})`}>
                    <path d={c.off} {...stylex.props(p.off)} />
                    <path d={c.base} {...stylex.props(p.base)} style={{ fill: ink.count[2] }} />
                    <path d={c.gone} {...stylex.props(p.gone)} />
                    <path
                      d={c.lit}
                      {...stylex.props(p.lit, top && p.litTop)}
                      style={top ? undefined : { fill: ink.count[4], stroke: ink.count[6] }}
                    />
                  </g>
                ))}
              </svg>
            ) : null}
          </span>
        </span>
      </span>
    </span>
  );
}

const TILT = "rotateX(58deg) rotateZ(-45deg)";

const drop = stylex.keyframes({
  from: { opacity: 0, transform: `translateY(-36px) ${TILT}` },
  to: { opacity: 1, transform: TILT },
});

const p = stylex.create({
  cell: {
    position: "relative",
    display: "block",
    alignSelf: "stretch",
    width: { default: "150px", [media.phone]: "92px" },
    "--ps": { default: "104px", [media.phone]: "64px" },
  },
  plate: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: "var(--ps)",
    height: "var(--ps)",
    marginTop: "calc(var(--ps) / -2)",
    marginLeft: "calc(var(--ps) / -2)",
    transformStyle: "preserve-3d",
    transform: TILT,
    animationName: drop,
    animationDuration: motion.sheet,
    animationTimingFunction: motion.easeOut,
    animationFillMode: "both",
  },
  lift: {
    position: "absolute",
    inset: 0,
    transformStyle: "preserve-3d",
    transitionProperty: "transform",
    transitionDuration: motion.relief,
    transitionTimingFunction: motion.easeOut,
  },
  up: { transform: "translateZ(8px)" },
  slab: {
    position: "absolute",
    inset: 0,
    borderRadius: "10%",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    backgroundColor: color.well,
  },
  slab1: { transform: "translateZ(-3px)", backgroundColor: color.raise },
  slab2: { transform: "translateZ(-6px)" },
  slabTop: { borderColor: color.ice, opacity: 0.55 },
  face: {
    position: "absolute",
    inset: 0,
    overflow: "hidden",
    borderRadius: "10%",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    backgroundColor: color.panel,
  },
  faceTop: { borderColor: color.ice, boxShadow: `0 0 18px ${color.ice}` },
  svg: { display: "block", width: "100%", height: "100%" },
  off: { fill: color.raise, stroke: color.rule, strokeWidth: 0.4 },
  base: { stroke: color.rule2, strokeWidth: 0.4 },
  gone: { fill: "none", stroke: color.typical, strokeWidth: 0.8, strokeOpacity: 0.8 },
  lit: { strokeWidth: 0.4 },
  litTop: { fill: color.ice, stroke: color.fg },
});
