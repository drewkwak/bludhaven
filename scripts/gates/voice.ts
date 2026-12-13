// G17 voice: the repository is public, so comments, test names and docs explain the product and the
// code, not who asked for a change or what was said in a review. Personal names, test-persona names
// and chat narration ("X, Nov 30: ...") belong in PR descriptions, not in the source. Say why a
// change exists in product terms instead ("tabs stay on one row at laptop widths").
// Generated files and copies of published data (the search list's fixture) are skipped: published data can hold any name.

/** Words that point at a person rather than a reason. Built from parts so this file passes itself. */
export const PATTERNS: RegExp[] = [
  new RegExp(String.raw`\b${"And" + "rew"}\b`),
  new RegExp(String.raw`\b${"Kar" + "en"}\b`),
  new RegExp("dumb" + "fuck", "i"),
];

/** Paths never read: generated files, binaries and lockfiles. */
const SKIP = /(\.gen\.[a-z]+$|^apps\/web\/evals\/search\/pub\/|\.(woff2?|png|jpe?g|gif|avif|webp|ico|pmtiles|bin|lock|mp4|parquet|gz)$)/;

/** Text files the gate reads. */
const TEXT = /\.(ts|tsx|js|mjs|cjs|jsx|md|mdx|json|jsonc|ya?ml|css|html|sh|sql|toml|py)$/;

/** A CC BY photo credit: the licence requires the photographer's name. Built from parts so this file passes itself. */
const credit = (file: string, photo = "Photo: ", comma = ", ") =>
  `${photo}${"And" + "rew"} Ratto${comma}<a href="https://commons.wikimedia.org/wiki/File:Union_Square_Vigil_(${file}).jpg">CC BY 2.0</a>`;

/** Exact lines that may stay (path, then the line's text). Keep this short. */
export const ALLOW: [string, string][] = [
  ["apps/web/src/features/stories/assaults-on-asian-new-yorkers.html", credit("51053904006")],
  ["apps/web/src/features/stories/assaults-on-asian-new-yorkers.html", credit("51053175533")],
  // The story's Spanish and Chinese editions (Chinese written in Simplified, generated in Traditional).
  ...["51053904006", "51053175533"].flatMap((f): [string, string][] => [
    ["apps/web/src/features/stories/es/assaults-on-asian-new-yorkers.html", credit(f, "Foto: ")],
    ["apps/web/src/features/stories/zh-hans/assaults-on-asian-new-yorkers.html", credit(f, "摄影：", "，")],
    ["apps/web/src/features/stories/zh-hant/assaults-on-asian-new-yorkers.html", credit(f, "攝影：", "，")],
  ]),
  // The same photo's credit on the stories list.
  ["apps/web/src/features/stories/stories.json", '"text": "Photo: ' + "And" + 'rew Ratto, CC BY 2.0",'],
];

export function offences(path: string, text: string): { line: number; text: string }[] {
  if (SKIP.test(path) || !TEXT.test(path)) return [];
  const out: { line: number; text: string }[] = [];
  text.split("\n").forEach((l, i) => {
    if (!PATTERNS.some((p) => p.test(l))) return;
    if (ALLOW.some(([f, a]) => f === path && l.trim() === a)) return;
    out.push({ line: i + 1, text: l.trim() });
  });
  return out;
}

if (import.meta.main) {
  const files = (await Bun.$`git ls-files`.text()).split("\n").filter(Boolean);
  let bad = 0;
  for (const f of files) {
    if (SKIP.test(f) || !TEXT.test(f)) continue;
    const text = await Bun.file(f)
      .text()
      .catch(() => "");
    for (const o of offences(f, text)) {
      console.log(
        `${f}:${o.line}: names a person; explain the reason in product terms instead: ${o.text.slice(0, 120)}`,
      );
      bad++;
    }
  }
  if (bad) process.exit(1);
  console.log(`voice: ok (${files.length} files)`);
}
