// Prints what each search given on the command line ends up showing, and published files it needed.
import { loadEnv, missing, stubFetch } from "./harness";
import { answerOf } from "./answer";
const dir = process.env.PUB_DIR!;
stubFetch(dir);
const env = await loadEnv(dir);
for (const q of process.argv.slice(2))
  console.log(JSON.stringify(q), "→", JSON.stringify(await answerOf(q, env).catch((e) => ({ err: String(e) }))));
console.log("MISSING", [...missing].join(" "));
