import { expect, test } from "bun:test";
import { clampView, coverSize, zoomAbout } from "../src/features/dossier/stage/panView";

test("the picture covers the box at its drawn shape", () => {
  expect(coverSize(600, 400)).toEqual({ cw: 600, ch: 400 });
  // A tall box: the picture is as tall as the box, wider than it.
  expect(coverSize(300, 400)).toEqual({ cw: 600, ch: 400 });
});

test("a view never zooms out past the box or moves past an edge", () => {
  expect(clampView({ x: 500, y: 0, k: 0.5 }, 600, 400)).toEqual({ x: 0, y: 0, k: 1 });
  // At twice the size there is half the picture's width to move either way.
  expect(clampView({ x: 9999, y: -9999, k: 2 }, 600, 400)).toEqual({ x: 300, y: -200, k: 2 });
  expect(clampView({ x: 0, y: 0, k: 99 }, 600, 400).k).toBe(8);
});

test("zooming about a point keeps that point still", () => {
  const v = zoomAbout({ x: 10, y: -20, k: 2 }, 2, 100, 50);
  // The map point under (100, 50) before: (100 - 10) / 2 = 45 across; after: (100 - v.x) / v.k.
  expect((100 - v.x) / v.k).toBeCloseTo((100 - 10) / 2);
  expect((50 - v.y) / v.k).toBeCloseTo((50 + 20) / 2);
  expect(v.k).toBe(4);
});
