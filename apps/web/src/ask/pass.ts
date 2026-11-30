// A pass past Ask's per-visitor limits for the site's owner and its QA browser. Opening
// /owner?key=… once with the right key sets a signed, HttpOnly cookie; Ask then skips the
// per-session and per-network limits for that browser. Every question still counts toward the
// month cap and the day's share, so the bill stays fixed. The keys are Worker secrets (OWNER_KEY,
// QA_KEY), never in the repo; rotating one ends every pass it signed. With neither set, /owner is
// a plain 404.

export type Holder = "owner" | "qa";
export interface PassEnv {
  OWNER_KEY?: string;
  QA_KEY?: string;
}

export const PASS_COOKIE = "bh_pass";
export const PASS_PATH = "/owner";
const DAYS = 180;
/** A key shorter than this is ignored, so a weak secret can't open a pass. */
const MIN_KEY = 16;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

function keysOf(e: PassEnv): [Holder, string][] {
  const out: [Holder, string][] = [];
  if (e.OWNER_KEY && e.OWNER_KEY.length >= MIN_KEY) out.push(["owner", e.OWNER_KEY]);
  if (e.QA_KEY && e.QA_KEY.length >= MIN_KEY) out.push(["qa", e.QA_KEY]);
  return out;
}

async function hmac(secret: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

/** Equal strings, in time that depends only on their length. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Which holder a typed key belongs to. Both sides are hashed first, so the compare never leaks the key's length. */
export async function holderOfKey(e: PassEnv, key: string): Promise<Holder | undefined> {
  if (!key) return undefined;
  const typed = hex(await crypto.subtle.digest("SHA-256", enc.encode(key)));
  let found: Holder | undefined;
  for (const [who, secret] of keysOf(e)) {
    if (same(typed, hex(await crypto.subtle.digest("SHA-256", enc.encode(secret))))) found ??= who;
  }
  return found;
}

/** The cookie value: holder, expiry (ms) and an HMAC of both under that holder's key. */
export async function mintPass(e: PassEnv, who: Holder, now = Date.now()): Promise<string | undefined> {
  const secret = keysOf(e).find(([w]) => w === who)?.[1];
  if (!secret) return undefined;
  const exp = now + DAYS * 86_400_000;
  return `${who}.${exp}.${await hmac(secret, `${PASS_COOKIE}|${who}|${exp}`)}`;
}

/** The holder of a valid, unexpired pass in a Cookie header, if any. */
export async function passOf(
  e: PassEnv,
  cookie: string | null,
  now = Date.now(),
): Promise<{ who: Holder; until: number } | undefined> {
  const m = new RegExp(`(?:^|;\\s*)${PASS_COOKIE}=(owner|qa)\\.(\\d{13})\\.([a-f0-9]{64})`).exec(cookie ?? "");
  if (!m) return undefined;
  const who = m[1] as Holder,
    exp = Number(m[2]);
  if (exp <= now) return undefined;
  const secret = keysOf(e).find(([w]) => w === who)?.[1];
  if (!secret) return undefined;
  return same(m[3]!, await hmac(secret, `${PASS_COOKIE}|${who}|${exp}`)) ? { who, until: exp } : undefined;
}

const plain = (status: number, body: string, extra: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      ...extra,
    },
  });

/**
 * GET /owner?key=… sets the pass and redirects to /owner, so the key leaves the address bar.
 * GET /owner says whether this browser holds one. GET /owner?off clears it. A wrong key, or no
 * pass, answers a plain 404 that says nothing about why.
 */
export async function passResponse(req: Request, url: URL, e: PassEnv): Promise<Response> {
  const notFound = () => plain(404, "Not found");
  if (!keysOf(e).length || req.method !== "GET") return notFound();
  const secure = url.protocol === "https:" ? "; Secure" : "";
  if (url.searchParams.has("off")) {
    return plain(200, "Ask pass removed from this browser.", {
      "set-cookie": `${PASS_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    });
  }
  const key = url.searchParams.get("key");
  if (key !== null) {
    const who = await holderOfKey(e, key);
    const value = who && (await mintPass(e, who));
    if (!value) return notFound();
    return new Response(null, {
      status: 303,
      headers: {
        location: PASS_PATH,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "set-cookie": `${PASS_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86_400}${secure}`,
      },
    });
  }
  const pass = await passOf(e, req.headers.get("cookie"));
  if (!pass) return notFound();
  const until = new Date(pass.until).toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  return plain(
    200,
    `Ask pass is on for this browser (${pass.who}) until ${until}. Daily limits are skipped; the monthly budget still applies. Close this tab.`,
  );
}
