// The email lists' books, on the SQLite of one Durable Object (MailList in list.server), so nothing
// has to be set up by hand and the limits are exact.
//
// A signup waits in `pending` until its link is used (double opt-in); unused links go after 7 days.
// A confirmed signup is a row of `subs`, one per address and list: so a second Watch from the same
// address replaces the first, which is the one-free-building rule. Unsubscribing deletes the row and
// keeps only a salted hash of the address in `gone`, so nothing is sent to it again until it signs
// up and confirms anew.
import type { List, MailLang, Role, Signup } from "./shape";

/** Signups one network may start in a day, the whole site in a day, and links one address gets a day. */
export const PER_NETWORK = 6;
export const PER_DAY = 2000;
export const PER_ADDRESS = 3;
/** How long a confirmation link works. */
export const LINK_DAYS = 7;
const DAY_MS = 86_400_000;

export const nyDay = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** The part of a Durable Object's SqlStorage the books use (tests pass bun:sqlite). */
export interface Sql {
  exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: SqlStorageValue[]): { toArray(): T[] };
}

export interface Sub {
  email: string;
  list: List;
  topic: string;
  lang: MailLang;
  role: Role;
  pro: number;
  page: string;
  at: number;
  confirmed: number;
  unsub: string;
  /** The New York day of the last email sent to it ("" before the first). */
  last_sent: string;
}
export interface Pending extends Signup {
  token: string;
  at: number;
}

const token = () => {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
};

export class MailBook {
  constructor(private sql: Sql) {
    sql.exec(
      `CREATE TABLE IF NOT EXISTS pending (token TEXT PRIMARY KEY, email TEXT, list TEXT, topic TEXT, lang TEXT, role TEXT, pro INTEGER, page TEXT, at INTEGER)`,
    );
    sql.exec(
      `CREATE TABLE IF NOT EXISTS subs (email TEXT, list TEXT, topic TEXT, lang TEXT, role TEXT, pro INTEGER, page TEXT, at INTEGER, confirmed INTEGER, unsub TEXT UNIQUE, last_sent TEXT, PRIMARY KEY (email, list))`,
    );
    sql.exec(`CREATE TABLE IF NOT EXISTS gone (hash TEXT, list TEXT, PRIMARY KEY (hash, list))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS net (who TEXT PRIMARY KEY, day TEXT, n INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS mailed (email TEXT PRIMARY KEY, day TEXT, n INTEGER)`);
    // Watch Pro (watch/pro.ts): an address that pays, by its Stripe subscription. Kept apart from
    // subs, so changing building keeps Pro, and Pro ends only when Stripe says the subscription did.
    sql.exec(`CREATE TABLE IF NOT EXISTS paid (email TEXT, list TEXT, sub TEXT, since INTEGER, PRIMARY KEY (email, list))`);
  }

  /**
   * A new signup, waiting for its link: the link's token, or undefined when this network, this
   * address or the whole site is over today's limit. A newer signup for the same address and list
   * replaces an older one still waiting.
   */
  request(s: Signup, who: string, now = Date.now()): string | undefined {
    const day = nyDay(now);
    this.sql.exec(`DELETE FROM net WHERE day != ?`, day);
    this.sql.exec(`DELETE FROM mailed WHERE day != ?`, day);
    this.sql.exec(`DELETE FROM pending WHERE at < ?`, now - LINK_DAYS * DAY_MS);
    const [r] = this.sql
      .exec<{ mine: number; all: number }>(
        `SELECT COALESCE(SUM(n * (who = ?)),0) mine, COALESCE(SUM(n),0) "all" FROM net`,
        who,
      )
      .toArray();
    const [a] = this.sql.exec<{ n: number }>(`SELECT n FROM mailed WHERE email = ?`, s.email).toArray();
    if ((r?.mine ?? 0) >= PER_NETWORK || (r?.all ?? 0) >= PER_DAY || (a?.n ?? 0) >= PER_ADDRESS) return undefined;
    this.sql.exec(`INSERT INTO net VALUES (?, ?, 1) ON CONFLICT (who) DO UPDATE SET n = n + 1`, who, day);
    this.sql.exec(`INSERT INTO mailed VALUES (?, ?, 1) ON CONFLICT (email) DO UPDATE SET n = n + 1`, s.email, day);
    this.sql.exec(`DELETE FROM pending WHERE email = ? AND list = ?`, s.email, s.list);
    const t = token();
    this.sql.exec(
      `INSERT INTO pending VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      t,
      s.email,
      s.list,
      s.topic,
      s.lang,
      s.role,
      s.pro ? 1 : 0,
      s.page,
      now,
    );
    return t;
  }

  /** A signup still waiting for its link. */
  pending(t: string, now = Date.now()): Pending | undefined {
    const [p] = this.sql
      .exec<Omit<Pending, "pro"> & { pro: number } & Record<string, SqlStorageValue>>(
        `SELECT * FROM pending WHERE token = ? AND at >= ?`,
        t,
        now - LINK_DAYS * DAY_MS,
      )
      .toArray();
    return p ? { ...p, pro: p.pro === 1 } : undefined;
  }

  /** The address's current subscription to a list. */
  sub(email: string, list: List): Sub | undefined {
    return this.sql
      .exec<Sub & Record<string, SqlStorageValue>>(`SELECT * FROM subs WHERE email = ? AND list = ?`, email, list)
      .toArray()[0];
  }

  /**
   * The link was used: the signup becomes the address's subscription to its list, in place of any
   * earlier one (whose topic is returned as `replaced`). Undefined for an unknown or expired link.
   */
  confirm(t: string, now = Date.now()): { sub: Sub; replaced?: string } | undefined {
    const p = this.pending(t, now);
    if (!p) return undefined;
    const before = this.sub(p.email, p.list);
    const unsub = token();
    this.sql.exec(
      `INSERT OR REPLACE INTO subs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.email,
      p.list,
      p.topic,
      p.lang,
      p.role,
      p.pro ? 1 : 0,
      p.page,
      p.at,
      now,
      unsub,
      before && before.topic === p.topic ? before.last_sent : "",
    );
    this.sql.exec(`DELETE FROM pending WHERE token = ?`, t);
    const sub = this.sub(p.email, p.list);
    if (!sub) return undefined;
    return before && before.topic !== p.topic ? { sub, replaced: before.topic } : { sub };
  }

  /** The subscription an unsubscribe token belongs to. */
  byUnsub(u: string): Sub | undefined {
    return this.sql.exec<Sub & Record<string, SqlStorageValue>>(`SELECT * FROM subs WHERE unsub = ?`, u).toArray()[0];
  }

  /** Deletes the subscription and remembers the address's hash, so nothing more is sent to it. */
  unsubscribe(u: string, hash: string): Sub | undefined {
    const s = this.byUnsub(u);
    if (!s) return undefined;
    this.sql.exec(`DELETE FROM subs WHERE unsub = ?`, u);
    this.sql.exec(`INSERT OR IGNORE INTO gone VALUES (?, ?)`, hash, s.list);
    return s;
  }

  /** A confirmed signup clears an earlier unsubscribe. */
  welcomeBack(hash: string, list: List) {
    this.sql.exec(`DELETE FROM gone WHERE hash = ? AND list = ?`, hash, list);
  }

  isGone(hash: string, list: List): boolean {
    return this.sql.exec(`SELECT 1 FROM gone WHERE hash = ? AND list = ?`, hash, list).toArray().length > 0;
  }

  /** Confirmed subscribers of one list after an address, in address order, `limit` at a time. */
  batch(list: List, after = "", limit = 50): Sub[] {
    return this.sql
      .exec<Sub & Record<string, SqlStorageValue>>(
        `SELECT * FROM subs WHERE list = ? AND email > ? ORDER BY email LIMIT ?`,
        list,
        after,
        limit,
      )
      .toArray();
  }

  markSent(email: string, list: List, day: string) {
    this.sql.exec(`UPDATE subs SET last_sent = ? WHERE email = ? AND list = ?`, day, email, list);
  }

  /** The address pays for this list (Watch Pro), through this Stripe subscription. */
  setPaid(email: string, list: List, sub: string, now = Date.now()) {
    this.sql.exec(
      `INSERT INTO paid VALUES (?, ?, ?, ?) ON CONFLICT (email, list) DO UPDATE SET sub = excluded.sub`,
      email,
      list,
      sub,
      now,
    );
  }

  /** Pro ended: the subscription was cancelled or stopped paying. */
  unpaid(sub: string) {
    this.sql.exec(`DELETE FROM paid WHERE sub = ?`, sub);
  }

  isPaid(email: string, list: List): boolean {
    return this.sql.exec(`SELECT 1 FROM paid WHERE email = ? AND list = ?`, email, list).toArray().length > 0;
  }

  /** Every paying subscription of a list, to check with Stripe. */
  paidSubs(list: List): string[] {
    return this.sql
      .exec<{ sub: string }>(`SELECT sub FROM paid WHERE list = ? ORDER BY since`, list)
      .toArray()
      .map((r) => r.sub);
  }

  /** Confirmed subscribers of a list who pay for it, in address order. */
  paidBatch(list: List, after = "", limit = 50): Sub[] {
    return this.sql
      .exec<Sub & Record<string, SqlStorageValue>>(
        `SELECT s.* FROM subs s JOIN paid p ON p.email = s.email AND p.list = s.list WHERE s.list = ? AND s.email > ? ORDER BY s.email LIMIT ?`,
        list,
        after,
        limit,
      )
      .toArray();
  }

  /** Every topic someone on the list subscribes to (a Watch's lots). */
  topics(list: List): string[] {
    return this.sql
      .exec<{ topic: string }>(`SELECT DISTINCT topic FROM subs WHERE list = ? ORDER BY topic`, list)
      .toArray()
      .map((r) => r.topic);
  }

  /** The demand test: confirmed subscribers by role, and how many ticked the Pro box. */
  stats(list: List): { total: number; pro: number; pending: number; paying: number; roles: Record<string, number> } {
    const roles = Object.fromEntries(
      this.sql
        .exec<{ role: string; n: number }>(`SELECT role, COUNT(*) n FROM subs WHERE list = ? GROUP BY role`, list)
        .toArray()
        .map((r) => [r.role || "unsaid", r.n]),
    );
    const [t] = this.sql
      .exec<{ total: number; pro: number }>(
        `SELECT COUNT(*) total, COALESCE(SUM(pro),0) pro FROM subs WHERE list = ?`,
        list,
      )
      .toArray();
    const [p] = this.sql.exec<{ n: number }>(`SELECT COUNT(*) n FROM pending WHERE list = ?`, list).toArray();
    const [g] = this.sql.exec<{ n: number }>(`SELECT COUNT(*) n FROM paid WHERE list = ?`, list).toArray();
    return { total: t?.total ?? 0, pro: t?.pro ?? 0, pending: p?.n ?? 0, paying: g?.n ?? 0, roles };
  }
}
