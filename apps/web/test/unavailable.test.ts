import { describe, expect, test } from "bun:test";
import { unavailable } from "../src/lib/unavailable";

const page = (path: string) => new Request(`https://example.test${path}`, { headers: { accept: "text/html,*/*" } });

describe("unavailable", () => {
  test("a page gets a scriptless 503 page with a retry link and its own policy", async () => {
    const r = unavailable(
      page("/b/1009720001?x=1"),
      new URL("https://example.test/b/1009720001?x=1"),
      new Error("boom"),
    );
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("30");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await r.text();
    expect(html).toContain('href="/b/1009720001?x=1"');
    expect(html).not.toContain("<script");
  });
  test("Spanish pages answer in Spanish", async () => {
    const html = await unavailable(page("/es/n/BK0302"), new URL("https://example.test/es/n/BK0302"), "x").text();
    expect(html).toContain('lang="es"');
  });
  test("data and API requests get a plain 503", () => {
    for (const path of ["/pub/manifest.json", "/api/v1/search"]) {
      const r = unavailable(page(path), new URL(`https://example.test${path}`), "x");
      expect(r.status).toBe(503);
      expect(r.headers.get("content-type")).toStartWith("text/plain");
    }
  });
});
