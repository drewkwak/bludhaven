// The private question report (ADR 0017): reads the question log, product events and real-user
// vitals from Workers Analytics Engine, clusters the unanswered and refused questions with Workers
// AI embeddings (word overlap if those are unavailable), and writes the report.
//
//   CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/analytics/report.ts bludhaven-web-staging [days] [--out dir] [--quiet]
//
// The token needs Account Analytics Read, and Workers AI Read for embeddings. --out writes
// latest.json and latest.md there; without it the Markdown goes to stdout. --quiet prints counts
// only, never question text: the questions workflow runs in a public repository's logs.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { blobOf, doubleOf } from "../../packages/schema/src/analytics";
import { buildReport, clusterIndex, failedQuestions, reportMarkdown, type EventRec, type QuestionRec, type VitalRec } from "../../apps/web/src/features/analytics/report";
import { aeDataset, cfEnv, createCfClient } from "../lib/cf";

const args = process.argv.slice(2);
const flag = (k: string) => { const i = args.indexOf(k); return i < 0 ? undefined : args.splice(i, 2)[1] ?? ""; };
const quiet = args.includes("--quiet") ? (args.splice(args.indexOf("--quiet"), 1), true) : false;
const out = flag("--out");
const worker = args[0];
const days = Math.max(1, Math.min(30, Number(args[1] ?? 7)));
const env = cfEnv();
if (!worker || !env) {
  console.log("usage: CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… bun scripts/analytics/report.ts <app Worker name> [days] [--out dir] [--quiet]");
  process.exit(2);
}
const cf = createCfClient(env.account, env.token);
const ds = (kind: string) => aeDataset(worker, kind);

async function sql<T>(q: string): Promise<T[]> {
  const r = await cf.sql<T>(q, true);
  if (!r.ok) throw new Error(`the SQL API answered ${r.status}: ${(r.error ?? "").slice(0, 300)}`);
  return r.data;
}

const qb = (n: Parameters<typeof blobOf>[1]) => blobOf("question", n);
const eb = (n: Parameters<typeof blobOf>[1]) => blobOf("event", n);
const span = 4 * days;
const [qRows, eRows, vRows] = await Promise.all([
  sql<Record<string, string | number>>(`SELECT ${qb("text")} AS text, ${qb("display")} AS display, ${qb("outcome")} AS outcome, ${qb("route")} AS route, ${qb("reason")} AS reason,
    ${qb("template")} AS template, ${qb("grammar")} AS grammar, ${qb("session")} AS session, ${qb("qid")} AS qid, ${doubleOf("ms")} AS ms, ${doubleOf("cost")} AS cost,
    _sample_interval AS w, toUnixTimestamp(timestamp) AS at FROM ${ds("questions")} WHERE timestamp > NOW() - INTERVAL '${span}' DAY LIMIT 50000`),
  sql<Record<string, string | number>>(`SELECT ${eb("kind")} AS kind, ${eb("route")} AS route, ${eb("detail")} AS detail, ${eb("qid")} AS qid, SUM(_sample_interval) AS w
    FROM ${ds("events")} WHERE timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY kind, route, detail, qid LIMIT 50000`),
  sql<Record<string, string | number>>(`SELECT blob2 AS route, blob3 AS device, blob1 AS metric, quantileExactWeighted(0.75)(double1, _sample_interval) AS p75, SUM(_sample_interval) AS n
    FROM ${ds("vitals")} WHERE timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY route, device, metric ORDER BY route, device, metric`),
]);

const questions: QuestionRec[] = qRows.map((r) => ({
  text: String(r.text), display: String(r.display || r.text), outcome: String(r.outcome), route: String(r.route), reason: String(r.reason), template: String(r.template),
  grammar: String(r.grammar), session: String(r.session), qid: String(r.qid), ms: Number(r.ms), cost: Number(r.cost), w: Number(r.w) || 1, at: Number(r.at) * 1000,
}));
const events: EventRec[] = eRows.map((r) => ({ kind: String(r.kind), route: String(r.route), detail: String(r.detail), qid: String(r.qid), w: Number(r.w) || 1 }));
const vitals: VitalRec[] = vRows.map((r) => ({ route: String(r.route), device: String(r.device), metric: String(r.metric), p75: Number(r.p75), n: Number(r.n) }));

// Embeddings for the failed questions: bge-small, 100 at a time (about $0.00002 per 1,000).
const now = Date.now();
const failed = failedQuestions(questions, now - days * 86_400_000);
let clusters: number[] | undefined;
let clustering = "words";
if (failed.length) {
  try {
    const vectors: number[][] = [];
    for (let i = 0; i < failed.length; i += 100) {
      const res = await cf.ai<{ data: number[][] }>("@cf/baai/bge-small-en-v1.5", {
        text: failed.slice(i, i + 100).map((f) => f.display),
      });
      vectors.push(...res.data);
    }
    clusters = clusterIndex(failed.map((f) => f.text), vectors);
    clustering = "embeddings";
  } catch (err) {
    console.log(`report: no embeddings (${String(err).slice(0, 120)}), clustering by words`);
  }
}

const report = buildReport({ questions, events, vitals, now, days, clusters, clustering });
const md = reportMarkdown(report);
if (out) {
  mkdirSync(out, { recursive: true });
  await Bun.write(join(out, "latest.json"), JSON.stringify(report));
  await Bun.write(join(out, "latest.md"), md);
}
const t = report.totals;
const counts = `report: ${t.questions} questions, ${t.sessions} sessions, outcomes ${JSON.stringify(t.outcomes)}, ${report.supportNext.length} clusters to support (${clustering}), ${report.trending.length} trending terms`;
if (quiet || out) console.log(counts);
else console.log(md);
