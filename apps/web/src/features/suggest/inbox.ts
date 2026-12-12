// Suggestion inbox SQLite storage (Durable Object SqlStorage / bun:sqlite in tests).
import { type Draft, type Status, type Suggestion, isStatus } from "./shape";

const [PER_NETWORK, PER_DAY] = [8, 400];
export const nyDay = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export interface Sql {
  exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: SqlStorageValue[]): { toArray(): T[] };
}

export class Inbox {
  constructor(private sql: Sql) {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS suggestions (id TEXT PRIMARY KEY, at INTEGER, kind TEXT, text TEXT, contact TEXT, page TEXT, lang TEXT, status TEXT, note TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sends (who TEXT PRIMARY KEY, day TEXT, n INTEGER)`);
  }

  add(d: Draft, who: string, now = Date.now()): boolean {
    const day = nyDay(now);
    this.sql.exec(`DELETE FROM sends WHERE day != ?`, day);
    const [r] = this.sql.exec<{ mine: number; all: number }>(`SELECT COALESCE(SUM(n * (who = ?)),0) mine, COALESCE(SUM(n),0) "all" FROM sends`, who).toArray();
    if ((r?.mine ?? 0) >= PER_NETWORK || (r?.all ?? 0) >= PER_DAY) return false;
    this.sql.exec(`INSERT INTO sends VALUES (?, ?, 1) ON CONFLICT (who) DO UPDATE SET n = n + 1`, who, day);
    this.sql.exec(`INSERT INTO suggestions VALUES (?, ?, ?, ?, ?, ?, ?, 'new', '')`, crypto.randomUUID(), now, d.kind, d.text, d.contact, d.page, d.lang);
    return true;
  }

  list(status: Status | "open"): Suggestion[] {
    const where = status === "open" ? `status IN ('new','planned')` : `status = ?`;
    return this.sql.exec<Suggestion & Record<string, SqlStorageValue>>(`SELECT * FROM suggestions WHERE ${where} ORDER BY at DESC LIMIT 300`, ...(status === "open" ? [] : [status])).toArray();
  }

  counts(): Partial<Record<Status, number>> {
    return Object.fromEntries(this.sql.exec<{ status: string; n: number }>(`SELECT status, COUNT(*) n FROM suggestions GROUP BY status`).toArray().map((r) => [r.status, r.n]));
  }

  update(id: string, status: unknown, note: string): void {
    this.sql.exec(`UPDATE suggestions SET status = COALESCE(?, status), note = ? WHERE id = ?`, isStatus(status) ? status : null, note.slice(0, 2000), id);
  }
}
