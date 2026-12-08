// Finds the slowest page and the slowest endpoint of a deployment, by real latency from outside.
//
//   bun scripts/perf/bench.ts <origin> [--n 6] [--repeat 8] [--only b,biz] [--json out.json]
//
// For every page kind (start page, building, business, landlord, neighborhood, tract, zip, story,
// the static pages) and every GET endpoint the pages call (address search, locate, the server-drawn
// maps, the data manifest, sitemaps), it measures two things:
// - first: n different URLs of that kind, each opened once, in a fresh order. A visitor opening a
//   page nobody near them opened lately; nothing about that page is in memory or a cache yet.
// - repeat: the first of those URLs opened `repeat` more times in a row. A page that is in memory.
// Each request records time to first byte, time to the last byte and the size, and reads
// Server-Timing for whether the isolate had just started and how long the app said it worked.
// The page and endpoint lists come from the deployment's own sitemaps and from the images and
// links in its pages, so nothing is tuned to a fixed URL. Run it against staging or a preview;
// against production it sends the internal User-Agent and keeps n small.
const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.log("usage: bun scripts/perf/bench.ts <origin> [--n 6] [--repeat 8] [--only kinds] [--json file]");
  process.exit(2);
}
const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? (process.argv[i + 1] ?? d) : d;
};
const prod = /pier\.nyc/.test(base);
const N = Math.min(prod ? 3 : 40, Number(arg("n", "6")));
const REPEAT = Math.min(prod ? 3 : 20, Number(arg("repeat", "8")));
const only = arg("only", "").split(",").filter(Boolean);
const UA = "Mozilla/5.0 (compatible; PierInternal bench)";

interface Sample {
  url: string;
  status: number;
  ttfb: number;
  total: number;
  bytes: number;
  /** The body with what differs between two builds or two requests taken out (normalized()), for --same. */
  body?: string;
  cold?: boolean;
  app?: number;
  pub?: string;
  /** Server-Timing's three largest and three slowest published-file reads. */
  heavy?: string;
  /** Every file the server read (with --trace): "start ms, size, path" and how long it took. */
  reads?: string[];
}

/**
 * What a page or picture says, without what changes on every request, build or deployment: the CSP
 * nonce, the build's hashed asset names, millisecond timestamps (the router's load times), the
 * deployment's own address and its site-verification tags.
 * Two deployments of the same data that answer alike give the same string.
 */
function normalized(b: ArrayBuffer) {
  return (
    new TextDecoder()
      .decode(b)
      .replace(/<meta name="[\w-]*verification"[^>]*>/g, "")
      // The router's copy of the same tags, and its object numbering, which those tags shift.
      .replace(/,verify:\$R\[\d+\]=\[(?:\$R\[\d+\]=)?\{[^}]*\}(?:,(?:\$R\[\d+\]=)?\{[^}]*\})*\]/g, "")
      .replace(/\$R\[\d+\]/g, "$R")
      .replace(/https?:\/\/[\w.-]+\.workers\.dev|https:\/\/(?:www\.)?pier\.nyc/g, "ORIGIN")
      .replace(/nonce="[^"]*"/g, 'nonce=""')
      .replace(/<meta property="csp-nonce" content="[^"]*"/g, '<meta property="csp-nonce" content=""')
      .replace(/\/assets\/[\w.-]+/g, "/assets/*")
      .replace(/\b1\d{12}\b/g, "T")
  );
}

async function hit(path: string, origin = base): Promise<Sample> {
  const t0 = performance.now();
  try {
    const r = await fetch(`${origin}${path}`, {
      headers: { "user-agent": UA, "accept-encoding": "gzip, br", "x-pier-trace": "1" },
      redirect: "manual",
    });
    const ttfb = performance.now() - t0;
    const body = await r.arrayBuffer();
    const total = performance.now() - t0;
    const st = r.headers.get("server-timing") ?? "";
    const app = /app;dur=([\d.]+)/.exec(st)?.[1];
    return {
      url: path,
      status: r.status,
      ttfb,
      total,
      bytes: body.byteLength,
      body: normalized(body),
      cold: /isolate;desc=cold/.test(st) ? true : undefined,
      app: app ? Number(app) : undefined,
      pub: /pub;dur=[\d.]+;desc="([^"]*)"/.exec(st)?.[1],
      reads: [...st.matchAll(/read;dur=(\d+);desc="([^"]*)"/g)].map((m) => `${m[2] ?? ""} · ${m[1] ?? ""} ms`),
      heavy:
        [/big;desc="([^"]*)"/.exec(st)?.[1], /slow;desc="([^"]*)"/.exec(st)?.[1]].filter(Boolean).join(" | ") ||
        undefined,
    };
  } catch {
    return { url: path, status: 0, ttfb: performance.now() - t0, total: performance.now() - t0, bytes: 0 };
  }
}
const text = async (path: string) => {
  const r = await fetch(`${base}${path}`, { headers: { "user-agent": UA } }).catch(() => null);
  return r?.ok ? r.text() : "";
};

// A seeded shuffle, so a run is reproducible with --seed and different runs pick different pages.
let seed = Number(arg("seed", String(Date.now()))) % 2 ** 31;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const pick = <T>(xs: T[], k: number) => {
  const a = [...new Set(xs)];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = a[i];
    const u = a[j];
    if (t !== undefined && u !== undefined) [a[i], a[j]] = [u, t];
  }
  return a.slice(0, k);
};

// --- Discover URLs -------------------------------------------------------------------------------
const kinds = new Map<string, string[]>();
const add = (kind: string, path: string) => {
  if (only.length && !only.includes(kind)) return;
  kinds.set(kind, [...(kinds.get(kind) ?? []), path]);
};
const kindOf = (path: string) => {
  const m = /^\/(?:es\/)?([a-z-]+)\//.exec(path);
  if (path === "/" || path === "/es/" || path === "/es") return "home";
  if (m?.[1]) return m[1];
  const rest = path.replace(/^\/(?:es\/)?/, "").replace(/\?.*/, "");
  return rest === "" ? "home" : rest;
};

const index = await text("/sitemap.xml");
const maps = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => new URL(m[1] ?? "/", base).pathname)
  .filter((p) => !p.startsWith("/sitemaps/es/"));
for (const m of pick(maps, 40)) {
  const body = await text(m);
  for (const loc of pick(
    [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => new URL(x[1] ?? "/", base).pathname),
    60,
  ))
    add(kindOf(loc), loc);
}
for (const p of ["/", "/compare", "/catalog", "/places", "/stories", "/benefits"]) add(kindOf(p), p);
// Address searches people type, and points across the five boroughs for locate.
for (const q of [
  "350 5th ave",
  "1 centre st",
  "20 w 34th st",
  "100 gold st",
  "1 police plaza",
  "250 broadway",
  "30 rockefeller plaza",
  "200 eastern pkwy",
  "1 main st brooklyn",
  "4 penn plaza",
  "89 e 42nd st",
  "11 wall st",
])
  add("api/search", `/api/v1/search?q=${encodeURIComponent(q)}`);
for (const [lat, lon] of [
  [40.7484, -73.9857],
  [40.6782, -73.9442],
  [40.7282, -73.7949],
  [40.8448, -73.8648],
  [40.5795, -74.1502],
  [40.7128, -74.006],
  [40.6501, -73.9496],
  [40.758, -73.9855],
])
  add("api/locate", `/api/v1/locate?lat=${lat}&lon=${lon}`);
add("pub/manifest", "/pub/manifest.json");
add("sitemap", "/sitemap.xml");
add("ask/status", "/api/v1/ask/status");

// Endpoints the pages call: images drawn by the server (street, place and poster maps, ground).
const pageKinds = [...kinds.keys()].filter((k) => !k.includes("/") && k !== "sitemap");
const links: string[] = [];
const opened = new Set<string>();
for (const k of pageKinds) {
  // Read from the end of the list, and never measured: opening a page here would warm it.
  for (const p of (kinds.get(k) ?? []).slice(k === "b" ? -12 : -4)) {
    if ((kinds.get(k) ?? []).length > N + 4) opened.add(p);
    const html = await text(p);
    for (const m of html.matchAll(/(?:src|href)="(\/(?:streetmap|placemap|poster|ground)\.svg[^"]*)"/g))
      add((m[1] ?? "").slice(1).replace(/\.svg.*/, ".svg"), (m[1] ?? "").replace(/&amp;/g, "&"));
    // Pages not in the sitemaps (noindex: landlord networks, comparisons) are reached by links.
    for (const m of html.matchAll(/href="(\/(?:o\/[0-9a-f]{10}|compare\?[^"]+))"/g))
      links.push((m[1] ?? "").replace(/&amp;/g, "&"));
  }
}
for (const l of links) add(kindOf(l), l);

// --- Measure -------------------------------------------------------------------------------------
const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? NaN) : NaN;
};
interface Row {
  kind: string;
  first: Sample[];
  repeat: Sample[];
}
// --vs <origin>: a second deployment of the same data (a preview beside staging), asked for each
// URL right after the first one, in turns (which goes first alternates), so both see the same
// moment's storage and network: a fair before and after.
const vs = arg("vs", "").replace(/\/$/, "");
const rows: Row[] = [];
const rowsVs: Row[] = [];
let turn = 0;
/** One URL on the first deployment, and on --vs right before or after it. */
async function both(u: string, a: Sample[], b: Sample[]) {
  if (!vs) return void a.push(await hit(u));
  if (turn++ % 2) {
    b.push(await hit(u, vs));
    a.push(await hit(u));
  } else {
    a.push(await hit(u));
    b.push(await hit(u, vs));
  }
}
for (const [kind, urls] of kinds) {
  const chosen = pick(
    urls.filter((u) => !opened.has(u)),
    N,
  );
  const first: Sample[] = [],
    firstVs: Sample[] = [];
  for (const u of chosen) await both(u, first, firstVs);
  const repeat: Sample[] = [],
    repeatVs: Sample[] = [];
  for (let i = 0; i < REPEAT && chosen[0]; i++) await both(chosen[0], repeat, repeatVs);
  rows.push({ kind, first, repeat });
  if (vs) rowsVs.push({ kind, first: firstVs, repeat: repeatVs });
  process.stderr.write(".");
}
process.stderr.write("\n");

const ms = (x: number) => (Number.isFinite(x) ? `${Math.round(x)}`.padStart(6) : "     -");
const isEndpoint = (r: Row) => /\/|\.svg|sitemap/.test(r.kind);
const table = (title: string, rs: Row[]) => {
  console.log(`\n${title}  (ms; first = n different URLs once each, repeat = one URL again)`);
  console.log(
    "kind                 n  first p50  p90   max | repeat p50  p90 | KB p50 | cold | errors | slowest first URL",
  );
  const sorted = [...rs].sort(
    (a, b) =>
      q(
        b.first.map((s) => s.total),
        0.5,
      ) -
      q(
        a.first.map((s) => s.total),
        0.5,
      ),
  );
  for (const r of sorted) {
    const f = r.first.map((s) => s.total),
      rp = r.repeat.map((s) => s.total);
    const bad = [...r.first, ...r.repeat].filter((s) => s.status !== 200 && s.status !== 304);
    const worst = [...r.first].sort((a, b) => b.total - a.total)[0];
    console.log(
      `${r.kind.padEnd(18)} ${String(r.first.length).padStart(3)} ${ms(q(f, 0.5))}${ms(q(f, 0.9))}${ms(Math.max(...f))} | ${ms(q(rp, 0.5))}${ms(q(rp, 0.9))} |` +
        `${String(
          Math.round(
            q(
              r.first.map((s) => s.bytes),
              0.5,
            ) / 1024,
          ),
        ).padStart(7)} | ${String([...r.first, ...r.repeat].filter((s) => s.cold).length).padStart(4)} | ` +
        `${bad.length ? bad.map((s) => s.status).join(",") : "-"}`.padEnd(6) +
        ` | ${worst?.url ?? ""} ${worst?.pub ? `(${worst.pub})` : ""}`,
    );
    if (worst?.heavy) console.log(`${"".padEnd(22)}heaviest reads: ${worst.heavy}`);
  }
  // One URL is not a measurement: a kind ranks only with three or more different URLs.
  return sorted.find((r) => r.first.length >= 3);
};
console.log(`bench ${base}  n=${N} repeat=${REPEAT} seed=${arg("seed", "")}  ${new Date().toISOString()}`);
const p = table(
  "Pages",
  rows.filter((r) => !isEndpoint(r)),
);
const e = table("Endpoints", rows.filter(isEndpoint));
if (vs) {
  console.log(`\n--vs ${vs}`);
  table(
    "Pages",
    rowsVs.filter((r) => !isEndpoint(r)),
  );
  table("Endpoints", rowsVs.filter(isEndpoint));
  console.log(
    `\nBefore (${base}) and after (${vs}), first visits, same URLs in turns: p50 and p90 ms, and how many times faster`,
  );
  for (const r of rows) {
    const o = rowsVs.find((x) => x.kind === r.kind);
    if (!o || r.first.length < 3) continue;
    const t = (xs: Sample[], pc: number) =>
      q(
        xs.map((x) => x.total),
        pc,
      );
    const x = (a: number, b: number) => `${(a / b).toFixed(2)}x`.padStart(7);
    // Each URL's own before/after ratio, then their median: a slow lot is slow on both, so the
    // pair says more than two medians taken apart.
    const after = new Map(o.first.map((y) => [y.url, y.total]));
    const ratios = r.first.flatMap((y) => {
      const b = after.get(y.url);
      return b === undefined ? [] : [y.total / b];
    });
    console.log(
      `  ${r.kind.padEnd(18)} p50 ${ms(t(r.first, 0.5))} -> ${ms(t(o.first, 0.5))} ${x(t(r.first, 0.5), t(o.first, 0.5))}   p90 ${ms(t(r.first, 0.9))} -> ${ms(t(o.first, 0.9))} ${x(t(r.first, 0.9), t(o.first, 0.9))}   per-URL median ${q(ratios, 0.5).toFixed(2)}x   repeat p50 ${ms(t(r.repeat, 0.5))} -> ${ms(t(o.repeat, 0.5))}`,
    );
  }
}
// The slowest first visit of each, read by read: which reads wait on which.
for (const r of [p, e]) {
  const worst = [...(r?.first ?? [])].sort((a, b) => b.total - a.total)[0];
  if (!worst?.reads || worst.reads.length === 0) continue;
  console.log(`\nReads for ${worst.url} (${Math.round(worst.total)} ms; start ms, KB, file · read ms):`);
  for (const x of [...worst.reads].sort((a, b) => parseFloat(a) - parseFloat(b))) console.log(`  ${x}`);
}
console.log(
  `\nSlowest page: ${p?.kind}  ·  slowest endpoint: ${e?.kind}  (by first-visit p50 total, kinds with 3+ URLs)`,
);
// --same <earlier run's json>: is every URL both runs opened answered alike (normalized)? Run on a
// preview against staging's file, it shows a speed-up changed nothing a visitor gets.
const same = arg("same", "");
/** Where two normalized bodies first part, with a little of each around it. */
function firstDifference(url: string, a: string, b: string) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const at = (x: string) => JSON.stringify(x.slice(Math.max(0, i - 40), i + 80));
  return `${url} at ${i}: ${at(a)} vs ${at(b)}`;
}
/** An earlier run's file (this script's own --json). */
const hasRows = (x: unknown): x is { rows: Row[] } =>
  typeof x === "object" && x !== null && "rows" in x && Array.isArray(x.rows);
function compareWith(file: string, earlier: { rows: Row[] }, now: Row[] = rows) {
  const before = new Map<string, string>();
  for (const r of earlier.rows)
    for (const x of [...r.first, ...r.repeat]) if (x.status === 200 && x.body != null) before.set(x.url, x.body);
  console.log(`\nSame answers as ${file}:`);
  for (const r of now) {
    let alike = 0,
      differ = 0,
      first = "";
    for (const x of new Map([...r.first, ...r.repeat].map((y) => [y.url, y])).values()) {
      const b = before.get(x.url);
      if (b == null || x.status !== 200 || x.body == null) continue;
      if (b === x.body) alike++;
      else {
        differ++;
        first ||= firstDifference(x.url, b, x.body);
      }
    }
    if (alike + differ)
      console.log(`  ${r.kind.padEnd(18)} ${alike} alike, ${differ} differ${first ? `  first: ${first}` : ""}`);
  }
}
// --same <earlier run's json>: is every URL both runs opened answered alike (normalized)? Run on a
// preview against staging's file, it shows a speed-up changed nothing a visitor gets.
if (vs) compareWith(base, { rows }, rowsVs);
if (same) {
  const earlier: unknown = await Bun.file(same).json();
  if (hasRows(earlier)) compareWith(same, earlier);
}
const out = arg("json", "");
if (out) await Bun.write(out, JSON.stringify({ base, at: new Date().toISOString(), N, REPEAT, rows }, null, 1));
export {};
