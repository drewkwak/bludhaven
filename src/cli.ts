import { Effect } from "effect";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config";
import { Duck } from "./duck";
import { makePipeline } from "./pipeline";
import { makeSocrata } from "./source";
import { makeStore } from "./store";

const [cmd = "sync", ...args] = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i === -1 ? undefined : (args[i + 1] ?? "true"); };

const program = Effect.gen(function* () {
  mkdirSync(config.workDir, { recursive: true });
  const duck = yield* Duck.open(join(config.workDir, "work.duckdb"), join(config.workDir, "duck-tmp"));
  yield* duck.run(`SET memory_limit='${process.env.DUCK_MEMORY ?? "4GB"}'; SET preserve_insertion_order=false;`);
  const store = makeStore(config);
  const p = makePipeline({ cfg: config, source: makeSocrata(config), store, duck });
  const run = {
    sync: () => p.sync({ replayHours: flag("replay-hours") ? Number(flag("replay-hours")) : undefined }),
    precheck: () => p.precheck,
    "check-deleted": () => p.checkDeleted({ full: flag("full") === "true" }),
    "plant-deleted": () => p.plantDeleted(flag("month")),
    rollback: () => p.rollback(flag("to"), flag("undo") === "true"),
    verify: () => p.verify,
    history: () => p.history,
    gc: () => p.gc,
    "store-check": () => store.list(config.prefix).pipe(Effect.map((k) => ({ result: "ok", objects: k.length }))),
  }[cmd];
  if (!run) return yield* Effect.die(`unknown command ${cmd}`);
  const out = yield* (run() as Effect.Effect<unknown, unknown>);
  return { cmd, store: store.kind, dataset: config.dataset, token: Boolean(config.appToken), at: new Date().toISOString(), ...(Array.isArray(out) ? { history: out } : (out as object)) };
});

Effect.runPromise(program).then(
  (r) => {
    const json = JSON.stringify(r, null, 2);
    console.log(json);
    if (process.env.REPORT_FILE) appendFileSync(process.env.REPORT_FILE, JSON.stringify(r) + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${r.cmd}\n\n\`\`\`json\n${json}\n\`\`\`\n`);
    if (process.env.GITHUB_OUTPUT && "changed" in r) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${(r as { changed: boolean }).changed}\n`);
    process.exit(0);
  },
  (e) => { console.error("FAILED", e); process.exit(1); },
);
