// A follow-up is read with the question before it ("in these tracts" after "top 10 noise
// complaints in Corona" is asked as one question), but the page shows it as typed. This keeps the
// words typed for each question they were read as, for this tab (a reload keeps them).
const KEY = "bh-typed";
let kept: Map<string, { typed: string; after?: string }> | undefined;

function store(): Map<string, { typed: string; after?: string }> {
  if (kept) return kept;
  kept = new Map();
  try {
    const raw = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(KEY);
    for (const [q, v] of JSON.parse(raw ?? "[]") as [string, { typed: string; after?: string }][]) kept.set(q, v);
  } catch {
    /* storage off or unreadable: this page view only */
  }
  return kept;
}

/** What was typed for a question read as `q`, and the question it followed. */
export function typedAs(q: string | undefined): { typed: string; after?: string } | undefined {
  return q ? store().get(q) : undefined;
}

/** Keep the words typed for the question they were read as (nothing when they are the same). */
export function keepTyped(q: string, typed: string, after?: string): void {
  if (q.trim() === typed.trim()) return;
  const m = store();
  m.set(q, { typed: typed.trim(), ...(after ? { after } : {}) });
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...m].slice(-50)));
  } catch {
    /* storage off: kept until a reload */
  }
}
