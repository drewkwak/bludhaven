// Map work a press causes runs after the press's frame is painted, and a newer run replaces an older one.
import { afterEach, expect, test } from "bun:test";
import { afterPaint } from "../src/lib/afterPaint";

const g = globalThis as Record<string, unknown>;
const frames: (() => void)[] = [];
afterEach(() => {
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
  frames.length = 0;
});
const fakeFrames = () => {
  g.requestAnimationFrame = (f: () => void) => frames.push(f);
  g.cancelAnimationFrame = (id: number) => {
    frames[id - 1] = () => {};
  };
};

test("runs after the next frame, not before it", async () => {
  fakeFrames();
  const ran: string[] = [];
  afterPaint(() => ran.push("map"));
  expect(ran).toEqual([]);
  frames.forEach((f) => f());
  expect(ran).toEqual([]);
  await new Promise((r) => setTimeout(r, 1));
  expect(ran).toEqual(["map"]);
});

test("a cancelled run never happens, before or after its frame", async () => {
  fakeFrames();
  const ran: string[] = [];
  afterPaint(() => ran.push("old"))();
  const cancel = afterPaint(() => ran.push("late"));
  frames.forEach((f) => f());
  cancel();
  afterPaint(() => ran.push("new"));
  frames.slice(2).forEach((f) => f());
  await new Promise((r) => setTimeout(r, 1));
  expect(ran).toEqual(["new"]);
});

test("without frames (the server), it runs at once", () => {
  const ran: string[] = [];
  afterPaint(() => ran.push("now"));
  expect(ran).toEqual(["now"]);
});
