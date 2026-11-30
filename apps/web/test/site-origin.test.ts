import { expect, test } from "bun:test";
import { toSiteOrigin } from "../src/lib/siteOrigin";

const site = "https://example.org";

test("another custom hostname redirects to SITE_ORIGIN, keeping the path and query", () => {
  expect(toSiteOrigin(new URL("https://www.example.org/b/1?x=1"), site)).toBe("https://example.org/b/1?x=1");
});

test("SITE_ORIGIN itself, workers.dev and local hosts are served as they are", () => {
  expect(toSiteOrigin(new URL("https://example.org/b/1"), site)).toBeUndefined();
  expect(toSiteOrigin(new URL(`https://app-staging.someone${".workers.dev"}/`), site)).toBeUndefined();
  expect(toSiteOrigin(new URL("http://localhost:5180/"), site)).toBeUndefined();
  expect(toSiteOrigin(new URL("https://www.example.org/"), undefined)).toBeUndefined();
});
