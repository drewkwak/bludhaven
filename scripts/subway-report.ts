// Prints what a local subway build says about well-known stations, for checking a build by eye
// against what riders know (bun scripts/subway-report.ts after `bun pipeline sets:subway`).
import { Glob } from "bun";
import { resolve } from "node:path";

const dir = resolve(import.meta.dir, "..", process.env.DATA_DIR ?? ".data", "bucket/pub");
const files = [...new Glob("subwayfacts/*/index.json").scanSync(dir)];
if (!files.length) throw new Error(`no subway index under ${dir}`);
type C = {
  n: string;
  r: string;
  ada: number;
  st: string;
  late: number;
  nw?: number;
  lr: string;
  day?: number;
  we?: number;
  h?: number[];
  el?: { n: number; avail: number; outages: number };
};
const ix = (await Bun.file(`${dir}/${files.at(-1)}`).json()) as {
  as_of: unknown;
  totals: unknown;
  complexes: Record<string, C>;
  lines: Record<string, unknown>;
  track: { cells: [number, number, number, number, string][] };
};
const all = Object.entries(ix.complexes);
const show = ([id, c]: [string, C]) => {
  const { h, ...rest } = c;
  const peak = h ? h.indexOf(Math.max(...h)) : null;
  return `${id} ${JSON.stringify(rest)} peakHour=${peak} peak=${h && peak != null ? h[peak] : null}`;
};
console.log("as_of", JSON.stringify(ix.as_of));
console.log("totals", JSON.stringify(ix.totals));
for (const name of [
  "34 St-Herald Sq",
  "Grand Central-42 St",
  "14 St-Union Sq",
  "1 Av",
  "Jamaica-179 St",
  "Broadway Junction",
  "Court Sq",
  "Nostrand Av",
  "Smith-9 Sts",
  "Coney Island",
  "Times Sq-42 St",
  "61 St-Woodside",
])
  for (const e of all.filter(([, c]) => c.n.includes(name))) console.log("station", show(e));
console.log("lines", JSON.stringify(ix.lines));
const cells = ix.track.cells;
console.log("track cells", cells.length, "top", JSON.stringify([...cells].sort((a, b) => b[2] - a[2]).slice(0, 10)));
console.log(
  "elevators worst",
  JSON.stringify(
    all
      .filter(([, c]) => c.el)
      .sort((a, b) => a[1].el!.avail - b[1].el!.avail)
      .slice(0, 15)
      .map(([, c]) => [c.n, c.r, c.el]),
  ),
);
const by = (f: (c: C) => string) =>
  Object.entries(all.reduce<Record<string, number>>((o, [, c]) => ((o[f(c)] = (o[f(c)] ?? 0) + 1), o), {}));
console.log(
  "ada",
  JSON.stringify(by((c) => String(c.ada))),
  "late0",
  all
    .filter(([, c]) => c.late === 0)
    .map(([, c]) => `${c.n} (${c.r})`)
    .join("; "),
);
console.log(
  "night wait (minutes each way, 1 to 5 am)",
  JSON.stringify(by((c) => String(c.nw ?? "none")).sort((a, b) => Number(a[0]) - Number(b[0]))),
  "longest",
  [...all]
    .filter(([, c]) => c.nw != null)
    .sort((a, b) => b[1].nw! - a[1].nw!)
    .slice(0, 25)
    .map(([, c]) => `${c.n} (${c.r}) ${c.nw}`)
    .join("; "),
);
console.log(
  "busiest",
  JSON.stringify(
    [...all]
      .sort((a, b) => (b[1].day ?? 0) - (a[1].day ?? 0))
      .slice(0, 10)
      .map(([, c]) => [c.n, c.day, c.we]),
  ),
);
console.log(
  "no ridership",
  all
    .filter(([, c]) => c.day == null)
    .map(([, c]) => c.n)
    .join("; "),
);
