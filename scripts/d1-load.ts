// Loads the address index into D1 one file at a time. Each address writes about three rows (the row,
// its FTS entry, the latitude index), so on the free tier (100,000 writes a day, shared by every D1
// database in the account) a file of 80,000 rows is too big for one day: lower ROWS_PER_DAY to
// about 30,000 there. On Workers Paid, pass --all.
// It remembers which files are done in .data/work/d1/progress.json and refuses to run twice in a
// UTC day. It writes to your Cloudflare account, so it only runs with --remote and a database name.
//   bun scripts/d1-load.ts --remote <d1-database-name> [--all]
import { readdir } from "node:fs/promises";

const [flag, db, mode] = process.argv.slice(2);
// --all: on Workers Paid there is no 100,000-a-day cap, so load every remaining file now.
const all = mode === "--all";
if (flag !== "--remote" || !db) {
  console.log("usage: bun scripts/d1-load.ts --remote <d1-database-name>   (writes to your Cloudflare D1)");
  process.exit(1);
}
const dir = ".data/work/d1";
const progress = Bun.file(`${dir}/progress.json`);
const st: { done: string[]; lastDay?: string } = (await progress.exists()) ? await progress.json() : { done: [] };
const today = new Date().toISOString().slice(0, 10);
if (st.lastDay === today && !all) {
  console.log(`Already loaded a file today (${today} UTC). Run again tomorrow.`);
  process.exit(0);
}
const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
// One day file per UTC day; the tiny schema file rides along with the first.
for (;;) {
  const next = files.find((f) => !st.done.includes(f));
  if (!next) {
    console.log(`All ${files.length} files are loaded.`);
    break;
  }
  console.log(`Loading ${next} into ${db} (${st.done.length + 1} of ${files.length})…`);
  const p = Bun.spawnSync(["bunx", "wrangler", "d1", "execute", db, "--remote", "--yes", `--file=${dir}/${next}`], { stdout: "inherit", stderr: "inherit" });
  if (p.exitCode !== 0) process.exit(p.exitCode ?? 1);
  st.done.push(next);
  if (next !== "000-schema.sql") st.lastDay = today;
  await Bun.write(progress, JSON.stringify(st, null, 1));
  if (next === "000-schema.sql" || all) continue;
  console.log(`Done for today. ${files.length - st.done.length} files left.`);
  break;
}
