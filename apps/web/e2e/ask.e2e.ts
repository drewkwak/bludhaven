import { expect, test } from "@playwright/test";
import type { AskAnswer, AskEvent } from "@bludhaven/schema";
import { commandLine, mapReady, open, volatile } from "./helpers";

// Ask builds its catalog from every published manifest. The fixture keeps all of them (431), so
// these tests see the real catalog size; a 423-dataset option list once broke the decision model
// while unit tests with a small catalog passed. The fake model rejects what the real one rejects.

test("a question the parser knows opens without the model", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  await commandLine(page).fill("rent in Astoria");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/focus=nta/);
  await expect(page.getByRole("complementary", { name: "Dossier" })).toContainText("Astoria");
});

/** The decision model failing is never the answer (the small model takes over), so a broken request
 * to it only shows in the steps. The fake model rejects what the real one rejects; these steps must not say so. */
const clefFailed = (a: AskAnswer) => (a.how.steps ?? []).some((s) => /first reading failed/.test(s));

/** Which models answer is never sent to the browser or shown (guard.ts). */
const NAMED = /\b(muse|ember|clef(-flash)?|llama|workers ai)\b|@cf\//i;

test("Ask, from the search bar, answers through the models over the full catalog", async ({ page }) => {
  await open(page, "/?explore=1");
  await mapReady(page);
  // The body is taken in the route, not from the browser: once the answer moves the page, the browser
  // may already have dropped it ("No data found for resource"), which failed this test now and then.
  let got!: (text: string) => void;
  const answer = new Promise<string>((r) => (got = r));
  await page.route("**/api/v1/ask", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const res = await route.fetch();
    const body = await res.text();
    got(body);
    await route.fulfill({ response: res, body });
  });
  await commandLine(page).fill("film permits in brooklyn");
  await page.getByRole("button", { name: /^Ask/ }).click();
  // The browser asks for a stream (application/x-ndjson): plain-words steps, then the answer.
  const events = (await answer).split("\n").filter(Boolean).map((l) => JSON.parse(l) as AskEvent);
  const last = events.at(-1)!;
  if (last.type !== "answer") throw new Error(`Ask ended with ${JSON.stringify(last)}`);
  // "cache" when a retry or repeat asked the same question first; the cached answer kept its steps.
  expect(["decision", "cache"], last.answer.message).toContain(last.answer.how.route);
  expect(clefFailed(last.answer)).toBe(false);
  expect(await answer, "the stream names no model").not.toMatch(NAMED);
  await expect(page.getByRole("region", { name: "Answer" })).toBeVisible();
  await expect(page).toHaveURL(/layers=dob/);
  await mapReady(page);
  await expect(page).toHaveScreenshot("ask-film-permits.png", { mask: volatile(page) });
  await page.getByRole("button", { name: /how we got this/i }).click();
  await expect(page.getByRole("region", { name: "Answer" })).not.toContainText(NAMED);
});

test("the Ask API answers over the full catalog without the decision model failing", async ({ request }) => {
  const questions = ["film permits in the bronx", "where are the most bed bug complaints in queens", "how many cooling towers are there", "rent in astoria since 2015"];
  for (const q of questions) {
    const r = await request.post("/api/v1/ask", { data: { q } });
    expect(r.ok()).toBe(true);
    const a = (await r.json()) as AskAnswer;
    expect(a.how.route, `${q}: ${a.message ?? ""}`).not.toBe("fallback");
    expect(clefFailed(a), `${q}: ${(a.how.steps ?? []).join("; ")}`).toBe(false);
    expect(a.how.models).toEqual([]);
    expect(JSON.stringify(a)).not.toMatch(NAMED);
  }
});

test("Ask refuses questions about a private person", async ({ request }) => {
  const a = (await (await request.post("/api/v1/ask", { data: { q: "who is my landlord" } })).json()) as AskAnswer;
  expect(a.refusal).toBe("private_person");
});

test("Ask explains why a place stands where it does from that place's own facts", async ({ request }) => {
  const a = (await (await request.post("/api/v1/ask", { data: { q: "why is Bushwick (East) so expensive?" } })).json()) as AskAnswer;
  expect(a.how.route).toBe("model");
  expect(a.search.focus).toMatch(/^nta:/);
  expect(a.message).toContain("From the facts:");
  expect((a.how.steps ?? []).some((s) => /median rent/i.test(s)), (a.how.steps ?? []).join("; ")).toBe(true);
});

test("a question Ask can't plan offers the closest question the app knows, and keeps the one asked", async ({ page }) => {
  await page.route("**/api/v1/ask", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const refused: AskAnswer = {
      search: {}, headline: "", assumptions: [], followups: [], refusal: "not_data",
      message: "That isn't something our data covers.", how: { route: "model", models: [], cost: 0, ms: 1 },
    };
    await route.fulfill({ json: refused });
  });
  await open(page, "/?explore=1");
  await commandLine(page).fill("can I sleep with my windows open in Astoria");
  await page.getByRole("button", { name: /^Ask/ }).click();
  // Sleep with the windows open is noise at night: offered first, never swapped in (QA-173, QA-174).
  await expect(page.getByText("how noisy is Astoria at night").first()).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("can I sleep with my windows open in Astoria");
});
