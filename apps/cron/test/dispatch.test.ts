import { describe, expect, test } from "bun:test";
import { blockedBy, refresh, release, type Run } from "../src/dispatch";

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

describe("the daily release", () => {
  const now = new Date(`${day}T15:47:00Z`);
  const rel = { ...env, RELEASE_WORKFLOW: "deploy-production.yml", RELEASE_AFTER: "deploy.yml" };
  /** Answers the staging deploy's latest run, today's release runs, and records the dispatch. */
  function gh(staging: Run[], releases: Run[] = []) {
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined });
      if (url.includes("/deploy.yml/runs?")) return Response.json({ workflow_runs: staging });
      if (url.includes("/runs?")) return Response.json({ workflow_runs: releases });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    return { fetcher, calls };
  }
  test("is off until RELEASE_WORKFLOW is set", async () => {
    const g = gh([]);
    expect((await release(env, now, g.fetcher)).action).toBe("off");
    expect(g.calls).toHaveLength(0);
  });
  test("deploys the latest staging deploy's commit when it is green", async () => {
    const g = gh([{ ...run("completed", "success"), head_sha: "abc123" }]);
    expect(await release(rel, now, g.fetcher)).toEqual({ action: "dispatched" });
    expect(g.calls[0]!.url).toContain("/actions/workflows/deploy.yml/runs?branch=main&event=push&per_page=1");
    expect(g.calls.at(-1)).toEqual({ url: "https://api.github.com/repos/someone/repo/actions/workflows/deploy-production.yml/dispatches", method: "POST", body: '{"ref":"main","inputs":{"sha":"abc123"}}' });
  });
  // Model check (TLA-ts): a merge whose staging deploy was still running went out with the release,
  // then its staging deploy failed. The newest deploy must have finished green.
  test("holds the release while the newest staging deploy is still running", async () => {
    const g = gh([{ ...run("in_progress", null), head_sha: "new" }]);
    expect(await release(rel, now, g.fetcher)).toEqual({ action: "skipped", why: "staging is running" });
    expect(g.calls.some((c) => c.method === "POST")).toBe(false);
  });
  test("holds the release while staging is red", async () => {
    const g = gh([run("completed", "failure")]);
    expect(await release(rel, now, g.fetcher)).toEqual({ action: "skipped", why: "staging is red" });
    expect(g.calls.some((c) => c.method === "POST")).toBe(false);
  });
  test("releases once a day", async () => {
    const g = gh([run("completed", "success")], [run("completed", "success")]);
    expect(await release(rel, now, g.fetcher)).toEqual({ action: "skipped", why: "done" });
  });
});
