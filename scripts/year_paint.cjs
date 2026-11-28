// Measures how long a year step takes to paint, in Chromium with 4x CPU throttling.
// Usage: node scripts/year_paint.cjs <url> [label]
const { chromium } = require("playwright");
(async () => {
  const [url, label = url] = process.argv.slice(2);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 412, height: 823 },
    deviceScaleFactor: 1.75,
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500); // hydration + idle warm-up of neighbours
  const results = [];
  for (const dir of ["prev", "prev", "prev", "next", "next", "next"]) {
    const r = await page.evaluate(async (dir) => {
      const img = document.querySelector("main img");
      const btn = document.querySelector(`[data-testid=${dir}]`);
      const before = img.currentSrc;
      let eventDur = null;
      const po = new PerformanceObserver((l) => {
        for (const e of l.getEntries())
          if (e.name === "click" || e.name === "pointerup")
            eventDur = Math.max(eventDur ?? 0, e.duration);
      });
      po.observe({ type: "event", durationThreshold: 16, buffered: false });
      const t0 = performance.now();
      btn.click();
      // wait for React/Redact to commit the new src, the image to decode, then the next frame
      while (img.currentSrc === before && img.getAttribute("src") === before)
        await new Promise((r) => setTimeout(r, 0));
      const tCommit = performance.now() - t0;
      if (!img.complete)
        await new Promise((r) =>
          img.addEventListener("load", r, { once: true }),
        );
      await img.decode().catch(() => {});
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
      const tPaint = performance.now() - t0;
      await new Promise((r) => setTimeout(r, 300));
      po.disconnect();
      return {
        year: document.querySelector("[data-testid=year]").textContent,
        tCommit: +tCommit.toFixed(1),
        tPaint: +tPaint.toFixed(1),
        eventDur,
      };
    }, dir);
    results.push(r);
    await page.waitForTimeout(800);
  }
  const p = results.map((r) => r.tPaint).sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      label,
      results,
      medianPaint: p[Math.floor(p.length / 2)],
      maxPaint: p[p.length - 1],
    }),
  );
  await browser.close();
})();
