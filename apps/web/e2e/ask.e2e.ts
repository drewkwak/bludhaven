import { expect, test } from "@playwright/test";
import type { AskAnswer } from "@bludhaven/schema";
import { commandLine, mapReady, open, volatile } from "./helpers";

// Ask builds its catalog from every published manifest. The fixture keeps all of them (431), so
// these tests see the real catalog size; a 423-dataset option list once broke the decision model
// while unit tests with a small catalog passed. The fake model rejects what the real one rejects.

test("a question the parser knows opens without the model", async ({ page }) => {
  await open(page, "/");
  await mapReady(page);
  await commandLine(page).fill("rent in Astoria");
  await commandLine(page).press("Enter");
  await expect(page).toHaveURL(/focus=nta/);
  await expect(page.getByRole("complementary", { name: "Dossier" })).toContainText("Astoria");
});

test("a question the parser doesn't know is answered by the models over the full catalog", async ({ page }) => {
  await open(page, "/");
  await mapReady(page);
  const answer = page.waitForResponse((r) => r.url().endsWith("/api/v1/ask") && r.request().method() === "POST");
  await commandLine(page).fill("cooling towers in queens");
  await commandLine(page).press("Enter");
  const body = (await (await answer).json()) as AskAnswer;
  expect(body.how.route, body.message).not.toBe("fallback");
  const card = page.getByRole("region", { name: "Answer" });
  await expect(card).toBeVisible();
  await expect(page).toHaveURL(/layers=/);
  await mapReady(page);
  await expect(page).toHaveScreenshot("ask-cooling-towers.png", { mask: volatile(page) });
});

test("the Ask API answers over the full catalog without falling back", async ({ request }) => {
  const questions = ["cooling towers in queens", "how many cooling towers are there", "film permits in brooklyn"];
  for (const q of questions) {
    const r = await request.post("/api/v1/ask", { data: { q } });
    expect(r.ok()).toBe(true);
    const a = (await r.json()) as AskAnswer;
    expect(a.how.route, `${q}: ${a.message ?? ""}`).not.toBe("fallback");
  }
});

test("Ask refuses questions about a private person", async ({ request }) => {
  const a = (await (await request.post("/api/v1/ask", { data: { q: "who is my landlord" } })).json()) as AskAnswer;
  expect(a.refusal).toBe("private_person");
});
