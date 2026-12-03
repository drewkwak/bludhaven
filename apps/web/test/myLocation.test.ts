import { expect, test } from "bun:test";
import { forgetMe, inNyc, locateMe, meLabel } from "../src/lib/myLocation";

const fix = (lon: number, lat: number) =>
  ({
    getCurrentPosition: (ok: PositionCallback) =>
      ok({ coords: { longitude: lon, latitude: lat } } as GeolocationPosition),
  }) as unknown as Geolocation;
const denied = {
  getCurrentPosition: (_: PositionCallback, no: PositionErrorCallback) => no({ code: 1 } as GeolocationPositionError),
} as unknown as Geolocation;

test("inside the five boroughs", () => {
  expect(inNyc(-73.9857, 40.7484)).toBe(true);
  expect(inNyc(-74.15, 40.58)).toBe(true);
  expect(inNyc(-118.24, 34.05)).toBe(false);
});

test("a fix in the city is kept; outside or denied gives null", async () => {
  expect(await locateMe(fix(-73.99, 40.73))).toEqual({ lon: -73.99, lat: 40.73 });
  expect(await locateMe(fix(-71.06, 42.36))).toBeNull();
  expect(await locateMe(denied)).toBeNull();
  expect(await locateMe(undefined)).toBeNull();
  forgetMe();
});

test("labels", () => {
  expect(meLabel("idle")).toBe("Near me");
  expect(meLabel("here")).toBe("Near me");
  expect(meLabel("off")).toBe("Location off");
  expect(meLabel("outside")).toBe("Outside NYC");
});
