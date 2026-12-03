// bun apps/web/evals/search/one.ts "<search>" … — what each search does, against PUB_DIR, for debugging a case.
import { answerOf } from "./answer";
import { loadEnv, stubFetch, type Addresses } from "./harness";
import { ADDRESSES } from "./addresses";

const dir = process.env.PUB_DIR!;
stubFetch(dir, ADDRESSES as Addresses);
const env = await loadEnv(dir);
for (const q of process.argv.slice(2)) console.log(q, "→", JSON.stringify(await answerOf(q, env)));
