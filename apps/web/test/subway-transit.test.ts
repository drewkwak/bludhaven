import { describe, expect, test } from "bun:test";
import { alertsAt, MAX_ALERTS } from "../src/lib/gtfsrt";
import { parseQuery, serializeQuery } from "@bludhaven/schema";
import { subwayCrimeQuery, affordableQuery, claimsLocal } from "../src/lib/askLocal";
import { viewOfQuery } from "../src/lib/queryView";
import { rankSubwayCrime, readCat, systemRate, type SubwayCrimeSet } from "../src/lib/subwayCrime";
import { lineAsked, lineStations, walkToLine } from "../src/lib/subwayLine";
import { type Station, commuteMinutes, decodeTransit, metresBetween, nearestStations, routesOf, tripMinutes, type TransitFile } from "../src/lib/transit";
import { questionFor } from "../src/features/guide/goals";
import { subwayFeatures, subwayHash, nearestStation, type StationRow } from "../src/lib/subwayMap";
import { bulletOf, distinctLines } from "../src/lib/subway";
import { stationAfterAt, namesNeighborhood, oneStop, stationsTyped, stationWords } from "../src/lib/stationTyped";
import { fromHere, subwayMapHref, tripOf, tripToOf } from "../src/lib/tripAsk";
import { planTrip, ridesOf, withHomeWalk, type TripGraph } from "../src/lib/tripPlan";
import { isWork, middleOf, sameName, stationNamed } from "../src/lib/tripWhere";

describe("subway-alerts", () => {
  const T = 1_800_000_000;
  const alert = (
    kind: string,
    text: string,
    ents: { route_id?: string; stop_id?: string }[],
    start = T - 60,
    end?: number,
  ) => ({
    alert: {
      active_period: [{ start, ...(end ? { end } : {}) }],
      informed_entity: ents,
      header_text: {
        translation: [
          { language: "en-html", text: `<p>${text}</p>` },
          { language: "en", text },
        ],
      },
      "transit_realtime.mercury_alert": { alert_type: kind },
    },
  });

  describe("subway service alerts at a station", () => {
    test("alerts naming the station come first, then line-wide ones for its lines", () => {
      const feed = {
        entity: [
          alert("Delays", "[A] trains are running with delays", [{ route_id: "A" }]),
          alert("Planned - Stops Skipped", "Uptown [A] skips this stop", [{ route_id: "A", stop_id: "A27" }]),
          alert("Delays", "[7] delays", [{ route_id: "7" }]),
        ],
      };
      expect(alertsAt(feed, "A27", ["A", "C"], T).map((a) => [a.kind, a.here])).toEqual([
        ["Planned - Stops Skipped", true],
        ["Delays", false],
      ]);
    });
    test("a platform stop id (A27N) counts as the station", () => {
      const feed = { entity: [alert("Station Notice", "Entrance closed", [{ stop_id: "A27N" }])] };
      expect(alertsAt(feed, "A27", [], T)).toHaveLength(1);
    });
    test("planned work naming other stops on the line, and station-only kinds, stay off", () => {
      const feed = {
        entity: [
          alert("Planned - Part Suspended", "No [A] uptown of 168 St", [
            { route_id: "A" },
            { route_id: "A", stop_id: "A02" },
          ]),
          alert("Boarding Change", "At 1 Av, board from the other platform", [{ route_id: "A" }]),
        ],
      };
      expect(alertsAt(feed, "A27", ["A"], T)).toEqual([]);
    });
    test("only alerts in force now, deduped, at most a few", () => {
      const feed = {
        entity: [
          alert("Delays", "Later", [{ route_id: "A" }], T + 600),
          alert("Delays", "Over", [{ route_id: "A" }], T - 600, T - 60),
          ...Array.from({ length: 6 }, () => alert("Delays", "Same", [{ route_id: "A" }])),
          ...Array.from({ length: 6 }, (_, i) => alert("Delays", `Delay ${i}`, [{ route_id: "A" }], T - 60, T + 60)),
        ],
      };
      const got = alertsAt(feed, "A27", ["A"], T);
      expect(got.map((a) => a.text)).toEqual(["Same", "Delay 0", "Delay 1", "Delay 2"].slice(0, MAX_ALERTS));
    });
    test("a missing or odd feed gives nothing", () => {
      expect(alertsAt({}, "A27", ["A"], T)).toEqual([]);
      expect(alertsAt({ entity: [{}] }, "A27", ["A"], T)).toEqual([]);
    });
  });
});

describe("subway-crime", () => {
  const cat = (q: string) => {
    const m = subwayCrimeQuery(q)?.measures[0];
    return m && "dataset" in m ? m.cat : undefined;
  };

  describe("crime by subway station or line, as asked", () => {
    test("the questions people type", () => {
      expect(cat("which subway station has the most crimes")).toBe("station-count-major");
      expect(cat("most dangerous subway station")).toBe("station-rate-major");
      expect(cat("safest subway line")).toBe("line-low-major");
      expect(cat("which subway line has the most crimes")).toBe("line-count-major");
      expect(cat("subway stations with the most violent crime")).toBe("station-count-violent");
      expect(cat("¿Qué estación de metro es la más peligrosa?")).toBe("station-rate-major");
    });
    test("not crime, or not stations", () => {
      expect(subwayCrimeQuery("subway stations in astoria")).toBeUndefined();
      expect(subwayCrimeQuery("which neighborhood has the most crime")).toBeUndefined();
      expect(subwayCrimeQuery("is the subway safe")).toBeUndefined();
    });
  });

  const SET: SubwayCrimeSet = {
    year: 2025,
    headline: { major: 60, violent: 30, matched_share: 0.95 },
    stations: [
      ["a", "Big", "1 2", 0, 0, 40, 20, 50],
      ["b", "Small", "1", 0, 0, 15, 8, 2],
      ["c", "Tiny", "2", 0, 0, 5, 2, 0.2],
      ["s", "St George", "SIR", 0, 0, 0, 0, 3],
    ],
    lines: [
      ["1", 55, 28, 52, 2],
      ["2", 45, 22, 50.2, 2],
      ["SIR", 0, 0, 3, 1],
    ],
  };

  describe("ranking stations and lines", () => {
    test("most in total", () => {
      expect(rankSubwayCrime(SET, { grain: "station", order: "count", kind: "major" }).map((r) => r.key)).toEqual([
        "a",
        "b",
        "c",
      ]);
    });
    test("per ride, leaving out stations too small for a rate", () => {
      expect(rankSubwayCrime(SET, { grain: "station", order: "rate", kind: "major" }).map((r) => r.key)).toEqual([
        "b",
        "a",
      ]);
      expect(rankSubwayCrime(SET, { grain: "station", order: "low", kind: "major" }).map((r) => r.key)).toEqual([
        "a",
        "b",
      ]);
    });
    test("leaves out the Staten Island Railway, whose crimes NYPD files elsewhere", () => {
      expect(rankSubwayCrime(SET, { grain: "line", order: "low", kind: "major" }).map((r) => r.key)).not.toContain("SIR");
      expect(rankSubwayCrime(SET, { grain: "station", order: "low", kind: "major" }).map((r) => r.key)).not.toContain("s");
    });
    test("lines and the system rate", () => {
      expect(rankSubwayCrime(SET, { grain: "line", order: "low", kind: "violent" })[0]?.key).toBe("2");
      expect(systemRate(SET, "major")).toBeCloseTo(60 / 52.2);
      expect(readCat("nonsense")).toEqual({ grain: "station", order: "count", kind: "major" });
    });
  });

  describe("the answer's link and map", () => {
    test("survives the URL and shows the subway, not a layer it has no map for", () => {
      const q = subwayCrimeQuery("safest subway line");
      expect(q).toBeDefined();
      if (!q) return;
      expect(parseQuery(serializeQuery(q))).toEqual(q);
      expect(viewOfQuery(q, { subwaycrime: {} }).layers).toEqual(["subwaymap", "boro"]);
    });
  });
});

describe("subway-line", () => {
  describe("a subway line named in a question (QA-129)", () => {
    test("reads the line, not an article", () => {
      expect(lineAsked("cheap 2 bedroom near the L train")).toBe("L");
      expect(lineAsked("cheap rent on the 7 line")).toBe("7");
      expect(lineAsked("affordable studio near the G")).toBe("G");
      expect(lineAsked("cheap places by the A train")).toBe("A");
      expect(lineAsked("can I take a train to work")).toBeUndefined();
      expect(lineAsked("cheap rent near the park")).toBeUndefined();
    });

    test("a place to rent near a line is the cheapest-neighborhoods rank, answered without Ask", () => {
      expect(affordableQuery("cheap 2 bedroom near the L train")?.measures[0]).toMatchObject({ dataset: "rent" });
      expect(claimsLocal("cheap 2 bedroom near the L train")).toBe(true);
      expect(claimsLocal("cheap apartment near Prospect Park")).toBe(true);
      expect(affordableQuery("is my apartment cheap")).toBeUndefined();
    });

    test("the walk to a line's nearest station", () => {
      const st: Station[] = [
        ["L01", "Bedford Av", -73.957, 40.717, "L"],
        ["G29", "Metropolitan Av", -73.951, 40.712, "G"],
      ];
      const stops = lineStations(st, "L");
      expect(stops.map((s) => s[1])).toEqual(["Bedford Av"]);
      const w = walkToLine(stops, [-73.957, 40.72], 80)!;
      expect(w.station).toBe("Bedford Av");
      expect(w.minutes).toBeGreaterThan(4);
      expect(w.minutes).toBeLessThan(6);
    });

    test("the guide keeps a whole rent question as typed", () => {
      expect(questionFor("rent", "cheap 2 bedroom near the L train")).toBe("cheap 2 bedroom near the L train");
      expect(questionFor("rent", "Astoria")).toBe("rent in Astoria");
    });
  });
});

describe("subway-map", () => {
  describe("subway map layer", () => {
    test("lines take their group's color; express folds in; stations keep their index", () => {
      const f = subwayFeatures(
        {
          v: 1,
          lines: {
            "6": [
              [
                [-73.99, 40.7],
                [-73.99, 40.72],
              ],
            ],
            L: [
              [
                [-73.98, 40.73],
                [-73.95, 40.72],
              ],
            ],
          },
          stations: [["602", "14 St-Union Sq", "4 5 6 L", -73.99, 40.73, ["635"], [["Uptown", "Downtown"]], "4 6"]],
        },
        { four: "#009952", l: "#a7a9ac" },
      );
      const six = f.lines.features.find((x) => x.properties.route === "6")!;
      expect(six.properties.group).toBe("four");
      expect(six.properties.c).toMatch(/^#[0-9a-f]{6}$/);
      // Gray L under the green 6 at a shared point: lighter groups draw first.
      expect(f.lines.features[0]!.properties.route).toBe("L");
      expect(f.stations.features[0]!.id).toBe(0);
    });
    test("a building's link names the station and where the walk starts", () => {
      expect(subwayHash("#st=602&from=-73.9965,40.7445")).toEqual({ st: "602", from: [-73.9965, 40.7445] });
      expect(subwayHash("#st=602&from=bad")).toEqual({ st: "602", from: undefined });
      expect(subwayHash("")).toEqual({ st: undefined, from: undefined });
    });
  });

  test("LINE_HEX matches the line tokens", async () => {
    const src = await Bun.file(new URL("../../../packages/ui/src/tokens/lines.stylex.ts", import.meta.url)).text();
    const hex = src.slice(src.indexOf("LINE_HEX"));
    const LINE_HEX = Object.fromEntries([...hex.matchAll(/(\w+): "(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
    expect(Object.keys(LINE_HEX).length).toBe(11);
    for (const [k, v] of Object.entries(LINE_HEX)) expect(src).toContain(`${k}: "${String(v)}"`);
    const vars = src.slice(0, src.indexOf("LINE_HEX"));
    for (const [k, v] of Object.entries(LINE_HEX)) expect(vars).toContain(`${k}: "${String(v)}"`);
  });

  test("a building's link carries its walk in minutes", () => {
    expect(subwayHash("#st=602&from=-73.99,40.75&walk=4").walk).toBe(4);
    expect(subwayHash("#st=602&from=-73.99,40.75").walk).toBeUndefined();
    expect(subwayHash("#st=602&walk=nope").walk).toBeUndefined();
  });

  test("nearestStation gives the closest complex and the walk", () => {
    const n = nearestStation([-73.977, 40.732], [
      ["L06", "1 Av", "L", -73.9819, 40.7307, [], [], "L"],
      ["635", "14 St-Union Sq", "4 5 6 L N Q R W", -73.9903, 40.7347, [], [], "4 5 6"],
    ]);
    expect(n?.id).toBe("L06");
    expect(n!.walk).toBeGreaterThan(0);
    expect(nearestStation([0, 0], [])).toBeNull();
  });
});

describe("route-bullet", () => {
  describe("route bullets (ADR 0033)", () => {
    test("each line takes its group's color", () => {
      expect(bulletOf("C").group).toBe("ace");
      expect(bulletOf("M").group).toBe("bdfm");
      expect(bulletOf("W").group).toBe("nqrw");
      expect(bulletOf("3").group).toBe("one");
      expect(bulletOf("Z").group).toBe("jz");
      expect(bulletOf("L").group).toBe("l");
    });
    test("express runs are diamonds with the line's own number", () => {
      expect(bulletOf("6X")).toEqual({ group: "four", text: "6", express: true, name: "6 train, express" });
      expect(bulletOf("7X").express).toBe(true);
      expect(bulletOf("FX").text).toBe("F");
      expect(bulletOf("6").express).toBe(false);
    });
    test("shuttles read S, Staten Island reads SIR", () => {
      for (const r of ["GS", "FS", "H"]) expect(bulletOf(r)).toMatchObject({ group: "s", text: "S" });
      expect(bulletOf("SI")).toMatchObject({ group: "sir", text: "SIR", name: "Staten Island Railway" });
    });
    test("one bullet per line, express folded in", () => {
      expect(distinctLines(["6", "6X", "4", "", "SI"])).toEqual(["6", "4", "SIR"]);
    });
  });
});

describe("station-after-at", () => {
  test("a station named after at or from in a question about trains", () => {
    expect(stationAfterAt("when is the next L train at Bedford Av")).toBe("Bedford Av");
    expect(stationAfterAt("next train from Times Sq station?")).toBe("Times Sq");
    expect(stationAfterAt("when do trains arrive at the 103 St station")).toBe("103 St");
  });

  test("no station without a question about trains", () => {
    expect(stationAfterAt("rats at 1 Stuyvesant Oval")).toBeUndefined();
    expect(stationAfterAt("rent in Astoria")).toBeUndefined();
  });
});

describe("station-typed", () => {
  const R = (id: string, n: string, r: string, x: number, y: number): StationRow => [id, n, r, x, y, [], [], ""];
  const rows: StationRow[] = [
    R("38", "86 St", "R", -74.0284, 40.62269),
    R("49", "Avenue J", "Q", -73.9608, 40.62504),
    R("133", "Atlantic Av", "L", -73.9031, 40.67535),
    R("156", "103 St", "B C", -73.96145, 40.79609),
    R("259", "Kew Gardens-Union Tpke", "E F", -73.83101, 40.71444),
    R("261", "Forest Hills-71 Av", "E F M R", -73.84452, 40.72169),
    R("309", "103 St", "1", -73.96838, 40.79945),
    R("395", "103 St", "6", -73.94748, 40.7906),
    R("397", "86 St", "4 5 6", -73.95559, 40.77949),
    R("447", "Flushing-Main St", "7", -73.83003, 40.7596),
    R("611", "Times Sq-42 St", "1 2 3 7 A C E N Q R S W", -73.98675, 40.75467),
    R("617", "Atlantic Av-Barclays Ctr", "2 3 4 5 B D N Q R", -73.97881, 40.68367),
  ];
  const ids = (t: string) => stationsTyped(t, rows).map((h) => h.row[0]);

  test("one spelling for station names", () => {
    expect(stationWords("Flushing-Main St")).toBe(stationWords("flushing main street"));
    expect(stationWords("Atlantic Avenue")).toBe("ATLANTIC AV");
    expect(stationWords("103rd Street")).toBe("103 ST");
    expect(stationWords("Times Square")).toBe("TIMES SQ");
  });

  test("a station's name, however it's spelled, finds it", () => {
    expect(ids("Flushing Main St")).toEqual(["447"]);
    expect(ids("flushing-main street station")).toEqual(["447"]);
    expect(ids("Times Square")).toEqual(["611"]);
    expect(ids("Avenue J")).toEqual(["49"]);
    expect(oneStop(stationsTyped("Flushing Main St", rows))).toBe(true);
  });

  test("one name at several stations: all of them to pick from, the busiest first", () => {
    expect(ids("Atlantic Av")).toEqual(["617", "133"]);
    expect(ids("103 St")).toEqual(["156", "309", "395"]);
    expect(oneStop(stationsTyped("103 St", rows))).toBe(false);
  });

  test("a line typed with the name picks among them", () => {
    expect(ids("103 St 6 train")).toEqual(["395"]);
    expect(ids("86 St Q")).toEqual([]);
    expect(ids("86th street 4")).toEqual(["397"]);
    expect(ids("Atlantic Av L")).toEqual(["133"]);
  });

  test("a question, or too little, is no station", () => {
    expect(ids("rats near Times Square")).toEqual([]);
    expect(ids("is Times Square safe?")).toEqual([]);
    expect(ids("Av")).toEqual([]);
    expect(ids("St")).toEqual([]);
  });

  test("a neighborhood an NTA name joins with a hyphen is the neighborhood, not its station", () => {
    const ntas = ["Flushing-Willets Point", "St. George-New Brighton", "Jamaica"];
    expect(namesNeighborhood("Flushing", ntas)).toBe(true);
    expect(namesNeighborhood("st george", ntas)).toBe(true);
    expect(namesNeighborhood("Saint George", ntas)).toBe(true);
    expect(namesNeighborhood("Flushing Main St", ntas)).toBe(false);
  });
});

describe("transit", () => {
  const lat = 40.75, dLon = 1000 / (111_320 * Math.cos((lat * Math.PI) / 180));
  const mins = [0, 5, 9, 5, 0, 255, 9, 255, 0];
  const f: TransitFile = {
    stations: [["a", "A St", -74, lat, "1 2"], ["b", "B St", -74 + dLon, lat, "2"], ["c", "C St", -74 + 2 * dLon, lat, "3"]],
    minutes: btoa(String.fromCharCode(...mins)),
    walk_m_per_min: 80,
  };

  describe("transit", () => {
    const t = decodeTransit(f);
    test("decodes the byte matrix and measures metres", () => {
      expect([...t.m]).toEqual(mins);
      expect(Math.round(metresBetween([-74, lat], [-74 + dLon, lat]))).toBe(1000);
      expect(nearestStations(t, [-74 + 0.1 * dLon, lat], 2).map((s) => s.i)).toEqual([0, 1]);
      expect(routesOf(f.stations[0]!)).toEqual(["1", "2"]);
    });

    test("a trip is walk, ride, walk over the nearest stations, or the whole walk when quicker", () => {
      const at = (k: number): [number, number] => [-74 + k * dLon, lat];
      const ab = tripMinutes(t, at(0), at(1));
      expect(ab.walkOnly).toBe(false);
      expect(ab.minutes).toBe(5);
      // b to c has no path in the matrix; going round through a (5 + 9 plus walks) is slower than walking.
      const bc = tripMinutes(t, at(1), at(2));
      expect(bc.minutes).toBeCloseTo((1000 * 1.3) / 80, 5);
      const short = tripMinutes(t, at(0), at(0.05));
      expect(short.walkOnly).toBe(true);
    });

    test("minutes asked in words", () => {
      expect(commuteMinutes("within 45 minutes of Midtown")).toBe(45);
      expect(commuteMinutes("a 20-min commute")).toBe(20);
      expect(commuteMinutes("near Midtown")).toBeUndefined();
    });
  });
});

describe("trip-ask", () => {
  describe("tripOf", () => {
    test("from A to B, with the travel words after", () => {
      expect(tripOf("how long does it take to get from Stuyvesant Town to Grand Central by subway")).toEqual({
        from: "Stuyvesant Town",
        to: "Grand Central",
      });
      expect(tripOf("subway from bushwick to midtown?")).toEqual({ from: "bushwick", to: "midtown" });
      expect(tripOf("how far is it from 350 5th Ave to the Barclays Center")).toEqual({
        from: "350 5th Ave",
        to: "the Barclays Center",
      });
    });
    test("to B from A", () => {
      expect(tripOf("best way to commute to Midtown from Astoria")).toEqual({ from: "Astoria", to: "Midtown" });
    });
    test("a trip with the transit word after the place", () => {
      expect(tripOf("how do I get to Grand Central from Astoria by train")).toEqual({
        from: "Astoria",
        to: "Grand Central",
      });
    });
    test("the building on screen", () => {
      expect(fromHere(tripOf("how long to get from here to Grand Central")!.from)).toBe(true);
      expect(fromHere(tripOf("commute from my apartment to Times Square")!.from)).toBe(true);
    });
    test("spans of time and plain questions are not trips", () => {
      expect(tripOf("how did rent go from 2020 to 2025 in bushwick")).toBeUndefined();
      expect(tripOf("crime from january to march in harlem")).toBeUndefined();
      expect(tripOf("is bushwick safe")).toBeUndefined();
      expect(tripOf("nearest subway to 350 5th Ave")).toBeUndefined();
    });
    test("the subway map at a spot", () => {
      expect(subwayMapHref(-73.97, 40.73)).toBe("/?explore=1&layers=subwaymap,boro&z=15.00/40.7300/-73.9700");
    });
  });

  test("a question judging the way is not a trip (QA-303)", () => {
    expect(tripOf("is it safe to walk from Grand Central to the Empire State Building at night?")).toBeUndefined();
    expect(tripOf("how long to walk from Grand Central to the Empire State Building")).toEqual({
      from: "Grand Central",
      to: "the Empire State Building",
    });
  });
});

describe("trip-plan", () => {
  const stations: Station[] = [
    ["A01", "South St", -73.99, 40.7, "A"],
    ["A02", "Middle St", -73.99, 40.71, "A"],
    ["A03", "Union Sq", -73.99, 40.72, "A"],
    ["B03", "14 St-Union Sq", -73.9901, 40.7201, "B"],
  ];
  // line 0: A northbound at stations 0,1,2 (nodes 8,9,10); line 1: B at station 3 (node 11) running to... itself only.
  const nodes = [
    0, 0, -1, 0, 1, -1, 0, 2, -1, 0, 3, -1, 1, 0, -1, 1, 1, -1, 1, 2, -1, 1, 3, -1, 2, 0, 0, 2, 1, 0, 2, 2, 0, 2, 3, 1,
  ];
  // [from, to, seconds]: board A at South St (a two-minute wait), ride, alight, change to the street-side station.
  const edges = (
    [
      [0, 8, 120],
      [8, 9, 90],
      [9, 10, 90],
      [8, 4, 0],
      [9, 5, 0],
      [10, 6, 0],
      [6, 3, 180],
    ] as const
  ).flat();
  const g: TripGraph = {
    stations,
    nodes,
    edges,
    lines: [
      ["A", "N", "Union Sq"],
      ["B", "S", "Downtown"],
    ],
    walk_m_per_min: 80,
  };

  describe("trip planning", () => {
    test("walk, ride, walk: door to door with the wait, the line, its direction and stops", () => {
      const p = planTrip(g, [-73.99, 40.6995], [-73.99, 40.7205]);
      expect(p.walkOnly).toBe(false);
      const [r] = ridesOf(p);
      expect(r).toMatchObject({
        route: "A",
        dir: "N",
        toward: "Union Sq",
        board: { id: "A01" },
        alight: { id: "A03" },
        stops: 2,
        min: 3,
      });
      expect(p.steps[0]).toMatchObject({ kind: "walk", to: "South St" });
      expect(p.steps.at(-1)!.kind).toBe("walk");
      const walks = p.steps.filter((x) => x.kind === "walk").reduce((s, x) => s + x.min, 0);
      expect(p.minutes).toBeCloseTo(walks + 2 + 3, 5);
    });
    test("a short trip is on foot", () => {
      const p = planTrip(g, [-73.99, 40.7], [-73.99, 40.701]);
      expect(p.walkOnly).toBe(true);
      expect(ridesOf(p)).toEqual([]);
    });
  });

  describe("trip words", () => {
    test("work is the saved place", () => {
      expect(["work", "my job", "the office", "to work"].every(isWork)).toBe(true);
      expect(isWork("Workshop Theater")).toBe(false);
    });
    test("a station by its name or a part of it, when that's one place", () => {
      expect(stationNamed(stations, "union square")?.[0]).toBe("A03");
      expect(stationNamed(stations, "Middle Street")?.[0]).toBe("A02");
      expect(stationNamed(stations, "Nowhere")).toBeUndefined();
    });
    test("a trip with only its end named starts here", () => {
      expect(tripToOf("how do I get to work from here")).toBe("work");
      expect(tripToOf("how long does it take to get to 350 5th Ave")).toBe("350 5th Ave");
      expect(tripToOf("commute to Midtown")).toBe("Midtown");
      expect(tripToOf("is it close to the subway")).toBeUndefined();
      expect(tripToOf("rent from 2020 to 2024")).toBeUndefined();
      expect(tripToOf("from Bushwick to Midtown by subway")).toBeUndefined();
    });
  });

  describe("trip from a home asked about", () => {
    test("living somewhere and the commute from there", () => {
      expect(tripOf("if I live at 1 Stuyvesant Oval how long is my commute to Grand Central?")).toEqual({
        from: "1 Stuyvesant Oval",
        to: "Grand Central",
      });
      expect(tripOf("if I lived at 350 5th Ave, how long would it take to get to Barclays Center")).toEqual({
        from: "350 5th Ave",
        to: "Barclays Center",
      });
      expect(tripOf("we're moving to Astoria, what's the commute to Midtown")).toEqual({ from: "Astoria", to: "Midtown" });
      expect(tripOf("I live in Bushwick and commute to Union Sq")).toEqual({ from: "Bushwick", to: "Union Sq" });
    });
    test("living somewhere with no trip asked is not a trip", () => {
      expect(tripOf("if I live at 1 Stuyvesant Oval is it safe")).toBeUndefined();
    });
  });

  describe("walk to the station the panel names", () => {
    const plan = {
      minutes: 20,
      walkOnly: false,
      steps: [
        { kind: "walk" as const, min: 5.4, to: "1 Av" },
        { kind: "walk" as const, min: 2, to: "" },
      ],
    };
    test("takes the panel's walk and keeps the total in step", () => {
      const out = withHomeWalk(plan, { name: "1 Av", min: 4 });
      expect(out.steps[0]).toEqual({ kind: "walk", min: 4, to: "1 Av" });
      expect(out.minutes).toBeCloseTo(18.6);
    });
    test("leaves a trip from another station alone", () => {
      expect(withHomeWalk(plan, { name: "3 Av", min: 4 })).toBe(plan);
    });
  });

  test("a neighborhood typed by its whole name is that neighborhood, not a landmark in its name", () => {
    expect(sameName("Park Slope", "park slope")).toBe(true);
    expect(sameName("Jamaica", " Jamaica ")).toBe(true);
    expect(sameName("Midtown South-Flatiron-Union Square", "Union Square")).toBe(false);
  });

  test("a neighborhood in parts is planned to from the middle of its parts", () => {
    const nta = { A: ["South", "1", -74, 40.74] as const, B: ["North", "1", -73.98, 40.76] as const };
    const [x, y] = middleOf({ kind: "nta", id: "A+B", center: [-74, 40.74] }, nta);
    expect(x).toBeCloseTo(-73.99);
    expect(y).toBeCloseTo(40.75);
    expect(middleOf({ kind: "nta", id: "A", center: [-74, 40.74] }, nta)).toEqual([-74, 40.74]);
  });
});
