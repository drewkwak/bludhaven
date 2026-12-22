import { expect, test } from "bun:test";
import { readSmall } from "../src/publish/publish";
import { LocalStore, retryTransient, transient } from "../src/publish/store";

const noWait = async () => {};

test("R2's rate-limit error is retried and the write then succeeds", async () => {
  let calls = 0;
  const out = await retryTransient(
    async () => {
      if (++calls < 3)
        throw Object.assign(new Error("Reduce your concurrent request rate for the same object."), {
          code: "ServiceUnavailable",
        });
      return "ok";
    },
    "pub/manifest.json",
    [1, 1, 1],
    noWait,
  );
  expect(out).toBe("ok");
  expect(calls).toBe(3);
});

test("a permanent error is thrown at once", async () => {
  let calls = 0;
  const p = retryTransient(
    async () => {
      calls++;
      throw Object.assign(new Error("Access Denied"), { code: "AccessDenied" });
    },
    "k",
    [1, 1],
    noWait,
  );
  let msg = "";
  try {
    await p;
  } catch (e) {
    msg = (e as Error).message;
  }
  expect(msg).toBe("Access Denied");
  expect(calls).toBe(1);
});

test("transient tells rate limits and dropped connections from other errors", () => {
  expect(transient({ code: "SlowDown" })).toBe(true);
  expect(transient(new Error("The socket connection was closed unexpectedly"))).toBe(true);
  expect(transient({ code: "NoSuchBucket" })).toBe(false);
});

test("a refused connection counts as transient", () => {
  expect(transient(Object.assign(new Error("S3Error: an unexpected error has occurred"), { code: "ConnectionRefused" }))).toBe(true);
  expect(transient(Object.assign(new Error("connect failed"), { code: "ECONNREFUSED" }))).toBe(true);
  expect(transient(Object.assign(new Error("S3Error: an unexpected error has occurred"), { code: "ConnectionClosed" }))).toBe(true);
  expect(transient(Object.assign(new Error("S3Error: an unexpected error has occurred"), { code: "UnknownError" }))).toBe(true);
});

test("a read that never answers is cut off and tried again", async () => {
  let calls = 0;
  const store = new LocalStore("/nowhere");
  store.get = () => (++calls === 1 ? new Promise(() => {}) : Promise.resolve(new Uint8Array([7])));
  expect(await readSmall(store, "pub/x.json", 5)).toEqual(new Uint8Array([7]));
  expect(calls).toBe(2);
});

test("a request that timed out counts as transient", () => {
  expect(transient(Object.assign(new Error("an unexpected error has occurred"), { name: "S3Error", code: "Timeout" }))).toBe(true);
});
