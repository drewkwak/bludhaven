import { describe, expect, test } from "bun:test";
import { admit, LIMITS } from "../src/ask/budget";
import { holderOfKey, mintPass, passOf, passResponse, PASS_COOKIE } from "../src/ask/pass";

const e = { OWNER_KEY: "owner-key-0123456789abcdef", QA_KEY: "qa-key-0123456789abcdef" };
const at = (u: string) => new URL(`https://example.test${u}`);

describe("Ask pass", () => {
  test("keys map to their holder, and nothing else does", async () => {
    expect(await holderOfKey(e, e.OWNER_KEY)).toBe("owner");
    expect(await holderOfKey(e, e.QA_KEY)).toBe("qa");
    expect(await holderOfKey(e, "owner-key-0123456789abcdeX")).toBeUndefined();
    expect(await holderOfKey(e, "")).toBeUndefined();
    expect(await holderOfKey({ OWNER_KEY: "short" }, "short")).toBeUndefined();
  });

  test("a minted pass verifies, a tampered or expired one does not", async () => {
    const v = (await mintPass(e, "owner", 1_700_000_000_000))!;
    const now = 1_700_000_000_001;
    expect((await passOf(e, `a=b; ${PASS_COOKIE}=${v}`, now))?.who).toBe("owner");
    expect(await passOf(e, `${PASS_COOKIE}=${v.replace(/^owner/, "qa")}`, now)).toBeUndefined();
    expect(await passOf(e, `${PASS_COOKIE}=${v.slice(0, -1)}${v.endsWith("0") ? "1" : "0"}`, now)).toBeUndefined();
    expect(await passOf({ OWNER_KEY: "rotated-key-0123456789abcdef" }, `${PASS_COOKIE}=${v}`, now)).toBeUndefined();
    expect(await passOf(e, `${PASS_COOKIE}=${v}`, now + 181 * 86_400_000)).toBeUndefined();
  });

  test("the link sets an HttpOnly cookie and drops the key from the address", async () => {
    const r = await passResponse(new Request(at(`/owner?key=${e.OWNER_KEY}`)), at(`/owner?key=${e.OWNER_KEY}`), e);
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("/owner");
    const c = r.headers.get("set-cookie")!;
    expect(c).toContain("HttpOnly");
    expect(c).toContain("Secure");
    const value = c.split(";")[0]!;
    const ok = await passResponse(new Request(at("/owner"), { headers: { cookie: value } }), at("/owner"), e);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("owner");
  });

  test("a wrong key, no pass, or no secrets is a plain 404", async () => {
    expect((await passResponse(new Request(at("/owner?key=nope")), at("/owner?key=nope"), e)).status).toBe(404);
    expect((await passResponse(new Request(at("/owner")), at("/owner"), e)).status).toBe(404);
    expect(
      (await passResponse(new Request(at(`/owner?key=${e.OWNER_KEY}`)), at(`/owner?key=${e.OWNER_KEY}`), {})).status,
    ).toBe(404);
  });

  test("a pass skips the session and network limits but never the month cap", () => {
    const base = {
      month: 0,
      monthBeforeToday: 0,
      day: 0,
      session: { spent: 0, questions: LIMITS.sessionQuestions },
      ip: { spent: 0, questions: LIMITS.ipQuestions },
    };
    expect(admit(LIMITS, base, 30).ok).toBe(false);
    expect(admit(LIMITS, base, 30, LIMITS.ceiling, true)).toEqual({ ok: true });
    expect(admit(LIMITS, { ...base, month: 14.995 }, 3, LIMITS.ceiling, true)).toEqual({ ok: false, reason: "month" });
  });
});
