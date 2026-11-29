// Draws a Card as a 1200x630 PNG: satori lays it out as SVG, resvg rasterizes it. Colors come from
// palettes.json (C6), the same file the map and posters read; the type is Inter, as in the app.
import satori, { init as initSatori } from "satori/standalone";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import palettes from "@bludhaven/ui/palettes.json";
import type { Card } from "./card";

export const WIDTH = 1200;
export const HEIGHT = 630;
const INNER = WIDTH - 144;

const P = palettes.dark;
const C = {
  bg: P.water,
  land: P.land,
  fg: P.chart.fg,
  fg2: P.chart.fg2,
  fg3: P.chart.fg3,
  rule: P.chart.rule,
  rule2: P.chart.rule2,
};

type Node = {
  type: string;
  props: { style?: Record<string, unknown>; children?: unknown };
};
const el = (
  type: string,
  style: Record<string, unknown>,
  children?: unknown,
): Node => ({ type, props: { style, children } });

function chart(c: NonNullable<Card["chart"]>) {
  const ramp = c.ramp === "count" ? P.count : P.amount;
  const vals = c.values;
  const max = Math.max(1, ...vals.map((v) => v ?? 0));
  const min =
    c.ramp === "amount"
      ? Math.min(...vals.filter((v): v is number => v != null)) * 0.8
      : 0;
  const H = 96;
  const bars = vals.map((v) => {
    const h =
      v == null
        ? 2
        : Math.max(3, Math.round(((v - min) / (max - min || 1)) * H));
    const shade =
      v == null
        ? P.noData
        : ramp[
            Math.min(
              ramp.length - 1,
              2 +
                Math.round(((v - min) / (max - min || 1)) * (ramp.length - 3)),
            )
          ];
    return el("div", { flex: 1, height: h, backgroundColor: shade });
  });
  return el(
    "div",
    { display: "flex", flexDirection: "column", width: 400, gap: 12 },
    [
      el(
        "div",
        {
          display: "flex",
          alignItems: "flex-end",
          gap: 4,
          height: H,
          borderBottom: `1px solid ${C.rule2}`,
        },
        bars,
      ),
      el("div", { fontSize: 19, color: C.fg3 }, c.caption),
    ],
  );
}

export function cardTree(card: Card): Node {
  const long = card.title.length > 34;
  // The frame holds no padding: satori adds padding to a fixed height, so the margins sit on an inner box.
  return el(
    "div",
    {
      width: WIDTH,
      height: HEIGHT,
      display: "flex",
      backgroundColor: C.bg,
      color: C.fg,
      fontFamily: "Inter",
    },
    [
      el(
        "div",
        {
          width: INNER,
          height: HEIGHT - 112,
          margin: "56px 72px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        },
        [
          el("div", { display: "flex", flexDirection: "column" }, [
            el(
              "div",
              {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: INNER,
              },
              [
                el(
                  "div",
                  {
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    fontSize: 26,
                    fontWeight: 600,
                  },
                  [
                    el("div", {
                      width: 14,
                      height: 14,
                      backgroundColor: C.fg,
                      boxShadow: `5px 5px 0 ${C.fg3}`,
                    }),
                    "bludhaven",
                  ],
                ),
                el(
                  "div",
                  {
                    fontSize: 22,
                    color: C.fg3,
                    letterSpacing: 1.5,
                    textTransform: "uppercase",
                  },
                  card.kicker,
                ),
              ],
            ),
            el(
              "div",
              {
                display: "flex",
                flexDirection: "column",
                marginTop: 64,
                gap: 16,
                maxWidth: 1000,
              },
              [
                el(
                  "div",
                  {
                    fontSize: long ? 60 : 76,
                    fontWeight: 600,
                    letterSpacing: -2,
                    lineHeight: 1.04,
                    lineClamp: 2,
                    display: "block",
                  },
                  card.title,
                ),
                el(
                  "div",
                  {
                    fontSize: 30,
                    color: C.fg2,
                    lineHeight: 1.3,
                    lineClamp: 2,
                    display: "block",
                  },
                  card.where,
                ),
              ],
            ),
          ]),
          el(
            "div",
            {
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              width: INNER,
              flexShrink: 0,
              borderTop: card.stats.length ? `1px solid ${C.rule}` : "none",
              paddingTop: 28,
            },
            [
              el(
                "div",
                { display: "flex", gap: 48 },
                card.stats.map((s) =>
                  el(
                    "div",
                    {
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      width: 170,
                    },
                    [
                      el(
                        "div",
                        { fontSize: 48, fontWeight: 600, letterSpacing: -1 },
                        s.value,
                      ),
                      el(
                        "div",
                        { fontSize: 19, color: C.fg3, lineHeight: 1.3 },
                        s.label,
                      ),
                    ],
                  ),
                ),
              ),
              card.chart ? chart(card.chart) : el("div", {}),
            ],
          ),
        ],
      ),
    ],
  );
}

let ready: Promise<void> | undefined;

/** Fonts and the two wasm modules, passed in so the Worker and Bun can each load them their own way. */
export interface Assets {
  layout: WebAssembly.Module | BufferSource;
  resvg: WebAssembly.Module | BufferSource;
  regular: ArrayBuffer;
  semibold: ArrayBuffer;
}

export async function renderPng(card: Card, a: Assets): Promise<Uint8Array> {
  ready ??= Promise.all([
    initSatori(a.layout as never),
    initWasm(a.resvg as never),
  ]).then(() => undefined);
  await ready;
  const svg = await satori(cardTree(card) as never, {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: "Inter", data: a.regular, weight: 400, style: "normal" },
      { name: "Inter", data: a.semibold, weight: 600, style: "normal" },
    ],
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } })
    .render()
    .asPng();
}
