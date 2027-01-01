// Sends one marked test suggestion through production's real /suggest form in a browser, then
// files it as spam in the inbox. Prints what the page did and HTTP codes only (public CI log).
//
//   OWNER_KEY=… bun scripts/ops/inbox-form.ts <zone name>
import { chromium } from "@playwright/test";

const [zoneName = ""] = process.argv.slice(2);
const ownerKey = process.env.OWNER_KEY;
if (!zoneName || !ownerKey) {
  console.log("usage: OWNER_KEY=… bun scripts/ops/inbox-form.ts <zone name>");
  process.exit(2);
}
const site = `https://${zoneName}`;
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36 PierInternal";
const marker = `TEST from an automated browser check ${Date.now()}, please ignore`;

const browser = await chromium.launch();
const page = await browser.newPage({ userAgent: UA });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
page.on("response", (r) => {
  if (r.url().includes("/api/v1/suggest")) console.log(`Endpoint answered: ${r.request().method()} HTTP ${r.status()}`);
});
for (const path of ["/suggest", "/es/suggest"]) {
  errors.length = 0;
  await page.goto(`${site}${path}?kind=problem`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await page.locator("textarea[name=text]").fill(`${marker} (${path})`);
  const before = page.url();
  await page.locator("form button[type=submit]").click();
  const done = await page
    .locator('[role="status"]')
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  console.log(`${path}: thanks shown ${done}; address changed ${page.url() !== before}; page errors ${errors.length}`);
  for (const e of errors) console.log(`  ${e}`);
}
await browser.close();

// File the test rows as spam.
const pass = await fetch(`${site}/owner?key=${encodeURIComponent(ownerKey)}`, {
  redirect: "manual",
  headers: { "user-agent": UA },
});
const cookie = pass.headers.get("set-cookie")?.split(";")[0] ?? "";
const html = await (await fetch(`${site}/ops/inbox?s=new`, { headers: { cookie, "user-agent": UA } })).text();
const ids = html
  .split("<article>")
  .filter((a) => a.includes(marker))
  .map((a) => a.match(/name="id" value="([^"]+)"/)?.[1])
  .filter((x): x is string => Boolean(x));
console.log(`Test rows found in inbox: ${ids.length}`);
for (const id of ids) {
  const r = await fetch(`${site}/ops/inbox?s=new`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, origin: site, "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id, status: "spam", note: "Automated test send" }),
  });
  console.log(`Filed as spam: HTTP ${r.status}`);
}
