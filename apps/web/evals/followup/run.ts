// bun apps/web/evals/followup/run.ts [--all] [--old] — grades the golden follow-up list: each search,
// then its follow-up read against the answer it left (lib/followup), then what that follow-up shows.
// --old reads each follow-up the way it was read before, against the last question's words alone,
// for the before-and-after score. --baseline writes what each pair does now as the floor CI holds.
import { writeFileSync } from "node:fs";
import { FOLLOW_CASES, type FollowCase } from "./cases";
import { answerOf, queryAfter, type Got } from "../search/answer";
import { grade, score, type Graded } from "../search/grade";
import { loadEnv, stubFetch, type Addresses } from "../search/harness";
import { ADDRESSES } from "../search/addresses";
import { followUp, placeOf } from "../../src/lib/followup";
import { readerFor } from "../../src/features/search/route";

const dir = process.env.PUB_DIR!;
stubFetch(dir, ADDRESSES as Addresses);
const env = await loadEnv(dir);
const old = process.argv.includes("--old");
const read = old ? undefined : await readerFor(env);

/** The pair as one line, so a case has one name in the floor and in the halves. */
export const pairOf = (c: FollowCase) => `${c.prior} → ${c.q}`;

async function follow(c: FollowCase): Promise<Got & { said?: string }> {
  const query = old ? undefined : await queryAfter(c.prior, env);
  const f = followUp(c.q, { q: c.prior, place: placeOf(c.prior, env.places), query, read }, env.places);
  if (f.say !== undefined)
    return {
      kind: f.join || f.say.startsWith("We don't have") ? "dont-have" : "unread",
      rule: "follow-say",
      said: f.say,
    };
  return { ...(await answerOf(f.q, env)), said: f.q };
}

const out: (Graded & { said?: string })[] = [];
for (const c of FOLLOW_CASES) {
  const got = await follow(c).catch((e) => ({ kind: "say" as const, rule: `threw ${e}` }));
  const g: Graded & { said?: string } = {
    ...grade({ ...c, q: pairOf(c) }, got, env),
    said: (got as { said?: string }).said,
  };
  // A reply in words must say what the case asks it to ("aren't graded").
  if (c.note && g.outcome === "honest" && !new RegExp(c.note, "i").test(g.said ?? ""))
    Object.assign(g, { outcome: "other", why: `said "${g.said}", wanted /${c.note}/` });
  out.push(g);
}
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
/** Right, or honest where honest is what the case wants ("smoke shops aren't graded"): the share answered as it should be. */
const wanted = (gs: Graded[]) =>
  gs.filter((g) => g.outcome === "right" || (g.outcome === "honest" && g.c.want.split("|").includes(g.got.kind)))
    .length / (gs.length || 1);
const line = (name: string, gs: Graded[]) => {
  const s = score(gs);
  return `${name.padEnd(10)} n=${String(s.n).padStart(3)}  as wanted ${pct(wanted(gs)).padStart(6)}  right ${pct(s.right).padStart(6)}  wrong ${pct(s.wrong).padStart(6)}  honest ${pct(s.honest).padStart(6)}  model ${pct(s.model).padStart(6)}  other ${pct(s.other).padStart(6)}  graceful ${pct(s.graceful)}`;
};
console.log(line("all", out));
console.log(
  line(
    "dev",
    out.filter((g) => g.half === "dev"),
  ),
);
console.log(
  line(
    "held-out",
    out.filter((g) => g.half === "held"),
  ),
);
for (const grp of new Set(out.map((g) => g.c.group)))
  console.log(
    line(
      grp,
      out.filter((g) => g.c.group === grp),
    ),
  );
if (process.argv.includes("--all"))
  for (const g of out.filter(
    (g) => g.outcome !== "right" && !(g.outcome === "honest" && /dont-have|unread/.test(g.c.want)),
  ))
    console.log(
      `${g.outcome.padEnd(6)} ${JSON.stringify(g.c.q).padEnd(64)} ${g.why ?? ""} [${g.got.rule}] → ${g.said ?? ""}`,
    );
if (process.env.OUT)
  writeFileSync(
    process.env.OUT,
    JSON.stringify(
      out.map((g) => ({ q: g.c.q, outcome: g.outcome, why: g.why, said: g.said })),
      null,
      1,
    ),
  );
if (process.argv.includes("--baseline"))
  writeFileSync(
    new URL("./baseline.json", import.meta.url),
    `${JSON.stringify(Object.fromEntries(out.map((g) => [g.c.q, g.outcome])), null, 1)}\n`,
  );
