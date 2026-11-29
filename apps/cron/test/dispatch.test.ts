import { describe, expect, test } from "bun:test";
import { blockedBy, refresh, type Run } from "../src/dispatch";

const day = "2026-11-30";
const run = (status: string, conclusion: string | null, created_at = `${day}T11:17:30Z`): Run => ({ status, conclusion, created_at });
const env = { REFRESH_REPO: "someone/repo", REFRESH_WORKFLOW: "refresh.yml", REFRESH_REF: "main", REFRESH_DISPATCH_TOKEN: "t" };

/** A stand-in for GitHub's API: answers the runs list, records the dispatch. No network. */
function github(runs: Run[], dispatch = 204) {
  const calls: { url: string; method: string; body?: string }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined });
    if (url.includes("/runs?")) return Response.json({ workflow_runs: runs });
    return new Response(null, { status: dispatch });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("which runs block a new one", () => {
  test("a queued or running run today blocks", () => expect(blockedBy([run("in_progress", null)], day)).toBe("running"));
  test("a green run today blocks", () => expect(blockedBy([run("completed", "success")], day)).toBe("done"));
  test("a cancelled or failed run today does not", () => expect(blockedBy([run("completed", "cancelled"), run("completed", "failure")], day)).toBeNull());
  test("yesterday's runs do not count", () => expect(blockedBy([run("completed", "success", "2026-11-29T11:17:30Z")], day)).toBeNull());
});

describe("the cron", () => {
  const now = new Date(`${day}T11:17:00Z`);
  test("starts the workflow on main when nothing ran today", async () => {
    const g = github([]);
    expect(await refresh(env, now, g.fetcher)).toEqual({ action: "dispatched" });
    expect(g.calls[0]!.url).toBe(`https://api.github.com/repos/someone/repo/actions/workflows/refresh.yml/runs?created=%3E%3D${day}&per_page=20`);
    expect(g.calls[1]).toEqual({ url: "https://api.github.com/repos/someone/repo/actions/workflows/refresh.yml/dispatches", method: "POST", body: '{"ref":"main"}' });
  });
  test("leaves a running run alone", async () => {
    const g = github([run("queued", null)]);
    expect(await refresh(env, now, g.fetcher)).toEqual({ action: "skipped", why: "running" });
    expect(g.calls).toHaveLength(1);
  });
  test("does nothing without a token or a repository", async () => {
    const g = github([]);
    expect((await refresh({ ...env, REFRESH_DISPATCH_TOKEN: undefined }, now, g.fetcher)).action).toBe("off");
    expect((await refresh({ ...env, REFRESH_REPO: "" }, now, g.fetcher)).action).toBe("off");
    expect(g.calls).toHaveLength(0);
  });
  test("a refused dispatch fails loudly", async () => {
    const err = await refresh(env, now, github([], 403).fetcher).then(() => undefined, (e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("403");
  });
});
