// The API Worker on D1. Bindings come from the gitignored Wrangler config (C9).
import { makeApp, type Db } from "./app";

interface Env {
  DB: D1Database;
}
const d1 = (env: unknown): Db => ({
  all: async <T>(sql: string, params: unknown[]) =>
    ((
      await (env as Env).DB.prepare(sql)
        .bind(...params)
        .all<T>()
    ).results ?? []) as T[],
});
export default makeApp(d1);
