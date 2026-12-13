// Draws the email logo files (apps/web/public/email) from the shared logo geometry: a light and a
// dark PNG, four times the 32-unit height for sharp mail apps. Mail apps don't show SVG.
// Run: bun scripts/brand/email-logo.ts
import { chromium } from "@playwright/test";
import { LOCKUP } from "../../packages/ui/src/brand";

const INKS = {
  "pier-logo.png": { fg: "#12161b", ice: "#1b68a6", deep: "#9aa3ad" }, // tokens-allow: light fg, ice, fg3 at half
  "pier-logo-dark.png": { fg: "#f3f5f7", ice: "#a9dcff", deep: "#6b7682" }, // tokens-allow: dark fg, ice, fg3 at half
};
const SCALE = 4;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, k] of Object.entries(INKS)) {
  const w = LOCKUP.width * SCALE;
  const h = LOCKUP.height * SCALE;
  await page.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOCKUP.viewBox}" width="${w}" height="${h}">` +
      `<path d="${LOCKUP.paths.fg}" fill="${k.fg}"/><path d="${LOCKUP.paths.deep}" fill="${k.deep}"/><path d="${LOCKUP.paths.ice}" fill="${k.ice}"/></svg></body>`,
  );
  await page.locator("svg").screenshot({ path: `apps/web/public/email/${file}`, omitBackground: true });
}
await browser.close();
