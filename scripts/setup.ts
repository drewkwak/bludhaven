// bun run setup: writes the gitignored Wrangler configs from .env (Bun loads it) or the CI
// environment, so nothing deployment-specific lives in the repo (C9).
//
//   apps/web/wrangler.local.jsonc    the app Worker: R2 (PUB), D1 (DB), the tile Worker (TILES), Ask
//   apps/tiles/wrangler.local.jsonc  the tile Worker: R2 (PUB) behind Workers Cache
//   apps/og/wrangler.local.jsonc     the share-image Worker: R2 (PUB) behind Workers Cache
//   apps/cron/wrangler.local.jsonc   the refresh scheduler (staging only): REFRESH_REPO from GITHUB_REPOSITORY
//
// WORKER_SUFFIX names a deployment ("-staging" gives bludhaven-web-staging and
// bludhaven-tiles-staging). With no R2_BUCKET it writes nothing and says so: local work needs none.
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const env = (k: string) => process.env[k]?.trim() || undefined;

/** Reads a .jsonc file: drops // comments outside strings and trailing commas. */
/** A Wrangler config's Worker name. */
export const nameOf = (c: Record<string, unknown>): string => (typeof c.name === "string" ? c.name : "");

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
  /** The scheduler also deploys main to production once a day (RELEASE_DAILY=on). Staging only. */
  releaseDaily?: boolean;
  bucket: string;
  suffix: string;
  d1?: { id: string; name: string };
  aiGateway?: string;
  /** The public origin canonical URLs use, and whether search engines may index (both off on staging). */
  siteOrigin?: string;
  /** Email Sending's onboarded subdomain (features/mail); unset, the site sends no mail. */
  mailDomain?: string;
  mailPostal?: string;
  watchProManage?: string;
  indexing?: string;
  /** SITE_VERIFY: ownership-check meta tags (name=token pairs). */
  siteVerify?: string;
  /** Bind the share-image Worker (apps/og). On unless OG_WORKER=off. */
  og?: boolean;
  /** A hostname on a zone in this Cloudflare account (example.org or www.example.org). The app
   * Worker is attached to it as a Custom Domain, and production's workers.dev address is turned off
   * (staging keeps it for QA). More hostnames after the first (CUSTOM_DOMAIN="example.org
   * www.example.org") are attached too, and the app redirects them to SITE_ORIGIN. */
  customDomain?: string;
  aliasDomains?: string[];
  /** The shared question pool (ADR 0016): Turnstile's public site key, the Stripe Payment Link
   * "Chip in" opens, and the month cap that mirrors the AI Gateway spend limit. All public. */
  turnstileSiteKey?: string;
  supportUrl?: string;
  /** What pays for the site (ADR 0030), each off until set: a direct sponsor line, the ad network, the insurance referral. */
  money?: { sponsorText?: string; sponsorUrl?: string; ethicalAds?: string; ethicalAdsType?: string; insuranceName?: string; insuranceUrl?: string };
  monthCap?: string;
  /** Cloudflare Access in front of /ops (ADR 0017): the team domain and the application's AUD tag. */
  accessTeam?: string;
  accessAud?: string;
  /** owner/name of the repository the refresh scheduler starts refresh.yml in (GITHUB_REPOSITORY in CI). */
  repo?: string;
}

/**
 * Request traces (Workers Observability): staging records every request, so each Ask shows where its
 * time went (the model, D1, R2, the ledger). Query strings are dropped from the recorded URLs, since a
 * question can ride in ?q=. Production and self-hosted deploys stay untraced until chosen.
 */
export const observability = (d: Deployment) =>
  d.suffix === "-staging" ? { observability: { traces: { enabled: true, head_sampling_rate: 1, persist: true }, redact_query_string: true } } : {};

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
    siteOrigin: env("SITE_ORIGIN"),
    mailDomain: env("MAIL_DOMAIN"),
    mailPostal: env("MAIL_POSTAL"),
    watchProManage: env("WATCH_PRO_MANAGE"),
    indexing: env("INDEXING"),
    siteVerify: env("SITE_VERIFY"),
    og: env("OG_WORKER") !== "off",
    ...domains(env("CUSTOM_DOMAIN")),
    turnstileSiteKey: env("TURNSTILE_SITE_KEY"),
    supportUrl: httpsUrl(env("ASK_SUPPORT_URL")),
    money: {
      sponsorText: env("SPONSOR_TEXT"),
      sponsorUrl: httpsUrl(env("SPONSOR_URL"), "SPONSOR_URL"),
      ethicalAds: env("ETHICALADS_PUBLISHER"),
      ethicalAdsType: env("ETHICALADS_AD_TYPE"),
      insuranceName: env("INSURANCE_NAME"),
      insuranceUrl: httpsUrl(env("INSURANCE_URL"), "INSURANCE_URL"),
    },
    monthCap: env("ASK_MONTH_CAP"),
    accessTeam: env("ACCESS_TEAM_DOMAIN"),
    accessAud: env("ACCESS_AUD"),
    repo: env("REFRESH_REPO") ?? env("GITHUB_REPOSITORY"),
    releaseDaily: /^(1|on|true|yes)$/i.test(env("RELEASE_DAILY") ?? ""),
  };
}

/** A public https URL, or a clear error (it is shown to visitors as a link). */
export function httpsUrl(v: string | undefined, name = "ASK_SUPPORT_URL"): string | undefined {
  if (!v) return undefined;
  if (!/^https:\/\/[^\s"<>]+$/.test(v)) throw new Error(`setup: ${name} "${v}" is not an https URL`);
  return v;
}

/** CUSTOM_DOMAIN: one hostname, or several separated by spaces or commas (the first is the main one). */
export function domains(v: string | undefined): { customDomain?: string; aliasDomains?: string[] } {
  const all = (v ?? "").split(/[\s,]+/).filter(Boolean).map((h) => hostname(h)!);
  return all.length ? { customDomain: all[0], ...(all.length > 1 ? { aliasDomains: all.slice(1) } : {}) } : {};
}

/** Accepts example.org or https://example.org/ and returns the bare hostname. */
export function hostname(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const h = v.replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase();
  if (!/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h)) throw new Error(`setup: CUSTOM_DOMAIN "${v}" is not a hostname`);
  return h;
}

/** The tile Worker's name for a deployment; the app Worker binds to it. */
export const tilesName = (base: Record<string, unknown>, d: Deployment) => `${nameOf(base)}${d.suffix}`;

/** The Ask switches (ADR 0039, 0040): production (no suffix) and staging. */
const askOn = (suffix: string | undefined) => (!suffix || suffix === "-staging" ? "on" : "");

export function webConfig(base: Record<string, unknown>, tilesBase: Record<string, unknown>, d: Deployment) {
  return {
    ...base,
    name: `${nameOf(base)}${d.suffix}`,
    ...(d.accountId ? { account_id: d.accountId } : {}),
    // One public address in production: with a custom domain the workers.dev copy would be a second
    // origin. Staging (a suffixed deployment) keeps workers.dev for QA and e2e; it stays noindex.
    workers_dev: !d.customDomain || !!d.suffix,
    ...observability(d),
    ...(d.customDomain ? { routes: [d.customDomain, ...(d.aliasDomains ?? [])].map((pattern) => ({ pattern, custom_domain: true })) } : {}),
    vars: {
      ...(base.vars as object),
      AI_GATEWAY: d.aiGateway ?? "",
      SITE_ORIGIN: d.siteOrigin ?? "",
      INDEXING: d.indexing ?? "",
      SITE_VERIFY: d.siteVerify ?? "",
      TURNSTILE_SITE_KEY: d.turnstileSiteKey ?? "",
      ASK_SUPPORT_URL: d.supportUrl ?? "",
      SPONSOR_TEXT: d.money?.sponsorText ?? "",
      SPONSOR_URL: d.money?.sponsorUrl ?? "",
      ETHICALADS_PUBLISHER: d.money?.ethicalAds ?? "",
      ETHICALADS_AD_TYPE: d.money?.ethicalAdsType ?? "",
      INSURANCE_NAME: d.money?.insuranceName ?? "",
      INSURANCE_URL: d.money?.insuranceUrl ?? "",
      ASK_MONTH_CAP: d.monthCap ?? "",
      // Ask's analysis recipes (ADR 0039) and typed questions going to Ask, which picks among the
      // built-in answers first (ADR 0040): on in production and staging (and PR previews), off in
      // any other deployment until it is switched on there.
      ASK_RECIPES: askOn(d.suffix),
      ASK_PICK: askOn(d.suffix),
      ACCESS_TEAM_DOMAIN: d.accessTeam ?? "",
      ACCESS_AUD: d.accessAud ?? "",
      // The product-events dataset, so /ops/visits can read it back (features/visits).
      EVENTS_DATASET: analyticsDataset(base, d, "events"),
      // Pier Watch and the weekly letter (features/mail): no mail until a sending domain is set.
      MAIL_DOMAIN: d.mailDomain ?? "",
      MAIL_POSTAL: d.mailPostal ?? "",
      // Watch Pro (features/watch/pro.ts): Stripe's customer portal link. Unset: Pro isn't offered.
      WATCH_PRO_MANAGE: d.watchProManage ?? "",
    },
    r2_buckets: [{ binding: "PUB", bucket_name: d.bucket }],
    ...(d.d1 ? { d1_databases: [{ binding: "DB", database_name: d.d1.name, database_id: d.d1.id }] } : {}),
    services: [{ binding: "TILES", service: tilesName(tilesBase, d) }, ...(d.og ? [{ binding: "OG", service: `bludhaven-og${d.suffix}` }] : [])],
    // Real-user vitals (features/perf) and the question log and product events (ADR 0017).
    // Analytics Engine creates each dataset on its first write.
    analytics_engine_datasets: [
      { binding: "VITALS", dataset: vitalsDataset(base, d) },
      { binding: "QUESTIONS", dataset: analyticsDataset(base, d, "questions") },
      { binding: "EVENTS", dataset: analyticsDataset(base, d, "events") },
    ],
  };
}

/** The Analytics Engine dataset real-user vitals go to, one per deployment. */
export const vitalsDataset = (base: Record<string, unknown>, d: Deployment) => analyticsDataset(base, d, "vitals");

/** An Analytics Engine dataset of the app Worker's, one per deployment: bludhaven_web_staging_questions. */
export const analyticsDataset = (base: Record<string, unknown>, d: Deployment, kind: "vitals" | "questions" | "events") =>
  `${nameOf(base)}${d.suffix}_${kind}`.replace(/[^a-z0-9_]/gi, "_");

export function ogConfig(base: Record<string, unknown>, d: Deployment) {
  return {
    ...base,
    name: `${nameOf(base)}${d.suffix}`,
    ...(d.accountId ? { account_id: d.accountId } : {}),
    workers_dev: false,
    vars: { ...(base.vars as object), SITE_ORIGIN: d.siteOrigin ?? "" },
    r2_buckets: [{ binding: "PUB", bucket_name: d.bucket }],
  };
}

export function tilesConfig(base: Record<string, unknown>, d: Deployment) {
  return {
    ...base,
    name: tilesName(base, d),
    ...(d.accountId ? { account_id: d.accountId } : {}),
    workers_dev: true,
    ...observability(d),
    r2_buckets: [{ binding: "PUB", bucket_name: d.bucket }],
  };
}

/** The scheduler (apps/cron): its Cron Triggers start refresh.yml in `repo` and, with
 * RELEASE_DAILY=on, the daily production release. Staging only. */
export function cronConfig(base: Record<string, unknown>, d: Deployment) {
  return {
    ...base,
    name: `${nameOf(base)}${d.suffix}`,
    ...(d.accountId ? { account_id: d.accountId } : {}),
    workers_dev: false,
    vars: { ...(base.vars as object), REFRESH_REPO: d.repo ?? "", ...(d.releaseDaily ? { RELEASE_WORKFLOW: "deploy-production.yml" } : {}) },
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
  const og = parseJsonc(await Bun.file(resolve(root, "apps/og/wrangler.jsonc")).text());
  og.$schema = web.$schema;
  await Bun.write(resolve(root, "apps/og/wrangler.local.jsonc"), HEADER + JSON.stringify(ogConfig(og, d), null, 2) + "\n");
  if (d.suffix === "-staging") {
    const cron = parseJsonc(await Bun.file(resolve(root, "apps/cron/wrangler.jsonc")).text());
    cron.$schema = web.$schema;
    await Bun.write(resolve(root, "apps/cron/wrangler.local.jsonc"), HEADER + JSON.stringify(cronConfig(cron, d), null, 2) + "\n");
  }
  console.log(`setup: wrote wrangler.local.jsonc for ${nameOf(web)}${d.suffix} and ${nameOf(tiles)}${d.suffix}${d.d1 ? "" : " (no D1: address search falls back to GeoSearch)"}`);
}
