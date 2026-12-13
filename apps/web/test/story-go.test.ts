// /go (features/stories/go.ts): a story's lookup box opens the picked address's page.
import { expect, test } from "bun:test";
import { goTarget } from "../src/features/stories/go";

const lots: Record<string, string> = { "1015862": "1008350041" };
const bblOf = async (bin: string) => lots[bin] ?? null;
const go = (q: string) => goTarget(new URLSearchParams(q), bblOf);

test("a building with a lot opens its building page, with the address as picked", async () => {
  expect(await go("bin=1015862&t=36061007600&a=350 5th Ave, Manhattan 10118")).toBe(
    "/b/1008350041?a=350%205th%20Ave%2C%20Manhattan%2010118#home-report",
  );
});

test("no lot for the BIN falls back to the tract, then to the home page", async () => {
  expect(await go("bin=1999999&t=36061007600")).toBe("/t/36061007600");
  expect(await go("bin=1999999")).toBe("/");
  expect(await go("")).toBe("/");
});

test("bad input never reaches the page address", async () => {
  expect(await go("bin=abc&t=../x")).toBe("/");
  expect(await go("bin=1015862&a=<script>")).toBe("/b/1008350041?a=script#home-report");
  expect(
    await goTarget(new URLSearchParams("bin=1015862"), async () => {
      throw new Error("down");
    }),
  ).toBe("/");
});

test("a translated story's box opens the page in its own language", async () => {
  expect(await go("bin=1015862&l=es")).toBe("/es/b/1008350041#home-report");
  expect(await go("bin=1999999&t=36061007600&l=zh-hans")).toBe("/zh-hans/t/36061007600");
  expect(await go("l=zh-hant")).toBe("/zh-hant/");
  expect(await go("l=//evil.example")).toBe("/");
});
