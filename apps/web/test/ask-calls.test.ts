// Model replies reused by what the model was shown (ask/calls.ts).
import { expect, test } from "bun:test";
import { callKey, keptCalls } from "../src/ask/calls";

const memory = () => {
  const m = new Map<string, string>();
  return { m, cached: (k: string) => m.get(k), store: (k: string, v: string) => void m.set(k, v) };
};

test("a reply to the same input is reused once kept, with no token counts", async () => {
  const db = memory();
  let asked = 0;
  const model = async () => (asked++, { response: "rodents", usage: { prompt_tokens: 900, completion_tokens: 4 } });
  const a = keptCalls(db, model);
  expect(await a.run("m", { q: "rats in Bushwick" })).toEqual({
    response: "rodents",
    usage: { prompt_tokens: 900, completion_tokens: 4 },
  });
  // Not written until the answer is kept.
  expect(db.m.size).toBe(0);
  await a.keep();
  const b = keptCalls(db, model);
  expect(await b.run("m", { q: "rats in Bushwick" })).toEqual({ response: "rodents" });
  expect(b.reused()).toBe(1);
  expect(asked).toBe(1);
  // Different words, a different model or a different shortlist are asked again.
  await b.run("m", { q: "rats in Astoria" });
  await b.run("other", { q: "rats in Bushwick" });
  expect(asked).toBe(3);
});

test("a reply that is never kept is asked again, and a broken store does not stop the answer", async () => {
  const db = memory();
  let asked = 0;
  const model = async () => (asked++, { response: "x" });
  await keptCalls(db, model).run("m", { q: "a" });
  await keptCalls(db, model).run("m", { q: "a" });
  expect(asked).toBe(2);
  const broken = { cached: () => Promise.reject(new Error("down")), store: () => Promise.reject(new Error("down")) };
  const c = keptCalls(broken, model);
  expect(await c.run("m", { q: "a" })).toEqual({ response: "x" });
  await c.keep();
  expect(await callKey("m", { q: "a" })).toMatch(/^call\|m\|[0-9a-f]{64}$/);
});
