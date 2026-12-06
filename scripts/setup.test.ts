import { expect, test } from "bun:test";
import { cronConfig, domains, hostname, httpsUrl, nameOf, parseJsonc, tilesConfig, webConfig, type Deployment } from "./setup";

/** A generated wrangler config, read loosely: the tests reach into whichever bindings it has. */
// oxlint-disable-next-line typescript/no-explicit-any
type Wrangler = Record<string, any>;

const web = parseJsonc(await Bun.file(new URL("../apps/web/wrangler.jsonc", import.meta.url)).text());
const tiles = parseJsonc(await Bun.file(new URL("../apps/tiles/wrangler.jsonc", import.meta.url)).text());
const d: Deployment = { bucket: "a-bucket", suffix: "-x", d1: { id: "db-id", name: "a-db" }, aiGateway: "gw" };

test("parseJsonc keeps // inside strings and drops comments and trailing commas", () => {
  expect(parseJsonc('{ "u": "https://x//y", // note\n "a": [1,], }')).toEqual({ u: "https://x//y", a: [1] });
});

test("the app config binds the bucket, D1, the suffixed tile Worker and the gateway", () => {
  const c = webConfig(web, tiles, d) as Wrangler;
  expect(c.name).toBe(`${nameOf(web)}-x`);
  expect(c.r2_buckets).toEqual([{ binding: "PUB", bucket_name: "a-bucket" }]);
  expect(c.d1_databases[0]).toMatchObject({ binding: "DB", database_id: "db-id" });
  expect(c.services).toEqual([{ binding: "TILES", service: `${nameOf(tiles)}-x` }]);
  expect(c.vars.AI_GATEWAY).toBe("gw");
  expect(c.durable_objects).toEqual(web.durable_objects);
  const ds = String(web.name).replace(/-/g, "_");
  expect(c.analytics_engine_datasets).toEqual([
    { binding: "VITALS", dataset: `${ds}_x_vitals` },
    { binding: "QUESTIONS", dataset: `${ds}_x_questions` },
    { binding: "EVENTS", dataset: `${ds}_x_events` },
  ]);
});

test("without D1 the app config has no database binding", () => {
  expect((webConfig(web, tiles, { ...d, d1: undefined }) as Record<string, unknown>).d1_databases).toBeUndefined();
});

test("the tile Worker keeps Workers Cache on", () => {
  const c = tilesConfig(tiles, d) as Wrangler;
  expect(c.cache).toEqual({ enabled: true });
  expect(c.r2_buckets[0].bucket_name).toBe("a-bucket");
});

test("the app binds the share-image Worker and passes the search-engine switches", () => {
  const c = webConfig(web, tiles, { ...d, og: true, siteOrigin: "https://example.org", indexing: "on" }) as Wrangler;
  expect(c.services).toContainEqual({ binding: "OG", service: "bludhaven-og-x" });
  expect(c.vars).toMatchObject({ SITE_ORIGIN: "https://example.org", INDEXING: "on" });
  expect((webConfig(web, tiles, d) as Wrangler).vars.INDEXING).toBe("");
});

test("a custom domain attaches the app and turns production's workers.dev address off", () => {
  const c = webConfig(web, tiles, { ...d, suffix: "", customDomain: "example.org" }) as Wrangler;
  expect(c.routes).toEqual([{ pattern: "example.org", custom_domain: true }]);
  expect(c.workers_dev).toBe(false);
  const plain = webConfig(web, tiles, d) as Wrangler;
  expect(plain.routes).toBeUndefined();
  expect(plain.workers_dev).toBe(true);
});

test("staging keeps workers.dev, and extra hostnames are attached as Custom Domains", () => {
  const c = webConfig(web, tiles, { ...d, suffix: "-staging", customDomain: "example.org", aliasDomains: ["www.example.org"] }) as Wrangler;
  expect(c.workers_dev).toBe(true);
  expect(c.routes).toEqual([
    { pattern: "example.org", custom_domain: true },
    { pattern: "www.example.org", custom_domain: true },
  ]);
  expect(domains("example.org, www.example.org")).toEqual({ customDomain: "example.org", aliasDomains: ["www.example.org"] });
  expect(domains("example.org")).toEqual({ customDomain: "example.org" });
  expect(domains(undefined)).toEqual({});
});

test("CUSTOM_DOMAIN takes a hostname or an origin and refuses anything else", () => {
  expect(hostname("https://Example.org/")).toBe("example.org");
  expect(hostname("www.example.org")).toBe("www.example.org");
  expect(hostname(undefined)).toBeUndefined();
  expect(() => hostname("example.org/path")).toThrow();
  expect(() => hostname("localhost")).toThrow();
});

test("ASK_SUPPORT_URL must be an https link, since visitors open it", () => {
  expect(httpsUrl(undefined)).toBeUndefined();
  expect(httpsUrl("https://buy.stripe.com/abc123")).toBe("https://buy.stripe.com/abc123");
  expect(() => httpsUrl("http://buy.stripe.com/abc")).toThrow();
  expect(() => httpsUrl("javascript:alert(1)")).toThrow();
});

test("staging traces every request with query strings dropped; other deploys are untraced", () => {
  const staging = { ...d, suffix: "-staging" };
  for (const c of [webConfig(web, tiles, staging), tilesConfig(tiles, staging)] as Wrangler[]) {
    expect(c.observability).toEqual({ traces: { enabled: true, head_sampling_rate: 1, persist: true }, redact_query_string: true });
  }
  expect((webConfig(web, tiles, d) as Record<string, unknown>).observability).toBeUndefined();
  expect((webConfig(web, tiles, { ...d, suffix: "" }) as Record<string, unknown>).observability).toBeUndefined();
});

test("the refresh scheduler names its deployment and the repository it starts the refresh in", async () => {
  const cron = parseJsonc(await Bun.file(new URL("../apps/cron/wrangler.jsonc", import.meta.url)).text());
  const c = cronConfig(cron, { bucket: "b", suffix: "-staging", repo: "someone/repo" }) as Wrangler;
  expect(c.name).toBe("bludhaven-cron-staging");
  expect(c.workers_dev).toBe(false);
  expect(c.vars).toMatchObject({ REFRESH_REPO: "someone/repo", REFRESH_WORKFLOW: "refresh.yml", REFRESH_REF: "main", RELEASE_WORKFLOW: "" });
  expect(c.triggers.crons).toHaveLength(4);
  expect(c.triggers.crons).toContain(c.vars.RELEASE_CRON);
});

test("RELEASE_DAILY turns on the scheduler's daily production release", async () => {
  const cron = parseJsonc(await Bun.file(new URL("../apps/cron/wrangler.jsonc", import.meta.url)).text());
  const c = cronConfig(cron, { bucket: "b", suffix: "-staging", repo: "someone/repo", releaseDaily: true }) as Wrangler;
  expect(c.vars.RELEASE_WORKFLOW).toBe("deploy-production.yml");
  expect(c.vars.RELEASE_AFTER).toBe("deploy.yml");
});

test("Ask's recipes and its pick of the built-in answers are on in production and staging only", () => {
  for (const flag of ["ASK_RECIPES", "ASK_PICK"]) {
    const on = (suffix: string) => (webConfig(web, tiles, { ...d, suffix }) as Wrangler).vars[flag];
    expect(on("-staging")).toBe("on");
    expect(on("")).toBe("on");
    expect(on("-x")).toBe("");
  }
});
