// One Durable Object keeps Ask's books: spend reservations and settlements, per-session and per-IP
// counts, and the answer cache. A single instance ("global") so the cap is exact, never eventually
// consistent. The AI Gateway's own monthly limit is the backstop if this ever fails open.
import { DurableObject } from "cloudflare:workers";
import { admit, LIMITS, nyDay, type Verdict } from "./budget";

interface Row { [k: string]: SqlStorageValue }

export class AskLedger extends DurableObject {
  private sql: SqlStorage;
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS spend (id TEXT PRIMARY KEY, month TEXT, day TEXT, session TEXT, ip TEXT, cost REAL, settled INTEGER, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS answers (key TEXT PRIMARY KEY, body TEXT, at INTEGER)`);
  }

  private one(q: string, ...b: SqlStorageValue[]): Row {
    return (this.sql.exec(q, ...b).toArray()[0] ?? {}) as Row;
  }

  /** Reserve the worst case for one question. Unsettled reservations older than a minute are dropped. */
  reserve(session: string, ip: string): Verdict & { id?: string } {
    const now = Date.now();
    this.sql.exec(`DELETE FROM spend WHERE settled = 0 AND at < ?`, now - 60_000);
    const { month, day, daysLeft } = nyDay(now);
    const m = Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE month = ?`, month).s);
    const d = Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE day = ?`, day).s);
    const s = this.one(`SELECT COALESCE(SUM(cost),0) s, COUNT(*) n FROM spend WHERE day = ? AND session = ?`, day, session);
    const i = this.one(`SELECT COALESCE(SUM(cost),0) s, COUNT(*) n FROM spend WHERE day = ? AND ip = ?`, day, ip);
    const v = admit(LIMITS, { month: m, monthBeforeToday: m - d, day: d, session: { spent: Number(s.s), questions: Number(s.n) }, ip: { spent: Number(i.s), questions: Number(i.n) } }, daysLeft);
    if (!v.ok) return v;
    const id = crypto.randomUUID();
    this.sql.exec(`INSERT INTO spend VALUES (?, ?, ?, ?, ?, ?, 0, ?)`, id, month, day, session, ip, LIMITS.ceiling, now);
    return { ok: true, id };
  }

  settle(id: string, cost: number) {
    this.sql.exec(`UPDATE spend SET cost = ?, settled = 1 WHERE id = ?`, cost, id);
  }

  /** Month to date, for the 80% alert and the about page. */
  status() {
    const { month, day } = nyDay(Date.now());
    return {
      month: Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE month = ?`, month).s),
      today: Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE day = ?`, day).s),
      questions: Number(this.one(`SELECT COUNT(*) n FROM spend WHERE month = ?`, month).n),
      cap: LIMITS.monthCap,
    };
  }

  cached(key: string): string | undefined {
    const r = this.one(`SELECT body, at FROM answers WHERE key = ?`, key);
    return typeof r.body === "string" && Date.now() - Number(r.at) < 86_400_000 ? r.body : undefined;
  }

  store(key: string, body: string) {
    this.sql.exec(`INSERT OR REPLACE INTO answers VALUES (?, ?, ?)`, key, body, Date.now());
  }
}
