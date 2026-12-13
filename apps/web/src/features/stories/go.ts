// /go: an address picked in a story's lookup box, on to its page on Pier. The box finds the address
// through /api/v1/search, which carries the building's BIN and tract; the tax lot comes from the BIN
// index (go.server.ts), so a story page needs no app code to open a building page.

export const GO_PATH = "/go";

/** A translated story's language (`l`), so the page it opens is in that language too. */
const PREFIX: Record<string, string> = { es: "/es", "zh-hans": "/zh-hans", "zh-hant": "/zh-hant" };

/** The page for a picked address: its building page, else its tract's page, else the home page. */
export async function goTarget(
  params: URLSearchParams,
  bblOf: (bin: string) => Promise<string | null>,
): Promise<string> {
  const bin = params.get("bin") ?? "";
  const tract = params.get("t") ?? "";
  // The same characters the building page keeps from `a` (routes/b.$bbl.tsx).
  const a = (params.get("a") ?? "").replace(/[^A-Za-z0-9 .,'-]/g, "").slice(0, 60);
  const pre = PREFIX[params.get("l") ?? ""] ?? "";
  const bbl = /^[1-5]\d{6}$/.test(bin) ? await bblOf(bin).catch(() => null) : null;
  if (bbl && /^[1-5]\d{9}$/.test(bbl)) return `${pre}/b/${bbl}${a ? `?a=${encodeURIComponent(a)}` : ""}#home-report`;
  if (/^\d{11}$/.test(tract)) return `${pre}/t/${tract}`;
  return `${pre}/`;
}
