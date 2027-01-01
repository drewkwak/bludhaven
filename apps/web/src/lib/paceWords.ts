// A year so far against the year before. The current year's count covers only part of it, so the
// year before is scaled to the same share of the year ("on 2025's pace") rather than set against all
// of it, and with no known through date there is no fair comparison, so none is made.
import { pct } from "@bludhaven/schema";
import { m as msg } from "../paraglide/messages.js";
import { countChange, TO_DATE_MIN, type EventFrame } from "./eventFrame";

type YearOf = Pick<EventFrame, "year" | "partial" | "share" | "period">;

/** What last year's count is multiplied by before comparing: 1 for a full year, null for no comparison. */
export function paceOf(ev: YearOf): number | null {
  if (ev.partial !== ev.year) return 1;
  if (ev.share == null || ev.share < TO_DATE_MIN) return null;
  return ev.share;
}

/** How a count is set against the year before: not at all, against all of it, or against its pace. */
export function compareKind(ev: YearOf, prev: number | null | undefined): "none" | "full" | "pace" {
  if (prev == null || prev === 0 || paceOf(ev) == null) return "none";
  return ev.partial === ev.year ? "pace" : "full";
}

const LINES = {
  full: { up: [msg.pl_ev_up_clear, msg.pl_ev_up_chance], down: [msg.pl_ev_down_clear, msg.pl_ev_down_chance] },
  pace: {
    up: [msg.pl_ev_pace_up_clear, msg.pl_ev_pace_up_chance],
    down: [msg.pl_ev_pace_down_clear, msg.pl_ev_pace_down_chance],
  },
} as const;

/** "Up 12% on 2025, more than chance alone would give." or, for a year so far, "… on 2025's pace …". */
export function changeLine(ev: YearOf, v: number, prev: number): string {
  const pace = paceOf(ev);
  if (pace == null) return "";
  const year = String(ev.year - 1);
  const partial = ev.partial === ev.year;
  const ch = countChange(prev * pace, v);
  if (prev === 0) {
    if (v === 0) return partial ? "" : msg.pl_ev_same_as({ year });
    return (ch.clear ? msg.pl_ev_from_none_clear : msg.pl_ev_from_none_chance)({ year });
  }
  if (!partial && prev === v) return msg.pl_ev_same_as({ year });
  const by = pct(Math.abs(ch.pct), 0).replace(/^[+−-]/, "");
  // Rounded to a whole percent, a gap under 1% is the same pace.
  if (partial && by === "0%") return msg.pl_ev_pace_same({ year });
  const words = LINES[partial ? "pace" : "full"][ch.pct >= 0 ? "up" : "down"];
  return words[ch.clear ? 0 : 1]({ by, year });
}

/** The note under a chart that runs to a year so far: that it is to date, and how it is compared. */
export function toDateNote(ev: YearOf, compared: boolean): string {
  if (ev.partial == null) return "";
  const year = String(ev.partial);
  if (compared && ev.partial === ev.year && paceOf(ev) != null)
    return msg.pl_ev_pace_note({ year, was: String(ev.partial - 1) });
  return msg.pl_ev_to_date({ year });
}
