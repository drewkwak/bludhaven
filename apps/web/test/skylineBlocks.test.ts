import { describe, expect, test } from "bun:test";
import { binHex } from "@bludhaven/schema/hex";
import { cellsHolding, cellsOf, lastFullYear, leaders, moved, winner } from "../src/features/guide/blocks";

import { planeAt, screenAt, type Tilt } from "../src/features/guide/tiltHit";

// rotateX(a) rotateZ(b) scale(s) as a DOMMatrix-shaped object (column-major m11..m44).
function tiltMatrix(aDeg: number, bDeg: number, s: number) {
  const a = (aDeg * Math.PI) / 180,
    b = (bDeg * Math.PI) / 180;
  const X = [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
  const Z = [Math.cos(b), Math.sin(b), 0, 0, -Math.sin(b), Math.cos(b), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const S = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
  // Column-major product A·B.
  const mul = (A: number[], B: number[]) => {
    const o = Array.from({ length: 16 }, () => 0);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += A[k * 4 + r]! * B[c * 4 + k]!;
    return o;
  };
  const m = mul(mul(X, Z), S);
  return {
    m11: m[0],
    m12: m[1],
    m13: m[2],
    m14: m[3],
    m21: m[4],
    m22: m[5],
    m23: m[6],
    m24: m[7],
    m31: m[8],
    m32: m[9],
    m33: m[10],
    m34: m[11],
    m41: m[12],
    m42: m[13],
    m43: m[14],
    m44: m[15],
  } as unknown as DOMMatrixReadOnly;
}

describe("tilted plane hit-testing", () => {
  const t: Tilt = { transform: "", w: 1200, h: 800, d: 1400, ox: 0.5, oy: 0.55 };
  const M = tiltMatrix(56, -24, 0.84);
  test("a pointer maps back to the plane point drawn under it", () => {
    for (const [dx, dy] of [
      [0, 0],
      [120, -80],
      [-300, 210],
      [40, 330],
    ] as const) {
      const [x, y] = screenAt(t, dx, dy, M);
      const p = planeAt(t, x, y, M)!;
      expect(p[0]).toBeCloseTo(dx, 4);
      expect(p[1]).toBeCloseTo(dy, 4);
    }
  });
  test("flat and unturned, the plane is the screen", () => {
    const I = tiltMatrix(0, 0, 1);
    expect(planeAt(t, 700, 300, I)).toEqual([100, -100]);
  });
});

describe("block views", () => {
  test("a year in progress is not the last full year", () => {
    expect(lastFullYear(["2021", "2022", "2025", "2026"], 2026)).toBe(2025);
    expect(lastFullYear(["2021", "2025"])).toBe(2025);
  });
  test("the fewest cells that hold half the requests", () => {
    const counts = [...Array.from({ length: 99 }, () => 1), 99];
    expect(cellsHolding(counts, 0.5)).toBeCloseTo(0.01, 5);
    expect(cellsHolding([], 0.5)).toBe(0);
  });
  test("the readout's words", () => {
    expect(moved(200, 316)).toBe("rose 58%");
    expect(moved(100, 88)).toBe("fell 12%");
    expect(leaders([20, 90, 0, 5, 1])).toBe(
      "Cars and parking top 90 blocks, noise 20, building repairs 5 and street and water 1.",
    );
  });
  test("a cell's kind is the one with the most requests, and none when empty", () => {
    expect(winner([3, 9, 2])).toBe(1);
    expect(winner([0, 0])).toBe(-1);
  });
  test("cells keep each period's count", () => {
    const f = binHex(
      [
        [-73.98, 40.75, 5, 0],
        [-73.98, 40.75, 7, 1],
        [-73.9, 40.7, 2, 1],
      ],
      250,
      ["2024", "2025"],
    );
    const late = cellsOf(f, 1);
    expect(late.map((c) => c.n).sort((a, b) => a - b)).toEqual([2, 7]);
    expect(late.every((c) => Math.abs(c.lat - 40.72) < 0.05)).toBe(true);
  });
});
