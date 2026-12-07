// Cloudflare Access in front of /ops (ADR 0017). Access signs in the visitor and adds a JWT in
// Cf-Access-Jwt-Assertion; this checks it (RS256 against the team's published keys, audience,
// issuer and expiry) so a request that somehow skips Access still gets nothing. With either var
// unset the private pages don't exist.
import { env } from "cloudflare:workers";
import { passOf } from "../../ask/pass";
import { siteFor } from "../seo/site.server";

interface AccessEnv {
  /** The Zero Trust team domain, e.g. your-team.cloudflareaccess.com. */
  ACCESS_TEAM_DOMAIN?: string;
  /** The Access application's audience (AUD) tag. */
  ACCESS_AUD?: string;
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64url(s))) as Record<string, unknown>;

let keys: { at: number; team: string; jwks: (JsonWebKey & { kid?: string })[] } | undefined;

async function jwksFor(team: string): Promise<(JsonWebKey & { kid?: string })[]> {
  if (keys && keys.team === team && Date.now() - keys.at < 3_600_000) return keys.jwks;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`access certs ${r.status}`);
  const { keys: jwks } = (await r.json()) as { keys: (JsonWebKey & { kid?: string })[] };
  keys = { at: Date.now(), team, jwks };
  return jwks;
}

/** The team domain without a scheme or slash, or undefined. */
export const teamOf = (v: string | undefined) => v?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "") || undefined;

/** True when the token is a valid Access JWT for this application. */
export async function verifyAccess(token: string | null, team: string, aud: string, now = Date.now()): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const head = json(parts[0]!);
    const body = json(parts[1]!);
    if (head.alg !== "RS256") return false;
    const auds = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (!auds.includes(aud) || body.iss !== `https://${team}`) return false;
    if (typeof body.exp !== "number" || body.exp * 1000 < now) return false;
    const jwk = (await jwksFor(team)).find((k) => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch {
    return false;
  }
}

/** undefined when the request may see /ops; otherwise the response to send instead (404 when off). */
export async function opsGate(req: Request): Promise<Response | undefined> {
  const e = env as unknown as AccessEnv;
  const team = teamOf(e.ACCESS_TEAM_DOMAIN);
  if (!team || !e.ACCESS_AUD) return new Response("not found", { status: 404 });
  if (await verifyAccess(req.headers.get("cf-access-jwt-assertion"), team, e.ACCESS_AUD)) return undefined;
  return new Response("Sign in through Cloudflare Access to see this page.", { status: 403, headers: { "cache-control": "no-store" } });
}

/**
 * True when the request may see an owner-only page (the suggestion inbox, visitors): Cloudflare
 * Access, or the owner's pass cookie (/owner?key=…). The QA pass counts only off production.
 */
export async function ownerAllowed(req: Request): Promise<boolean> {
  if (!(await opsGate(req))) return true;
  const pass = await passOf(env, req.headers.get("cookie"));
  return pass?.who === "owner" || (pass?.who === "qa" && !siteFor(req.url).index);
}
