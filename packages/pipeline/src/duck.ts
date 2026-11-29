import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";

export const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

export class Duck {
  private constructor(
    private readonly db: DuckDBInstance,
    readonly conn: DuckDBConnection,
  ) {}
  static async open(path = ":memory:") {
    const db = await DuckDBInstance.create(path, {
      threads: "4",
      memory_limit: "3GB",
    });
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
    await this.run(
      "INSTALL spatial; LOAD spatial; SET geometry_always_xy = true;",
    );
  }
  close() {
    this.conn.closeSync();
  }
}
