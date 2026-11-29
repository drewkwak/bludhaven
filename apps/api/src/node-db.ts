// Development: the same database file through Node's built-in SQLite, read-only.
import { DatabaseSync } from "node:sqlite";
import type { Db } from "./app";

export function nodeDb(file: string): Db {
  const db = new DatabaseSync(file, { readOnly: true });
  return {
    all: async <T>(sql: string, params: unknown[]) =>
      db.prepare(sql).all(...(params as never[])) as T[],
  };
}
