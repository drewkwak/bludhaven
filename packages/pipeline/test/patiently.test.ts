// Requests that retry through a stalled body or a dropped connection (lotfacts publishes, Nov 30).
import { expect, test } from "bun:test";
import { ok, patiently } from "../src/sets/flood";

test("a failure while reading the body is tried again", async () => {
  let n = 0;
  const v = await patiently(
    "test",
    1000,
    async () => {
      n++;
      if (n < 3) throw new Error("The operation timed out.");
      return "body";
    },
    { wait: 1 },
  );
  expect(v).toBe("body");
  expect(n).toBe(3);
});

test("it gives up after the last attempt, saying what failed", async () => {
  const e = await patiently("cmjf-yawu metadata", 1000, async () => ok(new Response("", { status: 503 })), {
    attempts: 2,
    wait: 1,
  }).catch((x: unknown) => x as Error);
  expect((e as Error).message).toBe("cmjf-yawu metadata: HTTP 503");
});
