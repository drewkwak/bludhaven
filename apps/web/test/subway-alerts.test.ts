import { describe, expect, test } from "bun:test";
import { alertsAt, MAX_ALERTS } from "../src/lib/gtfsrt";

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
