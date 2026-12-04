// The page's scripts start after the first paint (lib/paintFirst.ts).
import { expect, test } from "bun:test";
import { PAINT_FIRST_MAX_MS, paintFirstScript } from "../src/lib/paintFirst";

test("the entry and its chunks are fetched after the lead picture and first paint, with the page's nonce", () => {
  const code = paintFirstScript(
    "/assets/index-AB12.js",
    ["/assets/index-AB12.js", "/assets/routes-CD34.js", "/assets/routes-CD34.js"],
    "n0+/=",
  )!;
  expect(code).toContain(`import("/assets/index-AB12.js")`);
  expect(code).toContain(`["/assets/index-AB12.js","/assets/routes-CD34.js"]`);
  expect(code).toContain(`l.nonce="n0+/="`);
  expect(code).toContain("first-contentful-paint");
  expect(code).toContain("img[fetchpriority=high]");
  expect(code).toContain(`setTimeout(go,${PAINT_FIRST_MAX_MS})`);
  // A form sent before the app takes over is held, then sent again.
  expect(code).toContain(`addEventListener("submit",`);
  expect(code).toContain("__reactProps$");
  expect(code).toContain("requestSubmit()");
  // It parses as a script.
  expect(() => new Bun.Transpiler({ loader: "js" }).transformSync(code)).not.toThrow();
});

test("only this site's hashed files are named", () => {
  expect(paintFirstScript("https://elsewhere.test/x.js", [], "n")).toBeUndefined();
  expect(paintFirstScript('/assets/a.js"),alert(1)//', [], "n")).toBeUndefined();
  expect(paintFirstScript("/assets/a.js", ["/assets/b.js", "//elsewhere.test/c.js", "/assets/../d.js"], "n")).toContain(
    `["/assets/b.js"]`,
  );
});
