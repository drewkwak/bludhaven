// bun run setup: writes the gitignored Wrangler configs from .env (Bun loads it) or the CI
// environment, so nothing deployment-specific lives in the repo (C9).
//
//   apps/web/wrangler.local.jsonc    the app Worker: R2 (PUB), D1 (DB), the tile Worker (TILES), Ask
//   apps/tiles/wrangler.local.jsonc  the tile Worker: R2 (PUB) behind Workers Cache
//
// WORKER_SUFFIX names a deployment ("-staging" gives bludhaven-web-staging and
// bludhaven-tiles-staging). With no R2_BUCKET it writes nothing and says so: local work needs none.
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const env = (k: string) => process.env[k]?.trim() || undefined;

/** Reads a .jsonc file: drops // comments outside strings and trailing commas. */
export function parseJsonc(text: string): Record<string, unknown> {
  let out = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inStr) {
      out += c;
      if (c === "\\") out += text[++i] ?? "";
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

export interface Deployment {
  accountId?: string;
  bucket: string;
  suffix: string;
  d1?: { id: string; name: string };
  aiGateway?: string;
}

export function deploymentFromEnv(): Deployment | undefined {
  const bucket = env("R2_BUCKET");
  if (!bucket) return undefined;
  const id = env("D1_DATABASE_ID");
  return {
    accountId: env("CLOUDFLARE_ACCOUNT_ID"),
    bucket,
    suffix: env("WORKER_SUFFIX") ?? "",
    d1: id ? { id, name: env("D1_DATABASE_NAME") ?? "addresses" } : undefined,
    aiGateway: env("AI_GATEWAY"),
  };
}

/** The tile Worker's name for a deployment; the app Worker binds to it. */
export const tilesName = (base: Record<string, unknown>, d: Deployment) => `${base.name}${d.suffix}`;

export function webConfig(base: Record<string, unknown>, tilesBase: Record<string, unknown>, d: Deployment) {
  return {
    ...base,
    name: `${base.name}${d.suffix}`,
    ...(d.accountId ? { account_id: d.accountId } : {}),
    workers_dev: true,
    vars: {
      ...(base.vars as object),
      AI_GATEWAY: d.aiGateway ?? "",
    },
    r2_buckets: [{ binding: "PUB", bucket_name: d.bucket }],
    ...(d.d1 ? { d1_databases: [{ binding: "DB", database_name: d.d1.name, database_id: d.d1.id }] } : {}),
    services: [{ binding: "TILES", service: tilesName(tilesBase, d) }],
  };
}

export function tilesConfig(base: Record<string, unknown>, d: Deployment) {
  return {
    ...base,
    name: tilesName(base, d),
    ...(d.accountId ? { account_id: d.accountId } : {}),
    workers_dev: true,
    r2_buckets: [{ binding: "PUB", bucket_name: d.bucket }],
  };
}

const HEADER = "// Written by `bun run setup` from your environment. Gitignored: do not commit (C9).\n";

if (import.meta.main) {
  const d = deploymentFromEnv();
  if (!d) {
    console.log("setup: R2_BUCKET is not set, so there is nothing to deploy to. Local work needs no Wrangler config.");
    process.exit(0);
  }
  const webPath = resolve(root, "apps/web/wrangler.jsonc");
  const tilesPath = resolve(root, "apps/tiles/wrangler.jsonc");
  if (!existsSync(webPath) || !existsSync(tilesPath)) throw new Error("setup: base Wrangler configs are missing");
  const web = parseJsonc(await Bun.file(webPath).text());
  const tiles = parseJsonc(await Bun.file(tilesPath).text());
  // Paths inside the configs stay relative to their own folder, so the local file sits beside the base.
  web.$schema = tiles.$schema = "../../node_modules/wrangler/config-schema.json";
  await Bun.write(resolve(root, "apps/web/wrangler.local.jsonc"), HEADER + JSON.stringify(webConfig(web, tiles, d), null, 2) + "\n");
  await Bun.write(resolve(root, "apps/tiles/wrangler.local.jsonc"), HEADER + JSON.stringify(tilesConfig(tiles, d), null, 2) + "\n");
  console.log(`setup: wrote wrangler.local.jsonc for ${web.name}${d.suffix} and ${tiles.name}${d.suffix}${d.d1 ? "" : " (no D1: address search falls back to GeoSearch)"}`);
}
