import { describe, expect, test } from "bun:test";
import { NUDGE_QUIET_MS, readNudge, visit } from "../src/features/money/nudge";

const T = Date.parse("2026-12-11T15:00:00Z");
const H = 60 * 60 * 1000;

describe("donation nudge", () => {
  test("shows on the third different page of a day, once", () => {
    let st = visit(undefined, "/b/1", T);
    expect(st.show).toBe(false);
    st = visit(st.state, "/b/1", T + 1);
    expect([st.show, st.n]).toEqual([false, 1]);
    st = visit(st.state, "/biz/2", T + 2);
    expect(st.show).toBe(false);
    st = visit(st.state, "/b/3", T + 3);
    expect([st.show, st.n]).toEqual([true, 3]);
    st = visit(st.state, "/b/4", T + 4);
    expect(st.show).toBe(false);
  });

  test("stays away 30 days after showing, then counts again", () => {
    let st = visit(undefined, "/b/1", T);
    st = visit(st.state, "/b/2", T);
    st = visit(st.state, "/b/3", T);
    expect(st.show).toBe(true);
    const later = T + NUDGE_QUIET_MS + H;
    st = visit(st.state, "/b/1", later);
    st = visit(st.state, "/b/2", later);
    expect(st.show).toBe(false);
    st = visit(st.state, "/b/3", later);
    expect(st.show).toBe(true);
  });

  test("a new New York day starts the count over", () => {
    let st = visit(undefined, "/b/1", T);
    st = visit(st.state, "/b/2", T);
    st = visit(st.state, "/b/3", T + 16 * H);
    expect(st.show).toBe(false);
    expect(st.n).toBe(1);
  });

  test("bad stored state starts over", () => {
    expect(readNudge("{")).toBeUndefined();
    expect(readNudge('{"day":1}')).toBeUndefined();
    expect(readNudge('{"day":"2026-12-11","seen":["/b/1",2]}')).toEqual({ day: "2026-12-11", seen: ["/b/1"] });
  });
});
