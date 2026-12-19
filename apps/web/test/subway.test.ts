import { describe, expect, test } from "bun:test";
import { arrivalsAt, fields, soonest } from "../src/lib/gtfsrt";
import { feedsFor, subwayResponse } from "../src/features/subway/live.server";
import { subwayFacts, theLines, walkMinutes, type SubwayComplex, type SubwayIndex } from "../src/lib/subway";
import { subwayCandidates } from "../src/features/dossier/headlineSubway";
import { candidates, type HomeFacts } from "../src/features/dossier/headlines";
import { monthIndex, type Lot } from "@bludhaven/schema/building";

// A tiny protocol-buffer writer, enough to build GTFS-realtime feeds by field number.
const varint = (v: number) => {
  const o: number[] = [];
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v) b |= 128;
    o.push(b);
  } while (v);
  return o;
};
const bytes = (no: number, b: number[] | Uint8Array) => [...varint(no * 8 + 2), ...varint(b.length), ...b];
const str = (no: number, s: string) => bytes(no, [...new TextEncoder().encode(s)]);
const int = (no: number, v: number) => [...varint(no * 8), ...varint(v)];
const NOW = 1_796_000_000;
const stu = (stop: string, at: number) => bytes(2, [...str(4, stop), ...bytes(2, [...int(1, 0), ...int(2, at)])]);
const tripUpdate = (route: string, ...updates: number[][]) =>
  bytes(2, [...str(1, `e${route}`), ...bytes(3, [...bytes(1, [...str(1, "t"), ...str(5, route)]), ...updates.flat()])]);
const feedOf = (...entities: number[][]) =>
  new Uint8Array([...bytes(1, [...str(1, "2.0"), ...int(3, NOW)]), ...entities.flat()]);

const FEED = feedOf(
  tripUpdate("A", stu("A27N", NOW + 120), stu("A28N", NOW + 240)),
  tripUpdate("C", stu("A27S", NOW + 300)),
  tripUpdate("A", stu("A27N", NOW + 30 * 60), stu("A27N", NOW + 2 * 3600)),
  tripUpdate("E", stu("A270N", NOW + 60)),
);

describe("live subway arrivals", () => {
  test("the reader walks nested messages and skips fixed-width fields", () => {
    const m = fields(new Uint8Array([...int(1, 300), 0x0d, 1, 2, 3, 4, ...str(2, "hi")]));
    expect(m.get(1)).toEqual([300]);
    expect(new TextDecoder().decode(m.get(2)![0] as Uint8Array)).toBe("hi");
    expect(() => fields(new Uint8Array([0x0a, 9, 1]))).toThrow();
  });
  test("arrivals at one station, both directions, within the hour, soonest first", () => {
    const a = arrivalsAt(FEED, "A27", NOW);
    expect(a.asOf).toBe(NOW);
    expect(soonest(a.next)).toEqual([
      { route: "A", dir: "N", at: NOW + 120 },
      { route: "C", dir: "S", at: NOW + 300 },
      { route: "A", dir: "N", at: NOW + 1800 },
    ]);
  });
  test("the Worker reads only the feeds for the lines asked, and refuses other stations", async () => {
    expect(feedsFor(["A", "C", "6X"])).toEqual(["gtfs-ace", "gtfs"]);
    const asked: string[] = [];
    const fetcher = async (u: string) => {
      asked.push(u);
      return new Response(FEED);
    };
    const r = await subwayResponse("/A27", new URLSearchParams("r=A,C,E"), fetcher, NOW * 1000);
    expect(r.status).toBe(200);
    expect(((await r.json()) as { next: unknown[] }).next).toHaveLength(3);
    // The arrival feed for those lines, plus the service alerts.
    expect(asked.filter((u) => !u.includes("alerts"))).toEqual([asked.find((u) => u.includes("gtfs-ace"))!]);
    expect(asked.some((u) => u.includes("subway-alerts"))).toBe(true);
    expect((await subwayResponse("/../x", new URLSearchParams("r=A"), fetcher)).status).toBe(404);
    expect((await subwayResponse("/A27", new URLSearchParams("r=Q9"), fetcher)).status).toBe(400);
  });
  // Model check (TLA-ts): a request that started earlier finished after a newer one and put its
  // older feed back in the cache.
  test("a slow, older read never replaces a newer feed in the cache", async () => {
    const t1 = NOW * 1000 + 600_000;
    const t2 = t1 + 25_000;
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    let reads = 0;
    const fetcher = async (u: string) => {
      if (u.includes("alerts")) return new Response("{}");
      reads++;
      if (reads === 1) await slow;
      return new Response(FEED);
    };
    const first = subwayResponse("/A27", new URLSearchParams("r=A"), fetcher, t1);
    await subwayResponse("/A27", new URLSearchParams("r=A"), fetcher, t2);
    release();
    await first;
    // Within 20 seconds of the newer read the cache answers; with the older feed kept it wouldn't.
    await subwayResponse("/A27", new URLSearchParams("r=A"), fetcher, t2 + 10_000);
    expect(reads).toBe(2);
  });
});

const cx = (x: Partial<SubwayComplex>): SubwayComplex => ({
  n: "Station",
  r: "A",
  x: -73.95,
  y: 40.75,
  ada: 1,
  st: "Subway",
  g: ["A27"],
  dl: [["Uptown", "Downtown"]],
  late: 40,
  lr: "A",
  ...x,
});
const IX: SubwayIndex = {
  v: 1,
  as_of: {
    schedule: "20261101",
    stations: "2026-11-29",
    elevators: "2026-10",
    delays: "2026-10",
    ridership: ["2026-09-21", "2026-11-15"],
  },
  commute_trips_per_year: 500,
  complexes: {
    "1": cx({
      n: "Elevated Av",
      r: "7",
      x: -73.9,
      y: 40.75,
      ada: 0,
      st: "Elevated",
      late: 12,
      lr: "7",
      nw: 40,
      day: 900,
      h: Array.from({ length: 24 }, (_, i) => (i === 8 ? 200 : 20)),
    }),
    "2": cx({ n: "Step Free St", r: "7", x: -73.89, y: 40.75, ada: 1, st: "Elevated", late: 30, lr: "7", nw: 20, day: 50_000 }),
    "3": cx({
      n: "Big Hub",
      r: "A C",
      x: -73.98,
      y: 40.75,
      day: 200_000,
      h: Array.from({ length: 24 }, (_, i) => (i === 17 ? 20_000 : 5000)),
    }),
    ...Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`f${i}`, cx({ n: `Filler ${i}`, x: -74.1, y: 40.6, day: 5000 + i })]),
    ),
  },
  lines: Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => [
      i === 0 ? "7" : i === 23 ? "A" : `L${i}`,
      { apt: 1, att: 0.5, over5: 0.1, hours: 30 - i },
    ]),
  ),
  // The 7's elevated track running along 40.7502, a little north of Elevated Av.
  track: {
    cell_m: 30,
    cells: [
      [-73.9001, 40.7504, 620, 60, "7"],
      [-73.9101, 40.7504, 600, 50, "7"],
    ],
  },
  totals: { elevatorAvail: 0.96 },
};

describe("subway facts and headlines", () => {
  const f = subwayFacts(IX, [-73.9, 40.75], "1", 120)!;
  test("the address's station, the track outside, step-free and late-night alternatives", () => {
    expect(f.home.id).toBe("1");
    expect(f.track).toMatchObject({ trains: 620, night: 60, routes: ["7"], structure: "Elevated" });
    expect(Math.round(f.track!.m)).toBe(45);
    expect(f.stepFree?.id).toBe("2");
    expect(f.nightAlt?.id).toBe("2");
    expect(f.delays).toEqual([{ route: "7", d: IX.lines["7"]!, rank: 1, of: 24 }]);
    expect(f.crowd).toMatchObject({ peakHour: 8, rank: 63, of: 63 });
    expect(theLines(["A", "C", "E"])).toBe("the A, C and E");
    expect(theLines(["SI"])).toBe("the Staten Island Railway");
  });
  test("each fact turns into a headline only past its threshold", () => {
    const h = subwayCandidates("4000010001", f);
    const by = Object.fromEntries(h.map((x) => [x.key, x]));
    expect(by["subway-track"]!.title).toBe("An elevated train runs about 50 m from this building.");
    expect(by["subway-track"]!.body).toBe(
      "About 620 trains pass on a weekday on the 7, 60 of them between 11 pm and 6 am, by the MTA's schedule.",
    );
    expect(by["subway-track"]!.score).toBe(70);
    expect(by["subway-stairs"]!.title).toBe(
      "Elevated Av, the nearest station, has no elevator; the nearest that does is a 13-minute walk.",
    );
    expect(by["subway-delays"]!.title).toBe("Delays on the 7 cost a weekday commuter about 30 hours a year.");
    expect(by["subway-late"]!.title).toBe("After 1 am, trains at Elevated Av come only about every 40 minutes.");
    expect(by["subway-late"]!.body).toContain("Step Free St (the 7), a 13-minute walk, has one about every 20.");
    expect(by["subway-crowd"]!.tone).toBe("better");
    expect(h.every((x) => x.href === "#subway")).toBe(true);
  });
  test("audit fixes: stairs news needs a real extra walk, partial step-free counts, no ridership is not quiet", () => {
    // Stairs only, but the step-free station is barely farther: not news.
    const close = subwayFacts(IX, [-73.895, 40.757], "1")!;
    expect(walkMinutes(close.stepFree!.m)).toBeGreaterThanOrEqual(8);
    expect(subwayCandidates("4000010001", close).find((x) => x.key === "subway-stairs")).toBeUndefined();
    // A partly step-free complex nearer than the fully step-free one is the one named.
    const part: SubwayIndex = {
      ...IX,
      complexes: { ...IX.complexes, "9": { ...IX.complexes["2"]!, n: "Part Step Free", x: -73.894, ada: 2 } },
    };
    const pf = subwayFacts(part, [-73.9, 40.75], "1", 120)!;
    expect(pf.stepFree?.id).toBe("9");
    // A station the ridership table doesn't cover gets no crowd line at all.
    const none: SubwayIndex = { ...IX, complexes: { ...IX.complexes, "1": { ...IX.complexes["1"]!, day: 0 } } };
    expect(subwayFacts(none, [-73.9, 40.75], "1", 120)!.crowd).toBeNull();
    const sir: SubwayIndex = { ...IX, complexes: { ...IX.complexes, "1": { ...IX.complexes["1"]!, r: "SI", day: 600 } } };
    expect(subwayFacts(sir, [-73.9, 40.75], "1", 120)!.crowd).toBeNull();
  });
  test("a usual 20-minute night wait is news only with a station nearby that does better", () => {
    const at = (home: number, alt: number) =>
      subwayCandidates(
        "4000010001",
        subwayFacts(
          { ...IX, complexes: { ...IX.complexes, "1": { ...IX.complexes["1"]!, nw: home }, "2": { ...IX.complexes["2"]!, nw: alt } } },
          [-73.9, 40.75],
          "1",
          120,
        )!,
      ).find((x) => x.key === "subway-late");
    expect(at(20, 10)!.title).toBe("After 1 am, Step Free St has a train about every 10 minutes; Elevated Av only every 20.");
    expect(at(20, 20)).toBeUndefined();
    expect(at(10, 10)).toBeUndefined();
  });
  test("a well-served station near no track says little, and good lines read as good news", () => {
    const g = subwayFacts(IX, [-73.98, 40.75], "3", 100)!;
    expect(g.track).toBeNull();
    const h = subwayCandidates("1000010001", g);
    expect(h.map((x) => x.key)).toEqual(["subway-delays", "subway-crowd"]);
    expect(h[0]!.tone).toBe("better");
    expect(h[0]!.body).toContain("No other line of the 24 does better");
    expect(h[1]!.title).toBe("Big Hub is one of the 20 busiest stations in the city.");
  });
  test("an elevator out for weeks is news; a step-free station around the corner keeps stairs quiet", () => {
    const ix: SubwayIndex = {
      ...IX,
      complexes: {
        ...IX.complexes,
        "1": { ...IX.complexes["1"]!, ada: 1, el: { n: 3, avail: 0.9, outages: 12, worst: 0.4 } },
      },
    };
    const h = subwayCandidates("4000010001", subwayFacts(ix, [-73.9, 40.75], "1", 120)!);
    expect(h.find((x) => x.key === "subway-elevator")!.title).toBe(
      "One of the 3 elevators at Elevated Av was out of service about 219 days in the last year.",
    );
    const near: SubwayIndex = { ...IX, complexes: { ...IX.complexes, "2": { ...IX.complexes["2"]!, x: -73.899 } } };
    expect(
      subwayCandidates("4000010001", subwayFacts(near, [-73.9, 40.75], "1", 120)!).some(
        (x) => x.key === "subway-stairs",
      ),
    ).toBe(false);
  });
  test("subway headlines join the home report's pool", () => {
    const lot = {
      a: "1 EXAMPLE PLACE",
      z: "10001",
      t: null,
      u: 10,
      ut: 10,
      y: 1931,
      f: 102,
      c: "O4",
      lu: "5",
      lon: -73.9,
      lat: 40.75,
      e: {},
    } as unknown as Lot;
    const facts: HomeFacts = { bbl: "4000010001", lot, end: monthIndex(2026, 11), subway: f };
    expect(candidates(facts).some((x) => x.key === "subway-track")).toBe(true);
  });
});
