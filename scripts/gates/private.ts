// G16 private: a private address must never come back into the repository. A private address was
// once the example building; open branches kept re-adding it after the scrub (#235). The list
// holds SHA-256 hashes and is kept out of the repository, so nothing here says what it guards. Each tracked
// text file is cut into the kinds of token the list covers (10- and 7-digit ids, "<number> <street>
// st", coordinates to 4 decimals, 2-3 word names) and each token's hash is looked up.
// To add an entry: bun scripts/gates/private.ts --hash "the exact token"

// The hashes live outside the repository: the PRIVATE_BLOCKLIST secret in CI, or the same line in a
// local .env (comma-separated SHA-256 hex). Without it the gate says so and passes.
const BLOCKED = new Set(
  (process.env.PRIVATE_BLOCKLIST ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean),
);
const sha = (s: string) => new Bun.CryptoHasher("sha256").update(s).digest("hex");
const checked = new Set<string>();

if (process.argv[2] === "--hash") {
  console.log(sha(process.argv.slice(3).join(" ").toLowerCase()));
  process.exit(0);
}

/** Every token of the kinds BLOCKED holds, lowercased; street words folded ("street" -> "st"). */
export function tokens(text: string): string[] {
  const t = text.toLowerCase();
  const out: string[] = [];
  for (const m of t.matchAll(/(?<![\d.])\d{10}(?!\d)|(?<![\d.])\d{7}(?!\d)/g)) out.push(m[0]);
  for (const m of t.matchAll(/-?\d{2}\.\d{4}/g)) out.push(m[0]);
  for (const m of t.matchAll(/\b(\d{1,5}) ([a-z]+) (street|st)\b/g)) out.push(`${m[1]} ${m[2]} st`);
  const words = t.match(/[a-z]+/g) ?? [];
  for (let i = 0; i + 1 < words.length; i++) {
    out.push(`${words[i]} ${words[i + 1]}`);
    if (i + 2 < words.length) out.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  return out;
}

export function blocked(text: string): boolean {
  if (!BLOCKED.size) return false;
  for (const x of tokens(text)) {
    if (checked.has(x)) continue;
    if (BLOCKED.has(sha(x))) return true;
    checked.add(x);
  }
  return false;
}

if (import.meta.main) {
  if (!BLOCKED.size) {
    // CI on this repository always has the list (PRIVATE_REQUIRED is set there), so an empty one
    // means the secret went missing and the gate would pass without checking anything.
    if (process.env.PRIVATE_REQUIRED === "true") {
      console.log("private: PRIVATE_BLOCKLIST is empty but required here; check the repository secret");
      process.exit(1);
    }
    console.log("private: skipped (PRIVATE_BLOCKLIST is not set)");
    process.exit(0);
  }
  const files = (await Bun.$`git ls-files`.text())
    .split("\n")
    .filter((f) => f && !/\.(woff2?|png|jpe?g|avif|webp|pmtiles|bin|lock|mp4)$/.test(f));
  let bad = 0;
  for (const f of files) {
    const text = await Bun.file(f)
      .text()
      .catch(() => "");
    text.split("\n").forEach((l, i) => {
      if (blocked(l)) {
        console.log(`${f}:${i + 1}: a blocked private address, lot or name (see scripts/gates/private.ts)`);
        bad++;
      }
    });
  }
  if (bad) process.exit(1);
  console.log(`private: ok (${files.length} files)`);
}
