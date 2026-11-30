// bun apps/og/scripts/render.ts [out.png]: draws the default share card (apps/web/public/og/default.png),
// the one every page falls back to when the image Worker is not bound. Also a quick way to look at the
// renderer locally: pass a JSON card on stdin with --card.
import { resolve } from "node:path";
import { DEFAULT_CARD, type Card } from "../src/card";
import { renderPng } from "../src/render";

const here = resolve(import.meta.dir, "..");
const file = (p: string) => Bun.file(resolve(here, p)).arrayBuffer();
export const assets = async () => ({
  layout: new Uint8Array(await file("node_modules/satori/yoga.wasm")),
  resvg: new Uint8Array(await file("node_modules/@resvg/resvg-wasm/index_bg.wasm")),
  regular: await file("fonts/inter-400.woff"),
  semibold: await file("fonts/inter-600.woff"),
  mono: await file("fonts/plex-mono-400.woff"),
  monoMedium: await file("fonts/plex-mono-500.woff"),
});

if (import.meta.main) {
  const card: Card = process.argv.includes("--card") ? JSON.parse(await Bun.stdin.text()) : DEFAULT_CARD;
  const out = process.argv.slice(2).find((a: string) => a.endsWith(".png")) ?? resolve(here, "../web/public/og/default.png");
  await Bun.write(out, await renderPng(card, await assets()));
  console.log(`og: wrote ${out}`);
}
