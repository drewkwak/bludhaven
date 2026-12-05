// A short, polite load test of a deployment: rising numbers of simultaneous visitors open a mix of
// pages and the data a page reads, and each step prints requests a second, latency percentiles
// and every status that isn't 200. Run it against staging or a preview, never production. Every
// request says "PierInternal" in its User-Agent, so it stays out of visitor counts.
//
//   bun scripts/perf/load.ts https://<staging origin> [--steps 5,20,50] [--seconds 30]
const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.log("usage: bun scripts/perf/load.ts <origin> [--steps 5,20,50] [--seconds 30]");
  process.exit(2);
}
if (/pier\.nyc/.test(base)) {
  console.log("load: refusing production; point this at staging or a preview");
  process.exit(2);
}
const arg = (name: string, d: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
const steps = arg("steps", "5,20,50")
  .split(",")
  .map(Number)
  .filter((x) => x > 0 && x <= 200);
const seconds = Math.min(120, Number(arg("seconds", "30")));
const UA = "Mozilla/5.0 (compatible; PierInternal load test)";

// Pages a visitor from a shared link lands on, and the published files the page then reads. The
// e2e fixture lot and a few public places; tiles are picked from the manifest when it names them.
const pages = [
  "/",
  "/b/1009720001",
  "/n/BK0302",
  "/n/MN0603",
  "/z/10003",
  "/benefits",
  "/restaurant-grades",
  "/places",
  "/es/",
];
const extra: string[] = ["/pub/manifest.json", "/robots.txt"];
const get = (path: string) =>
  fetch(`${base}${path}`, { headers: { "user-agent": UA } })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
// The root manifest names each set's manifest; the set manifests name its files and map tiles.
const root = await get("/pub/manifest.json");
const sets = [...new Set([...root.matchAll(/"(manifests\/[\w./-]+\.json)"/g)].map((m) => m[1]!))].slice(0, 12);
for (const m of sets) {
  extra.push(`/pub/${m}`);
  const body = await get(`/pub/${m}`);
  // Midtown and downtown Brooklyn at z12–z14.
  for (const t of body.matchAll(/"(tiles\/[\w.-]+)\/\{z\}\/\{x\}\/\{y\}\.(mvt|pbf)"/g)) {
    if (extra.length < 40)
      for (const [z, x, y] of [
        [12, 1206, 1539],
        [13, 2412, 3079],
        [14, 4825, 6159],
        [14, 4827, 6163],
      ])
        extra.push(`/pub/${t[1]}/${z}/${x}/${y}.${t[2]}`);
  }
}
const mix = [...pages, ...pages, ...extra];
console.log(
  `Origin ${base}; ${pages.length} pages and ${extra.length} files; steps ${steps.join(", ")} visitors, ${seconds} s each\n`,
);

const pct = (xs: number[], p: number) =>
  xs.length ? xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))]! : 0;
for (const users of steps) {
  const lat: number[] = [];
  let pageBytes = 0;
  const pageLat: number[] = [];
  const codes = new Map<string, number>();
  const slow: [number, string][] = [];
  let i = 0;
  const end = Date.now() + seconds * 1000;
  const worker = async () => {
    while (Date.now() < end) {
      const path = mix[i++ % mix.length]!;
      const t = performance.now();
      let code = "error";
      try {
        const r = await fetch(`${base}${path}`, {
          headers: { "user-agent": UA, accept: path.startsWith("/pub/") ? "*/*" : "text/html" },
          signal: AbortSignal.timeout(20_000),
        });
        const size = (await r.arrayBuffer()).byteLength;
        if (!path.startsWith("/pub/") && !path.includes(".")) pageBytes += size;
        code = String(r.status);
      } catch (e) {
        code = (e as Error).name === "TimeoutError" ? "timeout" : "error";
      }
      const d = performance.now() - t;
      lat.push(d);
      if (!path.startsWith("/pub/") && !path.includes(".")) pageLat.push(d);
      slow.push([d, path]);
      if (code !== "200") codes.set(`${code} ${path}`, (codes.get(`${code} ${path}`) ?? 0) + 1);
      else codes.set("200", (codes.get("200") ?? 0) + 1);
    }
  };
  const t0 = performance.now();
  await Promise.all(Array.from({ length: users }, worker));
  const took = (performance.now() - t0) / 1000;
  lat.sort((a, b) => a - b);
  pageLat.sort((a, b) => a - b);
  const bad = [...codes].filter(([k]) => k !== "200");
  console.log(
    `${String(users).padStart(3)} visitors: ${lat.length} requests, ${(lat.length / took).toFixed(1)}/s; ` +
      `all p50 ${pct(lat, 50).toFixed(0)} ms p95 ${pct(lat, 95).toFixed(0)} ms p99 ${pct(lat, 99).toFixed(0)} ms; ` +
      `pages p50 ${pct(pageLat, 50).toFixed(0)} ms p95 ${pct(pageLat, 95).toFixed(0)} ms, ${Math.round(pageBytes / Math.max(1, pageLat.length) / 1024)} KB each; ` +
      `not 200: ${bad.length ? bad.map(([k, v]) => `${k} ×${v}`).join(", ") : "none"}`,
  );
  const worst = slow
    .sort((a, b) => b[0] - a[0])
    .slice(0, 3)
    .map(([d, p]) => `${p} ${d.toFixed(0)} ms`);
  console.log(`      slowest: ${worst.join(", ")}`);
  await Bun.sleep(5000);
}

export {};
