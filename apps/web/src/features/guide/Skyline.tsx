// The Skyline (ADR 0027): beside the guide, the city tilts back and each ZIP code rises as a
// column of light as tall as its 311 requests this year. The map picture is the same one the
// first view already draws (neutral), so the only extra cost is one small cube. The columns rise
// once, busiest first; with reduced motion they are simply there. The busiest ZIPs are listed,
// and each one asks its question.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { MOTION_MS } from "@bludhaven/ui/tokens/motion.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { RUN_EVENT } from "../brief/Brief";
import { offsetOf } from "../poster/geometry";
import { loadSkyline } from "./skylineData";

/** The tallest column, in CSS pixels before the tilt. */
const TALL = 300;
const ROWS = 6;
const fmt = (n: number) => n.toLocaleString("en-US");

export function Skyline({
  boot,
  places,
  center,
  zoom,
  children,
}: {
  boot: Boot;
  places: Places | undefined;
  center: readonly [number, number];
  zoom: number;
  children: ReactNode;
}) {
  const data = useAsync(places ? () => loadSkyline(boot.root, boot.datasets, places) : null, [!!places]).data;
  const plane = useRef<HTMLDivElement>(null);
  const max = data?.columns[0]?.count ?? 1;

  // One entrance: the city tilts back, then the columns rise, busiest first.
  useEffect(() => {
    const el = plane.current;
    if (!el || !data || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate([{ transform: "rotateX(0deg) rotateZ(0deg) scale(0.9)" }, { transform: TILT }], {
      duration: MOTION_MS.city,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      fill: "backwards",
    });
    const beams = el.querySelectorAll<HTMLElement>("[data-beam]");
    beams.forEach((b, i) =>
      b.animate([{ transform: "rotateX(-90deg) scaleY(0)" }, { transform: "rotateX(-90deg) scaleY(1)" }], {
        duration: MOTION_MS.rise,
        delay: MOTION_MS.city * 0.6 + (i / beams.length) * MOTION_MS.rise,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "backwards",
      }),
    );
  }, [data]);

  const ask = (zip: string) => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: `311 complaints in ${zip}` }));
  const when = data ? (data.through ? `Jan 1 to ${data.through}, ${data.year}` : String(data.year)) : "";

  return (
    <div {...stylex.props(s.scene)} aria-hidden={data ? undefined : true}>
      <div ref={plane} {...stylex.props(s.plane)}>
        <div {...stylex.props(s.ground)}>{children}</div>
        {data?.columns.map((c) => {
          const [dx, dy] = offsetOf(c.lon, c.lat, center, zoom);
          const k = c.count / max;
          return (
            <span
              key={c.zip}
              {...stylex.props(s.col)}
              style={{ left: `calc(50% + ${dx}px)`, top: `calc(50% + ${dy}px)` }}
            >
              <i {...stylex.props(s.foot)} style={{ opacity: 0.25 + 0.5 * k }} />
              <i
                data-beam=""
                {...stylex.props(s.beam)}
                style={{ height: `${Math.max(4, Math.round(k * TALL))}px`, opacity: 0.35 + 0.65 * k }}
              />
            </span>
          );
        })}
      </div>

      <i aria-hidden="true" {...stylex.props(s.br, s.tl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.tr)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.bl)} />
      <i aria-hidden="true" {...stylex.props(s.br, s.brr)} />

      {data ? (
        <>
          <p {...stylex.props(s.cap)}>311 requests by ZIP code · {when}</p>
          <section aria-label="311 requests this year" {...stylex.props(s.read)}>
            <h2 {...stylex.props(s.readK)}>City-wide this year</h2>
            <p {...stylex.props(s.readV)}>{fmt(data.total)}</p>
            <p {...stylex.props(s.readS)}>
              311 requests in {data.columns.length} ZIP codes. Column height is the count.
            </p>
            <ol {...stylex.props(s.list)}>
              {data.columns.slice(0, ROWS).map((c) => (
                <li key={c.zip}>
                  <button
                    type="button"
                    onClick={() => ask(c.zip)}
                    {...stylex.props(s.row)}
                    title={`311 complaints in ${c.zip}`}
                  >
                    <span {...stylex.props(s.zip)}>{c.zip}</span>
                    <span {...stylex.props(s.near)}>{c.near}</span>
                    <span {...stylex.props(s.bar)}>
                      <i {...stylex.props(s.fill)} style={{ width: `${(c.count / max) * 100}%` }} />
                    </span>
                    <span {...stylex.props(s.n)}>{fmt(c.count)}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : null}
    </div>
  );
}

const TILT = "rotateX(56deg) rotateZ(-24deg) scale(0.9)";

const s = stylex.create({
  scene: {
    position: "absolute",
    inset: 0,
    overflow: "hidden",
    perspective: "1400px",
    backgroundColor: color.void,
    zIndex: 1,
  },
  plane: { position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: TILT, transformOrigin: "50% 55%" },
  ground: {
    position: "absolute",
    inset: 0,
    // The neutral picture, recolored toward ice and faded at its edges so the tilt has no hard border.
    filter: "sepia(1) hue-rotate(165deg) saturate(1.4) brightness(0.85)",
    maskImage: "radial-gradient(closest-side, black 70%, transparent)",
  },
  col: { position: "absolute", width: 0, height: 0, transformStyle: "preserve-3d" },
  foot: {
    position: "absolute",
    left: "-3px",
    top: "-3px",
    width: "6px",
    height: "6px",
    borderRadius: "50%",
    backgroundColor: color.ice,
    boxShadow: `0 0 8px ${color.ice}`,
  },
  beam: {
    position: "absolute",
    left: "-1px",
    bottom: 0,
    width: "2px",
    transformOrigin: "bottom center",
    transform: "rotateX(-90deg)",
    backgroundImage: `linear-gradient(to top, transparent, ${color.ice})`,
    boxShadow: `0 0 6px ${color.ice}`,
  },
  br: {
    position: "absolute",
    width: "14px",
    height: "14px",
    borderColor: color.ice,
    borderStyle: "solid",
    borderWidth: 0,
    opacity: 0.55,
    zIndex: 2,
  },
  tl: { left: space.s5, top: space.s5, borderLeftWidth: "1px", borderTopWidth: "1px" },
  tr: { right: space.s5, top: space.s5, borderRightWidth: "1px", borderTopWidth: "1px" },
  bl: { left: space.s5, bottom: space.s5, borderLeftWidth: "1px", borderBottomWidth: "1px" },
  brr: { right: space.s5, bottom: space.s5, borderRightWidth: "1px", borderBottomWidth: "1px" },
  cap: {
    position: "absolute",
    left: `calc(${space.s5} + ${space.s6})`,
    top: space.s5,
    margin: 0,
    zIndex: 2,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  read: {
    position: "absolute",
    right: space.s8,
    top: space.s8,
    width: "18.5rem",
    zIndex: 2,
    paddingBlock: space.s3,
    paddingInline: space.s4,
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
  },
  readK: {
    margin: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  readV: {
    margin: 0,
    marginTop: space.s1,
    fontSize: t.xl,
    fontWeight: t.w500,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
  readS: { margin: 0, fontSize: t.sm, color: color.fg3 },
  list: {
    listStyle: "none",
    margin: 0,
    marginTop: space.s3,
    padding: 0,
    paddingTop: space.s2,
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "3rem minmax(0,1fr) 2.5rem 3.5rem",
    alignItems: "center",
    columnGap: space.s2,
    width: "100%",
    minHeight: "28px",
    padding: 0,
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    backgroundColor: { default: "transparent", ":hover": color.raise },
    borderWidth: 0,
    cursor: "pointer",
    textAlign: "start",
    fontVariantNumeric: "tabular-nums",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  zip: { color: color.fg3 },
  near: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  bar: { position: "relative", height: "3px", backgroundColor: color.rule2 },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: color.ice },
  n: { textAlign: "end" },
});
