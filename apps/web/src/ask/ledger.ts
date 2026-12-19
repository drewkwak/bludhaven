// One Durable Object keeps Ask's books: the shared question pool and its contributions, spend
// reservations and settlements, per-session and per-IP counts, Turnstile passes, and the answer
// cache. A single instance ("global") so the cap is exact, never eventually
// consistent. The AI Gateway's own monthly limit is the backstop if this ever fails open.
import { DurableObject } from "cloudflare:workers";
import { admit, LIMITS, type Limits, nyDay, POOL, split, unitsFor, type Verdict } from "./budget";

interface Row { [k: string]: SqlStorageValue }

/** Bump to empty the answer cache once on the next start, e.g. when old answers must not be kept
 *  (2: Nov 29 2026, answers that named a private address used in examples). */
const ANSWERS_EPOCH = 2;
const DAY_MS = 86_400_000;
/** Picks among built-in answers a network may make in a day: generous, since each is one short call. */
const PICKS_PER_DAY = 400;

export class AskLedger extends DurableObject {
  private sql: SqlStorage;
  /** The month cap mirrors the AI Gateway spend limit; ASK_MONTH_CAP raises both together. */
  private limits: Limits;
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS spend (id TEXT PRIMARY KEY, month TEXT, day TEXT, session TEXT, ip TEXT, cost REAL, settled INTEGER, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS answers (key TEXT PRIMARY KEY, body TEXT, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER)`);
    if (Number(this.one(`SELECT v FROM meta WHERE k = 'answers_epoch'`).v ?? 0) !== ANSWERS_EPOCH) {
      this.sql.exec(`DELETE FROM answers`);
      this.sql.exec(`INSERT OR REPLACE INTO meta VALUES ('answers_epoch', ?)`, ANSWERS_EPOCH);
    }
    // The pool: credits in (the starting grant, then each contribution), questions out (units on
    // each spend row). What is left is their difference, so it is never a second number to keep in step.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS credits (id TEXT PRIMARY KEY, kind TEXT, cents INTEGER, questions INTEGER, at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS human (session TEXT PRIMARY KEY, until INTEGER)`);
    const cols = this.sql.exec(`PRAGMA table_info(spend)`).toArray();
    if (!cols.some((c) => c.name === "units")) this.sql.exec(`ALTER TABLE spend ADD COLUMN units INTEGER NOT NULL DEFAULT 0`);
    // A pick (Ask choosing among the built-in answers) is booked as spend, so the month cap stays
    // exact, but is never counted as a written answer against anyone's daily limit.
    if (!cols.some((c) => c.name === "pick")) this.sql.exec(`ALTER TABLE spend ADD COLUMN pick INTEGER NOT NULL DEFAULT 0`);
    this.limits = { ...LIMITS, monthCap: Number((env as { ASK_MONTH_CAP?: string }).ASK_MONTH_CAP) || LIMITS.monthCap };
    const start = Number((env as { ASK_POOL_START?: string }).ASK_POOL_START) || POOL.start;
    this.sql.exec(`INSERT OR IGNORE INTO credits VALUES ('start', 'start', 0, ?, ?)`, start, Date.now());
  }

  /** Questions left in the shared pool, never below zero. */
  left(): number {
    const credit = Number(this.one(`SELECT COALESCE(SUM(questions),0) n FROM credits`).n);
    const drawn = Number(this.one(`SELECT COALESCE(SUM(units),0) n FROM spend`).n);
    return Math.max(0, credit - drawn);
  }

  /** Add a paid contribution once (Stripe retries an event until it is acknowledged). */
  credit(id: string, cents: number): { added: number; left: number; duplicate: boolean } {
    if (this.one(`SELECT id FROM credits WHERE id = ?`, id).id) return { added: 0, left: this.left(), duplicate: true };
    const added = split(cents / 100).questions;
    this.sql.exec(`INSERT INTO credits VALUES (?, 'stripe', ?, ?, ?)`, id, cents, added, Date.now());
    return { added, left: this.left(), duplicate: false };
  }

  /** Has this visitor passed Turnstile in the last day, or not yet asked enough to need it? */
  needsCheck(session: string, ip: string): boolean {
    const now = Date.now();
    if (Number(this.one(`SELECT until FROM human WHERE session = ?`, session).until ?? 0) > now) return false;
    const { day } = nyDay(now);
    const n = Number(this.one(`SELECT COUNT(*) n FROM spend WHERE day = ? AND (ip = ? OR session = ?) AND units > 0`, day, ip, session).n);
    return n >= POOL.freeBeforeCheck;
  }

  passed(session: string) {
    const now = Date.now();
    this.sql.exec(`DELETE FROM human WHERE until < ?`, now);
    this.sql.exec(`INSERT OR REPLACE INTO human VALUES (?, ?)`, session, now + 86_400_000);
  }

  /**
   * The daily limits only read today's rows, so who asked is dropped from every earlier row: the
   * books keep each question's cost and pool units, never a network or a session past its day.
   */
  private forget(today: string) {
    this.sql.exec(`UPDATE spend SET ip = '', session = '' WHERE day < ? AND (ip != '' OR session != '')`, today);
  }

  private one(q: string, ...b: SqlStorageValue[]): Row {
    return (this.sql.exec(q, ...b).toArray()[0] ?? {});
  }

  /**
   * Reserve the worst case for one question: `ceiling` dollars (the meter holds its calls to that)
   * and the pool questions that covers. A reservation stays booked until it settles: one dropped
   * while its question still ran let its spend go unbooked, so a request that dies keeps its
   * worst case (one ceiling) on the books, which is what it may have spent.
   * A pass holder's questions are booked under the pass, not the network, so they never use up
   * the limit of others on the same network.
   */
  reserve(session: string, ipIn: string, pass?: string, ceiling = this.limits.ceiling): Verdict & { id?: string; budget?: number } {
    const ip = pass ? `pass:${pass}` : ipIn;
    const now = Date.now();
    const { month, day, daysLeft } = nyDay(now);
    this.forget(day);
    const m = Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE month = ?`, month).s);
    const d = Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE day = ?`, day).s);
    const s = this.one(`SELECT COALESCE(SUM(cost),0) s, COUNT(*) n FROM spend WHERE day = ? AND session = ? AND pick = 0`, day, session);
    const i = this.one(`SELECT COALESCE(SUM(cost),0) s, COUNT(*) n FROM spend WHERE day = ? AND ip = ? AND pick = 0`, day, ip);
    const v = admit(this.limits, { month: m, monthBeforeToday: m - d, day: d, session: { spent: Number(s.s), questions: Number(s.n) }, ip: { spent: Number(i.s), questions: Number(i.n) }, pool: this.left() }, daysLeft, ceiling, !!pass);
    if (!v.ok) return v;
    const id = crypto.randomUUID();
    // The worst case is held from the pool while the models run; settling sets what it really drew.
    this.sql.exec(`INSERT INTO spend (id, month, day, session, ip, cost, settled, at, units) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`, id, month, day, session, ip, ceiling, now, unitsFor(ceiling));
    return { ok: true, id, budget: ceiling };
  }

  /**
   * Reserve one pick: Ask choosing which built-in answer fits a question, one short decision-model
   * call. It counts toward the month's spend but not toward the daily written-answer limits, and has
   * its own, higher daily limit per network.
   */
  reservePick(session: string, ipIn: string, pass?: string): { ok: boolean; id?: string } {
    const ip = pass ? `pass:${pass}` : ipIn;
    const now = Date.now();
    const { month, day } = nyDay(now);
    const m = Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE month = ?`, month).s);
    const n = Number(this.one(`SELECT COUNT(*) n FROM spend WHERE day = ? AND ip = ? AND pick = 1`, day, ip).n);
    // The pick books the ceiling until it settles, so the month must have room for all of it.
    if (m + this.limits.ceiling > this.limits.monthCap || n >= PICKS_PER_DAY) return { ok: false };
    const id = crypto.randomUUID();
    this.sql.exec(`INSERT INTO spend (id, month, day, session, ip, cost, settled, at, units, pick) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, 1)`, id, month, day, session, ip, this.limits.ceiling, now);
    return { ok: true, id };
  }

  /** Settle a pick to its real cost. It draws nothing from the question pool. */
  settlePick(id: string, cost: number) {
    this.sql.exec(`UPDATE spend SET cost = ?, settled = 1, units = 0 WHERE id = ? AND pick = 1`, cost, id);
  }

  /** Settle a reservation to its real cost, and draw the pool questions that cost covers. */
  settle(id: string, cost: number): number {
    this.sql.exec(`UPDATE spend SET cost = ?, settled = 1, units = ? WHERE id = ?`, cost, unitsFor(cost), id);
    return this.left();
  }

  /** Month to date, for the 80% alert and the about page. */
  status() {
    const { month, day } = nyDay(Date.now());
    return {
      month: Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE month = ?`, month).s),
      today: Number(this.one(`SELECT COALESCE(SUM(cost),0) s FROM spend WHERE day = ?`, day).s),
      questions: Number(this.one(`SELECT COUNT(*) n FROM spend WHERE month = ? AND pick = 0`, month).n),
      cap: this.limits.monthCap,
      pool: this.left(),
      contributed: Number(this.one(`SELECT COALESCE(SUM(cents),0) c FROM credits WHERE kind = 'stripe'`).c) / 100,
    };
  }

  cached(key: string): string | undefined {
    const r = this.one(`SELECT body, at FROM answers WHERE key = ?`, key);
    return typeof r.body === "string" && Date.now() - Number(r.at) < DAY_MS ? r.body : undefined;
  }

  store(key: string, body: string) {
    const now = Date.now();
    // An answer past its day is never served again, so it is not kept either.
    this.sql.exec(`DELETE FROM answers WHERE at < ?`, now - DAY_MS);
    this.sql.exec(`INSERT OR REPLACE INTO answers VALUES (?, ?, ?)`, key, body, now);
  }
}
