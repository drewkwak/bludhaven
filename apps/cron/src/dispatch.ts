// Starts the daily refresh, and the daily production release, through GitHub's API, each once a
// day. Before it starts one it looks at today's runs (UTC): a run that is queued, running or finished
// green means there is nothing to do, so a second slot or a retried cron never stacks a duplicate.

export interface RefreshEnv {
  /** owner/name of the repository whose workflow it starts. */
  REFRESH_REPO: string;
  REFRESH_WORKFLOW: string;
  REFRESH_REF: string;
  REFRESH_DISPATCH_TOKEN?: string;
  /** The production deploy workflow ("deploy-production.yml"); empty turns the daily release off. */
  RELEASE_WORKFLOW?: string;
  /** The staging deploy workflow whose latest run on the ref must be green before a release. */
  RELEASE_AFTER?: string;
}

export interface Run {
  status: string;
  conclusion: string | null;
  created_at: string;
  /** The commit the run was for. */
  head_sha?: string;
}

export type Outcome =
  | { action: "dispatched" }
  | { action: "skipped"; why: "running" | "done" | "staging is red" | "staging is running" }
  | { action: "off"; why: string };

/** Today's runs block a new one while one is queued or running, or once one finished green. */
export function blockedBy(runs: Run[], day: string): "running" | "done" | null {
  const today = runs.filter((r) => r.created_at.slice(0, 10) === day);
  if (today.some((r) => r.status !== "completed")) return "running";
  if (today.some((r) => r.conclusion === "success")) return "done";
  return null;
}

const api = (env: RefreshEnv, workflow: string) => `https://api.github.com/repos/${env.REFRESH_REPO}/actions/workflows/${encodeURIComponent(workflow)}`;
const headersOf = (token: string) => ({
  accept: "application/vnd.github+json",
  authorization: `Bearer ${token}`,
  "user-agent": "bludhaven-cron",
  "x-github-api-version": "2022-11-28",
});

function check(env: RefreshEnv): Outcome | null {
  if (!env.REFRESH_DISPATCH_TOKEN) return { action: "off", why: "REFRESH_DISPATCH_TOKEN is not set" };
  if (!/^[\w.-]+\/[\w.-]+$/.test(env.REFRESH_REPO)) return { action: "off", why: "REFRESH_REPO is not owner/name" };
  return null;
}

/** Starts `workflow` on the ref unless today already has a run of it in flight or green. */
async function once(env: RefreshEnv, workflow: string, at: { now: Date; fetcher: typeof fetch; inputs?: Record<string, string> }): Promise<Outcome> {
  const { now, fetcher, inputs } = at;
  const base = api(env, workflow);
  const headers = headersOf(env.REFRESH_DISPATCH_TOKEN!);
  const day = now.toISOString().slice(0, 10);
  const list = await fetcher(`${base}/runs?created=%3E%3D${day}&per_page=20`, { headers });
  if (!list.ok) throw new Error(`${workflow}: listing runs failed with ${list.status}`);
  const why = blockedBy(((await list.json()) as { workflow_runs?: Run[] }).workflow_runs ?? [], day);
  if (why) return { action: "skipped", why };
  const res = await fetcher(`${base}/dispatches`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(inputs ? { ref: env.REFRESH_REF, inputs } : { ref: env.REFRESH_REF }) });
  if (res.status !== 204) throw new Error(`${workflow}: dispatch failed with ${res.status}`);
  return { action: "dispatched" };
}

export async function refresh(env: RefreshEnv, now: Date, fetcher: typeof fetch = fetch): Promise<Outcome> {
  return check(env) ?? once(env, env.REFRESH_WORKFLOW, { now, fetcher });
}

/**
 * The daily production release: deploys to production the commit of the newest staging deploy of
 * the ref, and only once that deploy has finished green. A deploy still running holds the release
 * (its commit may yet break staging), and the release names that exact commit (`sha`), so a merge
 * that lands after the check is never shipped untested and a merge that broke staging never
 * reaches the public site.
 */
export async function release(env: RefreshEnv, now: Date, fetcher: typeof fetch = fetch): Promise<Outcome> {
  if (!env.RELEASE_WORKFLOW) return { action: "off", why: "RELEASE_WORKFLOW is not set" };
  const off = check(env);
  if (off) return off;
  let sha: string | undefined;
  if (env.RELEASE_AFTER) {
    const q = `branch=${encodeURIComponent(env.REFRESH_REF)}&event=push&per_page=1`;
    const r = await fetcher(`${api(env, env.RELEASE_AFTER)}/runs?${q}`, { headers: headersOf(env.REFRESH_DISPATCH_TOKEN!) });
    if (!r.ok) throw new Error(`${env.RELEASE_AFTER}: listing runs failed with ${r.status}`);
    const last = ((await r.json()) as { workflow_runs?: Run[] }).workflow_runs?.[0];
    if (last && last.status !== "completed") return { action: "skipped", why: "staging is running" };
    if (last && last.conclusion !== "success") return { action: "skipped", why: "staging is red" };
    sha = last?.head_sha;
  }
  return once(env, env.RELEASE_WORKFLOW, { now, fetcher, ...(sha ? { inputs: { sha } } : {}) });
}
