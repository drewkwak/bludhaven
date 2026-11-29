// Starts the daily refresh through GitHub's API, once a day. Before it starts one it looks at
// today's runs (UTC): a run that is queued, running or finished green means there is nothing to do,
// so a second slot, a retried cron or GitHub's own schedule never stacks a duplicate run.

export interface RefreshEnv {
  /** owner/name of the repository whose workflow it starts. */
  REFRESH_REPO: string;
  REFRESH_WORKFLOW: string;
  REFRESH_REF: string;
  REFRESH_DISPATCH_TOKEN?: string;
}

export interface Run {
  status: string;
  conclusion: string | null;
  created_at: string;
}

export type Outcome =
  | { action: "dispatched" }
  | { action: "skipped"; why: "running" | "done" }
  | { action: "off"; why: string };

/** Today's runs block a new one while one is queued or running, or once one finished green. */
export function blockedBy(runs: Run[], day: string): "running" | "done" | null {
  const today = runs.filter((r) => r.created_at.slice(0, 10) === day);
  if (today.some((r) => r.status !== "completed")) return "running";
  if (today.some((r) => r.conclusion === "success")) return "done";
  return null;
}

export async function refresh(env: RefreshEnv, now: Date, fetcher: typeof fetch = fetch): Promise<Outcome> {
  if (!env.REFRESH_DISPATCH_TOKEN) return { action: "off", why: "REFRESH_DISPATCH_TOKEN is not set" };
  if (!/^[\w.-]+\/[\w.-]+$/.test(env.REFRESH_REPO)) return { action: "off", why: "REFRESH_REPO is not owner/name" };
  const base = `https://api.github.com/repos/${env.REFRESH_REPO}/actions/workflows/${encodeURIComponent(env.REFRESH_WORKFLOW)}`;
  const headers = {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${env.REFRESH_DISPATCH_TOKEN}`,
    "user-agent": "bludhaven-cron",
    "x-github-api-version": "2022-11-28",
  };
  const day = now.toISOString().slice(0, 10);
  const list = await fetcher(`${base}/runs?created=%3E%3D${day}&per_page=20`, { headers });
  if (!list.ok) throw new Error(`refresh: listing runs failed with ${list.status}`);
  const why = blockedBy(((await list.json()) as { workflow_runs?: Run[] }).workflow_runs ?? [], day);
  if (why) return { action: "skipped", why };
  const res = await fetcher(`${base}/dispatches`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ ref: env.REFRESH_REF }) });
  if (res.status !== 204) throw new Error(`refresh: dispatch failed with ${res.status}`);
  return { action: "dispatched" };
}
