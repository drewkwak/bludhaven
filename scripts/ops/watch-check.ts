// Checks Pier Watch in production from outside: the yes/no checks at /ops/watch?verdict and the quiet-week facts at ?facts, including whether an email was owed last Monday (see
// apps/web/src/features/watch/ops.server.ts; nothing about who watches what), the OATH hearing
// columns the Watch email reads from NYC Open Data, and, with --test, one test digest for a public
// building sent to the owner's own address. Prints yes/no, counts of public records and HTTP codes
// only: CI logs are public. The full report is for the owner's browser at /ops/watch.
//
//   OWNER_KEY=… bun scripts/ops/watch-check.ts <site host> [--test <bbl> [days back, default 90]]
import { hearingsOf, hearingsUrl } from "../../apps/web/src/features/watch/hearings.server";

const ownerKey = process.env.OWNER_KEY;
const [host = "", flag, testBbl = "", days = "90"] = process.argv.slice(2);
if (!host) {
  console.log("usage: OWNER_KEY=… bun scripts/ops/watch-check.ts <site host> [--test <bbl>]");
  process.exit(2);
}
const site = `https://${host}`;
const UA = "Mozilla/5.0 PierInternal watch-check";
const day = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const today = day(Date.now());

// 1. The checks.
const pass = ownerKey
  ? (
      await fetch(`${site}/owner?key=${encodeURIComponent(ownerKey)}`, {
        redirect: "manual",
        headers: { "user-agent": UA },
      })
    ).headers
      .get("set-cookie")
      ?.split(";")[0]
  : undefined;
if (!pass) console.log("Owner report: no owner pass (OWNER_KEY missing or refused)");
else {
  const r = await fetch(`${site}/ops/watch?verdict`, { headers: { cookie: pass, "user-agent": UA } });
  console.log(`Watch checks: HTTP ${r.status}`);
  const v: unknown = await r.json().catch(() => null);
  if (typeof v === "object" && v !== null)
    for (const [k, ok] of Object.entries(v)) if (typeof ok === "boolean") console.log(`  ${ok ? "ok  " : "FAIL"} ${k}`);
  const f = await fetch(`${site}/ops/watch?facts`, { headers: { cookie: pass, "user-agent": UA } });
  console.log(`\nWhy a week is quiet: HTTP ${f.status}`);
  const q: unknown = await f.json().catch(() => null);
  if (typeof q === "object" && q !== null)
    for (const [k, yes] of Object.entries(q)) if (typeof yes === "boolean") console.log(`  ${yes ? "yes" : "no "} ${k}`);
}

// 2. The hearing columns: any upcoming hearings city-wide, then the Watch query for one of their lots.
{
  const q = new URLSearchParams({
    $select: "boro,block,lot,hearing_date",
    $where: `hearing_date >= '${today.replace(/-/g, "")}'`,
    $limit: "5",
  });
  const r = await fetch(`https://data.cityofnewyork.us/resource/6bgk-3dad.json?${q}`, {
    headers: { "user-agent": UA },
  });
  type Row = { boro?: string; block?: string; lot?: string; hearing_date?: string };
  const body: unknown = await r.json().catch(() => []);
  const rows: Row[] = Array.isArray(body) ? body.filter((x): x is Row => typeof x === "object" && x !== null) : [];
  console.log(`\nHearings city-wide from today: HTTP ${r.status}, ${Array.isArray(rows) ? rows.length : "?"} row(s)`);
  if (Array.isArray(rows))
    for (const x of rows)
      console.log(
        `  boro ${x.boro?.length ?? 0} chars, block ${x.block?.length ?? 0}, lot ${x.lot?.length ?? 0}, hearing_date shape ${(x.hearing_date ?? "").replace(/\d/g, "9")}`,
      );
  const first = Array.isArray(rows) ? rows[0] : undefined;
  if (first?.boro && first.block && first.lot) {
    const bbl = `${first.boro}${first.block.padStart(5, "0").slice(-5)}${first.lot.padStart(4, "0").slice(-4)}`;
    const w = await fetch(hearingsUrl(bbl, today), { headers: { "user-agent": UA } });
    const got = hearingsOf(await w.json().catch(() => null));
    console.log(
      `  Watch's own query for one of those lots: HTTP ${w.status}, ${got.length} hearing(s) parsed, dates ${got.map((h) => h.date).join(", ") || "none"}`,
    );
  }
}

// 3. A test digest to the owner's own address.
if (flag === "--test" && pass && /^[1-5]\d{9}$/.test(testBbl)) {
  const since = day(Date.now() - (Number(days) || 90) * 86_400_000);
  const r = await fetch(`${site}/ops/watch`, {
    method: "POST",
    headers: { cookie: pass, "user-agent": UA, origin: site, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ act: "test", bbl: testBbl, since }),
  });
  const t: unknown = await r.json().catch(() => null);
  const sent = typeof t === "object" && t !== null && Reflect.get(t, "sent") === true;
  const n: unknown = typeof t === "object" && t !== null ? Reflect.get(t, "records") : undefined;
  console.log(
    `\nTest digest for a public building (records after ${since}): HTTP ${r.status}, sent ${sent}, ${typeof n === "number" ? n : "?"} record(s)`,
  );
}
