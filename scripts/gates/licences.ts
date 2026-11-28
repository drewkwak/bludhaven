// G14 (local half): every installed package's licence is on the allowlist.
import { Glob } from "bun";

const ALLOW = /^(\(?(MIT|ISC|BSD-2-Clause|BSD-3-Clause|0BSD|Apache-2\.0|MPL-2\.0|OFL-1\.1|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|Python-2\.0|CC-BY-4\.0)( (OR|AND) )?)+\)?$/;
const seen = new Map<string, string>();
for await (const f of new Glob("node_modules/.bun/*/node_modules/**/package.json").scan({ cwd: ".", followSymlinks: false })) {
  if (f.split("node_modules").length > 3) continue;
  try {
    const p = JSON.parse(await Bun.file(f).text());
    if (!p.name || !p.version) continue;
    const lic = typeof p.license === "string" ? p.license : p.license?.type ?? (Array.isArray(p.licenses) ? p.licenses.map((l: { type: string }) => l.type).join(" OR ") : "UNKNOWN");
    seen.set(`${p.name}@${p.version}`, lic);
  } catch {}
}
const bad = [...seen].filter(([, l]) => !ALLOW.test(l));
for (const [n, l] of bad) console.log(`${n}: ${l}`);
console.log(`licences: ${seen.size} packages, ${bad.length} outside the allowlist`);
if (bad.length) process.exit(1);
