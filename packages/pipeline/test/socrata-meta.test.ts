import { afterEach, expect, test } from "bun:test";
import { viewMeta } from "../src/sources/socrata/meta";

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});

test("viewMeta tries again after a dropped connection", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    if (calls === 1)
      throw Object.assign(new Error("The socket connection was closed unexpectedly"), { code: "ECONNRESET" });
    return new Response(JSON.stringify({ rowsUpdatedAt: 1_764_000_000 }));
  }) as unknown as typeof fetch;
  const meta = await patientlyFast(() => viewMeta("abcd-1234", "https://example.test"));
  expect(meta.rowsUpdatedAt).toBe(1_764_000_000);
  expect(calls).toBe(2);
});

test("viewMeta treats an HTTP error as a failure, not as metadata", () => {
  globalThis.fetch = (async () => new Response("busy", { status: 503 })) as unknown as typeof fetch;
  return expect(patientlyFast(() => viewMeta("abcd-1234", "https://example.test"))).rejects.toThrow(
    "abcd-1234 metadata: HTTP 503",
  );
});

/** Skips the backoff sleeps so the test runs in milliseconds. */
async function patientlyFast<T>(fn: () => Promise<T>) {
  const sleep = Bun.sleep;
  (Bun as { sleep: (ms: number) => Promise<void> }).sleep = async () => {};
  try {
    return await fn();
  } finally {
    (Bun as { sleep: typeof sleep }).sleep = sleep;
  }
}
