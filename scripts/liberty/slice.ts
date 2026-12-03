// Turns a 3D scan of the Statue of Liberty (a glTF file) into the donate page's hologram: the mesh
// cut into horizontal contour lines, each chained, simplified and written as whole centimetres.
//
//   bun scripts/liberty/slice.ts <scene.gltf> <out.bin>
//
// The scan used is "Statue Of Liberty Bronze Model" by jerryfisher on Sketchfab, CC BY 4.0; the page
// credits it. The scan itself is not kept in the repository, only this output.
//
// Output, all Int16: [slices, then per slice: z, loops, then per loop: points, x, y, x, y, ...].
// Units are centimetres in the statue's own frame: x to her right, y the way she faces, z up from
// her feet, scaled so heel to torch tip is 46 m.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error("usage: bun scripts/liberty/slice.ts <scene.gltf> <out.bin>");

/** Where the statuette's own plinth ends and she begins, in the scan's units. */
const FEET_Z = 0.72;
/** Heel to the torch's tip, metres. */
const HEIGHT_M = 46;
/** Horizontal cuts from her feet to the torch. */
const SLICES = 230;
/** How far a simplified line may stray from the scan, metres. */
const TOL_M = 0.05;
/** Loops shorter than this are crumbs, metres. */
const MIN_LOOP_M = 0.6;

interface Accessor {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
}
interface BufferView {
  byteOffset?: number;
  byteStride?: number;
}
const gltf = JSON.parse(readFileSync(src, "utf8")) as {
  buffers: { uri: string }[];
  bufferViews: BufferView[];
  accessors: Accessor[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
};
const bin = readFileSync(join(dirname(src), gltf.buffers[0]!.uri));
const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);

function floats(a: Accessor) {
  const v = gltf.bufferViews[a.bufferView]!;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0),
    stride = v.byteStride ?? 12;
  const o = new Float64Array(a.count * 3);
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < 3; k++) o[i * 3 + k] = dv.getFloat32(base + i * stride + k * 4, true);
  return o;
}
function indices(a: Accessor) {
  const v = gltf.bufferViews[a.bufferView]!;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const o = new Uint32Array(a.count);
  for (let i = 0; i < a.count; i++)
    o[i] = a.componentType === 5125 ? dv.getUint32(base + i * 4, true) : dv.getUint16(base + i * 2, true);
  return o;
}

// Every triangle as nine coordinates. The scan's positions are already z up.
const tris: number[] = [];
for (const m of gltf.meshes)
  for (const p of m.primitives) {
    const P = floats(gltf.accessors[p.attributes.POSITION]!),
      I = indices(gltf.accessors[p.indices]!);
    for (let i = 0; i < I.length; i++) {
      const j = I[i]! * 3;
      tris.push(P[j]!, P[j + 1]!, P[j + 2]!);
    }
  }
const T = Float64Array.from(tris);

// Her extent above the plinth, and the middle of her body near the feet, to centre her.
let zTop = -Infinity,
  cx = 0,
  cy = 0,
  n = 0;
for (let i = 0; i < T.length; i += 3) {
  const z = T[i + 2]!;
  if (z > zTop) zTop = z;
  if (z > FEET_Z && z < FEET_Z + 3) {
    cx += T[i]!;
    cy += T[i + 1]!;
    n++;
  }
}
cx /= n;
cy /= n;
const scale = HEIGHT_M / (zTop - FEET_Z);
// In the scan she faces -y with her right toward -x: a half turn puts x to her right and y forward.
const toFrame = (x: number, y: number): [number, number] => [-(x - cx) * scale, -(y - cy) * scale];

/** Douglas–Peucker on an open or closed polyline of [x, y]. */
function simplify(p: [number, number][], tol: number): [number, number][] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = p[a]!,
      [bx, by] = p[b]!;
    const len = Math.hypot(bx - ax, by - ay);
    let far = -1,
      fd = tol;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = p[i]!;
      const d = len ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len : Math.hypot(x - ax, y - ay);
      if (d > fd) {
        fd = d;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return p.filter((_, i) => keep[i]);
}

const outI: number[] = [SLICES];
let points = 0,
  loops = 0;
for (let s = 0; s < SLICES; s++) {
  // Cut slightly off any exact vertex height.
  const z = FEET_Z + ((s + 0.5) / SLICES) * (zTop - FEET_Z) + 1.234e-7;
  // Each triangle that crosses the plane gives one segment, between two edge crossings; crossings
  // are keyed by position so seams between the scan's pieces still join.
  const pos = new Map<string, [number, number]>();
  const adj = new Map<string, string[]>();
  const key = (x: number, y: number) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)}`;
  const cross = (i: number, j: number) => {
    const t = (z - T[i + 2]!) / (T[j + 2]! - T[i + 2]!);
    const x = T[i]! + (T[j]! - T[i]!) * t,
      y = T[i + 1]! + (T[j + 1]! - T[i + 1]!) * t;
    const k = key(x, y);
    pos.set(k, [x, y]);
    return k;
  };
  for (let i = 0; i < T.length; i += 9) {
    const a = i,
      b = i + 3,
      c = i + 6;
    const za = T[a + 2]! > z,
      zb = T[b + 2]! > z,
      zc = T[c + 2]! > z;
    if (za === zb && zb === zc) continue;
    const ks: string[] = [];
    if (za !== zb) ks.push(cross(a, b));
    if (zb !== zc) ks.push(cross(b, c));
    if (zc !== za) ks.push(cross(c, a));
    const [k0, k1] = ks as [string, string];
    if (k0 === k1) continue;
    (adj.get(k0) ?? adj.set(k0, []).get(k0)!).push(k1);
    (adj.get(k1) ?? adj.set(k1, []).get(k1)!).push(k0);
  }
  // Walk the segments into chains.
  const used = new Set<string>();
  const edge = (p: string, q: string) => (p < q ? `${p}|${q}` : `${q}|${p}`);
  const chains: [number, number][][] = [];
  for (const start of adj.keys()) {
    for (const first of adj.get(start)!) {
      if (used.has(edge(start, first))) continue;
      used.add(edge(start, first));
      const chain = [start, first];
      let prev = start,
        cur = first;
      for (;;) {
        const next = adj.get(cur)!.find((q) => q !== prev && !used.has(edge(cur, q)));
        if (!next) break;
        used.add(edge(cur, next));
        chain.push(next);
        prev = cur;
        cur = next;
        if (next === start) break;
      }
      chains.push(chain.map((k) => toFrame(...pos.get(k)!)));
    }
  }
  const kept: [number, number][][] = [];
  for (const c of chains) {
    let len = 0;
    for (let i = 1; i < c.length; i++) len += Math.hypot(c[i]![0] - c[i - 1]![0], c[i]![1] - c[i - 1]![1]);
    if (len < MIN_LOOP_M) continue;
    const p = simplify(c, TOL_M);
    if (p.length >= 2) kept.push(p);
  }
  outI.push(Math.round((z - FEET_Z) * scale * 100), kept.length);
  for (const p of kept) {
    outI.push(p.length);
    for (const [x, y] of p) outI.push(Math.round(x * 100), Math.round(y * 100));
    points += p.length;
  }
  loops += kept.length;
}

writeFileSync(out, new Uint8Array(Int16Array.from(outI).buffer));
console.log(`${SLICES} slices, ${loops} lines, ${points} points, ${outI.length * 2} bytes`);
