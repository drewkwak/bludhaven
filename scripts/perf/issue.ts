// One open issue per vitals regression, so a budget that stays broken is one red run and one
// issue, not a red run (and an email) on every deploy until it is fixed. vitals.ts calls
// syncIssue after each staging check: the first run over a budget opens the issue and fails;
// later runs that are still over edit the issue's table (an edit notifies no one) and pass with a
// warning; the first run back under budget closes it.
export const TITLE = "Core Web Vitals over budget on staging";

export type Outcome = "over" | "ok";
export type Action = "open" | "update" | "close" | "none";

/** What to do with the tracking issue, and whether this run should fail. */
export function decide(outcome: Outcome, open: boolean): { action: Action; fail: boolean } {
  if (outcome === "over") return open ? { action: "update", fail: false } : { action: "open", fail: true };
  return open ? { action: "close", fail: false } : { action: "none", fail: false };
}

type Issue = { number: number; title: string; pull_request?: unknown };

/** Applies decide() through the REST API with the workflow's GITHUB_TOKEN. Returns whether to fail. */
export async function syncIssue(outcome: Outcome, body: string, env = process.env, title = TITLE): Promise<boolean> {
  const token = env.GITHUB_TOKEN,
    repo = env.GITHUB_REPOSITORY;
  // Outside CI (or with no token) there is no issue to keep: a run over budget simply fails.
  if (!token || !repo) return outcome === "over";
  const api = (path: string, init: RequestInit = {}) =>
    fetch(`https://api.github.com/repos/${repo}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
    });
  try {
    // Found by title among the bot's open issues, so the job needs no label to exist.
    const found = (await (
      await api(`/issues?state=open&creator=${encodeURIComponent("github-actions[bot]")}&per_page=100`)
    ).json()) as Issue[];
    const issue = Array.isArray(found) ? found.find((i) => i.title === title && !i.pull_request) : undefined;
    const { action, fail } = decide(outcome, !!issue);
    const run = env.GITHUB_RUN_ID
      ? `\n\nLatest run: ${env.GITHUB_SERVER_URL}/${repo}/actions/runs/${env.GITHUB_RUN_ID}`
      : "";
    if (action === "open")
      await api("/issues", { method: "POST", body: JSON.stringify({ title, body: body + run }) });
    if (action === "update")
      await api(`/issues/${issue!.number}`, { method: "PATCH", body: JSON.stringify({ body: body + run }) });
    if (action === "close") {
      await api(`/issues/${issue!.number}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: `Back under budget.${run}` }),
      });
      await api(`/issues/${issue!.number}`, {
        method: "PATCH",
        body: JSON.stringify({ state: "closed", state_reason: "completed" }),
      });
    }
    if (action === "update") console.log(`::warning::Still over a vitals budget; tracked in issue #${issue!.number}.`);
    return fail;
  } catch (e) {
    // The API being down must not turn the deploy red; the table is in the job summary either way.
    console.log(`::warning::could not update the vitals issue: ${String(e).slice(0, 200)}`);
    return false;
  }
}
