// Compares computed styles of every element in dev vs prod and screenshots both.
// Usage: node scripts/style_parity.cjs <devUrl> <prodUrl> <outDir>
const { chromium } = require("playwright");
const PROPS = [
  "display",
  "width",
  "height",
  "marginTop",
  "paddingLeft",
  "fontSize",
  "fontWeight",
  "fontFamily",
  "color",
  "backgroundColor",
  "borderTopWidth",
  "borderRadius",
  "gap",
  "opacity",
  "accentColor",
  "aspectRatio",
];
(async () => {
  const [dev, prod, out] = process.argv.slice(2);
  const browser = await chromium.launch();
  const snap = async (url, name) => {
    const page = await browser.newPage({
      viewport: { width: 412, height: 900 },
    });
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${out}/${name}.png` });
    const styles = await page.evaluate(
      (props) =>
        [...document.querySelectorAll("main, main *")].map((el, i) => {
          const cs = getComputedStyle(el);
          return [
            i,
            el.tagName,
            Object.fromEntries(props.map((p) => [p, cs[p]])),
          ];
        }),
      PROPS,
    );
    await page.close();
    return styles;
  };
  const a = await snap(dev, "dev"),
    b = await snap(prod, "prod");
  const diffs = [];
  if (a.length !== b.length)
    diffs.push(`element count ${a.length} vs ${b.length}`);
  a.forEach(([i, tag, s], k) => {
    const t = b[k]?.[2] ?? {};
    for (const p of PROPS)
      if (s[p] !== t[p])
        diffs.push(`${i} ${tag} ${p}: dev=${s[p]} prod=${t[p]}`);
  });
  console.log(JSON.stringify({ elements: a.length, diffs }, null, 1));
  await browser.close();
})();
