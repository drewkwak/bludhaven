// W3.E: the address index. NYC's address points (CSCL, NYC Open Data uf93-f8nk), each joined to
// its 2020 tract and neighborhood, in one SQLite file with an FTS5 table. The same file is what D1
// holds: the API reads it with node:sqlite in development and D1 in production. Also writes the D1
// load as day-sized SQL files, so the free tier's 100,000 writes a day are never exceeded.
import { Database } from "bun:sqlite";
import { mkdir, readdir, rm } from "node:fs/promises";
import { paths } from "../config";
import { Duck, q } from "../duck";
import { latestBoundaries } from "../geo/fetch";
import { log } from "../log";

const BORO: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};
/** Rows per daily D1 load file: under the free tier's 100,000 writes, with room for index pages. */
export const ROWS_PER_DAY = 80_000;

export async function buildAddresses() {
  const dir = paths.raw("socrata", "uf93-f8nk");
  const csv = (await readdir(dir))
    .filter((f) => f.endsWith(".csv"))
    .sort()
    .pop();
  if (!csv)
    throw new Error(
      "no address points pulled: see the curl command in docs/self-hosting.md",
    );
  const b = await latestBoundaries();
  const d = await Duck.open();
  await d.spatial();
  await d.run(`CREATE TEMP TABLE pt AS
    SELECT addresspointid::BIGINT id, trim(house_number) || coalesce(trim(house_number_suffix), '') house,
      regexp_replace(upper(trim(full_street_name)), '\\s+', ' ', 'g') street, boroughcode::VARCHAR boro, zipcode::VARCHAR zip, bin::VARCHAR bin,
      ST_GeomFromText(the_geom) g
    FROM read_csv(${q(`${dir}/${csv}`)}, header=true, all_varchar=true) WHERE the_geom IS NOT NULL AND house_number IS NOT NULL`);
  await d.run(
    `CREATE TEMP TABLE tr AS SELECT geoid, nta2020, ST_MakeValid(geom) geom FROM ST_Read(${q(b.tract2020)})`,
  );
  const rows = await d.all<{
    id: number;
    house: string;
    street: string;
    boro: string;
    zip: string | null;
    bin: string | null;
    x: number;
    y: number;
    tract: string | null;
    nta: string | null;
  }>(`
    SELECT pt.id, house, street, boro, zip, bin, ST_X(g) x, ST_Y(g) y, tr.geoid tract, tr.nta2020 nta
    FROM pt LEFT JOIN tr ON ST_Within(pt.g, tr.geom)
    QUALIFY row_number() OVER (PARTITION BY pt.id ORDER BY tr.geoid NULLS LAST) = 1 ORDER BY pt.id`);
  log(
    `addresses: ${rows.length.toLocaleString()} points, ${rows.filter((r) => !r.tract).length.toLocaleString()} outside any land tract`,
  );

  const out = paths.work("addresses.sqlite");
  await rm(out, { force: true });
  const db = new Database(out);
  db.exec(SCHEMA);
  const ins = db.prepare(
    `INSERT INTO addr (id, house, street, boro, zip, bin, lon, lat, tract, nta) VALUES (?,?,?,?,?,?,?,?,?,?)`,
  );
  const insF = db.prepare(`INSERT INTO addr_fts (rowid, t) VALUES (?, ?)`);
  db.transaction(() => {
    for (const r of rows) {
      const lon = Math.round(r.x * 1e6) / 1e6,
        lat = Math.round(r.y * 1e6) / 1e6;
      ins.run(
        Number(r.id),
        r.house,
        r.street,
        Number(r.boro),
        r.zip,
        r.bin,
        lon,
        lat,
        r.tract,
        r.nta,
      );
      insF.run(Number(r.id), ftsText(r.house, r.street, r.boro, r.zip));
    }
  })();
  db.exec(`INSERT INTO addr_fts(addr_fts) VALUES('optimize'); VACUUM;`);
  db.close();

  // Day-sized D1 load files. Each file is one transaction, so FTS5 writes its index in few pages.
  const d1 = paths.work("d1");
  await rm(d1, { recursive: true, force: true });
  await mkdir(d1, { recursive: true });
  await Bun.write(`${d1}/000-schema.sql`, SCHEMA);
  const esc = (v: string | null) =>
    v == null ? "NULL" : `'${v.replaceAll("'", "''")}'`;
  for (let i = 0, day = 1; i < rows.length; i += ROWS_PER_DAY, day++) {
    const chunk = rows.slice(i, i + ROWS_PER_DAY);
    const lines: string[] = [];
    for (let j = 0; j < chunk.length; j += 500) {
      const part = chunk.slice(j, j + 500);
      lines.push(
        `INSERT INTO addr (id, house, street, boro, zip, bin, lon, lat, tract, nta) VALUES ${part
          .map(
            (r) =>
              `(${Number(r.id)},${esc(r.house)},${esc(r.street)},${Number(r.boro)},${esc(r.zip)},${esc(r.bin)},${Math.round(r.x * 1e6) / 1e6},${Math.round(r.y * 1e6) / 1e6},${esc(r.tract)},${esc(r.nta)})`,
          )
          .join(",")};`,
      );
      lines.push(
        `INSERT INTO addr_fts (rowid, t) VALUES ${part.map((r) => `(${Number(r.id)},${esc(ftsText(r.house, r.street, r.boro, r.zip))})`).join(",")};`,
      );
    }
    await Bun.write(
      `${d1}/day-${String(day).padStart(3, "0")}.sql`,
      lines.join("\n") + "\n",
    );
  }
  log(
    `addresses: ${out}; D1 load in ${Math.ceil(rows.length / ROWS_PER_DAY)} daily files under ${d1}`,
  );
  d.close();
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS addr (
  id INTEGER PRIMARY KEY, house TEXT NOT NULL, street TEXT NOT NULL, boro INTEGER NOT NULL, zip TEXT, bin TEXT,
  lon REAL NOT NULL, lat REAL NOT NULL, tract TEXT, nta TEXT
);
CREATE INDEX IF NOT EXISTS addr_lat ON addr (lat);
CREATE VIRTUAL TABLE IF NOT EXISTS addr_fts USING fts5 (t, content='', tokenize='unicode61');
`;

/** What the full-text index holds: house, street, borough name and ZIP, all upper case. */
export function ftsText(
  house: string,
  street: string,
  boro: string,
  zip: string | null,
) {
  return `${house} ${street} ${(BORO[boro] ?? "").toUpperCase()} ${zip ?? ""}`.trim();
}
