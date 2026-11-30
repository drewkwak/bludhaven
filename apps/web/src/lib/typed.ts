// A follow-up is read with the question before it ("in these tracts" after "top 10 noise
// complaints in Corona" is asked as one question), but the page shows it as typed. This keeps the
// words typed for each question they were read as, for this tab only.
const kept = new Map<string, { typed: string; after?: string }>();

/** What was typed for a question read as `q`, and the question it followed. */
export function typedAs(q: string | undefined): { typed: string; after?: string } | undefined {
  return q ? kept.get(q) : undefined;
}

/** Keep the words typed for the question they were read as (nothing when they are the same). */
export function keepTyped(q: string, typed: string, after?: string): void {
  if (q.trim() === typed.trim()) return;
  kept.set(q, { typed: typed.trim(), ...(after ? { after } : {}) });
}
