// The claim sentences of a story page: what a reader (or a crawler) sees in its static HTML, meaning the
// title, description and share text, the prose and each chart's text version, that makes a claim a
// single number can't back by itself (a superlative, a first or only, a trend, a multiple, a cause, a
// word for a condition the record may not measure). story.test.ts holds each one against the story's
// <slug>.claims.json, written by its build after checking each claim against the data.
//
//   bun test/storyClaims.ts <slug>   lists the page's claim sentences that its claims file doesn't cover

export const CLAIM_WORDS =
  /\b(only|first|never|record|until|most|least|fewest|highest|lowest|biggest|largest|smallest|every|none|all|always|since|began|started|still|again|times as|twice|half|doubled|tripled|rose|fell|drop(?:ped)?|jump(?:ed)?|because|caused?|due to|led to|more than|fewer than|less than|lower|higher|cold|warm|unsafe|safe|worst|best)\b/i;

const decode = (s: string) =>
  s
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");

/** Every claim sentence in a story's static HTML. */
export function claimSentences(html: string): string[] {
  const meta = [
    /<title>([^<]*)<\/title>/,
    /<meta name="description" content="([^"]*)"/,
    /<meta property="og:title" content="([^"]*)"/,
    /<meta property="og:description" content="([^"]*)"/,
  ].map((re) => re.exec(html)?.[1] ?? "");
  const body = (html.split("<body")[1] ?? "")
    .replace(
      /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<section class="methods"[\s\S]*?<\/section>|<footer[\s\S]*?<\/footer>/g,
      " ",
    )
    .replace(/<\/(p|h1|h2|h3|h4|li|figcaption|div|dd|dt|td|th)>|<br\s*\/?>|<\/b>(?=[A-Z])/g, "\n")
    .replace(/<[^>]+>/g, "");
  const lines = [...meta, ...decode(body).split("\n")];
  const out = lines
    .flatMap((l) =>
      l.split(/(?<!\b(?:Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec|a\.m|p\.m|St|Ave|No|vs)\.)(?<=[.?!])\s+(?=[A-Z0-9“"])/),
    )
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 25 && CLAIM_WORDS.test(s));
  return [...new Set(out)];
}

export interface Claim {
  text: string;
  measures: string;
  check?: string;
  source?: string;
  result: "pass" | "fail";
}

export const isClaim = (v: unknown): v is Claim =>
  typeof v === "object" && v !== null && "text" in v && typeof v.text === "string" && "result" in v && "measures" in v;

/** The claim sentences that no claim in the file covers. */
export const uncovered = (html: string, claims: Claim[]) =>
  claimSentences(html).filter((s) => !claims.some((c) => s.includes(c.text)));

if (import.meta.main) {
  const slug = process.argv[2];
  const dir = new URL("../src/features/stories/", import.meta.url);
  const html = await Bun.file(new URL(`${slug}.html`, dir)).text();
  const file = Bun.file(new URL(`${slug}.claims.json`, dir));
  const raw: unknown = (await file.exists()) ? await file.json() : [];
  const claims = Array.isArray(raw) ? raw.filter(isClaim) : [];
  for (const s of uncovered(html, claims)) console.log(s);
}
