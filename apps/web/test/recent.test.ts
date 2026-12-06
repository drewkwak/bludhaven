import { describe, expect, test } from "bun:test";
const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
} as Storage;
const { addRecent, clearRecent, removeRecent, useRecent } = await import("../src/lib/recent");

describe("recent searches", () => {
  test("remove drops one search, clear empties the list", () => {
    const read = () => JSON.parse(localStorage.getItem("bh-recent") ?? "[]") as string[];
    addRecent("rats in Bushwick");
    addRecent("Stuyvesant Town");
    expect(read()).toEqual(["Stuyvesant Town", "rats in Bushwick"]);
    removeRecent("rats in Bushwick");
    expect(read()).toEqual(["Stuyvesant Town"]);
    clearRecent();
    expect(read()).toEqual([]);
    expect(typeof useRecent).toBe("function");
  });

  test("the same words with a question mark or other case are one search", () => {
    const read = () => JSON.parse(localStorage.getItem("bh-recent") ?? "[]") as string[];
    clearRecent();
    addRecent("Is Bushwick safe?");
    addRecent("is bushwick safe");
    expect(read()).toEqual(["is bushwick safe"]);
    clearRecent();
  });
});
