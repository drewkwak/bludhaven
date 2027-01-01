// The root rebuild reads each version's manifest once ever, not once per process (publish.ts NOTES_KEY).
import { describe, expect, test } from "bun:test";
import { manifestRel, NOTES_KEY, NOTES_SAVE_AT, PUB, rebuildRoot } from "../src/publish/publish";
import type { Store } from "../src/publish/store";

/** A bucket, and a fresh client of it for each process, counting the manifests that client reads. */
function bucket() {
  const files = new Map<string, string>();
  const text = (b: Uint8Array | string) => (typeof b === "string" ? b : new TextDecoder().decode(b));
  const client = () => {
    const read: string[] = [];
    const store: Store = {
      put: async (k, b) => void files.set(k, text(b)),
      get: async (k) => {
        if (k.startsWith(`${PUB}manifests/`)) read.push(k);
        const f = files.get(k);
        return f === undefined ? undefined : new TextEncoder().encode(f);
      },
      exists: async (k) => files.has(k),
      list: async (prefix) => [...files.keys()].filter((k) => k.startsWith(prefix)),
      delete: async (k) => void files.delete(k),
    };
    return { store, read };
  };
  const publish = (dataset: string, versions: number) => {
    const history = Array.from({ length: versions }, (_, i) => `v${i}`);
    for (const [i, v] of history.entries())
      files.set(
        PUB + manifestRel(dataset, v),
        JSON.stringify({
          refreshed_at: new Date(Date.UTC(2026, 0, 1, i)).toISOString(),
          changes: { kind: "data", summary: `${dataset} ${v}`, rows: i + 1 },
        }),
      );
    files.set(`control/${dataset}.json`, JSON.stringify({ current: history.at(-1), history, paused: false }));
  };
  return { files, client, publish };
}
const output = (b: ReturnType<typeof bucket>) => [
  b.files.get(`${PUB}manifest.json`)?.replace(/"generated_at": "[^"]*"/, ""),
  b.files.get(`${PUB}changelog.json`),
];

describe("root rebuild", () => {
  test("a second process reads no old manifest and writes the same root and changelog", async () => {
    const b = bucket();
    b.publish("311", NOTES_SAVE_AT);
    b.publish("crime", 3);
    const first = b.client();
    await rebuildRoot(first.store);
    expect(first.read).toHaveLength(NOTES_SAVE_AT + 3);
    const before = output(b);
    const second = b.client();
    await rebuildRoot(second.store);
    expect(second.read).toEqual([]);
    expect(output(b)).toEqual(before);
    expect(before[1]).toContain("311: 311 v0");
  });
  test("only a new version is read, and it reaches the root and the changelog", async () => {
    const b = bucket();
    b.publish("311", NOTES_SAVE_AT);
    await rebuildRoot(b.client().store);
    b.publish("311", NOTES_SAVE_AT + 1);
    const next = b.client();
    const root = await rebuildRoot(next.store);
    expect(next.read).toEqual([PUB + manifestRel("311", `v${NOTES_SAVE_AT}`)]);
    expect(root.datasets["311"]?.version).toBe(`v${NOTES_SAVE_AT}`);
    expect(b.files.get(`${PUB}changelog.json`)).toContain(`311 v${NOTES_SAVE_AT}`);
  });
  test("a damaged or missing notes file is made again from the manifests", async () => {
    const b = bucket();
    b.publish("311", NOTES_SAVE_AT);
    await rebuildRoot(b.client().store);
    const before = output(b);
    b.files.set(NOTES_KEY, "{half a fi");
    await rebuildRoot(b.client().store);
    expect(output(b)).toEqual(before);
    expect(JSON.parse(b.files.get(NOTES_KEY) ?? "")).toHaveProperty([manifestRel("311", "v0")]);
  });
});
