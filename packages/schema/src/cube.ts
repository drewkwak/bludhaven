// C3: cube binary format. Tiles hold shapes only; cubes hold numbers only.
// The browser joins them by position in a shared ID list (pub/geo/<level>-<vintage>.ids.<hash>.json).
//
// Layout (little-endian):
//   0  "BHCB"            magic
//   4  u8  version       (1)
//   5  u8  kind          0 slice, 1 series
//   6  u8  basis         0 real-all, 1 real-rent, 2 nominal
//   7  u8  nYears
//   8  u32 nAreas
//  12  u16 dollarYear    the base year real values are in (0 for nominal)
//  14  u16 years[nYears]
//   …  pad to 4 bytes
//   then for each year, in order: u16 value[nAreas], u16 moe[nAreas], u8 flags[nAreas], pad to 2
// Values and margins are whole units (dollars). 65535 means no value.

export const CUBE_VERSION = 1;
export const NO_VALUE = 65535;
export const BASES = ["real-all", "real-rent", "nominal"] as const;
export type Basis = (typeof BASES)[number];

/** Per-area flag bits. */
export const CubeFlag = {
  topCoded: 1,
  noEstimate: 2,
  crosswalked: 4,
  derived: 8,
  /** C13: the estimate's margin is too wide, or its base too small, to rank on. */
  unreliable: 16,
  /** C13: kept on the map but held out of ranks (a pileup, a one-off burst, an implausible record). */
  held: 32,
} as const;

/** Flags that keep an area out of a rank. Top-coded areas still rank, as ties at the cap. */
export const RANK_HOLD = CubeFlag.noEstimate | CubeFlag.unreliable | CubeFlag.held;
/** Whether an area with these flags may be ranked (C13, ADR 0019). */
export const rankable = (flags: number) => (flags & RANK_HOLD) === 0;

export interface CubeYear {
  year: number;
  value: Uint16Array;
  moe: Uint16Array;
  flags: Uint8Array;
}
export interface Cube {
  kind: "slice" | "series";
  basis: Basis;
  dollarYear: number;
  nAreas: number;
  years: CubeYear[];
}

const MAGIC = 0x42434842; // "BHCB" read as little-endian u32

const headerBytes = (nYears: number) => Math.ceil((14 + 2 * nYears) / 4) * 4;
const yearBytes = (n: number) => n * 4 + n + (n % 2);

export function encodeCube(c: Cube): Uint8Array {
  const n = c.nAreas;
  const hb = headerBytes(c.years.length);
  const buf = new ArrayBuffer(hb + c.years.length * yearBytes(n));
  const dv = new DataView(buf);
  dv.setUint32(0, MAGIC, true);
  dv.setUint8(4, CUBE_VERSION);
  dv.setUint8(5, c.kind === "slice" ? 0 : 1);
  dv.setUint8(6, BASES.indexOf(c.basis));
  dv.setUint8(7, c.years.length);
  dv.setUint32(8, n, true);
  dv.setUint16(12, c.dollarYear, true);
  c.years.forEach((y, i) => dv.setUint16(14 + 2 * i, y.year, true));
  let off = hb;
  for (const y of c.years) {
    if (y.value.length !== n || y.moe.length !== n || y.flags.length !== n)
      throw new Error(`cube year ${y.year}: arrays must have ${n} entries`);
    for (let i = 0; i < n; i++) dv.setUint16(off + 2 * i, y.value[i]!, true);
    off += 2 * n;
    for (let i = 0; i < n; i++) dv.setUint16(off + 2 * i, y.moe[i]!, true);
    off += 2 * n;
    new Uint8Array(buf, off, n).set(y.flags);
    off += n + (n % 2);
  }
  return new Uint8Array(buf);
}

export function decodeCube(input: ArrayBuffer | Uint8Array): Cube {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error("not a bludhaven cube");
  const version = dv.getUint8(4);
  if (version !== CUBE_VERSION) throw new Error(`cube version ${version} is not supported`);
  const kind = dv.getUint8(5) === 0 ? "slice" : "series";
  const basis = BASES[dv.getUint8(6)];
  if (!basis) throw new Error("unknown dollar basis");
  const nYears = dv.getUint8(7);
  const n = dv.getUint32(8, true);
  const dollarYear = dv.getUint16(12, true);
  let off = headerBytes(nYears);
  const years: CubeYear[] = [];
  for (let i = 0; i < nYears; i++) {
    const year = dv.getUint16(14 + 2 * i, true);
    const value = new Uint16Array(n);
    const moe = new Uint16Array(n);
    for (let j = 0; j < n; j++) value[j] = dv.getUint16(off + 2 * j, true);
    off += 2 * n;
    for (let j = 0; j < n; j++) moe[j] = dv.getUint16(off + 2 * j, true);
    off += 2 * n;
    const flags = u8.slice(off, off + n);
    off += n + (n % 2);
    years.push({ year, value, moe, flags });
  }
  if (off !== u8.byteLength) throw new Error("cube length does not match its header");
  return { kind, basis, dollarYear, nAreas: n, years };
}

export const toU16 = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? NO_VALUE : Math.max(0, Math.min(NO_VALUE - 1, Math.round(v)));
export const fromU16 = (v: number) => (v === NO_VALUE ? null : v);
