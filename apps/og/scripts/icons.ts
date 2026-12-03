// bun apps/og/scripts/icons.ts: draws the Pier icons into apps/web/public from the shared logo
// geometry (packages/ui brand) and the dark palette: the SVG favicon, a 32px favicon.ico for older
// browsers, the iOS home-screen icon and the web manifest's icons. Run it when the logo changes.
import { resolve } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import palettes from "@bludhaven/ui/palettes.json";
import { BRAND_NAME, MARK } from "@bludhaven/ui/brand";

const here = resolve(import.meta.dir, "..");
const pub = resolve(here, "../web/public");
const P = palettes.dark;

/** The mark on the water color. `inset` is the margin in mark units; `round` the tile's corner radius. */
function icon(inset: number, round: number): string {
  const size = 32 + inset * 2;
  const { fg, deep, ice } = MARK.paths;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-inset} ${-inset} ${size} ${size}">` +
    `<rect x="${-inset}" y="${-inset}" width="${size}" height="${size}" rx="${round}" fill="${P.water}"/>` +
    `<path d="${fg}" fill="${P.chart.fg}"/><path d="${deep}" fill="${P.withinMarginDot}"/><path d="${ice}" fill="${P.overlay}"/></svg>`
  );
}

await initWasm(await Bun.file(resolve(here, "node_modules/@resvg/resvg-wasm/index_bg.wasm")).arrayBuffer());
const png = (svg: string, px: number) => new Resvg(svg, { fitTo: { mode: "width", value: px } }).render().asPng();

/** An .ico holding one PNG image, which every browser since IE11 reads. */
function ico(image: Uint8Array, px: number): Uint8Array {
  const head = new DataView(new ArrayBuffer(22));
  head.setUint16(2, 1, true); // type: icon
  head.setUint16(4, 1, true); // one image
  head.setUint8(6, px);
  head.setUint8(7, px);
  head.setUint16(10, 1, true); // planes
  head.setUint16(12, 32, true); // bits per pixel
  head.setUint32(14, image.length, true);
  head.setUint32(18, 22, true); // offset of the image
  const out = new Uint8Array(22 + image.length);
  out.set(new Uint8Array(head.buffer), 0);
  out.set(image, 22);
  return out;
}

const tab = icon(1, 6); // browser tabs: a rounded tile, the mark nearly edge to edge
const home = icon(7, 0); // home screens: the platform rounds the corners, so the tile is square
await Bun.write(resolve(pub, "favicon.svg"), `${tab}\n`);
await Bun.write(resolve(pub, "favicon.ico"), ico(png(tab, 32), 32));
await Bun.write(resolve(pub, "apple-touch-icon.png"), png(home, 180));
await Bun.write(resolve(pub, "icon-192.png"), png(home, 192));
await Bun.write(resolve(pub, "icon-512.png"), png(home, 512));
await Bun.write(
  resolve(pub, "site.webmanifest"),
  `${JSON.stringify(
    {
      name: BRAND_NAME,
      short_name: BRAND_NAME,
      start_url: "/",
      display: "standalone",
      background_color: P.water,
      theme_color: P.water,
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        // The mark sits inside the central 80% circle, so Android's masks (circle, squircle) never clip it.
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  )}\n`,
);
console.log(
  "icons: wrote favicon.svg, favicon.ico, apple-touch-icon.png, icon-192.png, icon-512.png, site.webmanifest",
);
