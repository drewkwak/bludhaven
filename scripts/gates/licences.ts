// G14 (local half): every package the project ships has a licence on the allowlist. "Ships" means
// the workspaces' dependencies and everything they pull in, read from bun.lock. Dev-only tools
// (Wrangler, Vite, TypeScript and what they pull in, such as sharp's LGPL libvips via Miniflare)
// never reach the built app or a self-hoster's deploy, so they are listed but do not fail the gate.
// Policy set by the maintainers, Nov 2026.
import { parseJsonc } from "../setup";

const ALLOW = /^(\(?(MIT|ISC|BSD-2-Clause|BSD-3-Clause|0BSD|Apache-2\.0|MPL-2\.0|OFL-1\.1|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|Python-2\.0|CC-BY-4\.0)( (OR|AND) )?)+\)?$/;

type Deps = Record<string, string>;
interface Meta { dependencies?: Deps; optionalDependencies?: Deps; peerDependencies?: Deps; optionalPeers?: string[] }
const lock = parseJsonc(await Bun.file("bun.lock").text()) as unknown as {
  workspaces: Record<string, { name?: string; dependencies?: Deps; optionalDependencies?: Deps }>;
  packages: Record<string, [string, ...unknown[]]>;
};

/** bun.lock keys nested installs by path ("sharp/semver"); the nearest one up the path wins. */
function resolve(from: string, dep: string): string | undefined {
  const segs: string[] = [];
  for (const p of from ? from.split("/") : []) {
    if (segs.length && segs[segs.length - 1]!.startsWith("@") && !segs[segs.length - 1]!.includes("/")) segs[segs.length - 1] += `/${p}`;
    else segs.push(p);
  }
  for (let n = segs.length; n >= 0; n--) {
    const k = [...segs.slice(0, n), dep].join("/");
    if (lock.packages[k]) return k;
  }
  return undefined;
}

const workspaceNames = new Set(Object.values(lock.workspaces).map((w) => w.name));
const shipped = new Set<string>();
const queue: string[] = [];
for (const w of Object.values(lock.workspaces))
  for (const d of Object.keys({ ...w.dependencies, ...w.optionalDependencies })) if (!workspaceNames.has(d) && lock.packages[d]) queue.push(d);
for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
  if (shipped.has(k)) continue;
  shipped.add(k);
  const meta = lock.packages[k]![2] as Meta | undefined;
  const optionalPeers = new Set(meta?.optionalPeers ?? []);
  for (const d of Object.keys({ ...meta?.dependencies, ...meta?.optionalDependencies, ...meta?.peerDependencies })) {
    if (optionalPeers.has(d) || workspaceNames.has(d)) continue;
    const r = resolve(k, d);
    if (r) queue.push(r);
  }
}

/** The installed package.json's licence, or undefined for another platform's optional binary. */
async function licenceOf(id: string): Promise<string | undefined> {
  const name = id.slice(0, id.lastIndexOf("@"));
  const f = Bun.file(`node_modules/.bun/${id.replace("/", "+")}/node_modules/${name}/package.json`);
  if (!(await f.exists())) return undefined;
  const raw: unknown = JSON.parse(await f.text());
  if (typeof raw !== "object" || raw === null) return "UNKNOWN";
  if ("license" in raw) {
    if (typeof raw.license === "string") return raw.license;
    if (typeof raw.license === "object" && raw.license !== null && "type" in raw.license && typeof raw.license.type === "string")
      return raw.license.type;
  }
  if ("licenses" in raw && Array.isArray(raw.licenses))
    return raw.licenses.map((l) => (typeof l === "object" && l !== null && "type" in l ? String(l.type) : "")).join(" OR ");
  return "UNKNOWN";
}

let bad = 0, devOnly = 0, checked = 0;
const done = new Set<string>();
for (const [key, entry] of Object.entries(lock.packages)) {
  const id = entry[0];
  if (done.has(id) || id.includes("@workspace:")) continue;
  done.add(id);
  const lic = await licenceOf(id);
  if (lic === undefined) continue;
  checked++;
  if (ALLOW.test(lic)) continue;
  const ships = [...shipped].some((k) => lock.packages[k]![0] === id) || shipped.has(key);
  console.log(`${id}: ${lic}${ships ? "" : " (dev only, not shipped)"}`);
  if (ships) bad++;
  else devOnly++;
}
console.log(`licences: ${checked} packages, ${shipped.size} shipped, ${bad} shipped outside the allowlist, ${devOnly} dev only`);
if (bad) process.exit(1);
