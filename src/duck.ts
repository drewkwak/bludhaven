import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { Effect } from "effect";
import { DuckError } from "./errors";

export const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

export class Duck {
  private constructor(private readonly db: DuckDBInstance, readonly conn: DuckDBConnection) {}

  static open(path = ":memory:", tempDir?: string) {
    return Effect.tryPromise({
      try: async () => {
        const db = await DuckDBInstance.create(path, tempDir ? { temp_directory: tempDir } : {});
        const c = await db.connect();
        return new Duck(db, c);
      },
      catch: (e) => new DuckError({ message: String(e) }),
    });
  }

  /** A second connection on the same database, for concurrent work. */
  fork() {
    return Effect.tryPromise({
      try: async () => new Duck(this.db, await this.db.connect()),
      catch: (e) => new DuckError({ message: String(e) }),
    });
  }

  run(sql: string) {
    return Effect.tryPromise({
      try: () => this.conn.run(sql).then(() => undefined),
      catch: (e) => new DuckError({ message: String(e), sql }),
    });
  }

  all<T = Record<string, unknown>>(sql: string) {
    return Effect.tryPromise({
      try: async () => (await this.conn.runAndReadAll(sql)).getRowObjectsJson() as T[],
      catch: (e) => new DuckError({ message: String(e), sql }),
    });
  }

  one<T = Record<string, unknown>>(sql: string) {
    return this.all<T>(sql).pipe(Effect.map((r) => r[0] as T));
  }

  close() {
    return Effect.sync(() => this.conn.closeSync());
  }
}
