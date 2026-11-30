// The MTA's live subway arrivals (GTFS-realtime): a small protocol-buffer reader for the few fields
// read here, and the next trains at one station. Pure, so the Worker and the tests share it. The
// full schema is at gtfs.org/realtime; field numbers below are its.

/** One upcoming train at a station. `dir` is N or S (the MTA's stop id suffix). */
export interface Arrival {
  route: string;
  dir: "N" | "S";
  at: number;
}
export interface StationArrivals {
  station: string;
  /** Feed time, seconds since 1970. */
  asOf: number;
  /** Soonest first, at most a few per route and direction, all within the next hour. */
  next: Arrival[];
}

type Msg = Map<number, (Uint8Array | number)[]>;

/** Reads one message's fields: varints as numbers, length-delimited fields as bytes. Fixed 32/64-bit fields are skipped. */
export function fields(b: Uint8Array): Msg {
  const out: Msg = new Map();
  let i = 0;
  const varint = () => {
    let v = 0,
      mul = 1,
      byte: number;
    do {
      if (i >= b.length) throw new Error("gtfs-rt: truncated varint");
      byte = b[i++]!;
      v += (byte & 0x7f) * mul;
      mul *= 128;
    } while (byte & 0x80);
    return v;
  };
  while (i < b.length) {
    const key = varint();
    const no = Math.floor(key / 8),
      wire = key % 8;
    let val: Uint8Array | number;
    if (wire === 0) val = varint();
    else if (wire === 2) {
      const n = varint();
      if (i + n > b.length) throw new Error("gtfs-rt: truncated field");
      val = b.subarray(i, i + n);
      i += n;
    } else if (wire === 1) {
      i += 8;
      continue;
    } else if (wire === 5) {
      i += 4;
      continue;
    } else throw new Error(`gtfs-rt: wire type ${wire}`);
    (out.get(no) ?? out.set(no, []).get(no)!).push(val);
  }
  return out;
}

const dec = new TextDecoder();
const str = (m: Msg, no: number) => {
  const v = m.get(no)?.[0];
  return v instanceof Uint8Array ? dec.decode(v) : "";
};
const int = (m: Msg, no: number) => {
  const v = m.get(no)?.[0];
  return typeof v === "number" ? v : null;
};
const subs = (m: Msg, no: number) =>
  (m.get(no) ?? []).filter((v): v is Uint8Array => v instanceof Uint8Array).map(fields);

/** Upcoming arrivals at one station (a GTFS parent stop id such as "A27") from one feed. */
export function arrivalsAt(
  feed: Uint8Array,
  station: string,
  now: number,
  horizonS = 3600,
): { asOf: number; next: Arrival[] } {
  const msg = fields(feed);
  const header = subs(msg, 1)[0];
  const asOf = header ? (int(header, 3) ?? now) : now;
  const next: Arrival[] = [];
  for (const entity of subs(msg, 2)) {
    for (const tu of subs(entity, 3)) {
      const trip = subs(tu, 1)[0];
      const route = trip ? str(trip, 5) : "";
      if (!route) continue;
      for (const stu of subs(tu, 2)) {
        const stop = str(stu, 4);
        if (stop.length !== station.length + 1 || !stop.startsWith(station)) continue;
        const d = stop.at(-1);
        if (d !== "N" && d !== "S") continue;
        const ev = subs(stu, 2)[0] ?? subs(stu, 3)[0];
        const at = ev ? int(ev, 2) : null;
        if (at == null || at < now - 30 || at > now + horizonS) continue;
        next.push({ route, dir: d, at });
      }
    }
  }
  return { asOf, next };
}

/** The soonest `per` trains for each route and direction, soonest first overall. */
export function soonest(all: Arrival[], per = 3): Arrival[] {
  const seen = new Map<string, number>();
  return [...all]
    .sort((a, b) => a.at - b.at)
    .filter((a) => {
      const k = `${a.route}|${a.dir}`;
      const n = seen.get(k) ?? 0;
      seen.set(k, n + 1);
      return n < per;
    });
}

/** The express variants ride under their line's letter ("6X" is a 6 train, "FX" an F). */
export const routeName = (r: string) =>
  r === "6X" ? "6" : r === "7X" ? "7" : r === "FX" ? "F" : r === "GS" || r === "FS" || r === "H" ? "S" : r;

export const SUBWAY_LIVE_PATH = "/live/subway";
/** GTFS parent stop ids: a letter or digit and two more (A27, 127, R16, S31). */
export const STATION_ID = /^[A-Z0-9][0-9]{2}$/;
