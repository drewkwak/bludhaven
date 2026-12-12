import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { paths } from "./config";

export const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

export const PLACE_TILES = {
  tract: "tract-2020",
  nta: "nta-2020",
  zip: "zip-2020",
  borough: "borough",
} as const;
export type PlaceLevel = keyof typeof PLACE_TILES;

export class Duck {
  private constructor(
    private readonly db: DuckDBInstance,
    readonly conn: DuckDBConnection,
  ) {}
  static async open(path = ":memory:") {
    const db = await DuckDBInstance.create(path, { threads: "4", memory_limit: "3GB" });
    return new Duck(db, await db.connect());
  }
  async run(sql: string) {
    await this.conn.run(sql);
  }
  async all<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    const r = await this.conn.runAndReadAll(sql);
    return r.getRowObjectsJson() as T[];
  }
  async one<T = Record<string, unknown>>(sql: string): Promise<T | undefined> {
    return (await this.all<T>(sql))[0];
  }
  async spatial() {
    await this.run("INSTALL spatial; LOAD spatial; SET geometry_always_xy = true;");
  }
  close() {
    this.conn.closeSync();
  }
}

/** Open a DuckDB connection, run `fn`, and always close it. */
export async function withDuck<T>(fn: (d: Duck) => Promise<T>, path = ":memory:"): Promise<T> {
  const d = await Duck.open(path);
  try {
    return await fn(d);
  } finally {
    d.close();
  }
}

/** Open a DuckDB connection with the spatial extension loaded, run `fn`, and always close it. */
export async function withSpatial<T>(fn: (d: Duck) => Promise<T>, path = ":memory:"): Promise<T> {
  return withDuck(async (d) => {
    await d.spatial();
    return fn(d);
  }, path);
}

/** Load tile polygon tables (`poly_tract`, `poly_nta`, `poly_zip`, `poly_borough`) from work/tiles/*.geojsons. */
export async function loadPlacePolys(d: Duck, levels: readonly PlaceLevel[] = ["tract", "nta", "zip"]) {
  for (const level of levels)
    await d.run(
      `CREATE OR REPLACE TEMP TABLE poly_${level} AS SELECT geo_id, geom FROM ST_Read(${q(paths.work("tiles", `${PLACE_TILES[level]}.geojsons`))})`,
    );
}
