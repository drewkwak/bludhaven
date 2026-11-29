// Citi Bike trips, from the operator's monthly trip files (not Socrata). Each month is ~0.2-1 GB
// zipped, so a month is downloaded, counted by start location, month and rider type with DuckDB,
// and only that count (plus the zip's sha256) is kept: the same CSV shape the point build reads.
// The gate is the file's ETag: a month already counted with the same ETag is skipped.
import { mkdir, readdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { paths } from "../../config";
import { Duck, q } from "../../duck";
import { log } from "../../log";
import type { PartMeta } from "../points/pull";

const BUCKET =
  process.env.CITIBIKE_TRIPDATA_URL ?? "https://s3.amazonaws.com/tripdata";

async function list(prefix: string) {
  const t = await (
    await fetch(`${BUCKET}/?list-type=2&prefix=${prefix}`)
  ).text();
  return [
    ...t.matchAll(
      /<Key>(\d{6}-citibike-tripdata\.zip)<\/Key>.*?<ETag>"?([^<"]+)"?<\/ETag>/g,
    ),
  ].map((m) => ({ key: m[1]!, etag: m[2]! }));
}

async function sh(cmd: string[]) {
  const p = Bun.spawn(cmd, { stdout: "ignore", stderr: "pipe" });
  const [err, code] = await Promise.all([
    new Response(p.stderr).text(),
    p.exited,
  ]);
  if (code !== 0) throw new Error(`${cmd[0]} failed: ${err.slice(-500)}`);
}

/** Months from `from` (YYYY) on. */
export async function pullCitibike(from = 2025) {
  const dir = paths.raw("points", "citibike");
  const tmp = paths.work("citibike");
  await mkdir(dir, { recursive: true });
  const etagsFile = `${dir}/etags.json`;
  const etags: Record<string, string> = (await Bun.file(etagsFile).exists())
    ? await Bun.file(etagsFile).json()
    : {};
  const thisYear = new Date().getFullYear();
  const files = (
    await Promise.all(
      Array.from({ length: thisYear - from + 1 }, (_, i) =>
        list(String(from + i)),
      ),
    )
  ).flat();
  const d = await Duck.open();
  for (const f of files) {
    const month = f.key.slice(0, 6);
    if (
      etags[month] === f.etag &&
      (await Bun.file(`${dir}/${month}.csv`).exists())
    )
      continue;
    const t0 = performance.now();
    await rm(tmp, { recursive: true, force: true });
    await mkdir(tmp, { recursive: true });
    const zip = `${tmp}/${f.key}`;
    await sh(["curl", "-sfL", "--retry", "4", "-o", zip, `${BUCKET}/${f.key}`]);
    const sha = createHash("sha256")
      .update(new Uint8Array(await Bun.file(zip).arrayBuffer()))
      .digest("hex");
    await sh(["unzip", "-q", "-o", zip, "-d", `${tmp}/x`]);
    const csvs = (await readdir(`${tmp}/x`, { recursive: true }))
      .filter((p) => p.endsWith(".csv") && !p.includes("__MACOSX"))
      .map((p) => `${tmp}/x/${p}`);
    const out = `${dir}/${month}.csv`;
    await d.run(`COPY (
      SELECT round(TRY_CAST(start_lat AS DOUBLE), 4) lat, round(TRY_CAST(start_lng AS DOUBLE), 4) lon, member_casual c,
             strftime(date_trunc('month', TRY_CAST(started_at AS TIMESTAMP)), '%Y-%m-01T00:00:00.000') m, count(*) n_trips
      FROM read_csv([${csvs.map(q).join(",")}], all_varchar=true, union_by_name=true, header=true)
      WHERE TRY_CAST(started_at AS TIMESTAMP) IS NOT NULL GROUP BY ALL ORDER BY ALL) TO ${q(out)} (HEADER, DELIMITER ',')`);
    await Bun.write(`${out}.sha256`, `${sha}  ${f.key}\n`);
    etags[month] = f.etag;
    await Bun.write(etagsFile, JSON.stringify(etags, null, 1));
    await rm(tmp, { recursive: true, force: true });
    log(
      `citibike ${month}: counted in ${((performance.now() - t0) / 1000).toFixed(0)} s`,
    );
  }
  d.close();
  const months = Object.keys(etags).sort();
  const last = months[months.length - 1]!;
  const meta: PartMeta = {
    rowsUpdatedAt: Math.floor(Date.now() / 1000),
    watermark: null,
    through: `${last.slice(0, 4)}-${last.slice(4)}-28`,
    years: [...new Set(months.map((m) => Number(m.slice(0, 4))))],
    pulledAt: new Date().toISOString(),
  };
  await Bun.write(`${dir}/meta.json`, JSON.stringify(meta, null, 1));
}
