// /go: resolves a story lookup address (BIN or tract) to its Pier page.
export const GO_PATH = "/go";

export async function goTarget(params: URLSearchParams, bblOf: (bin: string) => Promise<string | null>): Promise<string> {
  const bin = params.get("bin") ?? "";
  const tract = params.get("t") ?? "";
  const a = (params.get("a") ?? "").replace(/[^A-Za-z0-9 .,'-]/g, "").slice(0, 60);
  const bbl = /^[1-5]\d{6}$/.test(bin) ? await bblOf(bin).catch(() => null) : null;
  if (bbl && /^[1-5]\d{9}$/.test(bbl)) return `/b/${bbl}${a ? `?a=${encodeURIComponent(a)}` : ""}#home-report`;
  if (/^\d{11}$/.test(tract)) return `/t/${tract}`;
  return "/";
}
