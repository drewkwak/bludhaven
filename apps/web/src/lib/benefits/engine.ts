// Runs every program's rule over a household and picks the next question: the unanswered fact that
// would settle the most "maybe" programs. Pure and synchronous, so it runs on the phone between
// keystrokes and nothing a person says has to leave the device.
import type { Fact, Household } from "./facts";
import { PROGRAMS, type Chance, type Program, type Result } from "./rules";

export interface Screened extends Result {
  program: Program;
}

const ORDER: Record<Chance, number> = { likely: 0, maybe: 1, other: 2, unlikely: 3 };

/** Every program's result: likely, maybe, other, then unlikely; catalog order within each. */
export function screen(h: Household, programs: readonly Program[] = PROGRAMS): Screened[] {
  const known = h.people.length > 0;
  return programs
    .map((program) => {
      const r = program.rule(h);
      // Rules name "household" defensively; once anyone is listed, the question is answered.
      return { program, ...r, needs: known ? r.needs.filter((f) => f !== "household") : r.needs };
    })
    .sort((a, b) => ORDER[a.chance] - ORDER[b.chance]);
}

/**
 * The fact to ask about next: the one named by the most "maybe" results, ties broken by the
 * question order people find easiest (who lives here, then money, then the rest). Undefined when
 * nothing is left to ask.
 */
export function nextQuestion(results: readonly Screened[], skipped: readonly Fact[] = []): Fact | undefined {
  // Who lives here comes first: almost every rule reads the household size or ages.
  if (!skipped.includes("household") && results.some((r) => r.chance === "maybe" && r.needs.includes("household")))
    return "household";
  const count = new Map<Fact, number>();
  for (const r of results)
    if (r.chance === "maybe") for (const f of r.needs) if (!skipped.includes(f)) count.set(f, (count.get(f) ?? 0) + 1);
  const ease: Fact[] = [
    "household",
    "ages",
    "income",
    "earned",
    "housing",
    "urgent",
    "careCost",
    "pregnant",
    "disability",
    "rentKind",
    "onLease",
    "medicaid",
    "married",
    "unemployed",
    "veteran",
  ];
  return [...count.entries()].sort((a, b) => b[1] - a[1] || ease.indexOf(a[0]) - ease.indexOf(b[0]))[0]?.[0];
}
