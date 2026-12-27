// Whether an address's domain can receive email at all, asked of public DNS before a confirmation
// is sent: mail to a dead domain is retried for days and counts against the sender. Only the domain
// is looked up, never the address. The check refuses only on a clear answer; a slow, failed or
// unreadable lookup lets the signup through, and the confirmation link still guards the list.

const RESOLVER = "https://cloudflare-dns.com/dns-query";
/** For the whole check: a person is waiting on the form. */
const TIMEOUT_MS = 1500;
const NXDOMAIN = 3;
const TYPE = { A: 1, MX: 15, AAAA: 28 } as const;

// Made-up addresses people type whose domain lists mail servers that never take the mail, so DNS
// can't tell. Add one only after its deliveries were seen to fail.
const DEAD = new Set(["b.co"]);

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** The records of one type; "none" when the domain doesn't exist; undefined when DNS didn't say. */
async function lookup(ask: (type: string) => Promise<unknown>, type: keyof typeof TYPE) {
  const v = await ask(type);
  if (typeof v !== "object" || v === null || !("Status" in v)) return undefined;
  if (v.Status === NXDOMAIN) return "none";
  if (v.Status !== 0) return undefined;
  const answer: unknown[] = "Answer" in v && Array.isArray(v.Answer) ? v.Answer : [];
  // An answer can also hold the CNAMEs on the way.
  return answer.flatMap((r) =>
    typeof r === "object" && r !== null && "type" in r && r.type === TYPE[type] && "data" in r ? [String(r.data)] : [],
  );
}

/**
 * False only when DNS says the domain takes no mail: it doesn't exist, it says so itself (a null MX,
 * RFC 7505), or it has neither a mail server nor an address to fall back on (RFC 5321, 5.1).
 */
export async function takesMail(email: string, resolver = RESOLVER, get: Fetch = fetch): Promise<boolean> {
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (DEAD.has(domain)) return false;
  if (!resolver) return true;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const ask = async (type: string): Promise<unknown> => {
    const q = new URLSearchParams({ name: domain, type });
    const r = await get(`${resolver}?${q}`, { headers: { accept: "application/dns-json" }, signal });
    return r.ok ? r.json() : undefined;
  };
  try {
    const mx = await lookup(ask, "MX");
    if (mx === undefined) return true;
    if (mx === "none") return false;
    if (mx.length) return mx.some((d) => !/^\d+\s+\.$/.test(d));
    const [a, aaaa] = await Promise.all([lookup(ask, "A"), lookup(ask, "AAAA")]);
    return a === undefined || aaaa === undefined || a.length + aaaa.length > 0;
  } catch {
    return true;
  }
}
