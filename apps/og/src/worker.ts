// The share-image Worker: /og/b/{BBL}.png, /og/t/{GEOID}.png, /og/n/{NTA}.png, /og/z/{ZIP}.png,
// and /og/c/{BBL}-{BBL}.png for homes compared (two to four).
// It reads the same published files as the page (the web app's loaders, on its own R2 binding),
// turns them into a Card and draws it. Kept apart from the app Worker so satori and resvg (about
// 1.8 MB gzipped, most of it wasm) never touch the app's cold start. Workers Cache sits in front (wrangler "cache").
import layout from "satori/yoga.wasm";
import resvg from "@resvg/resvg-wasm/index_bg.wasm";
import regular from "../fonts/hanken-400.woff";
import medium from "../fonts/hanken-500.woff";
import semibold from "../fonts/hanken-600.woff";
import { isBbl } from "@bludhaven/schema/building";
import { setPubOrigin } from "../../web/src/lib/pub.server";
import { loadBuilding, loadPlace } from "../../web/src/features/dossier/data.server";
import { buildingCard, compareCard, placeCard, type Card } from "./card";
import { renderPng } from "./render";

const ROUTE = /^\/og\/(b|t|n|z)\/([A-Za-z0-9]{2,11})\.png$/;
const VALID = { b: isBbl, t: (s: string) => /^\d{11}$/.test(s), n: (s: string) => /^[A-Z]{2}\d{2,4}$/.test(s), z: (s: string) => /^\d{5}$/.test(s) };
const KIND = { t: "tract", n: "nta", z: "zip" } as const;
const COMPARE = /^\/og\/c\/(\d{10}(?:-\d{10}){1,3})\.png$/;

/** Homes compared: every lot must load, or the default card stands in. */
async function compareCardFor(path: string): Promise<Card | undefined> {
  const ids = COMPARE.exec(path)?.[1]?.split("-") ?? [];
  if (ids.length < 2 || new Set(ids).size !== ids.length || !ids.every(isBbl)) return undefined;
  const vs = await Promise.all(ids.map((id) => loadBuilding(id)));
  return vs.every((v) => !("missing" in v)) ? compareCard(vs as Exclude<(typeof vs)[number], { missing: unknown }>[]) : undefined;
}

async function cardFor(kind: keyof typeof VALID, id: string): Promise<Card | undefined> {
  if (kind === "b") {
    const v = await loadBuilding(id);
    return "missing" in v ? undefined : buildingCard(v);
  }
  const v = await loadPlace(KIND[kind], id);
  return "missing" in v ? undefined : placeCard(v);
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    const { origin, pathname: path } = new URL(req.url);
    // Published files come from this data center's cache when the app has already read them.
    setPubOrigin(origin);
    const m = ROUTE.exec(path);
    const kind = m?.[1] as keyof typeof VALID | undefined;
    const id = m?.[2];
    const card = kind && id && VALID[kind](id) ? await cardFor(kind, id) : await compareCardFor(path);
    // Anything unknown gets the default card, so a share preview never breaks.
    if (!card) return Response.redirect(new URL("/og/default.png", req.url).href, 302);
    const png = await renderPng(card, { layout, resvg, regular, medium, semibold });
    return new Response(png as Uint8Array<ArrayBuffer>, {
      headers: {
        "content-type": "image/png",
        // A day in browsers and a week at the edge; data refreshes daily at most.
        "cache-control": "public, max-age=86400, s-maxage=604800",
      },
    });
  },
};
