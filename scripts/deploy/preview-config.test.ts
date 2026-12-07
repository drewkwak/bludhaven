import { expect, test } from "bun:test";
import { previewConfig, previewName } from "./preview-config";

const staging = {
  name: "bludhaven-web-staging",
  workers_dev: true,
  routes: [{ pattern: "example.org", custom_domain: true }],
  vars: { SITE_ORIGIN: "https://example.org", INDEXING: "on", AI_GATEWAY: "gw" },
  r2_buckets: [{ binding: "PUB", bucket_name: "a-bucket" }],
  services: [{ binding: "TILES", service: "bludhaven-tiles-staging" }],
  analytics_engine_datasets: [{ binding: "VITALS", dataset: "bludhaven_web_staging_vitals" }],
};

test("a pull request gets its own workers.dev Worker on staging's data, never indexed", () => {
  const c = previewConfig(staging, "42");
  expect(c.name).toBe("bludhaven-web-pr-42");
  expect(previewName("bludhaven-web", "7")).toBe("bludhaven-web-pr-7");
  expect(c.workers_dev).toBe(true);
  expect(c.routes).toBeUndefined();
  expect(c.vars).toEqual({ SITE_ORIGIN: "", INDEXING: "", AI_GATEWAY: "gw", ASK_RECIPES: "on", ASK_PICK: "on" });
  expect(c.r2_buckets).toEqual(staging.r2_buckets);
  expect(c.services).toEqual(staging.services);
  expect(c.analytics_engine_datasets).toEqual([{ binding: "VITALS", dataset: "bludhaven_web_preview_vitals" }]);
});

test("only a number names a preview", () => {
  expect(() => previewConfig(staging, "42; rm")).toThrow();
});

test("a preview reads back its own events, not staging's", () => {
  const c = previewConfig({ ...staging, vars: { ...staging.vars, EVENTS_DATASET: "bludhaven_web_staging_events" } }, "42");
  expect(c.vars).toMatchObject({ EVENTS_DATASET: "bludhaven_web_preview_events" });
});
