// A page reopened by the opening page (features/seo/opened.server.ts) starts like any other: the mark is
// off the address before the app reads it, and nothing in the console says the two disagreed.
import { expect, test } from "@playwright/test";
import { hydrated } from "./helpers";

for (const path of ["/", "/b/1009720001", "/es/b/1009720001"])
  test(`${path} opens clean from a marked address`, async ({ page }) => {
    const errors: string[] = [];
    page.on(
      "console",
      (m) =>
        void (m.type() === "error" && /hydrat|did not match|Content Security/i.test(m.text()) && errors.push(m.text())),
    );
    page.on("pageerror", (e) => void errors.push(e.message));
    await page.goto(`${path}?opened=1`);
    await hydrated(page);
    expect(new URL(page.url()).pathname + new URL(page.url()).search).not.toContain("opened");
    expect(new URL(page.url()).pathname).toBe(path);
    expect(errors).toEqual([]);
  });
