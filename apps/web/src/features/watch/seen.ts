// Which city records Pier Watch has already seen at each watched building, and the day it first
// saw each, in the email lists' Durable Object. A record is new to a subscriber when it was first
// seen after the last email they got. The first look at a building only records what is there
// (day ""), so a new watcher's first email isn't the building's whole history.
import type { Sql } from "../mail/book";

export class SeenBook {
  constructor(private sql: Sql) {
    sql.exec(`CREATE TABLE IF NOT EXISTS watch_seen (bbl TEXT, key TEXT, day TEXT, PRIMARY KEY (bbl, key))`);
  }

  /** Records the keys found at a lot today; returns how many were new. */
  see(bbl: string, keys: readonly string[], day: string): number {
    const first = this.sql.exec(`SELECT 1 FROM watch_seen WHERE bbl = ? LIMIT 1`, bbl).toArray().length === 0;
    // A marker, so a lot with no records yet still counts as looked at.
    if (first) this.sql.exec(`INSERT INTO watch_seen VALUES (?, '*', '')`, bbl);
    let n = 0;
    for (const k of keys) {
      const had = this.sql.exec(`SELECT 1 FROM watch_seen WHERE bbl = ? AND key = ?`, bbl, k).toArray().length > 0;
      if (had) continue;
      this.sql.exec(`INSERT INTO watch_seen VALUES (?, ?, ?)`, bbl, k, first ? "" : day);
      n++;
    }
    return first ? 0 : n;
  }

  /**
   * A new watcher's look: sets a lot's baseline if it has none, and records nothing at a lot
   * already watched. A record first seen there after that day's emails went out would carry the
   * day the other watchers were last sent, which since() excludes, so it would never reach them;
   * the next morning's look records it with its own day instead.
   */
  baseline(bbl: string, keys: readonly string[]): void {
    if (this.sql.exec(`SELECT 1 FROM watch_seen WHERE bbl = ? LIMIT 1`, bbl).toArray().length > 0) return;
    this.see(bbl, keys, "");
  }

  /** Keys first seen at a lot after a day (exclusive), oldest first. */
  since(bbl: string, day: string): string[] {
    return this.sql
      .exec<{ key: string }>(`SELECT key FROM watch_seen WHERE bbl = ? AND day > ? ORDER BY day, key`, bbl, day)
      .toArray()
      .map((r) => r.key);
  }

  /** Whether any look has been at a lot (its marker or a record is there). */
  looked(bbl: string): boolean {
    return this.sql.exec(`SELECT 1 FROM watch_seen WHERE bbl = ? LIMIT 1`, bbl).toArray().length > 0;
  }

  /** Every key recorded at a lot with the day it was first seen ("" for the baseline), the marker left out. */
  rows(bbl: string): { key: string; day: string }[] {
    return this.sql
      .exec<{ key: string; day: string }>(`SELECT key, day FROM watch_seen WHERE bbl = ? AND key != '*'`, bbl)
      .toArray();
  }

  /** Forgets lots nobody watches any more. */
  keepOnly(bbls: readonly string[]) {
    const all = this.sql.exec<{ bbl: string }>(`SELECT DISTINCT bbl FROM watch_seen`).toArray();
    const keep = new Set(bbls);
    for (const { bbl } of all) if (!keep.has(bbl)) this.sql.exec(`DELETE FROM watch_seen WHERE bbl = ?`, bbl);
  }
}
