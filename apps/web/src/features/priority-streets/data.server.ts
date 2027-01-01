// The Streets Plan priority streets, read on the server: DOT's 2027–2031 plan names its Vision Zero
// priority corridors and intersections only on a map (page 33). streets.json is that map traced onto
// the street centerline (inkn-q76z) and checked against injury crashes, by community district.
import data from "./streets.json";

/** A corridor: its street, each stretch's from and to streets (blank at the district line), and 1 when a parallel street may be the one meant. */
export type Corridor = [street: string, spans: [from: string, to: string][], unsure: 0 | 1];
/** An intersection: its streets joined by " & ", 1 when the corner matched surely (0: the next one may be meant), and where it is. */
export type Corner = [name: string, sure: 0 | 1, lat: number, lon: number];
export interface Board {
  c: Corridor[];
  i: Corner[];
}

const str = (x: unknown) => (typeof x === "string" ? x : "");
const num = (x: unknown) => (typeof x === "number" ? x : 0);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const corridor = (r: unknown): Corridor => {
  const [street, spans, unsure] = list(r);
  return [str(street), list(spans).map((sp) => [str(list(sp)[0]), str(list(sp)[1])]), unsure === 1 ? 1 : 0];
};
const corner = (r: unknown): Corner => {
  const [name, sure, lat, lon] = list(r);
  return [str(name), sure === 1 ? 1 : 0, num(lat), num(lon)];
};

const BOARDS = new Map<string, Board>(
  Object.entries(data.boards).map(([k, b]) => [k, { c: list(b.c).map(corridor), i: list(b.i).map(corner) }]),
);

/** Every board's key, in borough and number order: "manhattan-1" … "staten-island-parks". */
export const BOARD_KEYS = [...BOARDS.keys()];

export const boardOf = (key: string): Board | undefined => BOARDS.get(key);

/** The boards with their counts, for the list of boards. */
export const boardCounts = () => [...BOARDS].map(([key, b]) => ({ key, c: b.c.length, i: b.i.length }));
