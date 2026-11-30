import { describe, expect, test } from "bun:test";
import { afterPress } from "../src/lib/afterPress";

// A fake window: listeners by type, frames and timers run when the test says so.
function fakeWindow() {
  const on = new Map<string, Set<(e: Event) => void>>();
  const frames: (() => void)[] = [];
  const timers: { at: number; f: () => void }[] = [];
  let now = 0;
  const w = {
    addEventListener: (t: string, f: (e: Event) => void) => void (on.get(t) ?? on.set(t, new Set()).get(t)!).add(f),
    removeEventListener: (t: string, f: (e: Event) => void) => void on.get(t)?.delete(f),
    requestAnimationFrame: (f: () => void) => frames.push(f),
    setTimeout: (f: () => void, ms = 0) => timers.push({ at: now + ms, f }),
  };
  return {
    w: w as never,
    fire: (t: string) => [...(on.get(t) ?? [])].forEach((f) => f({ type: t } as Event)),
    frame: () => frames.splice(0).forEach((f) => f()),
    tick: (ms: number) => {
      now += ms;
      for (const x of timers.splice(0)) {
        if (x.at <= now) x.f();
        else timers.push(x);
      }
    },
  };
}
const settled = async (p: Promise<void>) => {
  let done = false;
  void p.then(() => (done = true));
  await Promise.resolve();
  await Promise.resolve();
  return done;
};

describe("afterPress", () => {
  test("with no press, the work starts after the next paint", async () => {
    const f = fakeWindow();
    const p = afterPress({ current: false }, f.w);
    expect(await settled(p)).toBe(false);
    f.frame();
    f.tick(0);
    expect(await settled(p)).toBe(true);
  });

  test("during a tap, the work waits for its click and a paint", async () => {
    const f = fakeWindow();
    const pressing = { current: true };
    const p = afterPress(pressing, f.w);
    f.frame();
    f.tick(0);
    expect(await settled(p)).toBe(false);
    f.fire("pointerup");
    f.fire("click");
    expect(pressing.current).toBe(false);
    f.frame();
    f.tick(0);
    expect(await settled(p)).toBe(true);
  });

  test("a press that never ends holds the work back at most a second", async () => {
    const f = fakeWindow();
    const p = afterPress({ current: true }, f.w);
    f.tick(999);
    f.frame();
    expect(await settled(p)).toBe(false);
    f.tick(1);
    f.frame();
    f.tick(0);
    expect(await settled(p)).toBe(true);
  });
});
