import { describe, expect, test } from "bun:test";
import { MAP_STUB, mapStubFor, mapStubSource } from "../src/lib/noMapOnServer.vite";

// MapLibre once shipped in the server bundle (1.4 MB of a 12 MB Worker script) though only the browser draws maps.
describe("the map engine on the server", () => {
  test("is a stub in the server build and the real thing in the browser's", () => {
    expect(mapStubFor("maplibre-gl", "ssr")).toBe(MAP_STUB);
    expect(mapStubFor("maplibre-gl", "client")).toBeUndefined();
    expect(mapStubFor("maplibre-gl/dist/maplibre-gl-worker.mjs?url", "ssr")).toBeUndefined();
    expect(mapStubFor("pmtiles", "ssr")).toBeUndefined();
  });

  test("the stub loads as an empty module", () => {
    expect(mapStubSource(MAP_STUB)).toBe("export default {};");
    expect(mapStubSource("maplibre-gl")).toBeUndefined();
  });
});
