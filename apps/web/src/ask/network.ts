// The network a visitor asks from, as Ask's limits count it, and the key the books store for it.
// The address itself is never stored: the key is a salted hash that changes every New York day,
// which is all the daily limits need.

/** IPv4 as it is; IPv6 by its /64, since one household holds the whole block. */
export function networkOf(ip: string | null | undefined): string {
  if (!ip) return "local";
  if (!ip.includes(":")) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const front = head ? head.split(":") : [];
  const back = tail === undefined ? [] : tail ? tail.split(":") : [];
  const groups = [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, "") || "0")
    .join(":")}::/64`;
}

/** The stored key for a network on one day: a salted SHA-256, cut to 16 hex characters. */
export async function networkKey(ip: string | null | undefined, day: string, salt = ""): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`net|${networkOf(ip)}|${day}|${salt}`)),
  );
  return Array.from(bytes.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}
