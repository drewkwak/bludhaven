import { describe, expect, test } from "bun:test";
import { offerFor, OFFER_TEXT, QUIET_PATH, supported } from "../src/lib/langOffer";

describe("supported", () => {
  test("reads Spanish, English and Chinese by script or region", () => {
    expect(supported("es-MX")).toBe("es");
    expect(supported("es")).toBe("es");
    expect(supported("en-GB")).toBe("en");
    expect(supported("zh-CN")).toBe("zh-hans");
    expect(supported("zh-SG")).toBe("zh-hans");
    expect(supported("zh")).toBe("zh-hans");
    expect(supported("zh-Hans-HK")).toBe("zh-hans");
    expect(supported("zh-TW")).toBe("zh-hant");
    expect(supported("zh-HK")).toBe("zh-hant");
    expect(supported("zh-Hant")).toBe("zh-hant");
    expect(supported("zh_TW")).toBe("zh-hant");
    expect(supported("fr-FR")).toBeUndefined();
  });
});

describe("offerFor", () => {
  test("offers the browser's first language Pier has", () => {
    expect(offerFor(["es-US", "en-US"], "en")).toBe("es");
    expect(offerFor(["fr-FR", "es"], "en")).toBe("es");
    expect(offerFor(["zh-TW", "en"], "en")).toBe("zh-hant");
    expect(offerFor(["zh-CN"], "es")).toBe("zh-hans");
  });
  test("stays quiet when the page is already in it", () => {
    expect(offerFor(["en-US", "es"], "en")).toBeUndefined();
    expect(offerFor(["es-ES"], "es")).toBeUndefined();
    expect(offerFor(["fr-FR", "de"], "en")).toBeUndefined();
    expect(offerFor([], "en")).toBeUndefined();
  });
  test("never offers English", () => {
    expect(offerFor(["en-US"], "es")).toBeUndefined();
    expect(offerFor(["en-US"], "zh-hans")).toBeUndefined();
  });
});

test("every language has its words", () => {
  for (const w of Object.values(OFFER_TEXT)) expect(w.ask && w.yes && w.no).toBeTruthy();
});

test("stories and ops pages stay quiet", () => {
  expect(QUIET_PATH.test("/s/fifth-avenue-redesign")).toBe(true);
  expect(QUIET_PATH.test("/ops/visits")).toBe(true);
  expect(QUIET_PATH.test("/stories")).toBe(false);
  expect(QUIET_PATH.test("/")).toBe(false);
});
