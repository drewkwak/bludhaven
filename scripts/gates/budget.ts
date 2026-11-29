// G15 performance budget: what each route's first view downloads, compressed, against
// scripts/gates/budgets.json. Runs after `bun run build` (CI step "G15 budgets"); no network.
//
// A route's first view is the entry, the root and route preloads from TanStack Start's manifest,
// and every chunk those import statically (dynamic import() is lazy and not counted), plus the
// stylesheet and the font the page preloads. Sizes are gzip -9, the number the plans quote;
// Cloudflare serves brotli or zstd, which are smaller.
import { gzipSync } from "node:zlib";
import { Glob } from "bun";
import { staticImports } from "./imports";

const WEB = "apps/web/dist";
const KB = 1024;
type Budget = { js: number; css: number; font: number; total: number };
const budgets = (await Bun.file("scripts/gates/budgets.json").json()) as {
  routes: Record<string, Budget>;
  lazyChunk: number;
};

const gz = new Map<string, number>();
const size = async (asset: string) => {
  let n = gz.get(asset);
  if (n == null) {
    n = gzipSync(new Uint8Array(await Bun.file(`${WEB}/client${asset}`).arrayBuffer()), { level: 9 }).length;
    gz.set(asset, n);
  }
  return n;
};

async function closure(start: string[]): Promise<string[]> {
  const seen = new Set<string>();
  const todo = [...start];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const code = await Bun.file(`${WEB}/client${f}`).text();
    for (const f2 of staticImports(code)) todo.push(`/assets/${f2}`);
  }
  return [...seen];
}

const manifestFile = [...new Glob("assets/_tanstack-start-manifest*.js").scanSync(`${WEB}/server`)][0];
if (!manifestFile) {
  console.log(`G15: no build in ${WEB}. Run \`bun run build\` first.`);
  process.exit(1);
}
const { tsrStartManifest } = (await import(`${process.cwd()}/${WEB}/server/${manifestFile}`)) as {
  tsrStartManifest: () => { routes: Record<string, { preloads?: string[] }> };
};
const routes = tsrStartManifest().routes;
const css = [...new Glob("assets/app-*.css").scanSync(`${WEB}/client`)].map((f) => `/${f}`);
const fonts = [...new Glob("assets/*.woff2").scanSync(`${WEB}/client`)].map((f) => `/${f}`);

const rows: string[] = [];
let failed = 0;
const fmt = (n: number) => (n / KB).toFixed(1);
for (const [route, b] of Object.entries(budgets.routes)) {
  if (!routes[route]) {
    console.log(`G15: ${route} is in budgets.json but not in the route manifest.`);
    failed++;
    continue;
  }
  const js = await closure([...(routes.__root__?.preloads ?? []), ...(routes[route]!.preloads ?? [])]);
  const got = {
    js: (await Promise.all(js.map(size))).reduce((a, n) => a + n, 0),
    css: (await Promise.all(css.map(size))).reduce((a, n) => a + n, 0),
    font: (await Promise.all(fonts.map(size))).reduce((a, n) => a + n, 0),
  };
  const total = got.js + got.css + got.font;
  const over = (["js", "css", "font"] as const).filter((k) => got[k] > b[k] * KB);
  if (total > b.total * KB) over.push("total" as never);
  if (over.length) failed++;
  rows.push(
    `| ${over.length ? "FAIL" : "ok"} | \`${route}\` | ${fmt(got.js)} / ${b.js} | ${fmt(got.css)} / ${b.css} | ${fmt(got.font)} / ${b.font} | ${fmt(total)} / ${b.total} | ${js.length} |`,
  );
}

// Lazy chunks (the map, the table, details): each one stays under the cap.
const lazy: string[] = [];
for (const f of new Glob("assets/*.js").scanSync(`${WEB}/client`)) {
  const n = await size(`/${f}`);
  if (n > budgets.lazyChunk * KB) {
    lazy.push(`${f}: ${fmt(n)} KB > ${budgets.lazyChunk} KB`);
    failed++;
  }
}

const table = [
  "| | Route | JS (KB gz / budget) | CSS | Font | Total | Chunks |",
  "|---|---|---|---|---|---|---|",
  ...rows,
].join("\n");
console.log(table);
if (lazy.length) console.log(`\nChunks over the ${budgets.lazyChunk} KB cap:\n${lazy.join("\n")}`);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) await Bun.write(summary, `${await Bun.file(summary).text().catch(() => "")}\n### G15 first-view budgets\n\n${table}\n`);
if (failed) {
  console.log(`\nG15: ${failed} over budget. Cut the bytes, or raise scripts/gates/budgets.json in the same PR and say why.`);
  process.exit(1);
}
console.log("\nG15 budgets: ok");
