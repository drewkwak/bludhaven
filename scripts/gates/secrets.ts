// G13 (local half): no Cloudflare account IDs, database IDs, bucket names or keys in tracked files.
// gitleaks runs in CI once Actions can run; this catches the project-specific patterns.
const files = (await Bun.$`git ls-files`.text()).split("\n").filter((f) => f && !f.endsWith(".lock") && f !== ".env.example");
const PATTERNS: [RegExp, string][] = [
  [/\b[0-9a-f]{32}\b/, "32-hex id (Cloudflare account or token)"],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/, "UUID (D1 database id?)"],
  [/bludhaven-(staging|prod)\b/, "bucket name"],
  [/[a-z0-9]\.workers\.dev\b/, "workers.dev hostname"],
  [/(AKIA|ASIA)[0-9A-Z]{16}/, "access key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
];
let bad = 0;
for (const f of files) {
  if (/\.(woff2|png|jpg|avif|pmtiles|bin)$/.test(f)) continue;
  const text = await Bun.file(f).text().catch(() => "");
  text.split("\n").forEach((l, i) => {
    for (const [re, what] of PATTERNS)
      if (re.test(l) && !/secrets-allow/.test(l)) {
        console.log(`${f}:${i + 1}: ${what}`);
        bad++;
      }
  });
}
if (bad) process.exit(1);
console.log(`secrets: ok (${files.length} files)`);

export {};
